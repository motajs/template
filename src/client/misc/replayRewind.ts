import { IExcitable, IExcitation } from '@motajs/animate';
import { IClientBase } from '@user/client-base';
import {
    IReplayArray,
    IReplaySandbox,
    ReplayCode,
    ReplayCommandType,
    ReplayCommandWidth,
    SaveCompression
} from '@user/data-common';
import { isNil } from 'lodash-es';

/** 录像回放可选倍速档位 */
export const REPLAY_SPEEDS: readonly number[] = [0.2, 0.5, 1, 2, 3, 6, 12, 24];
/** 录像回放 1–6 数字快捷键对应的预设倍速 */
export const REPLAY_PRESET_SPEEDS: readonly number[] = [1, 2, 3, 6, 12, 24];

/** 默认回放快照栈最大容量（与自动存档默认上限对齐） */
const DEFAULT_REWIND_STACK_SIZE = 50;

/** 瞬时录像步在 1x 倍速下的基础视觉停顿时长（毫秒），按 `gameExcitation` 随倍速缩放 */
const DEFAULT_INSTANT_STEP_PACING_MS = 500;

export const REPLAY_STEP_PACING_MS: Readonly<
    Partial<Record<ReplayCode, number>>
> = {
    [ReplayCode.Teleport]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.Fly]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.UseItem]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.Equip]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.Unequip]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.Pick]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.Turn]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.ShopBuy]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.ShopSell]: DEFAULT_INSTANT_STEP_PACING_MS,
    [ReplayCode.QuickShop]: DEFAULT_INSTANT_STEP_PACING_MS
};

/**
 * 按统一游戏动画时钟等待一段可被暂停或停止即刻打断的视觉停顿（用于防止瞬时录像步连续闪过）
 */
function waitReplayPacing(
    state: IClientBase,
    sandbox: IReplaySandbox,
    durationMs: number
): Promise<void> {
    if (
        durationMs <= 0 ||
        sandbox.pausing ||
        sandbox.pausePending ||
        sandbox.ended
    ) {
        return Promise.resolve();
    }
    const excitation = (state as Partial<IClientBase>).gameExcitation as
        | IExcitation<number>
        | undefined;
    if (!excitation) return Promise.resolve();
    return new Promise<void>(resolve => {
        const start = excitation.payload();
        let done = false;
        let tickCtrl: ReturnType<IExcitation<number>['add']> = null;
        let sandboxCtrl: { unload(): void } | null = null;
        const finish = () => {
            if (done) return;
            done = true;
            tickCtrl?.revoke();
            sandboxCtrl?.unload();
            resolve();
        };
        const listener: IExcitable<number> = {
            excited: timestamp => {
                if (
                    sandbox.pausing ||
                    sandbox.pausePending ||
                    sandbox.ended ||
                    timestamp - start >= durationMs
                ) {
                    finish();
                }
            }
        };
        sandboxCtrl = sandbox.addHook({
            onPauseRequest: finish,
            onPauseReplay: finish,
            onStopReplay: finish
        });
        tickCtrl = excitation.add(listener);
        if (!tickCtrl) {
            finish();
        }
    });
}

export interface IReplayCheckpoint {
    /** 该快照对应的回放已执行步数 */
    readonly stepIndex: number;
    /** 该时刻的完整状态内存快照 */
    readonly snapshot: ReadonlyMap<string, unknown>;
}

/**
 * 分层降采样回放快照栈：
 * - 索引 0 的起播基线快照永久保留；
 * - 最近 `denseCount` 个快照密集全保留，保证微调回退零步或极少步即可命中；
 * - 超出总容量上限时，在较早区间内按最小相邻步距进行贪心降采样，实现均匀稀疏保留。
 */
export class ReplayRewindStack {
    /** 按 `stepIndex` 升序排列的快照列表 */
    private readonly entries: IReplayCheckpoint[] = [];
    /** 栈最大容量 */
    private maxSize: number;
    /** 末尾密集保留窗口大小 */
    private denseCount: number;

    constructor(
        maxSize: number = DEFAULT_REWIND_STACK_SIZE,
        denseCount?: number
    ) {
        this.maxSize = Math.max(4, Math.floor(maxSize));
        this.denseCount =
            denseCount !== undefined
                ? Math.max(1, Math.floor(denseCount))
                : this.computeDenseCount(this.maxSize);
    }

    /** 根据总容量推算合适的最近密集保留窗口大小 */
    private computeDenseCount(maxSize: number): number {
        return Math.min(10, Math.max(2, Math.floor(maxSize / 3)));
    }

    /** 获取当前起播基线步索引；栈为空时返回 0 */
    get baseIndex(): number {
        return this.entries.length > 0 ? this.entries[0].stepIndex : 0;
    }

