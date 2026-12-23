import { IClientBase } from '@user/client-base';
import { IReplaySandbox, SaveCompression } from '@user/data-common';
import { isNil } from 'lodash-es';

/** 录像回放可选倍速档位 */
export const REPLAY_SPEEDS: readonly number[] = [0.2, 0.5, 1, 2, 3, 6, 12, 24];
/** 录像回放 1–6 数字快捷键对应的预设倍速 */
export const REPLAY_PRESET_SPEEDS: readonly number[] = [1, 2, 3, 6, 12, 24];

/** 默认回放快照栈最大容量（与自动存档默认上限对齐） */
const DEFAULT_REWIND_STACK_SIZE = 50;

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

class ReplayRewindController {
    readonly stack: ReplayRewindStack = new ReplayRewindStack();

    /** 当前是否正在执行回退重建沙箱（避免触发清空快照栈） */
    rewinding: boolean = false;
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

        if (!this.rewinding) {
            const baseline = this.state.saveState(
                SaveCompression.NoCompression
            );
            this.stack.reset(sandbox.getReplayed(), baseline);
        }

        this.sandboxHook = sandbox.addHook({
            onStep: async () => {
                if (this.rewinding) return;
                const snapshot = this.state.saveState(
                    SaveCompression.NoCompression
                );
                this.stack.record(sandbox.getReplayed(), snapshot);
            },
            onPauseReplay: () => {
                if (this.rewinding) return;
                const snapshot = this.state.saveState(
                    SaveCompression.NoCompression
                );
                this.stack.record(sandbox.getReplayed(), snapshot);
            }
        });
    }

    private onSandboxReleased(): void {
        this.sandboxHook?.unload();
        this.sandboxHook = null;
        if (!this.rewinding) {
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
    const target = Math.max(base, current - Math.max(1, Math.floor(steps)));
    if (target >= current) {
        state.emitTip('已在回放起点，无法继续回退！');
        return false;
    }

    const checkpoint = ctrl.stack.findNearest(target);
    if (!checkpoint) {
        state.emitTip('没有可用的回退快照！');
        return false;
    }

    const route = sandbox.route;
    const prevSpeed = sandbox.speed;

    ctrl.rewinding = true;
    ctrl.stack.trimAfter(target);

    // 恢复最近锚点快照并重建沙箱（保留快照栈与剩余未播尾段）
    state.loadState(checkpoint.snapshot, SaveCompression.NoCompression);
    const nextSandbox = state.replaySystem.createReplaySandbox({
        route,
        reseter: { reset: () => {} },
        startIndex: checkpoint.stepIndex
    });

    if (checkpoint.stepIndex < target) {
        state.heroRenderer.setSkipAnimate(true);
        state.doorRenderer.setSkipAnimate(true);
        state.dynamicTileRenderer.setSkipAnimate(true);
        await nextSandbox.playTo(target);
        state.heroRenderer.setSkipAnimate(false);
        state.doorRenderer.setSkipAnimate(false);
        state.dynamicTileRenderer.setSkipAnimate(false);

        const targetSnapshot = state.saveState(SaveCompression.NoCompression);
        ctrl.stack.record(nextSandbox.getReplayed(), targetSnapshot);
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
