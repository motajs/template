import { IHeroItemsHooks, IMapLayer } from '@user/data-base';
import {
    EventTrigger,
    FaceDirection,
    FaceGroup,
    TileType
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { DOUBLE_STRIKE_MANA_COST } from '../config';
import { getMapAttachedData } from '../map';
import { withLockedAction } from '../misc/actionLock';
import { openDoorWithEvents } from './door';
import { changeFloorWithEvents, executeEventById } from './floor';

export { DOUBLE_STRIKE_MANA_COST };

/** 判断指定图块数字是否可被破墙镐或地震卷轴破坏（严格读取图块 `canBreak` 属性） */
export function isTileBreakable(state: ICoreState, num: number): boolean {
    if (num <= 0) return false;
    const raw = state.tileStore.getData(num);
    return Boolean(raw?.canBreak);
}

/** 判断指定图块数字是否可被冰冻徽章冻结消除（严格读取图块 `canFreeze` 属性） */
export function isTileFreezable(state: ICoreState, num: number): boolean {
    if (num <= 0) return false;
    const raw = state.tileStore.getData(num);
    return Boolean(raw?.canFreeze);
}

/**
 * 获取勇士面前指定步数处的合法地图坐标；越界或缺少朝向处理器时返回 `null`
 */
function getFrontCoord(
    state: ICoreState,
    steps: number = 1
): readonly [number, number] | null {
    const loc = state.hero.location;
    const map = loc.map;
    if (!map) return null;
    const handler = state.faceManager.get<FaceDirection>(FaceGroup.Dir4);
    if (!handler) return null;
    const delta = handler.movement(loc.mover.faceDirection);
    const tx = loc.x + delta.x * steps;
    const ty = loc.y + delta.y * steps;
    if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
        return null;
    }
    return [tx, ty];
}

/**
 * 收集一组图块 id 对应的图块数字集合
 */
function collectTileNumbers(
    state: ICoreState,
    ids: readonly string[]
): Set<number> {
    const set = new Set<number>();
    for (const id of ids) {
        const num = state.tileStore.num(id);
        if (num !== undefined) set.add(num);
    }
    return set;
}

/**
 * 判断图层中是否存在集合内的任意图块
 */
function hasAnyTileOnLayer(layer: IMapLayer, targets: Set<number>): boolean {
    if (targets.size === 0) return false;
    const data = layer.getMapData();
    for (let i = 0; i < data.length; i++) {
        if (targets.has(data[i])) return true;
    }
    return false;
}

/**
 * 判断指定楼层与坐标是否为允许空降落脚的空地（事件层无阻塞图块且在地图边界内）
 */
function isEmptyLandingSpot(
    state: ICoreState,
    floorId: string,
    x: number,
    y: number
): boolean {
    const map = state.maps.getMap(floorId);
    const layer = map?.eventLayer;
    if (!map || !layer) return false;
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
    return layer.getBlock(x, y) === 0;
}

//#region 门墙与地形道具

/** 判断当前楼层是否存在可由大黄门钥匙开启的黄门 */
export function canUseBigKey(state: ICoreState): boolean {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return false;
    const targets = collectTileNumbers(state, ['yellowDoor']);
    return hasAnyTileOnLayer(layer, targets);
}

/** 使用大黄门钥匙：开启当前楼层全部黄门（带开门动画与 `OnAfterOpenDoor` 触发） */
export function useBigKey(state: ICoreState): Promise<void> {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return Promise.resolve();
    const doorNum = state.tileStore.num('yellowDoor');
    if (doorNum === undefined) return Promise.resolve();
    return trackItemUseTask(
        state,
        withLockedAction(state, async () => {
            const width = layer.width;
            const data = layer.getMapData();
            const tasks: Promise<boolean>[] = [];
            for (let i = 0; i < data.length; i++) {
                if (data[i] !== doorNum) continue;
                const x = i % width;
                const y = Math.floor(i / width);
                tasks.push(
                    openDoorWithEvents(
                        state,
                        state.eventSystem,
                        layer,
                        x,
                        y,
                        false
                    )
                );
            }
            if (tasks.length > 0) {
                state.emitTip(
                    '已使用大黄门钥匙，开启本层全部黄门！',
                    state.tileStore.num('bigKey')
                );
                await Promise.all(tasks);
            }
        })
    );
}

