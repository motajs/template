import {
    IGameMap,
    IHeroChangeFloorInfo,
    IHeroLocationHooks,
    IHeroStateHooks,
    IMapLayer
} from '@user/data-base';
import { ReplayCode } from '@user/data-common';
import { IStateSystem } from '@user/data-system';
import { getMapAttachedData } from '../map';
import { changeFloorWithEvents, setNextFloorTransitionTime } from './floor';

/** 楼层传送前置校验结果 */
export interface IFlyCheckResult {
    /** 是否允许传送 */
    readonly ok: boolean;
    /** 不允许传送时的提示原因 */
    readonly reason?: string;
}

/** 楼层传送调用选项 */
export interface IFlyToFloorOptions {
    /** 为 true 时跳过录像记录，默认 false */
    readonly noRoute?: boolean;
    /** 是否校验目标楼层已到访过，默认 true */
    readonly checkVisited?: boolean;
    /** 是否要求持有楼层传送器道具，默认 true */
    readonly requireItem?: boolean;
    /** 是否校验楼梯邻近限制（`flyNearStair`），默认 true */
    readonly checkNearStair?: boolean;
}

/** 构造已访问楼层标志键 */
function visitedFlagKey(floorId: string): string {
    return `visited:${floorId}`;
}

/** 构造平面楼传记录坐标标志键 */
function flyLocationFlagKey(floorId: string): string {
    return `flyLoc:${floorId}`;
}

/**
 * 标记指定楼层为已到访
 * @param state 数据端主对象
 * @param floorId 楼层 id
 */
export function markFloorVisited(state: IStateSystem, floorId: string): void {
    state.flags.setFieldValue(visitedFlagKey(floorId), true);
}

/**
 * 判断指定楼层是否曾到访过
 * @param state 数据端主对象
 * @param floorId 楼层 id
 */
export function isFloorVisited(state: IStateSystem, floorId: string): boolean {
    if (state.hero.location.floorId === floorId) return true;
    return Boolean(state.flags.getFieldValue<boolean>(visitedFlagKey(floorId)));
}

/**
 * 记录指定楼层的离开坐标（供平面楼传 `flyRecordLocation` 使用）
 */
export function recordFlyLocation(
    state: IStateSystem,
    floorId: string,
    x: number,
    y: number
): void {
    state.flags.setFieldValue(flyLocationFlagKey(floorId), [x, y]);
}

/**
 * 读取指定楼层记录的离开坐标
 */
export function getRecordedFlyLocation(
    state: IStateSystem,
    floorId: string
): readonly [number, number] | null {
    const raw = state.flags.getFieldValue<unknown>(flyLocationFlagKey(floorId));
    if (
        Array.isArray(raw) &&
        raw.length >= 2 &&
        typeof raw[0] === 'number' &&
        typeof raw[1] === 'number'
    ) {
        return [raw[0], raw[1]];
    }
    return null;
}

/**
 * 在指定图层上查找首个匹配图块 id 的坐标
 */
function findStairCoord(
    state: IStateSystem,
    layer: IMapLayer | null,
    tileId: string
): readonly [number, number] | null {
    if (!layer) return null;
    const num = state.tileStore.num(tileId);
    if (num === undefined) return null;
    const data = layer.getMapData();
    const width = layer.width;
    for (let i = 0; i < data.length; i++) {
        if (data[i] !== num) continue;
        return [i % width, Math.floor(i / width)];
    }
    return null;
}

/**
 * 检查勇士当前位置或四邻格是否存在上下楼梯（用于 `flyNearStair` 限制）
 */
export function isNearStair(state: IStateSystem): boolean {
    const loc = state.hero.location;
    const map = loc.map;
    if (!map || !map.eventLayer) return false;
    const layer = map.eventLayer;
    const upNum = state.tileStore.num('upFloor');
    const downNum = state.tileStore.num('downFloor');
    const offsets = [
        [0, 0],
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0]
    ];
    for (const [dx, dy] of offsets) {
        const tx = loc.x + dx;
        const ty = loc.y + dy;
        if (tx < 0 || ty < 0 || tx >= layer.width || ty >= layer.height) {
            continue;
        }
        const tile = layer.getBlock(tx, ty);
        if (
            (upNum !== undefined && tile === upNum) ||
            (downNum !== undefined && tile === downNum)
        ) {
            return true;
        }
    }
    return false;
}

/**
 * 校验当前楼层是否允许起飞传送
 * @param state 数据端主对象
 * @param requireItem 是否要求持有 `fly` 道具（默认 true）
 */