    /** 获取当前快照数量 */
    get size(): number {
        return this.entries.length;
    }

    /**
     * 调整最大容量，超出部分立即按降采样策略裁剪
     * @param maxSize 新的最大容量
     */
    setMaxSize(maxSize: number): void {
        this.maxSize = Math.max(4, Math.floor(maxSize));
        this.denseCount = this.computeDenseCount(this.maxSize);
        this.compact();
    }

    /**
     * 清空栈并写入起播基线快照
     * @param baseIndex 起始步索引
     * @param snapshot 起始状态快照
     */
    reset(baseIndex: number, snapshot: ReadonlyMap<string, unknown>): void {
        this.entries.length = 0;
        this.entries.push({ stepIndex: baseIndex, snapshot });
    }

    /** 清空全部快照 */
    clear(): void {
        this.entries.length = 0;
    }

    /**
     * 记录一条快照并在超出容量上限时对早期区间执行降采样
     * @param stepIndex 快照对应的已执行步数
     * @param snapshot 完整状态内存快照
     */
    record(stepIndex: number, snapshot: ReadonlyMap<string, unknown>): void {
        if (this.entries.length === 0) {
            this.entries.push({ stepIndex, snapshot });
            return;
        }
        if (stepIndex < this.entries[0].stepIndex) return;

        // 常见路径：单调递增追加或原地覆盖末尾
        const tail = this.entries[this.entries.length - 1];
        if (stepIndex === tail.stepIndex) {
            this.entries[this.entries.length - 1] = { stepIndex, snapshot };
            return;
        }
        if (stepIndex > tail.stepIndex) {
            this.entries.push({ stepIndex, snapshot });
            this.compact();
            return;
        }

        // 中间插入或同索引更新
        for (let i = 0; i < this.entries.length; i++) {
            const cur = this.entries[i];
            if (cur.stepIndex === stepIndex) {
                this.entries[i] = { stepIndex, snapshot };
                return;
            }
            if (cur.stepIndex > stepIndex) {
                this.entries.splice(i, 0, { stepIndex, snapshot });
                this.compact();
                return;
            }
        }
    }

    /**
     * 当快照数超过 `maxSize` 时，保留索引 0 基线与末尾 `denseCount` 个近期快照，
     * 并在早期中间区间中移除合并后步距最小的一个快照以实现分隔降采样
     */
    private compact(): void {
        while (this.entries.length > this.maxSize) {
            const denseKeep = Math.min(
                this.denseCount,
                Math.max(1, this.entries.length - 2)
            );
            const candidateStart = 1;
            const candidateEnd = this.entries.length - denseKeep - 1;
            if (candidateEnd < candidateStart) {
                this.entries.splice(1, 1);
                continue;
            }

            let removeIdx = candidateStart;
            let bestGap = Number.POSITIVE_INFINITY;
            for (let i = candidateStart; i <= candidateEnd; i++) {
                const gap =
                    this.entries[i + 1].stepIndex -
                    this.entries[i - 1].stepIndex;
                if (gap < bestGap) {
                    bestGap = gap;
                    removeIdx = i;
                }
            }
            this.entries.splice(removeIdx, 1);
        }
    }

    /**
     * 查找 `stepIndex <= targetIndex` 的最近一条快照
     * @param targetIndex 目标步索引
     */
    findNearest(targetIndex: number): IReplayCheckpoint | null {
        let best: IReplayCheckpoint | null = null;
        for (let i = this.entries.length - 1; i >= 0; i--) {
            if (this.entries[i].stepIndex <= targetIndex) {
                best = this.entries[i];
                break;
            }
        }
        return best;
    }

    /**
     * 移除所有晚于 `targetIndex` 的快照
     * @param targetIndex 截断步索引
     */
    trimAfter(targetIndex: number): void {
        while (
            this.entries.length > 0 &&
            this.entries[this.entries.length - 1].stepIndex > targetIndex
        ) {
            this.entries.pop();
        }
    }

    /** 获取只读快照列表副本 */
    getCheckpoints(): readonly IReplayCheckpoint[] {
        return this.entries.slice();
    }
}

/**
 * 直接从指令缓冲区读取指定索引处的录像指令码（O(1)，无需解码参数）
 */
function getReplayCommandCode(route: IReplayArray, index: number): number {
    const view = new DataView(route.getCommandArray());
    if (route.commandWidth === ReplayCommandWidth.Uint8) {
        return view.getUint8(index * 2 + 1);
    }
    return view.getUint16(index * 3 + 1);
}

/**
 * 判断指定步索引是否为合法的主动录像步边界（即即将执行主动指令，或已到达录像末尾）
 */
