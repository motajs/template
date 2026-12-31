import {
    IReplaySystem,
    ReplayCode,
    ReplayCommandResult,
    ReplayParamValue
} from '@user/data-common';

export interface IPassiveReplayHandleResult<T> {
    /** 被动录像步的校验与执行状态 */
    readonly status: ReplayCommandResult;
    /** 消费回调产出的结果值 */
    readonly value: T;
    /** 若需覆写二次录制写入的参数，可显式提供；缺省时按实际消费的参数重录 */
    readonly recordParams?: readonly ReplayParamValue[];
}

export type PassiveReplayConsumer<T> = (
    params: readonly ReplayParamValue[]
) => IPassiveReplayHandleResult<T> | Promise<IPassiveReplayHandleResult<T>>;

export interface IPassiveReplayConsumeResult<T> {
    /** 当前是否处于回放模式 */
    readonly replaying: boolean;
    /** 消费成功或忽略时返回的结果值，非回放模式或失败时为 undefined */
    readonly value: T | undefined;
}

/**
 * 若当前正在回放，则校验下一步被动录像指令码并交由消费回调处理；
 * 消费成功时按业务自录原则将真实消费结果同步重录至当前录像，再推进回放游标并触发 onStep 钩子
 * @param replay 录像系统
 * @param code 预期的被动录像指令码
 * @param consumer 被动录像参数消费回调
 */
export async function consumePassiveReplay<T>(
    replay: IReplaySystem,
    code: ReplayCode,
    consumer: PassiveReplayConsumer<T>
): Promise<IPassiveReplayConsumeResult<T>> {
    const sandbox = replay.sandbox;
    if (!sandbox || !sandbox.playing) {
        return { replaying: false, value: void 0 };
    }
    const handler = sandbox.getPassive();
    if (!handler) {
        return { replaying: true, value: void 0 };
    }
    if (handler.step.command !== code) {
        await handler.next(ReplayCommandResult.Failed);
        return { replaying: true, value: void 0 };
    }
    const result = await consumer(handler.step.params);
    if (
        result.status === ReplayCommandResult.Success &&
        sandbox.route !== replay.array
    ) {
        const params = result.recordParams ?? handler.step.params;
        replay.record(code, ...params);
    }
    await handler.next(result.status);
    if (result.status === ReplayCommandResult.Failed) {
        return { replaying: true, value: void 0 };
    }
    return { replaying: true, value: result.value };
}

/**
 * 可选消费指定的被动录像指令：仅当当前正处于回放中且下一步待消费的被动指令恰好匹配 `code` 时才消费并返回 `true`，
 * 否则无副作用返回 `false`（不触发错误日志）。适用于 `IgnoreChangeFloor` 等按条件出现的被动标记。
 */
export async function consumeOptionalPassiveReplay(
    replay: IReplaySystem,
    code: ReplayCode
): Promise<boolean> {
    const sandbox = replay.sandbox;
    if (!sandbox || !sandbox.playing) return false;
    const next = sandbox.peekPassive();
    if (!next || next.command !== code) return false;
    const res = await consumePassiveReplay<boolean>(replay, code, () => ({
        status: ReplayCommandResult.Success,
        value: true
    }));
    return Boolean(res.value);
}
