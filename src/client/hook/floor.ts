import {
    IGameMap,
    IHeroLocationHooks,
    IMapLayer,
    IMapLayerHookController
} from '@user/data-base';
import { IClientCore } from '@user/client-modules';
import { getMapAttachedData } from '@/data/map';
import { MAIN_CLIENT_PLUGIN_ID } from '../constant';
import { IMainClientPlugin } from '../initialize';

/**
 * 渲染端楼层切换钩子：同步主地图渲染器、门/动态图块渲染器、开门音效、楼层天气/色调、大地图摄像机跟随、切层过渡与 BGM
 */
export class ClientFloorChangeHooks implements IHeroLocationHooks {
    /** 当前事件层的开门音效钩子控制器 */
    private doorSoundHook: IMapLayerHookController | null = null;
    /** 上一次所在楼层 id，用于在真实切层时播放切层音效与过渡动画 */
    private lastFloorId: string | null = null;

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
            void screenEffect.setCurtain(attached?.color ?? '', 0);
            viewportController.resumeFollow();
        }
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

        const isRealSwitch =
            !silent && prevFloorId !== null && prevFloorId !== map.floorId;
        if (isRealSwitch) {
            state.soundPlayer.play('floor.opus');
            if (!state.replaySystem.replaying) {
                const clientPlugin = state.getClientPlugin<IMainClientPlugin>(
                    MAIN_CLIENT_PLUGIN_ID
                );
                if (clientPlugin) {
                    clientPlugin.plugin.screenEffect.playFloorTransition(
                        map.title
                    );
                }
            }
        }

        const attached = getMapAttachedData(map);
        if (attached && attached.bgm) {
            state.bgmPlayer.play(attached.bgm);
        }
    }
}