function isActiveStepBoundary(
    state: IClientBase,
    route: IReplayArray,
    index: number
): boolean {
    if (index < 0 || index > route.length) return false;
    if (index === route.length) return true;
    const code = getReplayCommandCode(route, index);
    const cmd = state.replaySystem.getCommand(code);
    return Boolean(cmd && cmd.type === ReplayCommandType.Active);
}

/**
 * 从当前已播步索引向前查找回退指定个「主动录像步」后的目标边界索引，自动跳过被动录像步
 */
export function findRewindTargetIndex(
    state: IClientBase,
    route: IReplayArray,
    current: number,
    base: number,
    steps: number
): number {
    let remaining = Math.max(1, Math.floor(steps));
    for (let idx = current - 1; idx >= base; idx--) {
        if (!isActiveStepBoundary(state, route, idx)) continue;
        remaining--;
        if (remaining === 0) {
            return idx;
        }
    }
    return base;
}

class ReplayRewindController {
    readonly stack: ReplayRewindStack = new ReplayRewindStack();

    /** 当前是否正在执行回退流程（防止并发重入） */
    rewinding: boolean = false;
    /** 当前是否正在切换重建沙箱（避免触发清空或重置快照栈） */
    rebuildingSandbox: boolean = false;
    /** 当前沙箱挂接的钩子卸载函数 */
    private sandboxHook: { unload(): void } | null = null;

    constructor(private readonly state: IClientBase) {
        this.state.replaySystem.addHook({
            onCreateSandbox: sandbox => {
                this.onSandboxCreated(sandbox);
            },
            onReleaseSandbox: () => {
                this.onSandboxReleased();
            }
        });
    }

    private onSandboxCreated(sandbox: IReplaySandbox): void {
        this.sandboxHook?.unload();
        this.sandboxHook = null;

        if (!this.rebuildingSandbox) {
            const baseline = this.state.saveState(
                SaveCompression.NoCompression
            );
            this.stack.reset(sandbox.getReplayed(), baseline);
        }

        this.sandboxHook = sandbox.addHook({
            onStep: async step => {
                if (this.rebuildingSandbox) return;
                const cmd = this.state.replaySystem.getCommand(step.command);
                // 被动录像步在主动指令执行中途消费，不可作为回退检查点，避免还原到半执行态或触发告警码 194
                if (!cmd || cmd.type !== ReplayCommandType.Active) return;
                const index = sandbox.getReplayed();
                if (!isActiveStepBoundary(this.state, sandbox.route, index)) {
                    return;
                }
                const snapshot = this.state.saveState(
                    SaveCompression.NoCompression
                );
                this.stack.record(index, snapshot);

                // 连续播放瞬时录像步时插入随倍速缩放的短暂停顿；回退补跑、单步和无头验证模式跳过停顿
                if (
                    !this.rewinding &&
                    !this.state.verifyMode &&
                    sandbox.playing &&
                    !sandbox.pausing &&
                    !sandbox.ended
                ) {
                    const pacing =
                        REPLAY_STEP_PACING_MS[step.command as ReplayCode] ?? 0;
                    if (pacing > 0) {
                        await waitReplayPacing(this.state, sandbox, pacing);
                    }
                }
            },
            onPauseReplay: () => {
                if (this.rebuildingSandbox) return;
                const index = sandbox.getReplayed();
                if (!isActiveStepBoundary(this.state, sandbox.route, index)) {
                    return;
                }
                const snapshot = this.state.saveState(
                    SaveCompression.NoCompression
                );
                this.stack.record(index, snapshot);
            }
        });
    }

    private onSandboxReleased(): void {
        this.sandboxHook?.unload();
        this.sandboxHook = null;
        if (!this.rebuildingSandbox) {
            this.stack.clear();
        }
    }
}

const rewindControllers = new WeakMap<IClientBase, ReplayRewindController>();

/**
 * 为渲染端主对象挂载回放快照回退控制器（幂等，重复调用仅返回已有实例）
 * @param state 渲染端主对象
 */
export function attachReplayRewindController(
    state: IClientBase
): ReplayRewindController {
    const existing = rewindControllers.get(state);
    if (existing) return existing;
    const ctrl = new ReplayRewindController(state);
    rewindControllers.set(state, ctrl);
    return ctrl;
}

/**
 * 获取渲染端主对象关联的回放快照栈
 */
export function getReplayRewindStack(
    state: IClientBase
): ReplayRewindStack | null {
    return rewindControllers.get(state)?.stack ?? null;
}

/**
 * 同步调整回放快照栈的最大容量
 */
export function setReplayRewindMaxSize(
    state: IClientBase,
    maxSize: number
): void {
    const ctrl = rewindControllers.get(state);
    if (ctrl) {
        ctrl.stack.setMaxSize(maxSize);
    }
}