export function checkCanFlyFrom(
    state: IStateSystem,
    requireItem: boolean = true,
    checkNearStair: boolean = true
): IFlyCheckResult {
    if (requireItem && state.hero.items.itemCount('fly') <= 0) {
        return { ok: false, reason: '你没有楼层传送器！' };
    }
    const map = state.hero.location.map;
    if (!map) {
        return { ok: false, reason: '当前无法传送！' };
    }
    const attached = getMapAttachedData(map);
    if (attached && !attached.canFlyFrom) {
        return { ok: false, reason: '当前楼层禁止使用楼层传送器！' };
    }
    const nearStair =
        checkNearStair &&
        state.flags.getFieldValueDefaults('flyNearStair', false);
    if (nearStair && !isNearStair(state)) {
        return { ok: false, reason: '只能在楼梯旁使用楼层传送器！' };
    }
    return { ok: true };
}

/**
 * 校验是否允许飞往目标楼层
 * @param state 数据端主对象
 * @param targetFloorId 目标楼层 id
 * @param checkVisited 是否要求目标楼层已到访过（默认 true）
 */
export function checkCanFlyTo(
    state: IStateSystem,
    targetFloorId: string,
    checkVisited: boolean = true
): IFlyCheckResult {
    const targetMap = state.maps.getMap(targetFloorId);
    if (!targetMap) {
        return { ok: false, reason: `目标楼层不存在：${targetFloorId}` };
    }
    if (
        typeof state.maps.isMapActive === 'function' &&
        !state.maps.isMapActive(targetFloorId)
    ) {
        return { ok: false, reason: `无法飞往未激活楼层${targetMap.title}` };
    }
    const attached = getMapAttachedData(targetMap);
    if (attached && !attached.canFlyTo) {
        return { ok: false, reason: `无法飞往${targetMap.title}` };
    }
    if (checkVisited && !isFloorVisited(state, targetFloorId)) {
        return { ok: false, reason: `尚未到达过${targetMap.title}` };
    }
    return { ok: true };
}

/**
 * 计算飞往目标楼层后的落点坐标：
 * 1. 若开启平面楼传记录（`flyRecordLocation`）：飞往当前层保持原位，飞往其他层优先落回历史离开坐标；
 * 2. 若目标楼层定义了 `flyPoint`，则落至 `flyPoint`；
 * 3. 非平面楼传飞往当前层时，地下层落 `upFloor`、地上层落 `downFloor`（回退另一楼梯或当前坐标）；
 * 4. 跨层按楼层索引方向选择对应楼梯（向上飞落 `downFloor`，向下飞落 `upFloor`，地下层反向）。
 */
export function resolveFlyTargetPosition(
    state: IStateSystem,
    targetFloorId: string
): readonly [number, number] {
    const loc = state.hero.location;
    const recordLoc = state.flags.getFieldValueDefaults(
        'flyRecordLocation',
        false
    );
    const sameFloor = loc.floorId === targetFloorId;

    if (recordLoc) {
        if (sameFloor) {
            return [loc.x, loc.y];
        }
        const saved = getRecordedFlyLocation(state, targetFloorId);
        if (saved) return saved;
    }

    const targetMap = state.maps.getMap(targetFloorId);
    if (!targetMap) return [0, 0];

    const attached = getMapAttachedData(targetMap);
    if (attached?.flyPoint) {
        return [attached.flyPoint.x, attached.flyPoint.y];
    }

    const downCoord = attached?.downFloor
        ? ([attached.downFloor.x, attached.downFloor.y] as const)
        : findStairCoord(state, targetMap.eventLayer, 'downFloor');
    const upCoord = attached?.upFloor
        ? ([attached.upFloor.x, attached.upFloor.y] as const)
        : findStairCoord(state, targetMap.eventLayer, 'upFloor');

    if (sameFloor) {
        // 非平面楼传飞回当前层：地下层回上楼梯，地上层回下楼梯
        if (attached?.underGround) {
            return upCoord ?? downCoord ?? [loc.x, loc.y];
        }
        return downCoord ?? upCoord ?? [loc.x, loc.y];
    }

    const list = state.maps.maps;
    const curIndex = loc.floorId ? list.indexOf(loc.floorId) : -1;
    const dstIndex = list.indexOf(targetFloorId);
    const rawGoingUp = dstIndex > curIndex;
    // 地下层（underGround）与地上层楼梯方向相反：下到地下层优先落到回地面的上楼梯
    const goingUp = attached?.underGround ? !rawGoingUp : rawGoingUp;

    if (goingUp) {
        if (downCoord) return downCoord;
        if (upCoord) return upCoord;
    } else {
        if (upCoord) return upCoord;
        if (downCoord) return downCoord;
    }

    return [0, 0];
}

/**
 * 获取当前楼层传送可选的目标楼层列表 `[floorId, title][]`（按楼层列表顺序）
 */
