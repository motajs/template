import {
    EventTrigger,
    FaceDirection,
    FaceGroup,
    IHeroAttr,
    ItemCategory,
    ReplayCode,
    TileType
} from '@user/data-common';
import { IPassCheckHandler } from '@user/data-base';
import {
    BlockEventType,
    IBlockEventEnv,
    IStateSystem
} from '@user/data-system';
import { DefaultPassPredicateImpl } from './predicate';

/** 用于生成即捡即用道具提示的勇士数值属性顺序与中文名 */
const ATTR_TIP_FIELDS: readonly (readonly [
    SelectKey<IHeroAttr, number>,
    string
])[] = [
    ['hp', '生命'],
    ['hpmax', '生命上限'],
    ['atk', '攻击'],
    ['def', '防御'],
    ['mdef', '护盾'],
    ['mana', '魔力'],
    ['manamax', '魔力上限'],
    ['money', '金币'],
    ['exp', '经验'],
    ['level', '等级']
];

/** 轻按拾取时除当前朝向外的回退搜索顺序（与旧版一致） */
const PICK_SEARCH_DIRS: readonly FaceDirection[] = [
    FaceDirection.Up,
    FaceDirection.Down,
    FaceDirection.Left,
    FaceDirection.Right
];

interface IPickTarget {
    /** 目标图块横坐标 */
    readonly x: number;
    /** 目标图块纵坐标 */
    readonly y: number;
    /** 目标图块数字 */
    readonly num: number;
}

/**
 * 对比执行即捡即用效果前后的勇士基础属性差值，拼接为顶部提示后缀
 * @param before 拾取前的基础属性快照
 * @param after 拾取后的基础属性快照
 */
function formatAttrDiffTip(before: IHeroAttr, after: IHeroAttr): string {
    const parts: string[] = [];
    for (const [key, label] of ATTR_TIP_FIELDS) {
        const diff = after[key] - before[key];
        if (diff > 0) {
            parts.push(`，${label}+${diff}`);
        } else if (diff < 0) {
            parts.push(`，${label}${diff}`);
        }
    }
    return parts.join('');
}

/**
 * 在当前楼层指定坐标执行一次完整的道具拾取流程：
 * 移除图块 -> 加入背包/执行即捡即用效果 -> 显示顶部提示 -> 执行道具使用事件与 OnAfterGetItem 事件
 * @param state 数据端系统状态对象
 * @param x 道具所在横坐标
 * @param y 道具所在纵坐标
 * @param tileNum 显式指定的道具图块数字，省略时从当前楼层事件层读取
 * @param count 拾取数量，默认为 1
 * @param isGentleClick 是否通过轻按拾取触发
 */
export async function pickupItem(
    state: IStateSystem,
    x: number,
    y: number,
    tileNum?: number,
    count: number = 1,
    isGentleClick: boolean = false
): Promise<boolean> {
    const map = state.hero.location.map;
    const layer = map ? map.eventLayer : null;
    let num = tileNum ?? 0;
    if (tileNum === undefined && layer && layer.inMap(x, y)) {
        num = layer.getBlock(x, y);
    }
    if (num <= 0) return false;

    const raw = state.itemStore.getData(num);
    if (!raw) return false;

    if (layer && layer.inMap(x, y)) {
        layer.removeBlock(x, y);
    }

    const needAttrDiff = raw.category === ItemCategory.Pick && count === 1;
    const before = needAttrDiff
        ? state.hero.getAttribute().toStructured()
        : null;

    state.hero.items.addItem(raw.num, count);

    let tipText = `获得 ${raw.name}`;
    if (count > 1) {
        tipText += `x${count}`;
    } else if (needAttrDiff && before) {
        const after = state.hero.getAttribute().toStructured();
        tipText += formatAttrDiffTip(before, after);
    }
    state.emitTip(tipText, raw.num);

    const param = {
        custom: { item: raw.num, count, isGentleClick }
    };

    if (
        raw.category === ItemCategory.Pick &&
        raw.effect?.useEvent &&
        map &&
        layer
    ) {
        const useEventId = raw.effect.useEvent;
        if (state.eventStore.getEvent(useEventId)) {
            const env: IBlockEventEnv = {
                state,
                type: BlockEventType.TileEvent,
                trigger: EventTrigger.None,
                system: state.eventSystem,
                heroLocator: state.hero.location,
                heroFloor: state.hero.location.floorId,
                triggerLocator: { x, y },
                tile: null,
                layer,
                map
            };
            await state.eventSystem.executor.execute<void>(
                [{ id: useEventId, env }],
                param
            );
        }
    }

    if (layer && layer.inMap(x, y)) {
        const invocations = state.eventSystem.collectEvent(
            layer,
            EventTrigger.OnAfterGetItem,
            x,
            y
        );
        if (invocations.length > 0) {
            await state.eventSystem.executor.execute<void>(invocations, param);
        }
    }

    return true;
}

/**
 * 检查勇士在指定方向相邻一格是否存在可通过轻按拾取的道具
 * @param state 数据端系统状态对象
 * @param dir 检查方向
 */
function canPickNextAt(
    state: IStateSystem,
    dir: FaceDirection
): IPickTarget | null {
    const loc = state.hero.location;
    const map = loc.map;
    const layer = map ? map.eventLayer : null;
    if (!map || !layer) return null;

    const dir4 = state.faceManager.get<FaceDirection>(FaceGroup.Dir4);
    if (!dir4) return null;

    const delta = dir4.movement(dir);
    const nx = loc.x + delta.x;
    const ny = loc.y + delta.y;
    if (!layer.inMap(nx, ny)) return null;

    const predicate = new DefaultPassPredicateImpl(state);
    const passHandler: IPassCheckHandler = {
        currLoc: { x: loc.x, y: loc.y },
        nextLoc: { x: nx, y: ny },
        direction: dir,
        map,
        state
    };
    if (!predicate.canPass(passHandler) || predicate.shouldHit(passHandler)) {
        return null;
    }

    const num = layer.getBlock(nx, ny);
    if (num <= 0) return null;
    if (state.tileStore.getType(num) !== TileType.Item) return null;
    if (!state.itemStore.getData(num)) return null;

    // 该格存在自定义进入事件时不走轻按拾取，避免绕过点事件或图块事件
    const enterEvents = state.eventSystem.collectEvent(
        layer,
        EventTrigger.OnEnter,
        nx,
        ny
    );
    if (enterEvents.length > 0) return null;

    return { x: nx, y: ny, num };
}

/**
 * 轻按拾取面前（或四邻格）的可直接拾取道具，优先检查当前朝向，随后按上下左右顺序检查
 * @param state 数据端系统状态对象
 * @param noRoute 是否跳过录像记录，录像回放时传 `true`
 */
export async function pickNextItem(
    state: IStateSystem,
    noRoute: boolean = false
): Promise<boolean> {
    const mover = state.hero.location.mover;
    if (mover.moving) return false;

    const enabled = state.flags.getFieldValueDefaults('enablePick', true);
    if (!enabled) return false;

    const candidates: FaceDirection[] = [mover.faceDirection];
    for (const dir of PICK_SEARCH_DIRS) {
        if (!candidates.includes(dir)) {
            candidates.push(dir);
        }
    }

    for (const dir of candidates) {
        const target = canPickNextAt(state, dir);
        if (!target) continue;
        if (!noRoute) {
            state.replaySystem.array.add(ReplayCode.Pick, []);
        }
        return pickupItem(state, target.x, target.y, target.num, 1, true);
    }

    return false;
}
