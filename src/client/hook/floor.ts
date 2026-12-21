import {
    IGameMap,
    IHeroLocationHooks,
    IMapLayer,
    IMapLayerHookController
} from '@user/data-base';
import { IClientCore } from '@user/client-modules';
import { getMapAttachedData } from '@/data/map';

/**
 * 渲染端楼层切换钩子：同步主地图渲染器、门/动态图块渲染器、开门音效以及当前楼层 BGM
 */
export class ClientFloorChangeHooks implements IHeroLocationHooks {
    /** 当前事件层的开门音效钩子控制器 */
    private doorSoundHook: IMapLayerHookController | null = null;
    /** 上一次所在楼层 id，用于在真实切层时播放切层音效 */
    private lastFloorId: string | null = null;

    constructor(readonly state: IClientCore) {}

    /**
     * 绑定初始楼层的事件层开门音效监听并记录当前楼层
     */
    init(): void {
        const initFloor = this.state.hero.location.map;
        this.lastFloorId = initFloor ? initFloor.floorId : null;
        this.bindDoorSound(initFloor ? initFloor.eventLayer : null);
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
            onOpenDoor: async () => {
                this.state.soundPlayer.play('door.opus');
            }
        });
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

        if (!silent && prevFloorId !== null && prevFloorId !== map.floorId) {
            state.soundPlayer.play('floor.opus');
        }

        const attached = getMapAttachedData(map);
        if (attached && attached.bgm) {
            state.bgmPlayer.play(attached.bgm);
        }
    }
}
