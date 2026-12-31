import { IHookController } from '@motajs/common';
import {
    IFlagCommonField,
    IFlagCommonFieldHooks,
    IGameMap,
    IHeroChangeFloorInfo,
    IHeroLocationHooks,
    IHeroStateHooks,
    IMapLayer,
    IMapLayerHookController
} from '@user/data-base';
import { IClientCore } from '@user/client-modules';
import { TileType } from '@user/data-common';
import { consumeNextFloorTransitionTime } from '@/data/hero/floor';
import { getMapAttachedData } from '@/data/map';
import { FG_BLUR_ALPHA, FG_EVENT_BLUR_ALPHA } from '../config';
import { MAIN_CLIENT_PLUGIN_ID } from '../constant';
import { IMainClientPlugin } from '../initialize';
import { SETTING_FLOOR_CHANGE_TIME } from '../misc';
import { isEventBgmKeep } from '../misc/audioVolume';

/**
 * 渲染端楼层切换钩子：同步主地图渲染器、门/动态图块渲染器、开门音效、楼层天气/色调、大地图摄像机跟随、切层过渡与 BGM
 */
export class ClientFloorChangeHooks
    implements IHeroLocationHooks, IHeroStateHooks
{
    /** 当前事件层的开门音效钩子控制器 */
    private doorSoundHook: IMapLayerHookController | null = null;
    /** 上一次所在楼层 id，用于在真实切层时播放切层音效与过渡动画 */
    private lastFloorId: string | null = null;
    /** 正在通过 hero.changeFloor 驱动切层过渡时的待淡出总时长 */
    private pendingTransitionDuration: number = 0;
    /** 标记本次切层已由 onBeforeChangeFloor 接管过渡与音效 */
    private handledByChangeFloor: boolean = false;

    constructor(readonly state: IClientCore) {}

    /**
     * 绑定初始楼层的事件层开门音效监听并应用初始楼层天气与色调
     */
    init(): void {
        const initFloor = this.state.hero.location.map;
        this.lastFloorId = initFloor ? initFloor.floorId : null;
        this.bindDoorSound(initFloor ? initFloor.eventLayer : null);
        if (initFloor) {
            this.applyFloorVisuals(initFloor);
        }
    }

    /**
     * 卸载当前绑定的事件层开门音效监听
     */
    destroy(): void {
        if (this.doorSoundHook) {
            this.doorSoundHook.unload();
            this.doorSoundHook = null;
        }
        this.lastFloorId = null;
    }

    private bindDoorSound(layer: IMapLayer | null): void {
        if (this.doorSoundHook) {
            this.doorSoundHook.unload();
            this.doorSoundHook = null;
        }
        if (!layer) return;
        this.doorSoundHook = layer.addHook({
            onOpenDoor: async (x, y) => {
                const block = layer.getBlock(x, y);
                const doorInfo = this.state.tileStore.getData(block)?.doorInfo;
                const sound = doorInfo?.openSound || 'door.opus';
                this.state.soundPlayer.play(sound);
            },
            onCloseDoor: async num => {
                const doorInfo = this.state.tileStore.getData(num)?.doorInfo;
                const sound = doorInfo?.closeSound || 'door.opus';
                this.state.soundPlayer.play(sound);
            }
        });
    }

    /**
     * 应用楼层附着的默认天气、默认色调与摄像机跟随复位
     */
    private applyFloorVisuals(map: IGameMap): void {
        const attached = getMapAttachedData(map);
        const clientPlugin = this.state.getClientPlugin<IMainClientPlugin>(
            MAIN_CLIENT_PLUGIN_ID
        );

        if (attached && attached.weather) {
            const [weatherType, weatherLevel] = attached.weather;
            if (weatherType) {
                this.state.weather.setWeather(weatherType, weatherLevel, false);
            }
        }

        if (clientPlugin) {
            const { screenEffect, viewportController } = clientPlugin.plugin;
            if (!screenEffect.curtainKeep) {
                screenEffect.setCurtain(attached?.color ?? '', 0, false);
            }
            viewportController.resumeFollow();
        }
    }

    /**
     * 计算本次切层的过渡动画总时长（优先单次事件覆写，其次系统设置）
     */
    private resolveTransitionDuration(
        overrideDuration: number | undefined
    ): number {
        const durationSetting = this.state.mainSettings.getSetting(
            SETTING_FLOOR_CHANGE_TIME
        );
        const rawDuration = durationSetting?.getValue();
        const defaultDuration =
            typeof rawDuration === 'number' ? rawDuration : 500;
        return overrideDuration !== undefined
            ? overrideDuration
            : defaultDuration;
    }

    async onBeforeChangeFloor(info: IHeroChangeFloorInfo): Promise<void> {
        const state = this.state;
        this.handledByChangeFloor = true;
        this.pendingTransitionDuration = 0;

        const overrideDuration = consumeNextFloorTransitionTime(state);
        const isRealSwitch =
            this.lastFloorId !== null &&
            this.lastFloorId !== info.target.floorId;
        if (!isRealSwitch) return;

        state.soundPlayer.play('floor.opus');
        if (state.replaySystem.replaying) return;

        const clientPlugin = state.getClientPlugin<IMainClientPlugin>(
            MAIN_CLIENT_PLUGIN_ID
        );
        if (!clientPlugin) return;

        const duration = this.resolveTransitionDuration(overrideDuration);
        if (duration <= 0) return;

        this.pendingTransitionDuration = duration;
        await clientPlugin.plugin.screenEffect.fadeInFloorTransition(
            info.target.title,
            duration
        );
    }

    async onAfterChangeFloor(): Promise<void> {
        const duration = this.pendingTransitionDuration;
        this.pendingTransitionDuration = 0;
        this.handledByChangeFloor = false;
        if (duration <= 0) return;

        const clientPlugin = this.state.getClientPlugin<IMainClientPlugin>(
            MAIN_CLIENT_PLUGIN_ID
        );
        if (!clientPlugin) return;

        await clientPlugin.plugin.screenEffect.fadeOutFloorTransition(duration);
    }

    onSetFloor(map: IGameMap | null, silent: boolean = false): void {
        const state = this.state;
        const prevFloorId = this.lastFloorId;
        this.lastFloorId = map ? map.floorId : null;

        state.animationManager.clearOnFloorChange();
        state.weather.onFloorChange();
        const eventLayer = map ? map.eventLayer : null;
        state.mainMapRenderer.setGameMap(map);
        state.doorRenderer.bindLayer(eventLayer);
        state.dynamicTileRenderer.bindLayer(eventLayer);
        this.bindDoorSound(eventLayer);
        if (!map) return;

        this.applyFloorVisuals(map);

        if (!this.handledByChangeFloor) {
            const overrideDuration = consumeNextFloorTransitionTime(state);
            const isRealSwitch =
                !silent && prevFloorId !== null && prevFloorId !== map.floorId;
            if (isRealSwitch) {
                state.soundPlayer.play('floor.opus');
                if (!state.replaySystem.replaying) {
                    const clientPlugin =
                        state.getClientPlugin<IMainClientPlugin>(
                            MAIN_CLIENT_PLUGIN_ID
                        );
                    if (clientPlugin) {
                        const duration =
                            this.resolveTransitionDuration(overrideDuration);
                        if (duration > 0) {
                            clientPlugin.plugin.screenEffect.playFloorTransition(
                                map.title,
                                duration
                            );
                        }
                    }
                }
            }
        }

        const attached = getMapAttachedData(map);
        if (attached && attached.bgm && !isEventBgmKeep(state)) {
            state.bgmPlayer.play(attached.bgm);
        }
    }
}

