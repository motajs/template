import { BuiltInFunction } from '@motajs/anon-tokyo';
import { ICoreState } from '@user/data-state';
import {
    EventAnimateSetBlock,
    EventCloseDoor,
    EventHideBgFgMap,
    EventHideBlock,
    EventHideFloorImg,
    EventJumpBlock,
    EventMoveBlock,
    EventOpenDoor,
    EventRemoveBlock,
    EventReplaceBlock,
    EventSetAreaActive,
    EventSetBgFgBlock,
    EventSetBlock,
    EventSetBlockOpacity,
    EventSetFloorActive,
    EventShowBgFgMap,
    EventShowBlock,
    EventShowFloorImg,
    EventTurnBlock
} from './map';
import {
    EventChangeFloor,
    EventChangePos,
    EventJumpHero,
    EventLoadEquip,
    EventMoveHero,
    EventStepHero,
    EventUnloadEquip,
    EventUseItem
} from './hero';
import {
    EventBattle,
    EventDisableShop,
    EventForbidSave,
    EventHideStatusBar,
    EventRand,
    EventSetEnemy,
    EventSetFloor,
    EventSetGlobalFlag,
    EventSetGlobalValue,
    EventSetValue,
    EventShowStatusBar
} from './gameplay';
import {
    EventInsertEvent,
    EventInsertEvents,
    EventSleep,
    EventStopAsync,
    EventTriggerPoint,
    EventWaitAsync
} from './event';
import {
    HEADLESS_NOOP_EVENT_NAMES,
    HeadlessEventChoices,
    HeadlessEventConfirm,
    HeadlessEventInput,
    HeadlessEventInput2,
    HeadlessEventLose,
    HeadlessEventOpenShop,
    HeadlessEventTip,
    HeadlessEventWait,
    HeadlessEventWin,
    HeadlessNoopEvent
} from './headlessUi';
import { createSwordlandBuiltIns } from '@/content/swordlandRuntime';

/**
 * 创建全部无高层依赖的数据端内建事件注册项
 */
export function createEventRegistrations(): BuiltInFunction[] {
    return [
        // 地图与门控制
        new EventSetBlock(),
        new EventAnimateSetBlock(),
        new EventSetBgFgBlock(),
        new EventMoveBlock(),
        new EventJumpBlock(),
        new EventRemoveBlock(),
        new EventReplaceBlock(),
        new EventTurnBlock(),
        new EventOpenDoor(),
        new EventCloseDoor(),
        new EventSetBlockOpacity(),
        new EventShowBlock(),
        new EventHideBlock(),
        new EventShowBgFgMap(),
        new EventHideBgFgMap(),
        new EventShowFloorImg(),
        new EventHideFloorImg(),
        new EventSetFloorActive(),
        new EventSetAreaActive(),

        // 玩家控制
        new EventMoveHero(),
        new EventStepHero(),
        new EventJumpHero(),
        new EventChangePos(),
        new EventChangeFloor(),
        new EventUseItem(),
        new EventLoadEquip(),
        new EventUnloadEquip(),

        // 怪物、楼层与全局状态
        new EventSetEnemy(),
        new EventSetFloor(),
        new EventSetValue(),
        new EventSetGlobalValue(),
        new EventSetGlobalFlag(),
        new EventShowStatusBar(),
        new EventHideStatusBar(),
        new EventForbidSave(),
        new EventRand(),

        // 事件与异步控制
        new EventInsertEvents(),
        new EventInsertEvent(),
        new EventTriggerPoint(),
        new EventSleep(),
        new EventWaitAsync(),
        new EventStopAsync(),
        ...createSwordlandBuiltIns()
    ];
}

/**
 * 向数据端主对象动态注册需要 ICoreState 依赖的事件内建函数
 * @param state 数据端主对象
 */
export function registerCoreDataEvents(state: ICoreState): void {
    state.eventSystem.registerBuiltIns([
        new EventBattle(state),
        new EventDisableShop(state),
        new HeadlessEventTip(state),
        new HeadlessEventChoices(state),
        new HeadlessEventConfirm(state),
        new HeadlessEventInput(state),
        new HeadlessEventInput2(state),
        new HeadlessEventWait(state),
        new HeadlessEventWin(state),
        new HeadlessEventLose(state),
        new HeadlessEventOpenShop(state),
        ...HEADLESS_NOOP_EVENT_NAMES.map(name => new HeadlessNoopEvent(name))
    ]);
}