export function getFlyableFloors(state: IStateSystem): [string, string][] {
    const result: [string, string][] = [];
    for (const floorId of state.maps.maps) {
        if (
            typeof state.maps.isMapActive === 'function' &&
            !state.maps.isMapActive(floorId)
        ) {
            continue;
        }
        const map = state.maps.getMap(floorId);
        if (!map) continue;
        const attached = getMapAttachedData(map);
        if (attached && !attached.canFlyTo) continue;
        if (!isFloorVisited(state, floorId)) continue;
        result.push([floorId, map.title]);
    }
    return result;
}

/**
 * 获取当前浏览地图可查看的楼层列表 `[floorId, title][]`（过滤 `cannotViewMap`）
 */
export function getViewableFloors(state: IStateSystem): [string, string][] {
    const result: [string, string][] = [];
    for (const [floorId, map] of state.maps.iterateActiveMaps()) {
        const attached = getMapAttachedData(map);
        if (attached && attached.cannotViewMap) continue;
        result.push([floorId, map.title]);
    }
    return result;
}

/**
 * 执行楼层传送，并按需记录 `ReplayCode.Fly`
 * @param state 数据端主对象
 * @param targetFloorId 目标楼层 id
 * @param options 附加选项
 */
export async function flyToFloor(
    state: IStateSystem,
    targetFloorId: string,
    options?: IFlyToFloorOptions
): Promise<IFlyCheckResult> {
    const fromCheck = checkCanFlyFrom(
        state,
        options?.requireItem ?? true,
        options?.checkNearStair ?? true
    );
    if (!fromCheck.ok) return fromCheck;

    const toCheck = checkCanFlyTo(
        state,
        targetFloorId,
        options?.checkVisited ?? true
    );
    if (!toCheck.ok) return toCheck;

    const targetMap = state.maps.getMap(targetFloorId);
    if (!targetMap) {
        return { ok: false, reason: `目标楼层不存在：${targetFloorId}` };
    }
    if (
        typeof state.maps.isMapActive === 'function' &&
        !state.maps.isMapActive(targetFloorId)
    ) {
        return { ok: false, reason: `无法飞往未激活楼层${targetMap.title}` };
    }

    const [x, y] = resolveFlyTargetPosition(state, targetFloorId);
    const curFloor = state.hero.location.floorId;
    if (curFloor) {
        recordFlyLocation(
            state,
            curFloor,
            state.hero.location.x,
            state.hero.location.y
        );
    }

    if (!options?.noRoute) {
        state.replaySystem.record(ReplayCode.Fly, targetFloorId);
    }

    // 楼层传送按旧版惯例直接切换楼层，不播放切层黑屏渐变
    setNextFloorTransitionTime(state, 0);
    await changeFloorWithEvents(state, state.eventSystem, {
        target: targetMap,
        x,
        y,
        face: state.hero.location.mover.faceDirection
    });
    return { ok: true };
}

/**
 * 楼层访问与离开位置记录钩子：
 * - 切入任何楼层时自动标记为已到访
 * - 离开上一楼层时记录最后坐标，供平面楼传 `flyRecordLocation` 使用
 */
export class FlyFloorRecordHooks
    implements IHeroStateHooks, IHeroLocationHooks
{
    private lastFloorId: string | null = null;
    private lastX: number = 0;
    private lastY: number = 0;
    /** 标记本次切层已由 `onBeforeChangeFloor` 记录离开坐标，避免随后 `setPos -> setFloor` 用目标层坐标覆盖源层记录 */
    private recordedByChangeFloor: boolean = false;

    constructor(private readonly state: IStateSystem) {}

    async onBeforeChangeFloor(info: IHeroChangeFloorInfo): Promise<void> {
        const loc = this.state.hero.location;
        const curFloor = loc.floorId;
        if (curFloor && curFloor !== info.target.floorId) {
            recordFlyLocation(this.state, curFloor, loc.x, loc.y);
            this.recordedByChangeFloor = true;
        }
    }

    onSetFloor(map: IGameMap | null, silent: boolean = false): void {
        const alreadyRecorded = this.recordedByChangeFloor;
        this.recordedByChangeFloor = false;
        // 静默切层（读档、重置、回退快照恢复）与已由 onBeforeChangeFloor 记录的切层不再写离开坐标
        if (
            !silent &&
            !alreadyRecorded &&
            this.lastFloorId &&
            this.lastFloorId !== map?.floorId
        ) {
            recordFlyLocation(
                this.state,
                this.lastFloorId,
                this.lastX,
                this.lastY
            );
        }
        if (map) {
            this.lastFloorId = map.floorId;
            this.lastX = this.state.hero.location.x;
            this.lastY = this.state.hero.location.y;
            if (!silent) {
                markFloorVisited(this.state, map.floorId);
            }
        } else {
            this.lastFloorId = null;
        }
    }

    onSetPos(x: number, y: number): void {
        this.lastX = x;
        this.lastY = y;
    }
}