/**
 * 前景自动虚化钩子（`blurFg`）：
 * 1. 当事件层 `(x, y)` 存在非空图块（自动元件/Tileset 仅在存在事件时触发）或点事件时，同坐标 `fg`/`fg2` 前景虚化为 `FG_EVENT_BLUR_ALPHA`；
 * 2. 当勇士进入 `fg`/`fg2` 前景覆盖格 `(x, y)` 或紧邻下方格 `(x, y + 1)` 时，对应前景虚化为更低的 `FG_BLUR_ALPHA`；
 * 仅在渲染视觉层调整不透明度，不修改可存档的图层数据状态，离开/移除或关闭 `blurFg` 后自动还原。
 */
export class ClientFgBlurHooks {
    /** 当前已被临时虚化的前景格记录（layer -> (扁平索引 -> 已应用的视觉不透明度)） */
    private readonly dimmed: Map<IMapLayer, Map<number, number>> = new Map();
    /** 当前楼层绑定的图层钩子句柄列表 */
    private readonly layerHooks: IMapLayerHookController[] = [];
    /** `blurFg` 标志字段钩子句柄 */
    private blurFgFieldHook: IHookController<
        IFlagCommonFieldHooks<unknown>
    > | null = null;
    /** 卸载回调列表 */
    private readonly cleanups: (() => void)[] = [];

