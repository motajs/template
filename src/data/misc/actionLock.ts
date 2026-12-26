import { IStateBase } from '@user/data-base';

/** 按数据状态追踪当前活跃的显式行为锁定嵌套计数 */
const actionLockDepthMap = new WeakMap<IStateBase, number>();
/** 按数据状态追踪行为锁从 0 变为激活时的监听回调集合 */
const actionLockEnterListenersMap = new WeakMap<IStateBase, Set<() => void>>();

/**
 * 订阅玩家行为锁进入事件（锁定计数从 0 变为 1 时触发），返回取消订阅函数
 * @param state 数据层状态对象
 * @param listener 进入行为锁时执行的回调
 */
export function onActionLockEnter(
    state: IStateBase,
    listener: () => void
): () => void {
    let listeners = actionLockEnterListenersMap.get(state);
    if (!listeners) {
        listeners = new Set();
        actionLockEnterListenersMap.set(state, listeners);
    }
    listeners.add(listener);
    return () => {
        const current = actionLockEnterListenersMap.get(state);
        if (!current) return;
        current.delete(listener);
        if (current.size === 0) {
            actionLockEnterListenersMap.delete(state);
        }
    };
}

/**
 * 显式增加一层玩家行为锁（可嵌套，需与 `unlockAction` 成对调用）
 * @param state 数据层状态对象
 */
export function lockAction(state: IStateBase): void {
    const depth = actionLockDepthMap.get(state) ?? 0;
    actionLockDepthMap.set(state, depth + 1);
    if (depth === 0) {
        const listeners = actionLockEnterListenersMap.get(state);
        if (listeners) {
            for (const fn of [...listeners]) {
                fn();
            }
        }
    }
}

/**
 * 释放一层由 `lockAction` 增加的玩家行为锁
 * @param state 数据层状态对象
 */
export function unlockAction(state: IStateBase): void {
    const depth = actionLockDepthMap.get(state) ?? 0;
    if (depth <= 1) {
        actionLockDepthMap.delete(state);
    } else {
        actionLockDepthMap.set(state, depth - 1);
    }
}

/**
 * 判断当前是否处于显式行为锁定状态（如开门动画、道具动画或自定义异步动作期间）
 * @param state 数据层状态对象
 */
export function isActionLockActive(state: IStateBase): boolean {
    return (actionLockDepthMap.get(state) ?? 0) > 0;
}

/**
 * 在玩家行为锁定期间执行同步或异步动作，动作结束或异常后自动释放锁（支持嵌套调用）
 * @param state 数据层状态对象
 * @param action 需在锁保护下执行的回调
 */
export function withLockedAction<T>(
    state: IStateBase,
    action: () => Promise<T> | T
): Promise<T> {
    lockAction(state);
    return Promise.resolve()
        .then(action)
        .finally(() => {
            unlockAction(state);
        });
}
