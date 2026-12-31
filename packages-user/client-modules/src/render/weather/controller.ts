import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import { IMapRenderer, ITextureManager } from '@user/client-base';
import { clamp, isNil } from 'lodash-es';
import {
    CloudWeather,
    FogWeather,
    RainWeather,
    SnowWeather,
    SunWeather
} from './presets';
import {
    IWeather,
    IWeatherController,
    IWeatherControllerSave,
    IWeatherState,
    WeatherFactory
} from './types';
import { clientModulesLogger } from '../../logger';

interface IActiveWeatherEntry {
    /** 后处理天气实例 */
    readonly weather: IWeather;
    /** 天气状态元数据 */
    state: IWeatherState;
}

/** 未指定默认优先级时的兜底优先级 */
const DEFAULT_WEATHER_PRIORITY = 100;

/**
 * 各类天气在 MapRenderer 后处理链中的默认优先级（数值越大越先执行）：
 * 氛围/云雾/光照先作用于地图，降水（雨丝/雪花）后叠加于其上避免被雾效模糊。
 */
const DEFAULT_PRESET_PRIORITIES: Readonly<Record<string, number>> = {
    fog: 130,
    cloud: 120,
    sun: 110,
    rain: 100,
    snow: 90
};

export class WeatherController
    implements IWeatherController, IExcitable<number>
{
    /** 已注册的天气工厂映射 */
    private static readonly registry: Map<string, WeatherFactory> = new Map<
        string,
        WeatherFactory
    >([
        ['rain', materials => new RainWeather(materials)],
        ['snow', materials => new SnowWeather(materials)],
        ['fog', materials => new FogWeather(materials)],
        ['cloud', materials => new CloudWeather(materials)],
        ['sun', materials => new SunWeather(materials)]
    ]);

    /** 已注册天气的默认优先级表 */
    private static readonly defaultPriorities: Map<string, number> = new Map(
        Object.entries(DEFAULT_PRESET_PRIORITIES)
    );

    /** 当前活跃天气表（按名称索引，支持多层叠加） */
    private readonly activeMap: Map<string, IActiveWeatherEntry> = new Map();
    /** 激励源绑定控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 天气后处理开关状态 */
    enabled: boolean = true;

    constructor(
        private readonly renderer: IMapRenderer,
        excitation: IExcitation<number>,
        private readonly materials: ITextureManager
    ) {
        this.excitationController = excitation.add(this);
    }

    /**
     * 注册自定义天气工厂，支持覆盖内置预设或扩展新天气
     * @param id 天气名称
     * @param factory 天气构造工厂
     * @param defaultPriority 可选默认后处理优先级（数值越大越先执行）
     */
    static register(
        id: string,
        factory: WeatherFactory,
        defaultPriority?: number
    ): void {
        WeatherController.registry.set(id, factory);
        if (!isNil(defaultPriority)) {
            WeatherController.defaultPriorities.set(id, defaultPriority);
        }
    }

    /**
     * 检查指定名称的天气是否已注册
     * @param id 天气名称
     */
    static has(id: string): boolean {
        return WeatherController.registry.has(id);
    }

    private resolvePriority(name: string, priority?: number): number {
        if (!isNil(priority)) return priority;
        return (
            WeatherController.defaultPriorities.get(name) ??
            DEFAULT_WEATHER_PRIORITY
        );
    }

    private disposeEntry(entry: IActiveWeatherEntry): void {
        this.renderer.removePostEffect(entry.weather);
        if (this.renderer.gl) {
            entry.weather.destroy(this.renderer.gl);
        }
    }

    setEnabled(enabled: boolean): void {
        if (this.enabled === enabled) return;
        this.enabled = enabled;
        for (const entry of this.activeMap.values()) {
            if (enabled) {
                this.renderer.addPostEffect(
                    entry.weather,
                    entry.state.priority
                );
            } else {
                this.renderer.removePostEffect(entry.weather);
            }
        }
        this.renderer.requestUpdate();
    }

    excited(payload: number): void {
        if (!this.enabled || this.activeMap.size === 0) return;
        for (const entry of this.activeMap.values()) {
            entry.weather.tick(payload);
        }
        this.renderer.requestUpdate();
    }

    addWeather(
        name: string,
        level: number = 5,
        keep: boolean = false,
        priority?: number
    ): void {
        if (!name || name === 'none') return;

        const clampedLevel = clamp(level, 1, 10);
        const resolvedPriority = this.resolvePriority(name, priority);

        // 同名天气已在运行：原地调整等级、保持标记与优先级，不重建着色器
        const existing = this.activeMap.get(name);
        if (existing) {
            existing.weather.setLevel(clampedLevel);
            if (existing.state.priority !== resolvedPriority) {
                this.renderer.setPostEffectPriority(
                    existing.weather,
                    resolvedPriority
                );
            }
            existing.state = {
                name,
                level: clampedLevel,
                keep,
                priority: resolvedPriority
            };
            this.renderer.requestUpdate();
            return;
        }

        const factory = WeatherController.registry.get(name);
        if (!factory) {
            clientModulesLogger.warn(1, name);
            return;
        }

        const weather = factory(this.materials);
        weather.setLevel(clampedLevel);
        if (this.enabled) {
            this.renderer.addPostEffect(weather, resolvedPriority);
        }
        this.activeMap.set(name, {
            weather,
            state: {
                name,
                level: clampedLevel,
                keep,
                priority: resolvedPriority
            }
        });
    }

    setWeather(
        name: string | null,
        level: number = 5,
        keep: boolean = false,
        priority?: number
    ): void {
        if (!name || name === 'none') {
            this.clearWeather();
            return;
        }

        // 先移除其他不同名天气，若目标天气已在运行则原地保留避免重新编译着色器
        for (const [key, entry] of [...this.activeMap]) {
            if (key === name) continue;
            this.activeMap.delete(key);
            this.disposeEntry(entry);
        }

        this.addWeather(name, level, keep, priority);
    }

    removeWeather(name: string): void {
        const entry = this.activeMap.get(name);
        if (!entry) return;
        this.activeMap.delete(name);
        this.disposeEntry(entry);
    }

    hasWeather(name: string): boolean {
        return this.activeMap.has(name);
    }

    getActiveWeather(): Readonly<IWeatherState> | null {
        for (const entry of this.activeMap.values()) {
            return entry.state;
        }
        return null;
    }

    getActiveWeathers(): readonly IWeatherState[] {
        const list: IWeatherState[] = [];
        for (const entry of this.activeMap.values()) {
            list.push(entry.state);
        }
        return list;
    }

    clearWeather(): void {
        if (this.activeMap.size === 0) return;
        const entries = [...this.activeMap.values()];
        this.activeMap.clear();
        for (const entry of entries) {
            this.disposeEntry(entry);
        }
    }

    onFloorChange(): void {
        for (const [key, entry] of [...this.activeMap]) {
            if (entry.state.keep) continue;
            this.activeMap.delete(key);
            this.disposeEntry(entry);
        }
    }

    saveState(): IWeatherControllerSave {
        return {
            weathers: this.getActiveWeathers().map(s => ({ ...s }))
        };
    }

    loadState(save: IWeatherControllerSave): void {
        this.clearWeather();
        if (!save || !Array.isArray(save.weathers)) return;
        for (const item of save.weathers) {
            this.addWeather(item.name, item.level, item.keep, item.priority);
        }
    }

    destroy(): void {
        this.clearWeather();
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
    }
}