/**
 * 在当前活跃录像回放中向前回退指定步数，优先命中分层快照栈并无动画补跑差额至目标步后保持暂停态
 * @param state 渲染端主对象
 * @param steps 回退步数，默认为 1
 */
export async function rewindReplay(
    state: IClientBase,
    steps: number = 1
): Promise<boolean> {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox || sandbox.ended) return false;

    const ctrl = attachReplayRewindController(state);
    if (ctrl.rewinding) return false;

    if (sandbox.playing && !sandbox.pausing) {
        await sandbox.pause();
    }

    const current = sandbox.getReplayed();
    const base = ctrl.stack.baseIndex;
    const route = sandbox.route;
    const target = findRewindTargetIndex(state, route, current, base, steps);
    if (target >= current) {
        state.emitTip('已在回放起点，无法继续回退！');
        return false;
    }

    const checkpoint = ctrl.stack.findNearest(target);
    if (!checkpoint) {
        state.emitTip('没有可用的回退快照！');
        return false;
    }

    const prevSpeed = sandbox.speed;
    const autoStop = sandbox.autoStopOnComplete;

    ctrl.rewinding = true;
    ctrl.rebuildingSandbox = true;
    ctrl.stack.trimAfter(target);

    // 清理残余特效与行走动画后恢复最近主动边界快照，并重建保留末尾暂停策略的沙箱
    state.animationManager.stopAll();
    state.heroRenderer.stopAnimate();
    state.loadState(checkpoint.snapshot, SaveCompression.NoCompression);
    const nextSandbox = state.replaySystem.createReplaySandbox({
        route,
        reseter: { reset: () => {} },
        startIndex: checkpoint.stepIndex,
        autoStopOnComplete: autoStop
    });
    ctrl.rebuildingSandbox = false;

    if (checkpoint.stepIndex < target) {
        state.heroRenderer.setSkipAnimate(true);
        state.doorRenderer.setSkipAnimate(true);
        state.dynamicTileRenderer.setSkipAnimate(true);
        await nextSandbox.playTo(target).finally(() => {
            state.heroRenderer.setSkipAnimate(false);
            state.doorRenderer.setSkipAnimate(false);
            state.dynamicTileRenderer.setSkipAnimate(false);
        });

        const landed = nextSandbox.getReplayed();
        if (isActiveStepBoundary(state, route, landed)) {
            const targetSnapshot = state.saveState(
                SaveCompression.NoCompression
            );
            ctrl.stack.record(landed, targetSnapshot);
        }
    }

    nextSandbox.setSpeed(prevSpeed);
    ctrl.rewinding = false;

    state.emitTip(`已回退至第 ${nextSandbox.getReplayed()}/${route.length} 步`);
    return true;
}

//#region 回放控制公共操作（供工具栏与快捷键共用）

/** 切换录像播放 / 暂停 */
export function toggleReplayPlayPause(state: IClientBase): void {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox || sandbox.ended) return;
    if (sandbox.playing && !sandbox.pausing) {
        void sandbox.pause();
        return;
    }
    if (sandbox.playing) {
        sandbox.resume();
    } else {
        sandbox.play();
    }
}

/** 停止当前录像回放并切回手操模式 */
export async function stopReplay(state: IClientBase): Promise<void> {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox) return;
    await sandbox.stop();
    state.replaySystem.releaseSandbox();
}

/** 提高一档回放倍速 */
export function stepReplaySpeedUp(state: IClientBase): void {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox) return;
    const curr = sandbox.speed;
    const index = REPLAY_SPEEDS.findIndex(v => v >= curr);
    const next = index >= 0 ? REPLAY_SPEEDS[index + 1] : void 0;
    if (!isNil(next)) {
        sandbox.setSpeed(next);
    }
    state.emitTip(`当前播放速度：${sandbox.speed}`);
}

/** 降低一档回放倍速 */
export function stepReplaySpeedDown(state: IClientBase): void {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox) return;
    const curr = sandbox.speed;
    const index = REPLAY_SPEEDS.findIndex(v => v >= curr);
    const next = index > 0 ? REPLAY_SPEEDS[index - 1] : void 0;
    if (!isNil(next)) {
        sandbox.setSpeed(next);
    }
    state.emitTip(`当前播放速度：${sandbox.speed}`);
}

/** 直接设置录像回放倍速并提示 */
export function setReplaySpeed(state: IClientBase, speed: number): void {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox) return;
    sandbox.setSpeed(speed);
    state.emitTip(`当前播放速度：${sandbox.speed}`);
}

/** 在暂停态下单步前进播放一步 */
export function stepReplayForward(state: IClientBase): void {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox) return;
    if (!sandbox.pausing) {
        state.emitTip('请先暂停录像播放再进行单步播放！');
        return;
    }
    void sandbox.step();
}

//#endregion
