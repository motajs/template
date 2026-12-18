import { EventAsyncCanceler, IEventAsyncManager } from './types';

export class EventAsyncManager implements IEventAsyncManager {
    /** 当前运行中的后台任务及取消回调 */
    private readonly tasks: Map<Promise<unknown>, EventAsyncCanceler | null> =
        new Map();

    size(): number {
        return this.tasks.size;
    }

    track(task: Promise<unknown>, cancel?: EventAsyncCanceler): void {
        this.tasks.set(task, cancel ?? null);
        task.then(
            () => {
                this.tasks.delete(task);
            },
            () => {
                this.tasks.delete(task);
            }
        );
    }

    async waitAll(): Promise<void> {
        while (this.tasks.size > 0) {
            const current = [...this.tasks.keys()];
            await Promise.allSettled(current);
        }
    }

    async stopAll(): Promise<void> {
        const cancelers = [...this.tasks.values()];
        this.tasks.clear();
        const pending: Promise<void>[] = [];
        for (const cancel of cancelers) {
            if (!cancel) continue;
            const res = cancel();
            if (res) {
                pending.push(res);
            }
        }
        if (pending.length > 0) {
            await Promise.allSettled(pending);
        }
    }
}
