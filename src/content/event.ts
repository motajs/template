import {
    EventTrigger,
    EventTriggerName,
    GameEventFunction
} from '@user/data-common';
import { IBlockEventEnv, IBlockEventParam } from '@user/data-system';
import { sampleMapEvents } from './sampleEvents';

/** 函数型自定义事件的静态注册项 */
export interface IFunctionEventDefinition<R = unknown> {
    /** 触发器类型，支持枚举值或名称，缺省为 EventTrigger.None */
    readonly trigger?: EventTrigger | EventTriggerName;
    /** 事件执行函数 */
    readonly handler: GameEventFunction<IBlockEventParam, IBlockEventEnv, R>;
}

/**
 * 静态注册的函数型自定义事件表（键为事件 id，会在初始化时自动注册到 `state.eventStore`）。
 * 如需在运行时动态生成事件，也可以直接向 `state.eventStore.addEvent` 注册 `FunctionGameEvent`。
 */
export const customEvents: Record<string, IFunctionEventDefinition> = {
    ...sampleMapEvents
};
