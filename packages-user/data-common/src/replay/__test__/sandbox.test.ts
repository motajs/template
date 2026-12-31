// 测试 ReplaySandbox 播放器的步进、收尾与播放控制
import { logger } from '@motajs/common';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { ReplaySystem } from '../system';
import {
    IReplayCommand,
    IReplaySandbox,
    IReplayStepHandler,
    ReplayCommandResult,
    ReplayCommandType
} from '../types';
import { dataCommonLogger } from '../../logger';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: true });
    vi.stubGlobal('location', { origin: 'http://localhost' });
});

afterEach(() => {
    vi.restoreAllMocks();
});

afterAll(() => {
    vi.unstubAllGlobals();
});

// 构造一个可注入执行与收尾行为的主动录像命令
function createCommand(
    execute: (step: IReplayStepHandler) => Promise<ReplayCommandResult>,
    finalize?: () => Promise<ReplayCommandResult>
): IReplayCommand {
    return finalize
        ? { type: ReplayCommandType.Active, execute, finalize }
        : { type: ReplayCommandType.Active, execute };
}

// 用录像系统构造一个可单步驱动的录像沙箱
function createSandbox(system: ReplaySystem): IReplaySandbox {
    return system.createReplaySandbox({
        route: system.array,
        reseter: { reset: () => {} }
    });
}

// 有界等待播放结束，避免不终止的播放循环挂起测试
async function waitForEnded(sandbox: IReplaySandbox): Promise<void> {
    for (let index = 0; index < 1000 && !sandbox.ended; index++) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
}

// 生成一个可外部兑现的异步结果
function createDeferred() {
    return Promise.withResolvers<ReplayCommandResult>();
}

