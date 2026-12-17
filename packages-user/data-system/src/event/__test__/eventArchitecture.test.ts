// 测试事件架构：动态注册与覆写、未注册 fallback、JIT 字面量参数、异步任务管理、执行中止与被动录像消费
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
    AnonTokyoInterpreter,
    BuiltInFunction,
    Statement,
    StatementType
} from '@motajs/anon-tokyo';
import {
    EventTrigger,
    GameEvent,
    GameEventStore,
    ReplayArray,
    ReplayCode,
    ReplayCommandResult,
    ReplayCommandType,
    ReplayCommandWidth,
    ReplaySystem
} from '@user/data-common';
import { IStateBase } from '@user/data-base';
import { GameEventSystem } from '../system';
import { BlockEventType, IBlockEventEnv } from '../types';
import { consumePassiveReplay } from '../../../../../src/data/replay';

beforeAll(() => {
    vi.stubGlobal('main', { replayChecking: true });
    vi.stubGlobal('location', { origin: 'http://localhost' });
});

function createMockState(eventStore: GameEventStore): IStateBase {
    return {
        eventStore,
        hero: {
            location: { x: 0, y: 0, floorId: 'F1' }
        }
    } as never;
}

function createEnv(system: GameEventSystem): IBlockEventEnv {
    return {
        state: system.state,
        type: BlockEventType.CommonEvent,
        trigger: EventTrigger.None,
        system,
        heroLocator: { x: 0, y: 0 },
        heroFloor: 'F1',
        triggerLocator: null,
        tile: null,
        layer: null,
        map: null
    };
}

describe('anon-tokyo dynamic dispatch, fallback, and JIT literals', () => {
    // 验证预编译脚本在动态注册、覆写与注销内建函数后能实时生效，并正确传递字符串与数组字面量
    it('supports runtime registration, override, fallback, and JIT literal params', async () => {
        const calls: string[] = [];
        const interpreter = new AnonTokyoInterpreter({
            builtInFunctions: [],
            globalFunctions: [],
            fallback: (name, params) => {
                calls.push(`fallback:${name}:${JSON.stringify(params)}`);
            }
        });

        const script: Statement[] = [
            {
                type: StatementType.Call,
                functionName: 'say',
                builtIn: true,
                async: true,
                parameters: {
                    text: 'hello world',
                    tags: ['a', 'b'] as never
                }
            },
            {
                type: StatementType.Call,
                functionName: 'say',
                builtIn: true,
                async: true,
                parameters: {
                    text: () => 'dynamic'
                }
            }
        ];

        const compiled = interpreter.compile(script);

        await compiled.exec({}, {});
        expect(calls).toEqual([
            'fallback:say:{"text":"hello world","tags":["a","b"]}',
            'fallback:say:{"text":"dynamic"}'
        ]);

        calls.length = 0;
        const sayImpl: BuiltInFunction = {
            name: 'say',
            func: params => {
                calls.push(`impl:${params.text}`);
            }
        };
        interpreter.registerBuiltInFunction(sayImpl);
        await compiled.exec({}, {});
        expect(calls).toEqual(['impl:hello world', 'impl:dynamic']);

        calls.length = 0;
        interpreter.unregisterBuiltInFunction('say');
        interpreter.setFallback(null);
        await expect(compiled.exec({}, {})).rejects.toBe(
            'missing built-in function "say"'
        );
    });
});