    constructor(private readonly state: IClientCore) {}

    private bindBlurFgField(field: IFlagCommonField<unknown>): void {
        if (this.blurFgFieldHook) {
            this.blurFgFieldHook.unload();
        }
        this.blurFgFieldHook = field.addHook({
            onSetValue: () => {
                this.refresh();
            }
        });
    }

    private unloadLayerHooks(): void {
        for (const hook of this.layerHooks) {
            hook.unload();
        }
        this.layerHooks.length = 0;
    }

    private bindMapLayers(map: IGameMap | null): void {
        this.unloadLayerHooks();
        if (!map) return;

        const onLayerChange = () => {
            this.refresh();
        };
        const eventLayer = map.eventLayer;
        if (eventLayer) {
            this.layerHooks.push(
                eventLayer.addHook({
                    onUpdateBlock: onLayerChange,
                    onUpdateArea: onLayerChange,
                    onResize: onLayerChange
                })
            );
        }
        for (const layer of map.layerList) {
            if (layer.alias !== 'fg' && layer.alias !== 'fg2') continue;
            this.layerHooks.push(
                layer.addHook({
                    onUpdateBlock: onLayerChange,
                    onUpdateArea: onLayerChange,
                    onResize: onLayerChange
                })
            );
        }
    }

    /**
     * 判断事件层指定格是否应触发同坐标前景虚化（与旧版 `_drawBlockInfo_shouldBlurFg` 一致）
     */
    private shouldBlurByEventLayer(
        eventLayer: IMapLayer,
        x: number,
        y: number
    ): boolean {
        if (!eventLayer.inMap(x, y)) return false;
        const num = eventLayer.getBlock(x, y);
        const pointEvents = eventLayer.getPointEvent(x, y);
        const hasPointEvent = Boolean(pointEvents && pointEvents.size > 0);
        if (num <= 0) {
            return hasPointEvent;
        }
        const raw = this.state.tileStore.getData(num);
        if (!raw) return true;
        if (raw.type === TileType.Autotile || raw.type === TileType.Tileset) {
            if (hasPointEvent) return true;
            return Object.keys(raw.events).length > 0;
        }
        return true;
    }

    /**
     * 计算指定前景格当前应呈现的视觉虚化不透明度；无需虚化时返回 `null`
     */
    private resolveVisualAlpha(
        layer: IMapLayer,
        x: number,
        y: number,
        baseAlpha: number
    ): number | null {
        if (layer.alias !== 'fg' && layer.alias !== 'fg2') return null;
        if (baseAlpha < 1) return null;
        if (!this.state.flags.getFieldValueDefaults('blurFg', true)) {
            return null;
        }

        const loc = this.state.hero.location;
        const map = loc.map;
        if (!map || layer.map !== map) return null;

        let alpha: number | null = null;
        if (x === loc.x && (y === loc.y || y === loc.y - 1)) {
            alpha = FG_BLUR_ALPHA;
        }
        const eventLayer = map.eventLayer;
        if (eventLayer && this.shouldBlurByEventLayer(eventLayer, x, y)) {
            alpha =
                alpha === null
                    ? FG_EVENT_BLUR_ALPHA
                    : Math.min(alpha, FG_EVENT_BLUR_ALPHA);
        }
        return alpha;
    }

    /**
     * 将指定格恢复为图层自身不透明度（半透明图块保留 0.999 通道）
     */
    private restoreCell(layer: IMapLayer, x: number, y: number): void {
        const vertex = this.state.mainMapRenderer.vertex;
        const savedAlpha = layer.getBlockAlpha(x, y);
        const num = layer.getBlock(x, y);
        const isTranslucent =
            num > 0 && Boolean(this.state.tileStore.getData(num)?.translucence);
        const restoreAlpha =
            savedAlpha >= 1 && isTranslucent ? 0.999 : savedAlpha;
        vertex.setStaticAlpha(layer, x, y, restoreAlpha);
    }

