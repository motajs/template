import { EventAsyncCanceler, IEventAsyncManager } from './types';

interface ITrackedAsyncTask {
    readonly cancel: EventAsyncCanceler | null;
    readonly tag: string | null;
}

export class EventAsyncManager implements IEventAsyncManager {
    /** 当前运行中的后台任务及取消回调与标签 */
    private readonly tasks: Map<Promise<unknown>, ITrackedAsyncTask> =
        new Map();

    size(): number {
        return this.tasks.size;
    }

    track(
        task: Promise<unknown>,
        cancel?: EventAsyncCanceler,
        tag?: string
    ): void {
        this.tasks.set(task, {
            cancel: cancel ?? null,
            tag: tag ?? null
        });
        task.then(
            () => {
                this.tasks.delete(task);
            },
            () => {
                this.tasks.delete(task);
            }
        );
    }

    async waitAll(excludeTags?: readonly string[]): Promise<void> {
        const excluded =
            excludeTags && excludeTags.length > 0 ? new Set(excludeTags) : null;
        while (this.tasks.size > 0) {
            const current: Promise<unknown>[] = [];
            for (const [task, info] of this.tasks) {
                if (excluded && info.tag && excluded.has(info.tag)) {
                    continue;
                }
                current.push(task);
            }
            if (current.length === 0) break;
            await Promise.allSettled(current);
        }
    }

    async stopAll(): Promise<void> {
        const entries = [...this.tasks.values()];
        this.tasks.clear();
        const pending: Promise<void>[] = [];
        for (const entry of entries) {
            if (!entry.cancel) continue;
            const res = entry.cancel();
            if (res) {
                pending.push(res);
            }
        }
        if (pending.length > 0) {
            await Promise.allSettled(pending);
        }
    }
}
