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
import { consumeNextFloorTransitionTime } from '@/data/hero/floor';
import { getMapAttachedData } from '@/data/map';
import { FG_BLUR_ALPHA } from '../config';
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
 * 前景自动虚化钩子（`blurFg`）：勇士进入 `fg` / `fg2` 前景图块覆盖区域时仅在视觉层降低不透明度，
 * 离开后自动还原，不修改可存档的图层数据状态
 */
export class ClientFgBlurHooks {
    /** 当前已被临时虚化的前景格记录（layer -> 扁平索引集合） */
    private readonly dimmed: Map<IMapLayer, Set<number>> = new Map();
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

    init(): void {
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
            onSetFloor: () => {
                this.dimmed.clear();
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
        this.cleanups.push(
            () => moverHook.unload(),
            () => floorHook.unload(),
            () => flagHook.unload(),
            () => {
                this.blurFgFieldHook?.unload();
                this.blurFgFieldHook = null;
            }
        );
        this.refresh();
    }

    /**
     * 恢复此前虚化的前景格不透明度
     */
    private restoreAll(): void {
        const vertex = this.state.mainMapRenderer.vertex;
        for (const [layer, indices] of this.dimmed) {
            for (const idx of indices) {
                const x = idx % layer.width;
                const y = Math.floor(idx / layer.width);
                const savedAlpha = layer.getBlockAlpha(x, y);
                const num = layer.getBlock(x, y);
                const isTranslucent =
                    num > 0 &&
                    Boolean(this.state.tileStore.getData(num)?.translucence);
                const restoreAlpha =
                    savedAlpha >= 1 && isTranslucent ? 0.999 : savedAlpha;
                vertex.setStaticAlpha(layer, x, y, restoreAlpha);
            }
        }
        this.dimmed.clear();
    }

    /**
     * 按当前勇士位置与 `blurFg` 标志刷新前景虚化状态
     */
    refresh(): void {
        this.restoreAll();
        if (!this.state.flags.getFieldValueDefaults('blurFg', true)) return;
        const loc = this.state.hero.location;
        const map = loc.map;
        if (!map) return;

        const vertex = this.state.mainMapRenderer.vertex;
        const targets: readonly [number, number][] = [
            [loc.x, loc.y],
            [loc.x, loc.y - 1]
        ];
        for (const layer of map.layerList) {
            if (layer.alias !== 'fg' && layer.alias !== 'fg2') continue;
            for (const [tx, ty] of targets) {
                if (!layer.inMap(tx, ty)) continue;
                if (layer.getBlock(tx, ty) <= 0) continue;
                if (layer.getBlockAlpha(tx, ty) < 1) continue;
                vertex.setStaticAlpha(layer, tx, ty, FG_BLUR_ALPHA);
                let set = this.dimmed.get(layer);
                if (!set) {
                    set = new Set();
                    this.dimmed.set(layer, set);
                }
                set.add(ty * layer.width + tx);
            }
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