describe('GameEventSystem asyncManager and abortAll', () => {
    // 验证 EventAsyncManager 能追踪后台任务、在 waitAll 等待完成并在 stopAll 触发取消回调
    it('tracks, awaits, and stops background async tasks', async () => {
        const store = new GameEventStore();
        const system = new GameEventSystem(createMockState(store));
        const manager = system.asyncManager;

        let resolveFirst: () => void = () => {};
        const first = new Promise<void>(res => {
            resolveFirst = res;
        });
        manager.track(first);
        expect(manager.size()).toBe(1);

        let waited = false;
        const waitPromise = manager.waitAll().then(() => {
            waited = true;
        });
        await Promise.resolve();
        expect(waited).toBe(false);

        resolveFirst();
        await waitPromise;
        expect(waited).toBe(true);
        expect(manager.size()).toBe(0);

        let canceled = false;
        const second = new Promise<void>(() => {});
        manager.track(second, () => {
            canceled = true;
        });
        expect(manager.size()).toBe(1);
        await manager.stopAll();
        expect(canceled).toBe(true);
        expect(manager.size()).toBe(0);
    });

    // 验证 abortAll 会中止 JIT 块内后续语句、队列中尚未执行的事件以及后台异步任务
    it('aborts in-flight script steps, queued events, and tracked async tasks', async () => {
        const store = new GameEventStore();
        const system = new GameEventSystem(createMockState(store));
        const log: string[] = [];

        let resumeFirstStep: () => void = () => {};
        system.registerBuiltIns([
            {
                name: 'pauseStep',
                func: () =>
                    new Promise<void>(res => {
                        log.push('pauseStep');
                        resumeFirstStep = res;
                    })
            },
            {
                name: 'record',
                func: (params: { tag: string }) => {
                    log.push(params.tag);
                }
            }
        ]);

        let asyncCanceled = false;
        system.asyncManager.track(new Promise<void>(() => {}), () => {
            asyncCanceled = true;
        });

        const interpreter = system.executor.interpreter;
        const firstEvent = new GameEvent(interpreter, [
            {
                type: StatementType.Call,
                functionName: 'pauseStep',
                builtIn: true,
                async: true,
                parameters: {}
            },
            {
                type: StatementType.Call,
                functionName: 'record',
                builtIn: true,
                async: true,
                parameters: { tag: 'after-pause-should-not-run' }
            }
        ]);
        const secondEvent = new GameEvent(interpreter, [
            {
                type: StatementType.Call,
                functionName: 'record',
                builtIn: true,
                async: true,
                parameters: { tag: 'second-event-should-not-run' }
            }
        ]);
        store.addEvent('first', firstEvent);
        store.addEvent('second', secondEvent);

        const env = createEnv(system);
        const execPromise = system.executor.execute(
            [
                { id: 'first', env },
                { id: 'second', env }
            ],
            { custom: {} }
        );

        await Promise.resolve();
        expect(log).toEqual(['pauseStep']);

        await system.abortAll();
        resumeFirstStep();
        await execPromise;

        expect(asyncCanceled).toBe(true);
        expect(log).toEqual(['pauseStep']);
    });
});

describe('consumePassiveReplay helper', () => {
    // 验证非回放返回 replaying=false，回放模式按消费回调完成先校验执行再触发 onStep，并正确处理失败与指令不匹配
    it('runs consumer before advancing passive replay and handles failed or mismatched steps', async () => {
        const replay = new ReplaySystem();

        const idle = await consumePassiveReplay(
            replay,
            ReplayCode.Choice,
            params => ({
                status: ReplayCommandResult.Success,
                value: params[0]
            })
        );
        expect(idle).toEqual({ replaying: false, value: undefined });

        const order: string[] = [];
        let choiceResult: unknown = null;
        let failedResult: unknown = null;
        let mismatchResult: unknown = null;
        replay.registerCommand(ReplayCode.Up, {
            type: ReplayCommandType.Active,
            execute: async () => {
                choiceResult = await consumePassiveReplay(
                    replay,
                    ReplayCode.Choice,
                    params => {
                        order.push(`consume:${String(params[0])}`);
                        return {
                            status: ReplayCommandResult.Success,
                            value: params[0]
                        };
                    }
                );
                failedResult = await consumePassiveReplay(
                    replay,
                    ReplayCode.Input,
                    () => ({
                        status: ReplayCommandResult.Failed,
                        value: 'invalid'
                    })
                );
                mismatchResult = await consumePassiveReplay(
                    replay,
                    ReplayCode.Confirm,
                    params => ({
                        status: ReplayCommandResult.Success,
                        value: params[0]
                    })
                );
                return ReplayCommandResult.Success;
            }
        });
        replay.registerCommand(ReplayCode.Choice, {
            type: ReplayCommandType.Passive,
            execute: async () => ReplayCommandResult.Ignored
        });
        replay.registerCommand(ReplayCode.Input, {
            type: ReplayCommandType.Passive,
            execute: async () => ReplayCommandResult.Ignored
        });

        const route = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 2,
            paramExpandMultiplier: 2,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 100,
            paramMaxLength: 1000
        });
        route.add(ReplayCode.Up, []);
        route.add(ReplayCode.Choice, ['opt-1']);
        route.add(ReplayCode.Input, ['bad']);

        const sandbox = replay.createReplaySandbox({
            route,
            reseter: { reset: () => {} }
        });
        sandbox.addHook({
            onStep: async step => {
                order.push(`onStep:${step.command}`);
            }
        });
        await sandbox.step();

        expect(choiceResult).toEqual({ replaying: true, value: 'opt-1' });
        expect(failedResult).toEqual({ replaying: true, value: undefined });
        expect(mismatchResult).toEqual({ replaying: true, value: undefined });
        expect(order).toEqual([
            'consume:opt-1',
            `onStep:${ReplayCode.Choice}`,
            `onStep:${ReplayCode.Up}`
        ]);
    });
});