/** 四方向邻格偏移表（用于破墙镐、炸弹、冰冻徽章的单邻格自动回退判定） */
const CARDINAL_OFFSETS: readonly (readonly [number, number])[] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0]
];

/**
 * 解析方向性道具的目标坐标：优先检查勇士正前方 1 格；若正前方不满足条件，
 * 则扫描其余 3 个相邻格，当且仅当唯一相邻格满足条件时回退选中该格（与旧版样板一致）
 */
function resolveDirectionalTarget(
    state: ICoreState,
    predicate: (x: number, y: number) => boolean
): readonly [number, number] | null {
    const loc = state.hero.location;
    const map = loc.map;
    if (!map) return null;

    const front = getFrontCoord(state, 1);
    if (front && predicate(front[0], front[1])) {
        return front;
    }

    let fallback: readonly [number, number] | null = null;
    for (const [dx, dy] of CARDINAL_OFFSETS) {
        const tx = loc.x + dx;
        const ty = loc.y + dy;
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
            continue;
        }
        if (front && tx === front[0] && ty === front[1]) {
            continue;
        }
        if (!predicate(tx, ty)) {
            continue;
        }
        if (fallback !== null) {
            return null;
        }
        fallback = [tx, ty];
    }
    return fallback;
}

/** 判断勇士面前（或唯一相邻格）是否存在可被破墙镐破坏的墙 */
export function canUsePickaxe(state: ICoreState): boolean {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return false;
    return (
        resolveDirectionalTarget(state, (x, y) =>
            isTileBreakable(state, layer.getBlock(x, y))
        ) !== null
    );
}

/** 使用破墙镐：破坏勇士面前（或唯一相邻格）的墙 */
export function usePickaxe(state: ICoreState): void {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return;
    const target = resolveDirectionalTarget(state, (x, y) =>
        isTileBreakable(state, layer.getBlock(x, y))
    );
    if (!target) return;
    layer.removeBlock(target[0], target[1]);
    state.emitTip('已使用破墙镐破坏面前的墙！', state.tileStore.num('pickaxe'));
}

/** 判断勇士面前是否存在可被破冰镐破坏的冰墙 */
export function canUseIcePickaxe(state: ICoreState): boolean {
    const layer = state.hero.location.map?.eventLayer;
    const front = getFrontCoord(state, 1);
    if (!layer || !front) return false;
    const iceNum = state.tileStore.num('ice');
    if (iceNum === undefined) return false;
    return layer.getBlock(front[0], front[1]) === iceNum;
}

/** 使用破冰镐：破坏勇士面前的冰墙（带开门动画与 `OnAfterOpenDoor` 触发） */
export function useIcePickaxe(state: ICoreState): Promise<void> {
    const layer = state.hero.location.map?.eventLayer;
    const front = getFrontCoord(state, 1);
    if (!layer || !front) return Promise.resolve();
    return trackItemUseTask(
        state,
        withLockedAction(state, async () => {
            state.emitTip(
                '已使用破冰镐破坏面前的冰墙！',
                state.tileStore.num('icePickaxe')
            );
            await openDoorWithEvents(
                state,
                state.eventSystem,
                layer,
                front[0],
                front[1],
                false
            );
        })
    );
}

/** 判断指定坐标是否存在可被炸弹轰炸的怪物（过滤特殊属性 27 不可轰炸） */
function isBombableEnemyAt(
    state: ICoreState,
    layer: IMapLayer,
    x: number,
    y: number
): boolean {
    const tile = layer.getBlock(x, y);
    if (state.tileStore.getType(tile) !== TileType.Enemy) return false;
    const view = state.enemyContext.getEnemyByLoc(x, y);
    if (view && view.getComputedEnemy().hasSpecial(27)) {
        return false;
    }
    const prefab = state.enemyManager.getPrefab(tile);
    if (prefab && prefab.hasSpecial(27)) {
        return false;
    }
    return true;
}

/** 判断勇士面前（或唯一相邻格）是否存在可被炸弹轰炸的怪物（过滤特殊属性 27 不可轰炸） */
export function canUseBomb(state: ICoreState): boolean {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return false;
    return (
        resolveDirectionalTarget(state, (x, y) =>
            isBombableEnemyAt(state, layer, x, y)
        ) !== null
    );
}

