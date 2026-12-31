import { Hookable, HookController, IHookController } from '@motajs/common';
import {
    IReplayArray,
    IReplayArraySnapshot,
    IReplayPassiveHandler,
    IReplayReadStream,
    IReplayRunResult,
    IReplaySandbox,
    IReplaySandboxHooks,
    IReplayStepHandler,
    IReplaySystem,
    ReplayCommandResult,
    ReplayCommandType
} from './types';
import { dataCommonLogger } from '../logger';

interface IReplayStepResult {
    /** 录像是否播放成功 */
    readonly success: boolean;
    /**
     * 当前正在播放的录像步，注意如果是 finalize 失败，
     * 那么这里也应是还未播放的那个本来应该播放的录像步，而不是需要 finalize 的录像步
     */
    readonly step: IReplayStepHandler | null;
}

export class ReplaySandbox
    extends Hookable<IReplaySandboxHooks>
    implements IReplaySandbox
{
    pausing: boolean = true;
    speed: number = 1;
    ended: boolean = false;
    playing: boolean = false;

    /** 下一步是否需要暂停播放 */
    private needPause: boolean = false;
    /** 当前录像是否播放完毕 */
    private ending: boolean = false;
    /** 当前结束是否源于自然播完全部录像步（而非外部手动 stop） */
    private completedNormally: boolean = false;
    /** 当前播放循环是否正在运行，防止并发重入 */
    private loopRunning: boolean = false;
    /** 当前是否正在执行单步播放，防止单步与续播或连按单步并发 */
    private stepping: boolean = false;
    /** 当前是否正在执行开局初始化流程，避免初始化期间并发起播 */
    private initializing: boolean = false;

    /** 暂停 `Promise` 的等待回调队列，避免多次暂停互相覆盖导致悬挂 */
    private readonly pauseWaiters: Array<() => void> = [];

    /** 录像的流式读取器 */
    private reader: Readonly<IReplayReadStream>;

    /** 上一个主动录像步指令 */
    private last: number = -1;

    /** 等待下一步播放的录像步，包括主动和被动 */
    private appendingStep: IReplayStepHandler | null = null;

    /** 精确已执行完成的录像步数（包含起始索引偏移） */
    private replayedCount: number;

    /** 目标暂停步索引（由 `playTo` 设置） */
    private targetIndex: number | null = null;

    /** 当前主动步执行期间是否发生过被动步失败 */
    private passiveFailed: boolean = false;

    /** 最近一次失败的录像步 */
    private lastFailedStep: IReplayStepHandler | null = null;

    /** 最近一次运行的完整结果 */
    private lastResult: IReplayRunResult | null = null;

    /** 等待播放循环退出（达到目标、暂停、失败或结束）的回调队列 */
    private loopWaiters: Array<(result: IReplayRunResult) => void> = [];

    constructor(
        readonly route: IReplayArray,
        readonly system: IReplaySystem,
        startIndex: number,
        readonly autoStopOnComplete: boolean = true,
        readonly ignoreOrphanPassive: boolean = false
    ) {
        super();
        const clampedStart = Math.max(0, Math.min(startIndex, route.length));
        this.replayedCount = clampedStart;
        this.reader = route.createReadStream(clampedStart);
    }

    protected createController(
        hook: Partial<IReplaySandboxHooks>
    ): IHookController<IReplaySandboxHooks> {
        return new HookController(this, hook);
    }

    get pausePending(): boolean {
        return this.needPause;
    }

    /** 兑现全部等待暂停完成的回调 */
    private resolvePauseWaiters(): void {
        if (this.pauseWaiters.length === 0) return;
        const waiters = this.pauseWaiters.splice(0, this.pauseWaiters.length);
        for (const resolve of waiters) {
            resolve();
        }
    }

    setSpeed(speed: number): void {
        this.speed = speed;
        this.forEachHook(hook => hook.onSpeedSet?.(speed));
    }

    getReplayed(): number {
        return this.replayedCount;
    }

    getRemainingSlice(): IReplayArraySnapshot | null {
        if (this.ended || this.replayedCount >= this.route.length) {
            return null;
        }
        return this.route.slice(this.replayedCount, this.route.length);
    }

    getResult(): IReplayRunResult | null {
        return this.lastResult;
    }

    /**
     * 构造当前运行状态摘要并通知全部等待者
     */
    private finishLoop(ok: boolean, interrupted: boolean): IReplayRunResult {
        const result: IReplayRunResult = {
            ok,
            replayed: this.replayedCount,
            total: this.route.length,
            failedStep: ok ? null : this.lastFailedStep,
            interrupted
        };
        this.lastResult = result;
        const waiters = this.loopWaiters.splice(0, this.loopWaiters.length);
        for (const resolve of waiters) {
            resolve(result);
        }
        return result;
    }

    //#region 录像步

    peekPassive(): IReplayStepHandler | null {
        const curr = this.appendingStep;
        if (!curr) return null;
        const command = this.system.getCommand(curr.command);
        if (!command || command.type !== ReplayCommandType.Passive) {
            return null;
        }
        return curr;
    }

    getPassive(): IReplayPassiveHandler | null {
        const curr = this.appendingStep;
        if (!curr) {
            dataCommonLogger.error(5);
            this.passiveFailed = true;
            this.lastFailedStep = null;
            return null;
        }
        const command = this.system.getCommand(curr.command);
        if (!command) {
            dataCommonLogger.warn(12, curr.command.toString());
            this.passiveFailed = true;
            this.lastFailedStep = curr;
            return null;
        }
        if (command.type === ReplayCommandType.Active) {
            dataCommonLogger.error(5);
            this.passiveFailed = true;
            this.lastFailedStep = curr;
            return null;
        }

        const handler: IReplayPassiveHandler = {
            step: curr,
            next: async status => {
                const result = this.checkReplayStatus(status, 'passive');
                if (result) {
                    this.replayedCount++;
                    this.appendingStep = this.reader.read();
                    await Promise.all(
                        this.forEachHook(hook => hook.onStep?.(curr))
                    );
                } else {
                    this.passiveFailed = true;
                    this.lastFailedStep = curr;
                }
            }
        };
        return handler;
    }

    /**
     * 触发上一步指令的连续步骤后处理
     */
    private async finalizeLast(): Promise<ReplayCommandResult> {
        if (this.last === -1) return ReplayCommandResult.Success;
        const last = this.system.getCommand(this.last);
        if (!last) {
            dataCommonLogger.warn(12, this.last.toString());
            return ReplayCommandResult.Failed;
        }
        return last.finalize?.() ?? ReplayCommandResult.Success;
    }

    /**
     * 检查录像执行状态，进行适当的控制台输出
     * @param status 录像执行状态
     * @param method 录像步执行方法，可填 `active` `passive` `finalize`
     */
    private checkReplayStatus(
        status: ReplayCommandResult,
        method: string
    ): boolean {
        if (status === ReplayCommandResult.Success) return true;
        else if (status === ReplayCommandResult.Failed) {
            dataCommonLogger.error(4, method);
            return false;
        } else {
            dataCommonLogger.log(
                `Ignored replay error with a Ignored status returned by ${method} command.`
            );
            return true;
        }
    }

    private async replayStep(): Promise<IReplayStepResult> {
        if (!this.playing || this.ended) {
            return {
                step: null,
                success: false
            };
        }
        if (this.reader.expired) {
            dataCommonLogger.warn(11);
            return {
                step: null,
                success: false
            };
        }
        const curr = this.appendingStep;

        // 当录像步已经放完时，对最后一个录像步进行 finalize 处理
        if (!curr) {
            const ne = await this.finalizeLast();
            const success = this.checkReplayStatus(ne, 'finalize');
            if (success) {
                this.last = -1;
                this.ending = true;
                this.completedNormally = true;
            }
            return {
                step: null,
                success: false
            };
        }

        const command = this.system.getCommand(curr.command);
        if (!command) {
            dataCommonLogger.warn(12, curr.command.toString());
            this.lastFailedStep = curr;
            return {
                step: curr,
                success: false
            };
        }

        // 如果当前录像步是被动录像步，说明它没有在上一个主动录像步期间完成，则忽略并进入后续播放
        if (command.type !== ReplayCommandType.Active) {
            dataCommonLogger.warn(
                21,
                curr.command.toString(),
                this.last.toString()
            );
            if (!this.ignoreOrphanPassive) {
                this.lastFailedStep = curr;
                return {
                    step: curr,
                    success: false
                };
            }
            this.replayedCount++;
            this.appendingStep = this.reader.read();
            return {
                step: curr,
                success: true
            };
        }

        // 如果当前录像步指令与上一个主动录像步不同，那么进行 finalize 后处理
        if (curr.command !== this.last) {
            const ne = await this.finalizeLast();
            const success = this.checkReplayStatus(ne, 'finalize');
            if (!success) {
                this.lastFailedStep = curr;
                return {
                    step: curr,
                    success: false
                };
            }
        }
        this.last = curr.command;

        // 在执行前获取下一个录像步，因为被动录像步一定会在其紧跟着的前面的主动录像步中进行读取，
        // 所以在此时必须确定下一个录像步是什么，这样 `getPassive` 才能判断是否真的是被动录像步。
        this.appendingStep = this.reader.read();
        this.passiveFailed = false;

        // 然后执行当前录像步，此时一定是主动录像步，可以直接调
        const status = await command.execute(curr);
        if (this.passiveFailed) {
            const failedStep = this.lastFailedStep ?? curr;
            this.lastFailedStep = failedStep;
            return {
                step: failedStep,
                success: false
            };
        }

        const success = this.checkReplayStatus(
            status,
            command.type === ReplayCommandType.Active ? 'execute' : 'passive'
        );
        if (success) {
            this.replayedCount++;
        } else {
            this.lastFailedStep = curr;
        }

        return {
            step: curr,
            success
        };
    }

    //#endregion

    //#region 录像控制

    /**
     * 处理全部录像步播完后的收尾行为：
     * - `autoStopOnComplete` 为 `true` 时直接结束并触发 `onStopReplay`；
     * - 为 `false` 时在末尾保持暂停态并触发 `onPauseReplay` 与 `onCompleteReplay`，以便外部提示用户决定是否退出或回退。
     */
    private handleReplayEnding(): void {
        if (this.autoStopOnComplete) {
            this.ended = true;
            this.needPause = false;
            const result = this.finishLoop(true, false);
            this.resolvePauseWaiters();
            this.forEachHook(hook => hook.onStopReplay?.());
            if (this.completedNormally) {
                this.forEachHook(hook => hook.onCompleteReplay?.(result));
            }
            return;
        }
        const normal = this.completedNormally;
        this.ending = false;
        this.completedNormally = false;
        this.pausing = true;
        this.needPause = false;
        const result = this.finishLoop(true, false);
        this.resolvePauseWaiters();
        this.forEachHook(hook => hook.onPauseReplay?.());
        if (normal) {
            this.forEachHook(hook => hook.onCompleteReplay?.(result));
        }
    }

    /**
     * 开始录像重播循环
     */
    private async startReplayLoop() {
        if (
            this.ended ||
            this.pausing ||
            this.loopRunning ||
            this.stepping ||
            this.initializing
        ) {
            return;
        }
        if (this.reader.expired) {
            dataCommonLogger.warn(11);
            this.finishLoop(false, false);
            return;
        }
        this.loopRunning = true;
        let reachedTarget = false;
        let interrupted = false;
        let failed = false;
        while (true) {
            if (
                this.targetIndex !== null &&
                this.replayedCount >= this.targetIndex
            ) {
                reachedTarget = true;
                break;
            }
            if (this.needPause && !this.pausing) {
                interrupted = true;
                break;
            }
            if (this.reader.expired) {
                dataCommonLogger.warn(11);
                failed = true;
                break;
            }
            const res = await this.replayStep();
            if (!res.success) {
                if (!this.ending) {
                    failed = true;
                }
                break;
            }
            await Promise.all(
                this.forEachHook(hook => hook.onStep?.(res.step!))
            );
        }
        this.loopRunning = false;
        if (this.ending) {
            this.handleReplayEnding();
            return;
        }
        if (failed) {
            this.pausing = true;
            this.needPause = false;
            const result = this.finishLoop(false, false);
            this.resolvePauseWaiters();
            this.forEachHook(hook => hook.onReplayError?.(result));
            return;
        }
        if (reachedTarget || interrupted) {
            if (reachedTarget) {
                this.targetIndex = null;
            }
            this.pausing = true;
            this.needPause = false;
            this.finishLoop(true, interrupted);
            this.resolvePauseWaiters();
            this.forEachHook(hook => hook.onPauseReplay?.());
            return;
        }
        this.finishLoop(true, false);
    }

    async runInit(task: () => Promise<void>): Promise<boolean> {
        if (this.ended || this.initializing) return false;
        const wasPlaying = this.playing;
        if (!this.appendingStep && !this.reader.expired) {
            this.appendingStep = this.reader.read();
        }
        this.passiveFailed = false;
        this.initializing = true;
        this.playing = true;
        try {
            await task();
        } finally {
            this.playing = wasPlaying;
            this.initializing = false;
        }
        if (this.passiveFailed) {
            this.finishLoop(false, false);
            return false;
        }
        return true;
    }

    play(): void {
        if (this.playing || this.ended || this.initializing || this.stepping) {
            return;
        }
        this.targetIndex = null;
        this.pausing = false;
        this.playing = true;
        if (!this.appendingStep && !this.reader.expired) {
            this.appendingStep = this.reader.read();
        }
        this.forEachHook(hook => hook.onStartReplay?.());
        this.startReplayLoop();
    }

    playTo(targetIndex: number): Promise<IReplayRunResult> {
        const clamped = Math.max(
            this.replayedCount,
            Math.min(targetIndex, this.route.length)
        );
        if (this.ended) {
            return Promise.resolve(
                this.lastResult ?? {
                    ok: true,
                    replayed: this.replayedCount,
                    total: this.route.length,
                    failedStep: null,
                    interrupted: false
                }
            );
        }
        if (this.replayedCount >= clamped) {
            const result: IReplayRunResult = {
                ok: true,
                replayed: this.replayedCount,
                total: this.route.length,
                failedStep: null,
                interrupted: false
            };
            this.lastResult = result;
            return Promise.resolve(result);
        }

        const { promise, resolve } = Promise.withResolvers<IReplayRunResult>();
        this.loopWaiters.push(resolve);
        this.targetIndex = clamped;

        if (!this.playing) {
            this.pausing = false;
            this.playing = true;
            if (!this.appendingStep && !this.reader.expired) {
                this.appendingStep = this.reader.read();
            }
            this.forEachHook(hook => hook.onStartReplay?.());
            this.startReplayLoop();
        } else if (this.pausing) {
            this.pausing = false;
            this.forEachHook(hook => hook.onResumeReplay?.());
            this.startReplayLoop();
        }
        return promise;
    }

    runToEnd(): Promise<IReplayRunResult> {
        if (this.ended) {
            return Promise.resolve(
                this.lastResult ?? {
                    ok: true,
                    replayed: this.replayedCount,
                    total: this.route.length,
                    failedStep: null,
                    interrupted: false
                }
            );
        }
        const { promise, resolve } = Promise.withResolvers<IReplayRunResult>();
        this.loopWaiters.push(resolve);
        this.targetIndex = null;

        if (!this.playing) {
            this.pausing = false;
            this.playing = true;
            if (!this.appendingStep && !this.reader.expired) {
                this.appendingStep = this.reader.read();
            }
            this.forEachHook(hook => hook.onStartReplay?.());
            this.startReplayLoop();
        } else if (this.pausing) {
            this.pausing = false;
            this.forEachHook(hook => hook.onResumeReplay?.());
            this.startReplayLoop();
        }
        return promise;
    }

    pause(): Promise<void> {
        if (this.ended) {
            return Promise.resolve();
        }
        const activeLoop = this.playing && !this.pausing;
        if (!activeLoop && !this.stepping) {
            return Promise.resolve();
        }
        const { promise, resolve } = Promise.withResolvers<void>();
        this.pauseWaiters.push(resolve);
        if (!this.needPause) {
            this.needPause = true;
            this.forEachHook(hook => hook.onPauseRequest?.());
        }
        return promise;
    }

    resume(): void {
        if (
            !this.pausing ||
            !this.playing ||
            this.ended ||
            this.initializing ||
            this.stepping ||
            this.loopRunning
        ) {
            return;
        }
        this.targetIndex = null;
        this.pausing = false;
        this.forEachHook(hook => hook.onResumeReplay?.());
        this.startReplayLoop();
    }

    async stop(): Promise<void> {
        if (this.ended) return;
        if (!this.playing && !this.stepping) return;
        if (!this.pausing || this.stepping) {
            await this.pause();
        }
        this.ended = true;
        this.playing = false;
        this.needPause = false;
        this.resolvePauseWaiters();
        this.forEachHook(hook => hook.onStopReplay?.());
    }

    async step(): Promise<boolean> {
        if (
            this.ended ||
            this.initializing ||
            this.stepping ||
            this.loopRunning
        ) {
            return false;
        }
        if (this.playing && !this.pausing) {
            return false;
        }
        if (!this.playing) {
            if (!this.reader.expired && !this.appendingStep) {
                this.playing = true;
                this.pausing = true;
                this.appendingStep = this.reader.read();
            }
        }
        this.stepping = true;
        const res = await this.replayStep();
        if (res.success) {
            await Promise.all(
                this.forEachHook(hook => hook.onStep?.(res.step!))
            );
            // 交互式末尾暂停模式下，单步执行完最后一条指令后即刻收尾并提示播完，避免额外多按一次单步
            if (
                !this.autoStopOnComplete &&
                !this.appendingStep &&
                !this.ended
            ) {
                const ne = await this.finalizeLast();
                if (this.checkReplayStatus(ne, 'finalize')) {
                    this.last = -1;
                    this.ending = true;
                    this.completedNormally = true;
                    this.stepping = false;
                    this.handleReplayEnding();
                    return true;
                }
            }
        } else if (this.ending && !this.ended) {
            this.stepping = false;
            this.handleReplayEnding();
            return res.success;
        } else if (!this.ended && res.step) {
            this.stepping = false;
            this.needPause = false;
            const result = this.finishLoop(false, false);
            this.resolvePauseWaiters();
            this.forEachHook(hook => hook.onReplayError?.(result));
            return res.success;
        }
        this.stepping = false;
        if (this.needPause) {
            this.needPause = false;
            this.pausing = true;
            if (this.loopWaiters.length > 0) {
                this.finishLoop(true, true);
            }
            this.resolvePauseWaiters();
        } else if (
            !this.ended &&
            !this.pausing &&
            this.loopWaiters.length > 0
        ) {
            void this.startReplayLoop();
        }
        return res.success;
    }

    //#endregion
}
