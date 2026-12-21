import {
    AnonTokyoInterpreter,
    AnonTokyoExecutable,
    Statement
} from '@motajs/anon-tokyo';
import {
    EventTrigger,
    EventTriggerName,
    GameEventFunction,
    IFunctionGameEvent,
    IGameEvent
} from './types';

const EVENT_TRIGGER_NAME_MAP: Readonly<Record<EventTriggerName, EventTrigger>> =
    {
        None: EventTrigger.None,
        OnTouch: EventTrigger.OnTouch,
        OnEnter: EventTrigger.OnEnter,
        OnLeave: EventTrigger.OnLeave,
        OnBeforeBattle: EventTrigger.OnBeforeBattle,
        OnAfterBattle: EventTrigger.OnAfterBattle,
        OnBeforeOpenDoor: EventTrigger.OnBeforeOpenDoor,
        OnAfterOpenDoor: EventTrigger.OnAfterOpenDoor,
        OnAfterGetItem: EventTrigger.OnAfterGetItem,
        OnBeforeChangeFloor: EventTrigger.OnBeforeChangeFloor,
        OnAfterChangeFloor: EventTrigger.OnAfterChangeFloor
    };

/**
 * 将数字或枚举名称形式的触发器配置规范化为 `EventTrigger`
 * @param input 原始触发器配置，缺省或非法值回退为 `EventTrigger.None`
 */
export function parseEventTrigger(
    input?: EventTrigger | EventTriggerName
): EventTrigger {
    if (typeof input === 'number') {
        if (
            Number.isInteger(input) &&
            input >= EventTrigger.None &&
            input <= EventTrigger.OnAfterChangeFloor
        ) {
            return input as EventTrigger;
        }
        return EventTrigger.None;
    }
    if (typeof input === 'string') {
        return EVENT_TRIGGER_NAME_MAP[input] ?? EventTrigger.None;
    }
    return EventTrigger.None;
}

export class GameEvent<
    P extends Record<string, any>,
    E extends Record<string, any>,
    R = void
> implements IGameEvent<P, E, R> {
    trigger: EventTrigger = EventTrigger.None;
    rawEvent: Statement[];
    compiled: AnonTokyoExecutable | null = null;

    constructor(
        readonly interpreter: AnonTokyoInterpreter,
        raw: Statement[]
    ) {
        this.rawEvent = raw;
    }

    compile(): AnonTokyoExecutable | null {
        this.compiled = this.interpreter.compile(this.rawEvent);
        return this.compiled;
    }

    execute(param: P, env: Record<string, any>): Promise<R> {
        if (this.compiled) {
            return this.compiled.exec(param, env) as Promise<R>;
        } else {
            const compiled = this.compile();
            if (compiled) {
                return compiled.exec(param, env) as Promise<R>;
            } else {
                return this.interpreter.exec(
                    this.rawEvent,
                    param,
                    env
                ) as Promise<R>;
            }
        }
    }

    setRaw(raw: Statement[]): void {
        this.rawEvent = raw;
        this.compiled = null;
    }

    setTrigger(trigger: EventTrigger): void {
        this.trigger = trigger;
    }
}

/**
 * 基于 TS/JS 函数的事件实现：可直接注册到 `IGameEventStore` 并在运行时动态生成，
 * 与基于 `anon-tokyo` AST 的 `GameEvent` 共享统一的调度与触发器语义
 */
export class FunctionGameEvent<
    P extends Record<string, any>,
    E extends Record<string, any>,
    R = void
> implements IFunctionGameEvent<P, E, R> {
    trigger: EventTrigger;
    readonly rawEvent: Statement[] = [];
    readonly compiled: AnonTokyoExecutable | null = null;

    private handler: GameEventFunction<P, E, R>;

    constructor(
        readonly interpreter: AnonTokyoInterpreter,
        handler: GameEventFunction<P, E, R>,
        trigger: EventTrigger = EventTrigger.None
    ) {
        this.handler = handler;
        this.trigger = trigger;
    }

    compile(): AnonTokyoExecutable | null {
        return null;
    }

    execute(param: P, env: E): Promise<R> {
        return Promise.resolve(this.handler(param, env));
    }

    setTrigger(trigger: EventTrigger): void {
        this.trigger = trigger;
    }

    setHandler(handler: GameEventFunction<P, E, R>): void {
        this.handler = handler;
    }
}