/** 使用炸弹：炸毁勇士面前（或唯一相邻格）的怪物并触发其战后事件（不获得金币与经验） */
export function useBomb(state: ICoreState): void {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return;
    const target = resolveDirectionalTarget(state, (x, y) =>
        isBombableEnemyAt(state, layer, x, y)
    );
    if (!target) return;
    const [tx, ty] = target;
    const afterEvents = state.eventSystem.collectEvent(
        layer,
        EventTrigger.OnAfterBattle,
        tx,
        ty
    );
    layer.removeBlock(tx, ty);
    state.emitTip('已使用炸弹炸毁面前的怪物！', state.tileStore.num('bomb'));
    if (afterEvents.length > 0) {
        void trackItemUseTask(
            state,
            state.eventSystem.executor.execute<void>(afterEvents, {
                custom: {}
            })
        );
    }
}

/** 判断勇士面前（或唯一相邻格）是否存在可被冰冻徽章消除的熔岩 */
export function canUseFreezeBadge(state: ICoreState): boolean {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return false;
    return (
        resolveDirectionalTarget(state, (x, y) =>
            isTileFreezable(state, layer.getBlock(x, y))
        ) !== null
    );
}

/** 使用冰冻徽章：将勇士面前（或唯一相邻格）的熔岩变为平地 */
export function useFreezeBadge(state: ICoreState): void {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return;
    const target = resolveDirectionalTarget(state, (x, y) =>
        isTileFreezable(state, layer.getBlock(x, y))
    );
    if (!target) return;
    layer.removeBlock(target[0], target[1]);
    state.emitTip(
        '已使用冰冻徽章消除面前的熔岩！',
        state.tileStore.num('freezeBadge')
    );
}

/** 判断当前楼层是否存在可被地震卷轴破坏的墙 */
export function canUseEarthquake(state: ICoreState): boolean {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return false;
    const data = layer.getMapData();
    for (let i = 0; i < data.length; i++) {
        if (isTileBreakable(state, data[i])) return true;
    }
    return false;
}

/** 使用地震卷轴：批量破坏当前楼层全部可破坏墙体（单次 putMapData 避免频繁单格重绘警告） */
export function useEarthquake(state: ICoreState): void {
    const layer = state.hero.location.map?.eventLayer;
    if (!layer) return;
    const data = layer.getMapData();
    let changed = false;
    for (let i = 0; i < data.length; i++) {
        if (!isTileBreakable(state, data[i])) continue;
        data[i] = 0;
        changed = true;
    }
    if (changed) {
        layer.putMapData(data, 0, 0, layer.width);
        state.emitTip(
            '已使用地震卷轴，摧毁本层全部可破坏墙体！',
            state.tileStore.num('earthquake')
        );
    }
}

//#endregion

//#region 位移与楼层道具

/** 判断中心对称飞行器目标位置是否可落脚 */
export function canUseCenterFly(state: ICoreState): boolean {
    const loc = state.hero.location;
    const map = loc.map;
    if (!map) return false;
    const tx = map.width - 1 - loc.x;
    const ty = map.height - 1 - loc.y;
    if (tx === loc.x && ty === loc.y) return false;
    return isEmptyLandingSpot(state, map.floorId, tx, ty);
}

/** 使用中心对称飞行器：传送至当前楼层的中心对称点 */
export function useCenterFly(state: ICoreState): void {
    const loc = state.hero.location;
    const map = loc.map;
    if (!map) return;
    const tx = map.width - 1 - loc.x;
    const ty = map.height - 1 - loc.y;
    loc.setPos(tx, ty);
    state.emitTip('已飞往中心对称点！', state.tileStore.num('centerFly'));
}

/**
 * 解析相对楼层位移（`+1` 上楼器 / `-1` 下楼器）的目标楼层 id
 */
function resolveRelativeFloorId(
    state: ICoreState,
    delta: number
): string | null {
    const curFloorId = state.hero.location.floorId;
    if (!curFloorId) return null;
    const list = state.maps.maps;
    const index = list.indexOf(curFloorId);
    if (index === -1) return null;
    return list[index + delta] ?? null;
}

