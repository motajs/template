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
import { Statement, StatementType } from '@motajs/anon-tokyo';
import {
    EVENT_DETOUR_COST,
    POTION_DETOUR_COST,
    RESOURCE_DETOUR_COST,
    TERMINAL_FLOOR_TILE_IDS
} from '../config';
import { getMapAttachedData } from '../map';

export { EVENT_DETOUR_COST, POTION_DETOUR_COST, RESOURCE_DETOUR_COST };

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

        // 未开启 allowDeadZone 时，禁止踏入会因地图伤害致死的可通行格：
        // - 撞击门/怪物/NPC 不踏入目标格，不受死区阻挡；
        // - 道具格（如血瓶/护符）在结算地图伤害前先触发拾取，可能回血或获得免疫，不应按拾取前血量拦截
        const willStepInto = !nextRaw || nextRaw.eventPass;
        const isItemTile = nextRaw?.type === TileType.Item;
        const allowDeadZone = Boolean(
            this.state.flags?.getFieldValue<boolean>('allowDeadZone')
        );
        if (
            willStepInto &&
            !isItemTile &&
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

/** 寻路需要绕开的交互事件触发时机 */
const PATH_INTERACT_TRIGGERS: readonly EventTrigger[] = [
    EventTrigger.OnEnter,
    EventTrigger.OnTouch,
    EventTrigger.OnLeave
];

/** 寻路需要绕开的负面/滑行地形图块 id */
const HAZARD_TERRAIN_TILE_IDS = new Set([
    'lava',
    'blueLava',
    'lavaNet',
    'poisonNet',
    'weakNet',
    'curseNet',
    'ski'
]);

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
 * 判断事件列表是否全部为单条纯 `changeFloor` 切层事件
 */
export function areOnlyPureChangeFloorEvents(
    state: ICoreState,
    invocations: readonly { readonly id: string }[]
): boolean {
    return invocations.every(inv => {
        const ev = state.eventStore.getEvent(inv.id);
        if (!ev || !('rawEvent' in ev)) return false;
        const stmts = (ev as { readonly rawEvent?: readonly Statement[] })
            .rawEvent;
        if (!Array.isArray(stmts) || stmts.length !== 1) return false;
        return (
            stmts[0].type === StatementType.Call &&
            stmts[0].functionName === 'changeFloor'
        );
    });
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
    const ignoreChangeFloor = Boolean(
        state.flags.getFieldValue<boolean>('ignoreChangeFLoor')
    );
    const tileRaw = block.static?.raw();
    const events = state.eventSystem;
    for (const trigger of PATH_INTERACT_TRIGGERS) {
        // 仅不可通行图块会触发撞击（OnTouch），空地或可通行格上残留的 OnTouch 不会生效
        if (
            trigger === EventTrigger.OnTouch &&
            (!tileRaw || tileRaw.eventPass)
        ) {
            continue;
        }
        const invocations = events.collectEvent(layer, trigger, x, y);
        if (invocations.length === 0) continue;
        if (
            trigger === EventTrigger.OnEnter &&
            ignoreChangeFloor &&
            areOnlyPureChangeFloorEvents(state, invocations)
        ) {
            continue;
        }
        return true;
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
        const ignoreChangeFloor = Boolean(
            state.flags.getFieldValue<boolean>('ignoreChangeFLoor')
        );
        let cost = 1;
        if (num > 0) {
            if (state.tileStore.getType(num) === TileType.Item) {
                if (potionDetour && isHpRestoreTile(state, block)) {
                    cost = Math.max(cost, POTION_DETOUR_COST);
                } else {
                    cost = Math.max(cost, RESOURCE_DETOUR_COST);
                }
            } else {
                const tileRaw = block.static?.raw();
                const tileId = tileRaw?.id ?? state.tileStore.numberToId(num);
                const isNonIgnorableStair =
                    !ignoreChangeFloor &&
                    tileId !== undefined &&
                    TERMINAL_FLOOR_TILE_IDS.has(tileId);
                const isHazardTerrain =
                    tileId !== undefined && HAZARD_TERRAIN_TILE_IDS.has(tileId);
                if (
                    !tileRaw ||
                    !tileRaw.eventPass ||
                    isNonIgnorableStair ||
                    isHazardTerrain
                ) {
                    cost = Math.max(cost, EVENT_DETOUR_COST);
                }
            }
        }
        if (hasInteractiveHazard(state, block)) {
            cost = Math.max(cost, EVENT_DETOUR_COST);
        }
        return cost;
    };
}
