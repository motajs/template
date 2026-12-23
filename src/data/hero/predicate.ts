import { IPassCheckHandler, IPassPredicate } from '@user/data-base';
import { FaceDirection, FaceGroup, PassBit } from '@user/data-common';
import { IStateSystem } from '@user/data-system';
import { getMapAttachedData } from '../map';

export interface DefaultPassPredicate extends IPassPredicate {}

export class DefaultPassPredicateImpl implements DefaultPassPredicate {
    constructor(readonly state: IStateSystem) {}

    private directionToPassBit(dir: FaceDirection): number {
        switch (dir) {
            case FaceDirection.Up:
                return PassBit.Up;
            case FaceDirection.Right:
                return PassBit.Right;
            case FaceDirection.Down:
                return PassBit.Down;
            case FaceDirection.Left:
                return PassBit.Left;
            default:
                return 0;
        }
    }

    canPass(handler: IPassCheckHandler): boolean {
        const { currLoc, nextLoc, direction, map } = handler;
        const face = this.state.faceManager.get(FaceGroup.Dir4);
        if (!face) return false;

        const degraded = face.degrade(direction);
        if (degraded === FaceDirection.Unknown) return false;

        if (!map) return false;
        const event = map.eventLayer;
        if (!event) return false;

        // 调试穿墙模式（F8）下忽略地形与致死地图伤害阻挡
        if (this.state.flags?.getFieldValue<boolean>('debugPass')) {
            return true;
        }

        const { x, y } = currLoc;
        const { x: nx, y: ny } = nextLoc;
        // 楼层坐标级通行覆盖（cannotMove / cannotMoveIn）
        const attached = getMapAttachedData(map);
        if (attached) {
            const leaveBlocked = attached.cannotMove?.[`${x},${y}`];
            if (leaveBlocked && leaveBlocked.includes(degraded)) {
                return false;
            }
            const enterBlocked = attached.cannotMoveIn?.[`${nx},${ny}`];
            if (enterBlocked && enterBlocked.includes(degraded)) {
                return false;
            }
        }
        const leaveMask = this.directionToPassBit(direction);
        const enterMask = this.directionToPassBit(face.opposite(direction));
        let canLeave = true;
        let canEnter = true;

        const curr = event.getLocationData(x, y);
        const next = event.getLocationData(nx, ny);
        const currRaw = curr?.static?.raw();
        const nextRaw = next?.static?.raw();
        if (currRaw) canLeave = !!(leaveMask & currRaw.pass.outPass);
        if (nextRaw) canEnter = !!(enterMask & nextRaw.pass.inPass);
        if (!canLeave || !canEnter) return false;

        for (const layer of map.layerList) {
            if (layer === event || !layer.visible) continue;
            const curr = layer.getLocationData(x, y);
            const next = layer.getLocationData(nx, ny);
            let canLeave = true;
            let canEnter = true;
            const currRaw = curr?.static?.raw();
            const nextRaw = next?.static?.raw();
            if (currRaw && !currRaw.pass.onlyEvents) {
                canLeave = !!(leaveMask & currRaw.pass.outPass);
            }
            if (nextRaw && !nextRaw.pass.onlyEvents) {
                canEnter = !!(enterMask & nextRaw.pass.inPass);
            }
            if (!canLeave || !canEnter) return false;
        }

        // 未开启 allowDeadZone 时，禁止踏入会因地图伤害致死的格子
        const allowDeadZone = Boolean(
            this.state.flags?.getFieldValue<boolean>('allowDeadZone')
        );
        if (
            !allowDeadZone &&
            map.floorId === this.state.hero?.location.floorId
        ) {
            const mapDamage = this.state.enemyContext?.getMapDamage();
            const reduced = mapDamage?.getReducedDamage(nextLoc);
            const heroHp = this.state.hero.attribute.getFinalAttribute('hp');
            if (reduced && reduced.damage > 0 && reduced.damage >= heroHp) {
                return false;
            }
        }

        return true;
    }

    shouldHit(handler: IPassCheckHandler): boolean {
        const { nextLoc, map } = handler;
        if (!map) return false;
        const event = map.eventLayer;
        if (!event) return false;
        // 调试穿墙模式下不触发撞击，直接穿行
        if (this.state.flags?.getFieldValue<boolean>('debugPass')) {
            return false;
        }
        const next = event.getLocationData(nextLoc.x, nextLoc.y);
        const nextRaw = next?.static?.raw();
        return !!nextRaw && !nextRaw.eventPass;
    }
}

/**
 * 寻路专用通行性谓词：未开启 `ignoreChangeFLoor` 时，将上下楼梯标记为终端格，
 * 使自动寻路绕开途经楼梯而仅在主动点击楼梯时踏上切换楼层
 */
export class PathPassPredicateImpl extends DefaultPassPredicateImpl {
    override shouldHit(handler: IPassCheckHandler): boolean {
        if (super.shouldHit(handler)) return true;
        const ignore = Boolean(
            this.state.flags?.getFieldValue<boolean>('ignoreChangeFLoor')
        );
        if (ignore) return false;
        const event = handler.map?.eventLayer;
        if (!event) return false;
        const num = event.getBlock(handler.nextLoc.x, handler.nextLoc.y);
        if (num <= 0) return false;
        const tileId = this.state.tileStore.numberToId(num);
        return tileId === 'upFloor' || tileId === 'downFloor';
    }
}
