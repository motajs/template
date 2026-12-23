import { IGameMap, IHeroLocationHooks } from '@user/data-base';
import { ICoreState } from '@user/data-state';
import {
    IPathfindingResult,
    IPathfindingSystem,
    IPathfindingSystemHooks
} from '@user/data-system';

/**
 * 寻路楼层同步钩子：切层、读档与重置时立即中断旧楼层残留寻路，并将寻路器目标图层切到当前楼层事件层
 */
export class PathfindingFloorHooks implements IHeroLocationHooks {
    constructor(readonly state: ICoreState) {}

    onSetFloor(map: IGameMap | null): void {
        this.state.pathfinding.interrupt();
        this.state.pathfinding.finder.useMapLayer(map ? map.eventLayer : null);
    }
}

export class MainPathfindingSystemHooks implements IPathfindingSystemHooks {
    constructor(readonly state: ICoreState) {}

    onBeforeTeleportTo(
        path: IPathfindingResult,
        system: IPathfindingSystem
    ): void {
        // 删除下面这两行注释开始编写你自己的自动寻路瞬移前钩子，注意非勇士的瞬移也会触发
        void path;
        void system;
    }

    onAfterTeleportTo(
        path: IPathfindingResult,
        system: IPathfindingSystem
    ): void {
        // 删除下面这两行注释开始编写你自己的自动寻路瞬移后钩子，注意非勇士的瞬移也会触发
        void path;
        void system;
    }
}
