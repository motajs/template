import { IMapRendererPostEffect, ITextureManager } from '@user/client-base';
import { ISaveableContent } from '@user/data-common';

export interface IWeather extends IMapRendererPostEffect {
    /** 当前天气强度等级（1 到 10） */
    readonly level: number;

    /**
     * 设置天气强度等级
     * @param level 天气等级（自动裁剪至 1 到 10）
     */
    setLevel(level: number): void;

    /**
     * 推进天气时间状态
     * @param timestamp 当前激励时间戳（毫秒）
     */
    tick(timestamp: number): void;

    /**
     * 释放天气所占用的 WebGL 资源
     * @param gl WebGL2 渲染上下文
     */
    destroy(gl: WebGL2RenderingContext): void;
}

export type WeatherFactory = (materials: ITextureManager) => IWeather;

export interface IWeatherState {
    /** 天气名称 */
    readonly name: string;
    /** 天气强度等级（1 到 10） */
    readonly level: number;
    /** 切换楼层时是否保持该层天气 */
    readonly keep: boolean;
    /** 在地图后处理链中的执行优先级（数值越大越先执行） */
    readonly priority: number;
}

export interface IWeatherControllerSave {
    /** 当前全部活跃天气层列表 */
    readonly weathers: readonly IWeatherState[];
}

export interface IWeatherController extends ISaveableContent<IWeatherControllerSave> {
    /** 当前天气后处理是否启用 */
    readonly enabled: boolean;

    /**
     * 启用或禁用天气后处理渲染（禁用时保留活跃天气状态，重新启用后立即恢复显示）
     * @param enabled 是否启用
     */
    setEnabled(enabled: boolean): void;

    /**
     * 设置单一天气（会清空其余已激活的天气层）；传入空字符串、`'none'` 或 `null` 清空全部天气
     * @param name 天气名称
     * @param level 天气强度等级（1 到 10），默认 5
     * @param keep 切换楼层时是否保持，默认 false
     * @param priority 后处理执行优先级，缺省使用预设默认值
     */
    setWeather(
        name: string | null,
        level?: number,
        keep?: boolean,
        priority?: number
    ): void;

    /**
     * 叠加一层天气而不移除其他活跃天气；若同名天气已在运行则原地更新等级、保持标记与优先级
     * @param name 天气名称
     * @param level 天气强度等级（1 到 10），默认 5
     * @param keep 切换楼层时是否保持，默认 false
     * @param priority 后处理执行优先级，缺省使用预设默认值
     */
    addWeather(
        name: string,
        level?: number,
        keep?: boolean,
        priority?: number
    ): void;

    /**
     * 移除指定名称的天气层，不影响其他叠加中的天气
     * @param name 天气名称
     */
    removeWeather(name: string): void;

    /**
     * 判断指定名称的天气当前是否处于激活状态
     * @param name 天气名称
     */
    hasWeather(name: string): boolean;

    /**
     * 获取当前首层活跃天气的只读状态，无天气时返回 null
     */
    getActiveWeather(): Readonly<IWeatherState> | null;

    /**
     * 获取当前全部活跃天气层的只读快照列表
     */
    getActiveWeathers(): readonly IWeatherState[];

    /**
     * 清空全部天气层并从地图渲染器移除对应后处理效果
     */
    clearWeather(): void;

    /**
     * 切层时调用：仅清空未开启 `keep` 的天气层，保留 `keep: true` 的层
     */
    onFloorChange(): void;

    /**
     * 销毁天气控制器，释放全部 WebGL 资源并解绑激励源
     */
    destroy(): void;
}
