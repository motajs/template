import {
    Hookable,
    HookController,
    IHookBase,
    IHookController
} from '@motajs/common';
import { IGameEventStore, shouldReplay } from '@user/data-common';
import { AnonTokyoInterpreter } from '@motajs/anon-tokyo';
import {
    EventExecuteMode,
    EventReduceMode,
    IGameEventExecutor,
    IBlockEventEnv,
    IBlockEventParam,
    IGameEventInvocation,
    IGameEventExecutorHooks
} from './types';
import { dataSystemLogger } from '../logger';

export class EventExecutor
    extends Hookable<IGameEventExecutorHooks>
    implements IGameEventExecutor
{
    mode: EventExecuteMode = EventExecuteMode.Normal;
    reduce: EventReduceMode = EventReduceMode.NoReduce;

    /** 中止代次，调用 abortAll 时自增，用于终止进行中的事件序列 */
    private abortEpoch: number = 0;
    /** 当前活跃的事件执行深度（用于支持嵌套事件执行并准确反映执行态） */
    private activeCount: number = 0;

    get executing(): boolean {
        return this.activeCount > 0;
    }

    constructor(
        readonly interpreter: AnonTokyoInterpreter,
        private readonly storeRef: () => IGameEventStore | null
    ) {
        super();
    }

    protected createController(
        hook: Partial<IHookBase>
    ): IHookController<IHookBase> {
        return new HookController(this, hook);
    }

    setMode(mode: EventExecuteMode): void {
        this.mode = mode;
    }

    setReduce(reduce: EventReduceMode): void {
        this.reduce = reduce;
    }

    /**
     * 折叠事件的原始返回值
     * @param mode 折叠模式
     * @param results 原始返回值
     */
    private reduceResults(mode: EventReduceMode, results: any[]): any {
        if (mode === EventReduceMode.OrReduce) {
            return results.reduce((prev, curr) => {
                if (typeof curr !== 'boolean') {
                    dataSystemLogger.warn(17, String(curr));
                }
                return prev || curr;
            }, false);
        } else if (mode === EventReduceMode.AndReduce) {
            return results.reduce((prev, curr) => {
                if (typeof curr !== 'boolean') {
                    dataSystemLogger.warn(17, String(curr));
                }
                return prev && curr;
            }, true);
        } else {
            return results;
        }
    }

    @shouldReplay('Executing event should be replayed.')
    execute<R = void>(
        events: IGameEventInvocation[],
        param: IBlockEventParam
    ): Promise<R> {
        this.activeCount++;
        return this.runExecute<R>(events, param).finally(() => {
            this.activeCount = Math.max(0, this.activeCount - 1);
        });
    }

    private async runExecute<R>(
        events: IGameEventInvocation[],
        param: IBlockEventParam
    ): Promise<R> {
        const epoch = this.abortEpoch;
        this.forEachHook(hook => hook.onBeforeExecuteEvent?.(events, param));
        // 事件执行
        const results: any[] = [];
        for (const invocation of events) {
            if (this.abortEpoch !== epoch) break;
            const id = invocation.id;
            const store = this.storeRef();
            if (!store) {
                dataSystemLogger.warn(16, id);
                continue;
            }
            const event = store.getEvent<IBlockEventParam, IBlockEventEnv, any>(
                id
            );
            if (!event) {
                dataSystemLogger.warn(16, id);
                continue;
            }
            if (event.trigger !== invocation.env.trigger) continue;

            const result = await event.execute(param, invocation.env);
            if (this.abortEpoch !== epoch) break;
            results.push(result);

            // 执行模式
            if (this.mode === EventExecuteMode.CutIfFalsy && !result) {
                break;
            } else if (this.mode === EventExecuteMode.CutIfTruthy && result) {
                break;
            }
        }

        const reduced = this.reduceResults(this.reduce, results);
        this.forEachHook(hook =>
            hook.onAfterExecuteEvent?.(events, param, reduced)
        );
        return reduced;
    }

    abortAll(): void {
        this.abortEpoch++;
        this.interpreter.abortAll();
    }
}
