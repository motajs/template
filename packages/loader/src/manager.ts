import { clamp } from 'lodash-es';
import { ILoadManager, ILoadManagerHooks, ILoadTask } from './types';
import { Hookable, HookController, IHookController } from '@motajs/common';
import { loaderLogger } from './logger';

interface ITaskProgressRecord {
    /** 已累计计入总进度的字节数 */
    readonly loaded: number;
    /** 已累计计入总进度的预期总字节数 */
    readonly total: number;
}

export class LoadManager
    extends Hookable<ILoadManagerHooks>
    implements ILoadManager
{
    /** 当前已经附着的加载任务 */
    private readonly attached: Map<ILoadTask, ITaskProgressRecord> = new Map();
    /** 当前已经加载完毕的任务 */
    readonly loadedTasks: Set<ILoadTask> = new Set();
    /** 当前已经添加的任务 */
    readonly addedTasks: Set<ILoadTask> = new Set();

    /** 总加载量 */
    private total: number = 0;
    /** 当前已经加载的字节数 */
    private loaded: number = 0;

    /** 下一次触发 `onProgress` 时兑现 */
    private nextPromise: Promise<void>;
    /** 兑现当前的 `nextPromise` */
    private nextResolve: () => void;

    constructor() {
        super();
        const { promise, resolve } = Promise.withResolvers<void>();
        this.nextPromise = promise;
        this.nextResolve = resolve;
    }

    protected createController(
        hook: Partial<ILoadManagerHooks>
    ): IHookController<ILoadManagerHooks> {
        return new HookController(this, hook);
    }

    addTask(task: ILoadTask) {
        this.addedTasks.add(task);
        task.addHook({
            onProgress: (loaded, total) => this.onProgress(task, loaded, total)
        });
    }

    async *load(): AsyncIterable<number> {
        for (const task of this.addedTasks) {
            if (!task.contentLoaded) {
                Array.fromAsync(task.start());
            }
        }
        while (true) {
            if (this.loadedTasks.size === this.addedTasks.size) {
                return;
            }
            await this.nextPromise;
            yield this.loaded;
        }
    }

    onProgress(task: ILoadTask, loaded: number, total: number): void {
        if (!this.addedTasks.has(task)) {
            loaderLogger.warn(2);
            return;
        }
        const safeLoaded = Math.max(0, loaded);
        const safeTotal = Math.max(0, total);
        const prev = this.attached.get(task) ?? { loaded: 0, total: 0 };
        const nextTotal = Math.max(prev.total, safeTotal, safeLoaded);
        const nextLoaded = task.contentLoaded
            ? Math.max(prev.loaded, safeLoaded, nextTotal)
            : Math.max(prev.loaded, safeLoaded);

        this.total += nextTotal - prev.total;
        this.loaded += nextLoaded - prev.loaded;
        this.attached.set(task, { loaded: nextLoaded, total: nextTotal });

        if (task.contentLoaded) {
            this.loadedTasks.add(task);
        }

        this.nextResolve();
        const { promise, resolve } = Promise.withResolvers<void>();
        this.nextPromise = promise;
        this.nextResolve = resolve;
    }

    getLoadedByte(): number {
        return this.loaded;
    }

    getTotalByte(): number {
        return this.total;
    }

    getLoadedTasks(): number {
        return this.loadedTasks.size;
    }

    getAddedTasks(): number {
        return this.addedTasks.size;
    }

    getTaskRatio(): number {
        if (this.addedTasks.size === 0) return 0;
        return clamp(this.loadedTasks.size / this.addedTasks.size, 0, 1);
    }

    getByteRatio(): number {
        if (this.total === 0) return 0;
        return clamp(this.loaded / this.total, 0, 1);
    }
}