/** 判断上楼器（`delta = 1`）或下楼器（`delta = -1`）是否可用 */
export function canUseRelativeFloorFly(
    state: ICoreState,
    delta: number
): boolean {
    const loc = state.hero.location;
    const curMap = loc.map;
    if (!curMap) return false;
    const curAttached = getMapAttachedData(curMap);
    if (curAttached && !curAttached.canFlyFrom) return false;

    const targetId = resolveRelativeFloorId(state, delta);
    if (!targetId) return false;
    const targetMap = state.maps.getMap(targetId);
    if (!targetMap) return false;
    const targetAttached = getMapAttachedData(targetMap);
    if (targetAttached && !targetAttached.canFlyTo) return false;

    return isEmptyLandingSpot(state, targetId, loc.x, loc.y);
}

/** 使用上楼器或下楼器：保持当前坐标切到相邻楼层 */
export function useRelativeFloorFly(state: ICoreState, delta: number): void {
    const targetId = resolveRelativeFloorId(state, delta);
    if (!targetId) return;
    const targetMap = state.maps.getMap(targetId);
    if (!targetMap) return;
    const loc = state.hero.location;
    state.emitTip(
        delta > 0 ? '已使用上楼器！' : '已使用下楼器！',
        state.tileStore.num(delta > 0 ? 'upFly' : 'downFly')
    );
    void trackItemUseTask(
        state,
        changeFloorWithEvents(state, state.eventSystem, {
            target: targetMap,
            x: loc.x,
            y: loc.y,
            face: loc.mover.faceDirection
        })
    );
}

/** 判断跳跃靴前方两格位置是否可落脚 */
export function canUseJumpShoes(state: ICoreState): boolean {
    const map = state.hero.location.map;
    const target = getFrontCoord(state, 2);
    if (!map || !target) return false;
    return isEmptyLandingSpot(state, map.floorId, target[0], target[1]);
}

/** 使用跳跃靴：播放跳跃动画并落至前方两格处 */
export function useJumpShoes(state: ICoreState): Promise<void> {
    const target = getFrontCoord(state, 2);
    if (!target) return Promise.resolve();
    return trackItemUseTask(
        state,
        withLockedAction(state, async () => {
            const loc = state.hero.location;
            const mover = loc.mover;
            const prevIgnore = mover.getConfig().ignoreTerrain;
            mover.config({ ignoreTerrain: true });
            mover.jump(target[0], target[1], false);
            const ctrl = mover.start();
            if (ctrl) {
                await ctrl.onEnd;
            }
            mover.config({ ignoreTerrain: prevIgnore });
            if (loc.x !== target[0] || loc.y !== target[1]) {
                loc.setPos(target[0], target[1]);
            }
            state.emitTip(
                '已使用跳跃靴向前跳跃！',
                state.tileStore.num('jumpShoes')
            );
        })
    );
}

//#endregion

//#region 恢复、解异常与技能道具

/** 使用圣水：生命值翻倍 */
export function useSuperPotion(state: ICoreState): void {
    const attr = state.hero.getModifiableAttribute();
    const hp = attr.getFinalAttribute('hp');
    if (hp > 0) {
        attr.add('hp', hp);
        state.emitTip(
            '已使用圣水，生命值翻倍！',
            state.tileStore.num('superPotion')
        );
    }
}

/** 判断是否处于中毒状态 */
export function canUsePoisonWine(state: ICoreState): boolean {
    return state.flags.getFieldValueDefaults<number>('poison', 0) > 0;
}

/** 使用解毒药水：解除中毒状态 */
export function usePoisonWine(state: ICoreState): void {
    state.flags.setFieldValue('poison', 0);
    state.emitTip(
        '已使用解毒药水，解除中毒状态！',
        state.tileStore.num('poisonWine')
    );
}

/** 判断是否处于衰弱状态 */
export function canUseWeakWine(state: ICoreState): boolean {
    const weakVal = state.flags.getFieldValueDefaults<number>('weakValue', 0);
    const weakFlag = state.flags.getFieldValueDefaults<boolean>('weak', false);
    return weakVal > 0 || weakFlag;
}

/** 使用解衰药水：解除衰弱状态 */
export function useWeakWine(state: ICoreState): void {
    state.flags.setFieldValue('weakValue', 0);
    state.flags.setFieldValue('weak', false);
    state.emitTip(
        '已使用解衰药水，解除衰弱状态！',
        state.tileStore.num('weakWine')
    );
}

/** 判断是否处于诅咒状态 */
export function canUseCurseWine(state: ICoreState): boolean {
    return state.flags.getFieldValueDefaults<boolean>('curse', false);
}

