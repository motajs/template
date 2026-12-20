import { IGameMap, IHeroLocationHooks } from '@user/data-base';
import { IClientCore } from '@user/client-modules';
import { getMapAttachedData } from '@/data/map';

/**
 * 渲染端楼层切换钩子：同步主地图渲染器、门渲染器以及当前楼层 BGM
 */
export class ClientFloorChangeHooks implements IHeroLocationHooks {
    constructor(readonly state: IClientCore) {}

    onSetFloor(map: IGameMap | null): void {
        const state = this.state;
        state.animationManager.clearOnFloorChange();
        state.weather.onFloorChange();
        state.mainMapRenderer.setGameMap(map);
        state.doorRenderer.bindLayer(map ? map.eventLayer : null);
        if (!map) return;

        const attached = getMapAttachedData(map);
        if (attached && attached.bgm) {
            state.bgmPlayer.play(attached.bgm);
        }
    }
}
