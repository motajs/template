import { BuiltInFunction } from '@motajs/anon-tokyo';
import { ICoreState } from '@user/data-state';
import {
    EventCloseDoor,
    EventJumpBlock,
    EventMoveBlock,
    EventOpenDoor,
    EventRemoveBlock,
    EventSetBgFgBlock,
    EventSetBlock,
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
    EventSetEnemy,
    EventSetGlobalFlag,
    EventSetGlobalValue
} from './gameplay';
import {
    EventInsertEvent,
    EventInsertEvents,
    EventSleep,
    EventStopAsync,
    EventTriggerPoint,
    EventWaitAsync
} from './event';

/**
 * 创建全部无高层依赖的数据端内建事件注册项
 */
export function createEventRegistrations(): BuiltInFunction[] {
    return [
        // 地图与门控制
        new EventSetBlock(),
        new EventSetBgFgBlock(),
        new EventMoveBlock(),
        new EventJumpBlock(),
        new EventRemoveBlock(),
        new EventTurnBlock(),
        new EventOpenDoor(),
        new EventCloseDoor(),

        // 玩家控制
        new EventMoveHero(),
        new EventStepHero(),
        new EventJumpHero(),
        new EventChangePos(),
        new EventChangeFloor(),
        new EventUseItem(),
        new EventLoadEquip(),
        new EventUnloadEquip(),

        // 怪物与全局状态
        new EventSetEnemy(),
        new EventSetGlobalValue(),
        new EventSetGlobalFlag(),

        // 事件与异步控制
        new EventInsertEvents(),
        new EventInsertEvent(),
        new EventTriggerPoint(),
        new EventSleep(),
        new EventWaitAsync(),
        new EventStopAsync()
    ];
}

/**
 * 向数据端主对象动态注册需要 ICoreState 依赖的事件内建函数
 * @param state 数据端主对象
 */
export function registerCoreDataEvents(state: ICoreState): void {
    state.eventSystem.registerBuiltIns([
        new EventBattle(state),
        new EventDisableShop(state)
    ]);
}
