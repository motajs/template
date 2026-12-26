import { BuiltInFunction } from '@motajs/anon-tokyo';
import {
    IBlockEventEnv,
    IBlockEventParam,
    IGameEventInvocation
} from '@user/data-system';
import { EventTrigger, IGameEventStore } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import {
    IInsertEventEventParam,
    IInsertEventsEventParam,
    ISleepEventParam,
    IStopAsyncEventParam,
    ITriggerEventParam,
    IWaitAsyncEventParam
} from './types';
import { getPossibleLayer, runEventTask } from './utils';

export class EventInsertEvents implements BuiltInFunction<
    IInsertEventsEventParam,
    IBlockEventEnv
> {
    name: string = 'insertEvents';

    /**
     * 过滤存在的事件 id 并构造临时事件调用
     */
    private collectInvocations(
        ids: readonly string[],
        env: IBlockEventEnv,
        store: IGameEventStore
    ): IGameEventInvocation[] {
        const invocations: IGameEventInvocation[] = [];
        for (const id of ids) {
            if (store.getEvent<IBlockEventParam, IBlockEventEnv, void>(id)) {
                invocations.push({ id, env });
            }
        }
        return invocations;
    }

    async func(param: IInsertEventsEventParam, env: IBlockEventEnv) {
        if (param.ids.length === 0) return;

        const store = env.state.eventStore;
        const invocations = this.collectInvocations(param.ids, env, store);
        if (invocations.length === 0) return;
        await env.system.executor.execute<void>(invocations, {
            custom: param.custom ?? {}
        });
    }
}

export class EventInsertEvent implements BuiltInFunction<
    IInsertEventEventParam,
    IBlockEventEnv
> {
    name: string = 'insertEvent';

    async func(param: IInsertEventEventParam, env: IBlockEventEnv) {
        const statements = Array.isArray(param) ? param : param.statements;
        const custom = Array.isArray(param) ? {} : (param.custom ?? {});
        if (!statements || statements.length === 0) return;

        await env.system.executor.interpreter.exec(statements, { custom }, env);
    }
}

export class EventTriggerPoint implements BuiltInFunction<
    ITriggerEventParam,
    IBlockEventEnv
> {
    name: string = 'trigger';

    async func(param: ITriggerEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        const trigger = param.trigger ?? EventTrigger.OnTouch;
        const invocations = env.system.collectEvent(
            layer,
            trigger,
            param.x,
            param.y
        );
        if (invocations.length === 0) return;
        await env.system.executor.execute<void>(invocations, { custom: {} });
    }
}

export class EventSleep implements BuiltInFunction<
    ISleepEventParam,
    IBlockEventEnv
> {
    name: string = 'sleep';

    func(param: ISleepEventParam, env: IBlockEventEnv) {
        // 验证模式下跳过延时等待
        if ((env.state as Partial<ICoreState>).verifyMode) {
            return;
        }
        const rawDuration = Math.max(0, param.time);
        const sandbox = env.state.replaySystem?.sandbox;
        const speed =
            sandbox && sandbox.playing && sandbox.speed > 0 ? sandbox.speed : 1;
        const duration = rawDuration / speed;
        if (duration <= 0) {
            return;
        }
        let timer: ReturnType<typeof setTimeout> | null = null;
        let finish: (() => void) | null = null;

        const task = new Promise<void>(resolve => {
            finish = () => {
                if (timer !== null) {
                    clearTimeout(timer);
                    timer = null;
                }
                resolve();
            };
            timer = setTimeout(() => {
                timer = null;
                resolve();
            }, duration);
        });

        return runEventTask(env, task, param.async, () => {
            finish?.();
        });
    }
}

export class EventWaitAsync implements BuiltInFunction<
    IWaitAsyncEventParam,
    IBlockEventEnv
> {
    name: string = 'waitAsync';

    async func(param: IWaitAsyncEventParam, env: IBlockEventEnv) {
        const excludeTags: string[] = [];
        if (param?.excludeAnim) excludeTags.push('animate');
        if (!param?.includeSound) excludeTags.push('sound');
        await env.system.asyncManager.waitAll(excludeTags);
    }
}

export class EventStopAsync implements BuiltInFunction<
    IStopAsyncEventParam,
    IBlockEventEnv
> {
    name: string = 'stopAsync';

    async func(_param: IStopAsyncEventParam, env: IBlockEventEnv) {
        await env.system.asyncManager.stopAll();
    }
}