describe('ReplaySandbox stepping', () => {
    // 验证 step 执行下一步、触发 onStep 钩子并返回 true
    it('steps one command and dispatches the step hook', async () => {
        const executed: number[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async step => {
                executed.push(step.index);
                return ReplayCommandResult.Success;
            })
        );
        system.record(1, 5);
        const sandbox = createSandbox(system);
        const stepped: IReplayStepHandler[] = [];
        sandbox.addHook({
            onStep: async step => {
                stepped.push(step);
            }
        });

        await expect(sandbox.step()).resolves.toBe(true);

        expect(executed).toEqual([1]);
        expect(stepped).toHaveLength(1);
        expect(stepped[0].command).toBe(1);
        expect(sandbox.getReplayed()).toBe(1);
    });

    // 验证执行失败的命令触发错误码 72 并停止后续步骤
    it('errors code 72 and stops when a command returns false', async () => {
        const error = vi
            .spyOn(dataCommonLogger, 'error')
            .mockImplementation(() => {});
        const executed: number[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async () => {
                executed.push(1);
                return ReplayCommandResult.Failed;
            })
        );
        system.registerCommand(
            2,
            createCommand(async () => {
                executed.push(2);
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        system.record(2);
        const sandbox = createSandbox(system);

        await expect(sandbox.step()).resolves.toBe(false);

        expect(executed).toEqual([1]);
        expect(error).toHaveBeenCalledWith(4, 'execute');
        expect(sandbox.getReplayed()).toBe(0);
    });

    // 验证未知指令触发告警码 157 并返回 false
    it('warns code 157 for an unknown command', async () => {
        const warn = vi
            .spyOn(dataCommonLogger, 'warn')
            .mockImplementation(() => {});
        const system = new ReplaySystem();
        system.record(9);
        const sandbox = createSandbox(system);

        await expect(sandbox.step()).resolves.toBe(false);

        expect(warn).toHaveBeenCalledWith(12, '9');
    });

    // 验证切换指令时先成功收尾上一步再执行下一步
    it('finalizes the previous command before executing a different one', async () => {
        const order: string[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(
                async () => {
                    order.push('exec1');
                    return ReplayCommandResult.Success;
                },
                async () => {
                    order.push('fin1');
                    return ReplayCommandResult.Success;
                }
            )
        );
        system.registerCommand(
            2,
            createCommand(async () => {
                order.push('exec2');
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        system.record(2);
        const sandbox = createSandbox(system);

        await expect(sandbox.step()).resolves.toBe(true);
        await expect(sandbox.step()).resolves.toBe(true);

        expect(order).toEqual(['exec1', 'fin1', 'exec2']);
    });

    // 验证收尾失败触发错误码 72 并停止
    it('errors code 72 when finalize fails', async () => {
        const error = vi
            .spyOn(dataCommonLogger, 'error')
            .mockImplementation(() => {});
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(
                async () => ReplayCommandResult.Success,
                async () => ReplayCommandResult.Failed
            )
        );
        system.registerCommand(
            2,
            createCommand(async () => ReplayCommandResult.Success)
        );
        system.record(1);
        system.record(2);
        const sandbox = createSandbox(system);

        await expect(sandbox.step()).resolves.toBe(true);
        await expect(sandbox.step()).resolves.toBe(false);

        expect(error).toHaveBeenCalledWith(4, 'finalize');
    });

    // 验证读取流过期时触发告警码 156 并返回 false
    it('warns code 156 when the read stream expired', async () => {
        const warn = vi
            .spyOn(dataCommonLogger, 'warn')
            .mockImplementation(() => {});
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async () => ReplayCommandResult.Success)
        );
        system.record(1);
        const sandbox = createSandbox(system);
        // 先自然步进一次使沙箱进入播放态，再使读取流过期
        await expect(sandbox.step()).resolves.toBe(true);
        system.array.add(1, []);

        await expect(sandbox.step()).resolves.toBe(false);

        expect(warn).toHaveBeenCalledWith(11);
    });

    // 验证沙箱从指定起始索引开始读取并正确报告已播放步数
    it('starts from the configured index and counts replayed steps', async () => {
        const executed: number[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async step => {
                executed.push(step.index);
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        system.record(1);
        system.record(1);
        const sandbox = system.createReplaySandbox({
            route: system.array,
            reseter: { reset: () => {} },
            startIndex: 2
        });

        expect(sandbox.getReplayed()).toBe(2);
        await expect(sandbox.step()).resolves.toBe(true);
        expect(executed).toEqual([3]);
    });

    // 验证无待播被动步时调用 getPassive 触发错误码 73 并返回 null
    it('errors code 73 when getPassive is called with no pending passive step', () => {
        const error = vi
            .spyOn(dataCommonLogger, 'error')
            .mockImplementation(() => {});
        const system = new ReplaySystem();
        const sandbox = createSandbox(system);

        expect(sandbox.getPassive()).toBeNull();
        expect(error).toHaveBeenCalledWith(5);
    });

    // 验证主动步之后出现孤立被动步时默认告警码 194 并判定失败，显式开启 ignoreOrphanPassive 时才忽略跳过
    it('warns code 194 and fails by default on an orphan passive step unless ignoreOrphanPassive is enabled', async () => {
        const warn = vi
            .spyOn(dataCommonLogger, 'warn')
            .mockImplementation(() => {});
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async () => ReplayCommandResult.Success)
        );
        system.registerCommand(2, {
            type: ReplayCommandType.Passive,
            execute: async () => ReplayCommandResult.Success
        });
        system.record(1);
        system.record(2);
        const strictSandbox = createSandbox(system);

        await expect(strictSandbox.step()).resolves.toBe(true);
        await expect(strictSandbox.step()).resolves.toBe(false);
        expect(warn).toHaveBeenCalledWith(21, '2', '1');

        const lenientSandbox = system.createReplaySandbox({
            route: system.array,
            reseter: { reset: () => {} },
            ignoreOrphanPassive: true
        });
        await expect(lenientSandbox.step()).resolves.toBe(true);
        await expect(lenientSandbox.step()).resolves.toBe(true);
    });

    // 验证主动步或 runInit 调用 getPassive 缺少被动步应答时判定回放失败
    it('fails replay when getPassive finds no matching passive step during active step or runInit', async () => {
        vi.spyOn(dataCommonLogger, 'error').mockImplementation(() => {});
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async () => {
                system.sandbox?.getPassive();
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        const sandbox = createSandbox(system);

        const res = await sandbox.runToEnd();
        expect(res.ok).toBe(false);
        expect(res.failedStep?.command).toBe(1);

        const initSandbox = createSandbox(system);
        const initOk = await initSandbox.runInit(async () => {
            initSandbox.getPassive();
        });
        expect(initOk).toBe(false);
    });
});

describe('ReplaySandbox playback control', () => {
    // 验证 play 依次执行全部步骤并在结束时置位 ended
    it('plays through every step and marks the sandbox ended', async () => {
        const order: number[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async step => {
                order.push(step.index);
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        system.record(1);
        const sandbox = createSandbox(system);
        const startHook = vi.fn();
        sandbox.addHook({ onStartReplay: startHook });

        sandbox.play();
        await waitForEnded(sandbox);

        expect(startHook).toHaveBeenCalledTimes(1);
        expect(sandbox.playing).toBe(true);
        expect(sandbox.ended).toBe(true);
        expect(order).toEqual([1, 2]);
    });

    // 验证已在播放时再次 play 不重复触发 onStartReplay
    it('does not restart an already playing sandbox', async () => {
        const system = new ReplaySystem();
        const deferred = createDeferred();
        system.registerCommand(
            1,
            createCommand(() => deferred.promise)
        );
        system.record(1);
        const sandbox = createSandbox(system);
        const startHook = vi.fn();
        sandbox.addHook({ onStartReplay: startHook });

        sandbox.play();
        sandbox.play();
        deferred.resolve(ReplayCommandResult.Success);
        await waitForEnded(sandbox);

        expect(startHook).toHaveBeenCalledTimes(1);
    });

    // 验证播放结束后再次 play 是空操作
    it('ignores play after the replay ended', async () => {
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async () => ReplayCommandResult.Success)
        );
        system.record(1);
        const sandbox = createSandbox(system);
        const startHook = vi.fn();
        sandbox.addHook({ onStartReplay: startHook });

        sandbox.play();
        await waitForEnded(sandbox);
        sandbox.play();

        expect(sandbox.ended).toBe(true);
        expect(startHook).toHaveBeenCalledTimes(1);
    });

    // 验证 pause 在暂停点兑现且 resume 从暂停点继续执行
    it('pauses at the next step boundary and resumes', async () => {
        const order: number[] = [];
        const first = createDeferred();
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(step => {
                order.push(step.index);
                return step.index === 1
                    ? first.promise
                    : Promise.resolve(ReplayCommandResult.Success);
            })
        );
        system.record(1);
        system.record(1);
        const sandbox = createSandbox(system);
        const pauseHook = vi.fn();
        const resumeHook = vi.fn();
        sandbox.addHook({
            onPauseReplay: pauseHook,
            onResumeReplay: resumeHook
        });

        sandbox.play();
        const paused = sandbox.pause();
        first.resolve(ReplayCommandResult.Success);
        await paused;

        expect(pauseHook).toHaveBeenCalledTimes(1);
        expect(sandbox.pausing).toBe(true);
        expect(order).toEqual([1]);

        sandbox.resume();
        await waitForEnded(sandbox);

        expect(resumeHook).toHaveBeenCalledTimes(1);
        expect(sandbox.ended).toBe(true);
        expect(order).toEqual([1, 2]);
    });

    // 验证 stop 先暂停播放并触发 onStopReplay
    it('pauses and dispatches onStopReplay on stop', async () => {
        const first = createDeferred();
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(() => first.promise)
        );
        system.record(1);
        const sandbox = createSandbox(system);
        const pauseHook = vi.fn();
        const stopHook = vi.fn();
        sandbox.addHook({
            onPauseReplay: pauseHook,
            onStopReplay: stopHook
        });

        sandbox.play();
        const stopped = sandbox.stop();
        first.resolve(ReplayCommandResult.Success);
        await stopped;

        expect(pauseHook).toHaveBeenCalledTimes(1);
        expect(stopHook).toHaveBeenCalledTimes(1);
        expect(sandbox.pausing).toBe(true);
    });

    // 验证 play 遇到过期读取流时告警码 156 且不进入播放
    it('warns code 156 when playing with an expired stream', async () => {
        const warn = vi
            .spyOn(dataCommonLogger, 'warn')
            .mockImplementation(() => {});
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async () => ReplayCommandResult.Success)
        );
        system.record(1);
        const sandbox = createSandbox(system);
        system.array.add(1, []);

        sandbox.play();
        await new Promise<void>(resolve => setTimeout(resolve, 0));

        expect(warn).toHaveBeenCalledWith(11);
        expect(sandbox.ended).toBe(false);
    });

    // 验证 setSpeed 触发 onSpeedSet 并更新播放倍率
    it('dispatches onSpeedSet when the speed changes', () => {
        const system = new ReplaySystem();
        const sandbox = createSandbox(system);
        const speedHook = vi.fn();
        sandbox.addHook({ onSpeedSet: speedHook });

        sandbox.setSpeed(2);

        expect(sandbox.speed).toBe(2);
        expect(speedHook).toHaveBeenCalledWith(2);
    });

    // 验证 runInit 可在正式循环前消费开局或首层事件产生的头部被动录像指令，随后无缝衔接主动步
    it('consumes leading passive commands via runInit before active playback', async () => {
        const system = new ReplaySystem();
        const executed: string[] = [];
        system.registerCommand(10, {
            type: ReplayCommandType.Passive,
            execute: async () => ReplayCommandResult.Ignored
        });
        system.registerCommand(
            1,
            createCommand(async () => {
                executed.push('active-1');
                return ReplayCommandResult.Success;
            })
        );
        system.record(10, 'opt-a');
        system.record(1);

        const sandbox = createSandbox(system);
        const initOk = await sandbox.runInit(async () => {
            const passive = sandbox.getPassive();
            expect(passive).not.toBeNull();
            expect(passive!.step.command).toBe(10);
            expect(passive!.step.params).toEqual(['opt-a']);
            executed.push(`passive:${String(passive!.step.params[0])}`);
            await passive!.next(ReplayCommandResult.Success);
        });

        expect(initOk).toBe(true);
        expect(sandbox.playing).toBe(false);
        expect(sandbox.getReplayed()).toBe(1);

        const res = await sandbox.runToEnd();
        expect(res.ok).toBe(true);
        expect(res.replayed).toBe(2);
        expect(executed).toEqual(['passive:opt-a', 'active-1']);
    });

    // 验证同一步执行期间连续多次调用 pause 时全部等待者均能兑现，并立即发出 onPauseRequest
    it('resolves all concurrent pause waiters and fires onPauseRequest once', async () => {
        const first = createDeferred();
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(step =>
                step.index === 1
                    ? first.promise
                    : Promise.resolve(ReplayCommandResult.Success)
            )
        );
        system.record(1);
        system.record(1);
        const sandbox = createSandbox(system);
        const requestHook = vi.fn();
        sandbox.addHook({ onPauseRequest: requestHook });

        sandbox.play();
        const p1 = sandbox.pause();
        const p2 = sandbox.pause();
        expect(sandbox.pausePending).toBe(true);
        expect(requestHook).toHaveBeenCalledTimes(1);

        first.resolve(ReplayCommandResult.Success);
        await Promise.all([p1, p2]);

        expect(sandbox.pausing).toBe(true);
        expect(sandbox.pausePending).toBe(false);
        expect(sandbox.getReplayed()).toBe(1);
    });

    // 验证单步 step 执行期间阻止并发二次 step 与提前 resume，避免两个指令并发冲突
    it('prevents concurrent step and resume while a single step is in flight', async () => {
        const first = createDeferred();
        let activeCount = 0;
        let maxActive = 0;
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async step => {
                activeCount++;
                maxActive = Math.max(maxActive, activeCount);
                const result =
                    step.index === 1
                        ? await first.promise
                        : ReplayCommandResult.Success;
                activeCount--;
                return result;
            })
        );
        system.record(1);
        system.record(1);
        const sandbox = createSandbox(system);

        const s1 = sandbox.step();
        const s2 = sandbox.step();
        sandbox.resume();

        await expect(s2).resolves.toBe(false);
        expect(maxActive).toBe(1);

        first.resolve(ReplayCommandResult.Success);
        await expect(s1).resolves.toBe(true);
        expect(sandbox.pausing).toBe(true);
        expect(sandbox.getReplayed()).toBe(1);
    });

    // 验证 runInit 执行期间忽略并发 play 与 step，避免初始化与播放循环竞争
    it('ignores play and step while runInit is running', async () => {
        const gate = Promise.withResolvers<void>();
        const executed: number[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async step => {
                executed.push(step.index);
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        const sandbox = createSandbox(system);

        const initTask = sandbox.runInit(async () => {
            await gate.promise;
        });

        sandbox.play();
        await expect(sandbox.step()).resolves.toBe(false);
        expect(executed).toEqual([]);

        gate.resolve();
        await expect(initTask).resolves.toBe(true);

        const res = await sandbox.runToEnd();
        expect(res.ok).toBe(true);
        expect(executed).toEqual([1]);
    });

    // 验证 runInit 回调抛出异常后正确复位状态标记，不导致沙箱永久卡死
    it('resets initializing and playing flags when runInit throws', async () => {
        const executed: number[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async step => {
                executed.push(step.index);
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        const sandbox = createSandbox(system);

        await expect(
            sandbox.runInit(async () => {
                throw new Error('init boom');
            })
        ).rejects.toThrow('init boom');

        expect(sandbox.playing).toBe(false);
        const res = await sandbox.runToEnd();
        expect(res.ok).toBe(true);
        expect(executed).toEqual([1]);
    });

    // 验证异步 step 执行期间并发调用 runToEnd 或 playTo 时单步结束后自动续播并兑现 Promise
    it('resumes and resolves concurrent runToEnd and playTo invoked during an in-flight step', async () => {
        const first = createDeferred();
        const executed: number[] = [];
        const system = new ReplaySystem();
        system.registerCommand(
            1,
            createCommand(async step => {
                executed.push(step.index);
                if (step.index === 1) {
                    return first.promise;
                }
                return ReplayCommandResult.Success;
            })
        );
        system.record(1);
        system.record(1);
        system.record(1);
        const sandbox = createSandbox(system);

        const stepPromise = sandbox.step();
        const runPromise = sandbox.runToEnd();
        first.resolve(ReplayCommandResult.Success);

        await expect(stepPromise).resolves.toBe(true);
        const runResult = await runPromise;
        expect(runResult.ok).toBe(true);
        expect(runResult.replayed).toBe(3);
        expect(executed).toEqual([1, 2, 3]);

        // 再测并发 step + playTo 在目标步暂停并兑现
        const secondGate = createDeferred();
        const executed2: number[] = [];
        const system2 = new ReplaySystem();
        system2.registerCommand(
            1,
            createCommand(async step => {
                executed2.push(step.index);
                if (step.index === 1) {
                    return secondGate.promise;
                }
                return ReplayCommandResult.Success;
            })
        );
        system2.record(1);
        system2.record(1);
        system2.record(1);
        const sandbox2 = createSandbox(system2);

        const s = sandbox2.step();
        const to2 = sandbox2.playTo(2);
        secondGate.resolve(ReplayCommandResult.Success);

        await expect(s).resolves.toBe(true);
        const to2Result = await to2;
        expect(to2Result.ok).toBe(true);
        expect(to2Result.replayed).toBe(2);
        expect(sandbox2.pausing).toBe(true);
        expect(executed2).toEqual([1, 2]);
    });
});