/** 使用解咒药水：解除诅咒状态 */
export function useCurseWine(state: ICoreState): void {
    state.flags.setFieldValue('curse', false);
    state.emitTip(
        '已使用解咒药水，解除诅咒状态！',
        state.tileStore.num('curseWine')
    );
}

/** 判断是否存在任意异常状态 */
export function canUseSuperWine(state: ICoreState): boolean {
    return (
        canUsePoisonWine(state) ||
        canUseWeakWine(state) ||
        canUseCurseWine(state)
    );
}

/** 使用万能药水：解除中毒、衰弱与诅咒状态 */
export function useSuperWine(state: ICoreState): void {
    state.flags.setFieldValue('poison', 0);
    state.flags.setFieldValue('weakValue', 0);
    state.flags.setFieldValue('weak', false);
    state.flags.setFieldValue('curse', false);
    state.emitTip(
        '已使用万能药水，解除全部异常状态！',
        state.tileStore.num('superWine')
    );
}

/** 使用钱袋：获得 500 金币 */
export function usePack(state: ICoreState): void {
    state.hero.getModifiableAttribute().add('money', 500);
    state.emitTip('已打开钱袋，获得 500 金币！', state.tileStore.num('pack'));
}

/** 使用生命魔杖：恢复 `100 * count` 点生命值 */
export function useLifeWand(state: ICoreState, count: number = 1): void {
    const times = Math.max(1, Math.floor(count));
    state.hero.getModifiableAttribute().add('hp', 100 * times);
    state.emitTip(
        `使用了 ${times} 个生命魔杖，恢复 ${100 * times} 点生命！`,
        state.tileStore.num('lifeWand')
    );
}

/** 判断主动技能二倍斩能否开启或关闭 */
export function canUseSkillDoubleStrike(state: ICoreState): boolean {
    const active = state.flags.getFieldValueDefaults<number>('skill', 0) === 1;
    if (active) return true;
    const mana = state.hero.attribute.getFinalAttribute('mana');
    return mana >= DOUBLE_STRIKE_MANA_COST;
}

/** 切换主动技能二倍斩的开关状态 */
export function useSkillDoubleStrike(state: ICoreState): void {
    const active = state.flags.getFieldValueDefaults<number>('skill', 0) === 1;
    if (active) {
        state.flags.setFieldValue('skill', 0);
        state.emitTip('已关闭技能：二倍斩');
    } else {
        state.flags.setFieldValue('skill', 1);
        state.emitTip('已开启技能：二倍斩');
    }
    state.enemyContext.getDamageSystem()?.markAllDirty();
}

//#endregion

/** 按核心状态追踪进行中的异步道具使用任务（涵盖异步 `useEffect` 与 `useEvent`） */
const pendingItemUseTasksMap = new WeakMap<ICoreState, Set<Promise<unknown>>>();

/**
 * 登记一次异步道具使用任务，使录像回放与交互入口能够统一等待其动画和事件完成
 */
function trackItemUseTask<T>(state: ICoreState, task: Promise<T>): Promise<T> {
    let tasks = pendingItemUseTasksMap.get(state);
    if (!tasks) {
        tasks = new Set();
        pendingItemUseTasksMap.set(state, tasks);
    }
    tasks.add(task);
    void task.finally(() => {
        const current = pendingItemUseTasksMap.get(state);
        if (!current) return;
        current.delete(task);
        if (current.size === 0) {
            pendingItemUseTasksMap.delete(state);
        }
    });
    return task;
}

/**
 * 等待当前所有通过 `useItem` 触发的异步道具动画与 `useEvent` 执行完毕（供录像回放与交互入口同步等待）
 * @param state 数据端主对象
 */
export async function waitLastItemUseEvent(state: ICoreState): Promise<void> {
    while (true) {
        const tasks = pendingItemUseTasksMap.get(state);
        if (!tasks || tasks.size === 0) return;
        await Promise.all([...tasks]);
    }
}

/**
 * 道具使用事件钩子：使用带有 `effect.useEvent` 的永久或消耗道具时自动执行对应事件
 */
export class HeroItemUseEventHooks implements IHeroItemsHooks {
    constructor(private readonly state: ICoreState) {}

    onUseItem(num: number): void {
        const raw = this.state.itemStore.getData(num);
        const eventId = raw?.effect?.useEvent;
        if (!eventId) return;
        void trackItemUseTask(
            this.state,
            executeEventById(this.state, eventId, { itemNum: num })
        );
    }
}
