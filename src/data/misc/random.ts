import { ISaveableContent, SaveCompression } from '@user/data-common';
import { IStateBase } from '@user/data-base';

/** 默认确定性随机种子 */
export const DEFAULT_RANDOM_SEED = 123456789;

export interface ISeededRandomSave {
    /** 当前 32 位内部随机状态种子 */
    readonly seed: number;
    /** 开局确定的 32 位初始随机种子（用于读档后再导出录像或从头回放时还原确定性初始状态） */
    readonly initialSeed?: number;
}

/**
 * 可存档的确定性伪随机数生成器（Mulberry32）。
 * 同一种子在任意环境与录像回放中均产生完全一致的随机序列。
 */
export class SeededRandom implements ISaveableContent<ISeededRandomSave> {
    private seed: number;
    private initialSeed: number;

    constructor(seed: number = DEFAULT_RANDOM_SEED) {
        const normalized = seed >>> 0;
        this.seed = normalized;
        this.initialSeed = normalized;
    }

    /** 获取当前内部种子 */
    getSeed(): number {
        return this.seed;
    }

    /** 获取开局初始种子 */
    getInitialSeed(): number {
        return this.initialSeed;
    }

    /** 设置内部种子（归一化为无符号 32 位整数），并同步记录为开局初始种子 */
    setSeed(seed: number): void {
        const normalized = seed >>> 0;
        this.seed = normalized;
        this.initialSeed = normalized;
    }

    /** 生成 `[0, 1)` 区间内的确定性均匀分布浮点数 */
    nextFloat(): number {
        this.seed = (this.seed + 0x6d2b79f5) >>> 0;
        let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /**
     * 生成确定性随机数：
     * - 传入正整数 `max` 时返回 `[0, floor(max) - 1]` 区间整数；
     * - 省略或 `max <= 0` 时返回 `[0, 1)` 区间浮点数。
     */
    next(max?: number): number {
        const value = this.nextFloat();
        if (max !== undefined && max > 0) {
            return Math.floor(value * Math.floor(max));
        }
        return value;
    }

    saveState(_compression?: SaveCompression): ISeededRandomSave {
        return { seed: this.seed, initialSeed: this.initialSeed };
    }

    loadState(state: ISeededRandomSave): void {
        if (typeof state?.seed === 'number' && Number.isFinite(state.seed)) {
            this.seed = state.seed >>> 0;
        } else {
            this.seed = DEFAULT_RANDOM_SEED;
        }
        if (
            typeof state?.initialSeed === 'number' &&
            Number.isFinite(state.initialSeed)
        ) {
            this.initialSeed = state.initialSeed >>> 0;
        } else {
            this.initialSeed = this.seed;
        }
    }
}

/** 按数据端状态对象隔离的确定性随机流映射 */
const stateRandomMap = new WeakMap<object, SeededRandom>();

/**
 * 获取绑定到指定状态对象的确定性随机数生成器（不存在时自动创建）
 * @param state 数据端状态对象
 */
export function getSeededRandom(state: IStateBase): SeededRandom {
    let random = stateRandomMap.get(state);
    if (!random) {
        random = new SeededRandom(DEFAULT_RANDOM_SEED);
        stateRandomMap.set(state, random);
    }
    return random;
}

/**
 * 使用绑定到状态对象的确定性随机流生成下一个随机数
 * @param state 数据端状态对象
 * @param max 正整数上限（不含），省略时返回 `[0, 1)` 浮点
 */
export function nextRandom(state: IStateBase, max?: number): number {
    return getSeededRandom(state).next(max);
}

/**
 * 重置绑定到状态对象的确定性随机种子
 * @param state 数据端状态对象
 * @param seed 新种子，缺省使用默认种子
 */
export function resetRandom(
    state: IStateBase,
    seed: number = DEFAULT_RANDOM_SEED
): void {
    getSeededRandom(state).setSeed(seed);
}

/**
 * 获取当前局的开局初始随机种子
 * @param state 数据端状态对象
 */
export function getInitialRandomSeed(state: IStateBase): number {
    return getSeededRandom(state).getInitialSeed();
}