    init(): void {
        const vertex = this.state.mainMapRenderer.vertex;
        vertex.setStaticAlphaResolver?.((layer, x, y, baseAlpha) =>
            this.resolveVisualAlpha(layer, x, y, baseAlpha)
        );

        const moverHook = this.state.hero.location.mover.addHook({
            onStepEnd: async () => {
                this.refresh();
            },
            onSetPos: () => {
                this.refresh();
            }
        });
        const floorHook = this.state.hero.location.addHook({
            onSetPos: () => {
                this.refresh();
            },
            onSetFloor: map => {
                this.dimmed.clear();
                this.bindMapLayers(map);
                this.refresh();
            }
        });
        const initialField = this.state.flags.getField<unknown>('blurFg');
        if (initialField) {
            this.bindBlurFgField(initialField);
        }
        const flagHook = this.state.flags.addHook({
            onInsertField: (key, field) => {
                if (key !== 'blurFg') return;
                this.bindBlurFgField(field);
                this.refresh();
            },
            onDeleteField: key => {
                if (key !== 'blurFg') return;
                this.blurFgFieldHook?.unload();
                this.blurFgFieldHook = null;
                this.refresh();
            },
            onClearFields: () => {
                this.blurFgFieldHook?.unload();
                this.blurFgFieldHook = null;
                this.refresh();
            }
        });
        this.bindMapLayers(this.state.hero.location.map);
        this.cleanups.push(
            () => vertex.setStaticAlphaResolver?.(null),
            () => moverHook.unload(),
            () => floorHook.unload(),
            () => flagHook.unload(),
            () => this.unloadLayerHooks(),
            () => {
                this.blurFgFieldHook?.unload();
                this.blurFgFieldHook = null;
            }
        );
        this.refresh();
    }

    /**
     * 恢复此前虚化的全部前景格不透明度
     */
    private restoreAll(): void {
        for (const [layer, cellMap] of this.dimmed) {
            for (const idx of cellMap.keys()) {
                const x = idx % layer.width;
                const y = Math.floor(idx / layer.width);
                this.restoreCell(layer, x, y);
            }
        }
        this.dimmed.clear();
    }

    /**
     * 按当前楼层事件层对象、勇士位置与 `blurFg` 标志增量刷新前景虚化状态
     */
    refresh(): void {
        if (!this.state.flags.getFieldValueDefaults('blurFg', true)) {
            this.restoreAll();
            return;
        }
        const loc = this.state.hero.location;
        const map = loc.map;
        if (!map) {
            this.restoreAll();
            return;
        }

        const vertex = this.state.mainMapRenderer.vertex;
        const nextDimmed: Map<IMapLayer, Map<number, number>> = new Map();

        for (const layer of map.layerList) {
            if (layer.alias !== 'fg' && layer.alias !== 'fg2') continue;
            const data = layer.getMapRef().array;
            const width = layer.width;
            for (let idx = 0; idx < data.length; idx++) {
                if (data[idx] <= 0) continue;
                const x = idx % width;
                const y = Math.floor(idx / width);
                const baseAlpha = layer.getBlockAlpha(x, y);
                const targetAlpha = this.resolveVisualAlpha(
                    layer,
                    x,
                    y,
                    baseAlpha
                );
                if (targetAlpha === null) continue;
                let cellMap = nextDimmed.get(layer);
                if (!cellMap) {
                    cellMap = new Map();
                    nextDimmed.set(layer, cellMap);
                }
                cellMap.set(idx, targetAlpha);
            }
        }

        // 还原不再需要虚化的前景格
        for (const [layer, prevMap] of this.dimmed) {
            const nextMap = nextDimmed.get(layer);
            for (const idx of prevMap.keys()) {
                if (nextMap?.has(idx)) continue;
                const x = idx % layer.width;
                const y = Math.floor(idx / layer.width);
                this.restoreCell(layer, x, y);
            }
        }

        // 仅对新增或目标不透明度变化的前景格写入视觉不透明度
        for (const [layer, nextMap] of nextDimmed) {
            const prevMap = this.dimmed.get(layer);
            for (const [idx, alpha] of nextMap) {
                if (prevMap?.get(idx) === alpha) continue;
                const x = idx % layer.width;
                const y = Math.floor(idx / layer.width);
                vertex.setStaticAlpha(layer, x, y, alpha);
            }
        }

        this.dimmed.clear();
        for (const [layer, nextMap] of nextDimmed) {
            this.dimmed.set(layer, nextMap);
        }
    }

    destroy(): void {
        this.restoreAll();
        for (const fn of this.cleanups) {
            fn();
        }
        this.cleanups.length = 0;
    }
}
