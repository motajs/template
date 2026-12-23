import {
    ILayerLocation,
    IPassCheckHandler,
    IPassPredicate
} from '@user/data-base';
import {
    EventTrigger,
    FaceDirection,
    FaceGroup,
    ItemCategory,
    PassBit,
    TileType
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IStateSystem, PathCostFunction } from '@user/data-system';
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

/** 寻路默认视为终端格的切层/传送类图块 id 集合 */
const TERMINAL_FLOOR_TILE_IDS = new Set([
    'upFloor',
    'downFloor',
    'portal',
    'starPortal'
]);

/** 寻路需要绕开的交互事件触发时机 */
const PATH_INTERACT_TRIGGERS: readonly EventTrigger[] = [
    EventTrigger.OnEnter,
    EventTrigger.OnTouch,
    EventTrigger.OnLeave
];

/**
 * 寻路专用通行性谓词：未开启 `ignoreChangeFLoor` 时，将上下楼梯与传送门标记为终端格，
 * 使自动寻路绕开途经楼梯/传送门而仅在主动点击时踏上切换楼层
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
        return tileId !== undefined && TERMINAL_FLOOR_TILE_IDS.has(tileId);
    }
}

/** 寻路途经道具/资源格的默认附加代价，使寻路优先绕开可拾取资源并触发瞬移 */
export const RESOURCE_DETOUR_COST = 10;

/** 寻路途经事件、地图伤害、冰面等交互格的默认附加代价，避免误触并优先走空地瞬移 */
export const EVENT_DETOUR_COST = 50;

/** 启用血瓶绕路时，给加血拾取道具格赋予的强绕路代价 */
export const POTION_DETOUR_COST = 1000;

/**
 * 判断地图某格是否为会增加勇士生命值的拾取类血瓶道具
 */
export function isHpRestoreTile(
    state: ICoreState,
    block: ILayerLocation
): boolean {
    const num = block.tile;
    if (num <= 0) return false;
    if (state.tileStore.getType(num) !== TileType.Item) return false;
    const raw = state.itemStore.getData(num);
    if (!raw || raw.category !== ItemCategory.Pick || !raw.effect?.attrEffect) {
        return false;
    }
    const isolated = state.hero.getIsolatedAttribute();
    const beforeHp = isolated.getBaseAttribute('hp');
    raw.effect.attrEffect(isolated, state.hero.location.map?.ratio ?? 1, raw);
    return isolated.getBaseAttribute('hp') > beforeHp;
}

/**
 * 判断指定格子是否存在会中断瞬移的事件、地图伤害或冰面
 */
function hasInteractiveHazard(
    state: ICoreState,
    block: ILayerLocation
): boolean {
    const map = state.hero.location.map;
    const layer = map?.eventLayer;
    if (!map || !layer) return false;
    const { x, y } = block.locator;
    const events = state.eventSystem;
    for (const trigger of PATH_INTERACT_TRIGGERS) {
        if (events.collectEvent(layer, trigger, x, y).length > 0) {
            return true;
        }
    }
    const mapDamage = state.enemyContext.getMapDamage();
    const reduced = mapDamage?.getReducedDamage({ x, y });
    if (
        reduced &&
        (reduced.damage > 0 ||
            reduced.extra.catch.size > 0 ||
            reduced.extra.repulse.size > 0)
    ) {
        return true;
    }
    for (const other of map.layerList) {
        if (other === layer || !other.visible) continue;
        const bgNum = other.getBlock(x, y);
        if (bgNum <= 0) continue;
        if (state.tileStore.numberToId(bgNum) === 'ski') {
            return true;
        }
    }
    return false;
}

/**
 * 构造默认自动寻路代价函数：
 * 普通空地代价为 1，资源/道具格附加 `RESOURCE_DETOUR_COST`，事件/伤害/冰面等交互格附加 `EVENT_DETOUR_COST`，
 * 启用 `potionDetour` 时对回血血瓶施加更高的强绕路代价，避免误吃资源或误触事件并尽量保留瞬移路径。
 */
export function createPathCostFunction(
    state: ICoreState,
    potionDetour: boolean = false
): PathCostFunction {
    return block => {
        const num = block.tile;
        let cost = 1;
        if (num > 0) {
            if (state.tileStore.getType(num) === TileType.Item) {
                if (potionDetour && isHpRestoreTile(state, block)) {
                    cost = Math.max(cost, POTION_DETOUR_COST);
                } else {
                    cost = Math.max(cost, RESOURCE_DETOUR_COST);
                }
            } else {
                cost = Math.max(cost, EVENT_DETOUR_COST);
            }
        }
        if (hasInteractiveHazard(state, block)) {
            cost = Math.max(cost, EVENT_DETOUR_COST);
        }
        return cost;
    };
}
