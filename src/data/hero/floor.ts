import {
    IGameMap,
    IHeroChangeFloorInfo,
    IMapLayer,
    IStateBase
} from '@user/data-base';
import { EventTrigger, IReplayMetadata, ReplayCode } from '@user/data-common';
import { ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import {
    BlockEventType,
    IBlockEventEnv,
    IGameEventSystem,
    IStateSystem
} from '@user/data-system';
import { runCommonEvent } from '../event/runner';
import { getMapAttachedData } from '../map';
import { getInitialRandomSeed, resetRandom } from '../misc/random';
import { consumeOptionalPassiveReplay } from '../replay/passive';

/** 单次切层过渡时长覆盖表（不进入存档，由渲染端切层钩子消费即清） */
const nextFloorTransitionTimeMap = new WeakMap<IStateBase, number>();
/** 正在执行切层与到达事件（firstArrive / eachArrive）的嵌套深度 */
const floorTransitionDepthMap = new WeakMap<IStateBase, number>();
/** 切层及其到达事件全部结算后的订阅回调集合 */
const floorSettledListenersMap = new WeakMap<IStateBase, Set<() => void>>();
/** 切层执行 `hero.changeFloor` 前的异步回调集合（供单步踩楼梯先结算原楼层地图伤害） */
const beforeFloorListenersMap = new WeakMap<
    IStateBase,
    Set<() => Promise<void> | void>
>();

/**
 * 判断指定状态是否正处于带事件的切层流程中（含 `firstArrive` / `eachArrive` 执行期间）
 */
export function isFloorTransitioning(state: IStateBase): boolean {
    return (floorTransitionDepthMap.get(state) ?? 0) > 0;
}

/**
 * 订阅带事件切层流程（含 `firstArrive` / `eachArrive`）全部完成后的通知，返回取消订阅函数
 */
export function onFloorTransitionSettled(
    state: IStateBase,
    listener: () => void
): () => void {
    let set = floorSettledListenersMap.get(state);
    if (!set) {
        set = new Set();
        floorSettledListenersMap.set(state, set);
    }
    set.add(listener);
    return () => {
        set.delete(listener);
    };
}

/**
 * 订阅带事件切层流程中 `hero.changeFloor` 执行前的钩子，返回取消订阅函数
 */
export function onBeforeFloorTransition(
    state: IStateBase,
    listener: () => Promise<void> | void
): () => void {
    let set = beforeFloorListenersMap.get(state);
    if (!set) {
        set = new Set();
        beforeFloorListenersMap.set(state, set);
    }
    set.add(listener);
    return () => {
        set.delete(listener);
    };
}

/**
 * 为下一次切层设置单次生效的过渡动画时长覆盖（毫秒）
 * @param state 状态对象
 * @param duration 过渡时长（毫秒，0 表示跳过过渡），传 undefined 表示清除
 */
export function setNextFloorTransitionTime(
    state: IStateBase,
    duration: number | undefined
): void {
    if (duration === undefined) {
        nextFloorTransitionTimeMap.delete(state);
    } else {
        nextFloorTransitionTimeMap.set(state, Math.max(0, duration));
    }
}

/**
 * 读取并消费下一次切层的单次过渡动画时长覆盖
 * @param state 状态对象
 */
export function consumeNextFloorTransitionTime(
    state: IStateBase
): number | undefined {
    const val = nextFloorTransitionTimeMap.get(state);
    if (val !== undefined) {
        nextFloorTransitionTimeMap.delete(state);
    }
    return val;
}

/**
 * 按楼梯类型解析目标楼层上的落点坐标（优先取楼层附着坐标，次选事件层对应楼梯图块坐标）
 * @param state 状态对象
 * @param target 目标楼层地图
 * @param stair 目标楼梯标识（`'upFloor'` 或 `'downFloor'`）
 * @param fallbackX 找不到楼梯时的兜底横坐标
 * @param fallbackY 找不到楼梯时的兜底纵坐标
 */
export function resolveFloorStairPos(
    state: IStateBase,
    target: IGameMap,
    stair: 'upFloor' | 'downFloor',
    fallbackX: number,
    fallbackY: number
): { readonly x: number; readonly y: number } {
    const attached = getMapAttachedData(target);
    const customLanding =
        stair === 'upFloor' ? attached?.upFloor : attached?.downFloor;
    const landing =
        customLanding ?? findTileLocation(state, target.eventLayer, stair);
    if (landing) {
        return landing;
    }
    return {
        x: Math.max(0, Math.min(fallbackX, target.width - 1)),
        y: Math.max(0, Math.min(fallbackY, target.height - 1))
    };
}

/** 切层触发源位置（用于收集 OnBeforeChangeFloor / OnAfterChangeFloor） */
export interface IChangeFloorTriggerSource {
    /** 触发切层的来源楼层 id */
    readonly floorId: string;
    /** 触发格横坐标 */
    readonly x: number;
    /** 触发格纵坐标 */
    readonly y: number;
}

/**
 * 在目标图层中查找首个指定图块 id 对应的坐标（用于楼梯落点定位）
 */
function findTileLocation(
    state: IStateBase,
    layer: IMapLayer | null,
    tileId: string
): { readonly x: number; readonly y: number } | null {
    if (!layer) return null;
    const num = state.tileStore.num(tileId);
    if (num === undefined) return null;

    const data = layer.getMapData();
    const width = layer.width;
    for (let i = 0; i < data.length; i++) {
        if (data[i] !== num) continue;
        return {
            x: i % width,
            y: Math.floor(i / width)
        };
    }
    return null;
}

/**
 * 执行带事件触发的楼层切换：`OnBeforeChangeFloor` -> `hero.changeFloor` -> `OnAfterChangeFloor`
 * @param state 数据层状态对象
 * @param eventSystem 游戏事件系统
 * @param info 目标切层信息
 * @param triggerSource 可选的触发源坐标，提供时会收集并执行该位置的切层前后事件
 * @returns 是否成功完成楼层切换
 */
export async function changeFloorWithEvents(
    state: IStateBase,
    eventSystem: IGameEventSystem,
    info: IHeroChangeFloorInfo,
    triggerSource?: IChangeFloorTriggerSource
): Promise<boolean> {
    const sourceMap = triggerSource
        ? state.maps.getMap(triggerSource.floorId)
        : null;
    const sourceLayer = sourceMap?.eventLayer ?? null;

    if (sourceLayer && triggerSource) {
        const beforeEvents = eventSystem.collectEvent(
            sourceLayer,
            EventTrigger.OnBeforeChangeFloor,
            triggerSource.x,
            triggerSource.y
        );
        if (beforeEvents.length > 0) {
            const results = await eventSystem.executor.execute<unknown[]>(
                beforeEvents,
                { custom: {} }
            );
            if (Array.isArray(results) && results.some(v => v === false)) {
                return false;
            }
        }
    }

    const afterEvents =
        sourceLayer && triggerSource
            ? eventSystem.collectEvent(
                  sourceLayer,
                  EventTrigger.OnAfterChangeFloor,
                  triggerSource.x,
                  triggerSource.y
              )
            : [];

    const prevFloorId = state.hero.location.floorId;
    const prevDepth = floorTransitionDepthMap.get(state) ?? 0;
    floorTransitionDepthMap.set(state, prevDepth + 1);

    const beforeListeners = beforeFloorListenersMap.get(state);
    if (beforeListeners) {
        for (const listener of [...beforeListeners]) {
            await listener();
        }
    }

    await state.hero.changeFloor(info);

    // 若开启分区自动激活，则在切层时同步激活目标分区并检查 afterChangeArea 事件
    if (
        typeof state.maps.isMapActive === 'function' &&
        typeof state.maps.autoActivateFloor === 'function'
    ) {
        const wasTargetActive = state.maps.isMapActive(info.target.floorId);
        state.maps.autoActivateFloor(info.target.floorId);
        const areaSwitched =
            !wasTargetActive && state.maps.isMapActive(info.target.floorId);
        if (
            areaSwitched &&
            prevFloorId &&
            prevFloorId !== info.target.floorId &&
            state.eventStore.getEvent('afterChangeArea')
        ) {
            await executeEventById(state as IStateSystem, 'afterChangeArea', {
                fromFloorId: prevFloorId,
                toFloorId: info.target.floorId
            });
        }
    }

    if (afterEvents.length > 0) {
        await eventSystem.executor.execute<void>(afterEvents, { custom: {} });
    }
    await tryRunFirstArrive(state, eventSystem, info.target.floorId);
    await tryRunEachArrive(state, eventSystem, info.target.floorId);

    const nextDepth = Math.max(
        0,
        (floorTransitionDepthMap.get(state) ?? 1) - 1
    );
    floorTransitionDepthMap.set(state, nextDepth);
    if (nextDepth === 0) {
        const listeners = floorSettledListenersMap.get(state);
        if (listeners) {
            for (const listener of [...listeners]) {
                listener();
            }
        }
    }
    return true;
}

/**
 * 若指定楼层定义了 `firstArrive` 事件且尚未触发过，则标记已访问并执行该事件
 * @param state 数据层状态对象
 * @param eventSystem 游戏事件系统
 * @param floorId 目标楼层 id
 * @returns 是否实际执行了首次到达事件
 */
export async function tryRunFirstArrive(
    state: IStateBase,
    eventSystem: IGameEventSystem,
    floorId: string | undefined
): Promise<boolean> {
    if (!floorId) return false;
    const raw = state.mapStore.getMap(floorId);
    const eventId = raw?.firstArrive;
    if (!eventId) return false;

    const flagKey = `firstArrive:${floorId}`;
    if (state.flags.getFieldValueDefaults<boolean>(flagKey, false)) {
        return false;
    }
    state.flags.setFieldValue(flagKey, true);

    if (!state.eventStore.getEvent(eventId)) return false;
    const map = state.maps.getMap(floorId);
    const layer = map?.eventLayer ?? null;
    const env: IBlockEventEnv = {
        state,
        type: BlockEventType.PointEvent,
        trigger: EventTrigger.None,
        system: eventSystem,
        heroLocator: state.hero.location,
        heroFloor: state.hero.location.floorId,
        triggerLocator: {
            x: state.hero.location.x,
            y: state.hero.location.y
        },
        tile: null,
        layer,
        map
    };
    await eventSystem.executor.execute<void>([{ id: eventId, env }], {
        custom: { floorId }
    });
    return true;
}

/**
 * 若指定楼层定义了 `eachArrive` 事件，则每次到达该楼层时执行
 */
export async function tryRunEachArrive(
    state: IStateBase,
    eventSystem: IGameEventSystem,
    floorId: string | undefined
): Promise<boolean> {
    if (!floorId) return false;
    const raw = state.mapStore.getMap(floorId);
    const eventId = raw?.eachArrive;
    if (!eventId) return false;
    if (!state.eventStore.getEvent(eventId)) return false;

    const map = state.maps.getMap(floorId);
    const layer = map?.eventLayer ?? null;
    const env: IBlockEventEnv = {
        state,
        type: BlockEventType.PointEvent,
        trigger: EventTrigger.None,
        system: eventSystem,
        heroLocator: state.hero.location,
        heroFloor: state.hero.location.floorId,
        triggerLocator: {
            x: state.hero.location.x,
            y: state.hero.location.y
        },
        tile: null,
        layer,
        map
    };
    await eventSystem.executor.execute<void>([{ id: eventId, env }], {
        custom: { floorId }
    });
    return true;
}

/**
 * 按事件 id 在当前勇士上下文下执行一条事件（供升级事件、道具 `useEvent`、快捷商店事件复用）
 * @param state 执行层状态对象
 * @param eventId 目标事件 id
 * @param custom 可选的自定义事件参数对象
 * @returns 事件存在并已执行返回 `true`，事件不存在返回 `false`
 */
export async function executeEventById(
    state: IStateSystem,
    eventId: string,
    custom: Record<string, unknown> = {}
): Promise<boolean> {
    if (!state.eventStore.getEvent(eventId)) return false;
    const map = state.hero.location.map;
    const layer = map?.eventLayer ?? null;
    const env: IBlockEventEnv = {
        state,
        type: BlockEventType.PointEvent,
        trigger: EventTrigger.None,
        system: state.eventSystem,
        heroLocator: state.hero.location,
        heroFloor: state.hero.location.floorId,
        triggerLocator: {
            x: state.hero.location.x,
            y: state.hero.location.y
        },
        tile: null,
        layer,
        map
    };
    await state.eventSystem.executor.execute<void>([{ id: eventId, env }], {
        custom
    });
    return true;
}

/**
 * 判断当前踏上 `(x, y)` 的楼梯/传送门时是否应跳过切层（受 `ignoreChangeFLoor` 控制）：
 * - 回放中：当且仅当下一步待执行的被动指令为 `ReplayCode.IgnoreChangeFloor` 时消费并跳过切层
 * - 正常游玩：当勇士正处于自动寻路途经该格（非寻路终点）时记录 `ReplayCode.IgnoreChangeFloor` 并跳过切层
 */
export async function shouldIgnoreChangeFloor(
    state: IStateSystem,
    x: number,
    y: number
): Promise<boolean> {
    if (!state.flags?.getFieldValue<boolean>('ignoreChangeFLoor')) {
        return false;
    }
    if (state.replaySystem.sandbox?.playing) {
        return consumeOptionalPassiveReplay(
            state.replaySystem,
            ReplayCode.IgnoreChangeFloor
        );
    }
    const target = state.pathfinding?.getCurrentTarget();
    if (target && (target.x !== x || target.y !== y)) {
        state.replaySystem.record(ReplayCode.IgnoreChangeFloor);
        return true;
    }
    return false;
}

/**
 * 执行开局流程事件：写入难度标志 -> 执行 `init.startEvent` -> 执行难度附加事件 -> 执行初始楼层 `firstArrive`
 * @param state 核心状态对象
 * @param hardName 可选难度标识（对应 `core.levelChoose` 中的 `name`）
 */
export async function runStartGameEvents(
    state: ICoreState,
    hardName: string = '',
    initMeta?: Readonly<IReplayMetadata>
): Promise<void> {
    const coreConfig = state.loader.getConfig<ICoreStateCoreConfig>('core');
    const effectiveHard = hardName || initMeta?.hard || '';
    if (typeof initMeta?.seed === 'number' && Number.isFinite(initMeta.seed)) {
        resetRandom(state, initMeta.seed);
    }
    if (effectiveHard) {
        state.flags.setFieldValue('hard', effectiveHard);
        const level = coreConfig?.levelChoose.find(
            v => v.name === effectiveHard
        );
        if (level) {
            state.flags.setFieldValue('hardTitle', level.title);
            state.flags.setFieldValue('hardColor', level.color);
        }
    }
    const prevMeta = state.replaySystem.getMeta();
    state.replaySystem.setMeta({
        ...prevMeta,
        ...(initMeta ?? {}),
        ...(coreConfig?.name ? { name: coreConfig.name } : {}),
        ...(coreConfig?.version ? { version: coreConfig.version } : {}),
        ...(effectiveHard ? { hard: effectiveHard } : {}),
        seed: getInitialRandomSeed(state)
    });
    const eventCustom: Record<string, unknown> = initMeta?.extra
        ? { hard: effectiveHard, extra: initMeta.extra }
        : { hard: effectiveHard };
    const startEventId = coreConfig?.init.startEvent ?? '';
    if (startEventId) {
        await runCommonEvent(state, startEventId, eventCustom);
    }
    if (effectiveHard && coreConfig) {
        const level = coreConfig.levelChoose.find(
            v => v.name === effectiveHard
        );
        if (level?.event) {
            await runCommonEvent(state, level.event, eventCustom);
        }
    }
    await tryRunFirstArrive(
        state,
        state.eventSystem,
        state.hero.location.floorId
    );
}

/**
 * 尝试通过楼梯图块（`upFloor` / `downFloor`）按楼层列表顺序切换楼层
 * @param state 执行层状态对象
 * @param x 楼梯横坐标
 * @param y 楼梯纵坐标
 * @param floorId 当前楼层 id
 * @returns 是否触发了楼梯切层
 */
export async function tryUseStair(
    state: IStateSystem,
    x: number,
    y: number,
    floorId: string
): Promise<boolean> {
    const map = state.maps.getMap(floorId);
    const layer = map?.eventLayer;
    if (!layer || !layer.inMap(x, y)) return false;

    const block = layer.getBlock(x, y);
    if (block <= 0) return false;
    const tileId = state.tileStore.numberToId(block) ?? '';
    if (tileId !== 'upFloor' && tileId !== 'downFloor') return false;

    if (await shouldIgnoreChangeFloor(state, x, y)) {
        return false;
    }

    const delta = tileId === 'upFloor' ? 1 : -1;
    const oppositeStair = tileId === 'upFloor' ? 'downFloor' : 'upFloor';

    const list = state.maps.maps;
    const index = list.indexOf(floorId);
    if (index === -1) return false;
    const targetFloorId = list[index + delta];
    if (!targetFloorId) return false;

    const targetMap = state.maps.getMap(targetFloorId);
    if (!targetMap) return false;

    const attached = getMapAttachedData(targetMap);
    const customLanding =
        tileId === 'upFloor' ? attached?.downFloor : attached?.upFloor;
    const landing =
        customLanding ??
        findTileLocation(state, targetMap.eventLayer, oppositeStair);
    const tx = landing ? landing.x : Math.min(x, targetMap.width - 1);
    const ty = landing ? landing.y : Math.min(y, targetMap.height - 1);
    const face = state.hero.location.mover.faceDirection;

    return changeFloorWithEvents(
        state,
        state.eventSystem,
        {
            target: targetMap,
            x: tx,
            y: ty,
            face
        },
        { floorId, x, y }
    );
}
