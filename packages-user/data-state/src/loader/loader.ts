import {
    ILoadManager,
    ILoadTask,
    ILoadTaskStarter,
    LoadDataType,
    LoadTask
} from '@motajs/loader';
import {
    ICustomContentInit,
    IMotaDataLoader,
    IMotaDataLoaderHooks
} from './types';
import { PrefixedJSONCProcessor } from './jsoncProcessor';
import { ICoreStateCoreConfig } from '../common';
import { Hookable, HookController, IHookController } from '@motajs/common';
import { dataStateLogger } from '../logger';

export class MotaDataLoader
    extends Hookable<IMotaDataLoaderHooks>
    implements IMotaDataLoader
{
    /** 加载完毕时兑现的 `Promise` */
    private loadedPromise: Promise<void>;
    /** 调用以使 `loadedPromise` 兑现 */
    private loadResolve: () => void;
    /** 当前是否正在加载 */
    private loading: boolean = false;
    /** 当前是否已经加载完毕 */
    private dataLoaded: boolean = false;

    /** 核心配置文件路径 */
    private coreConfigs: Map<string, string> = new Map();
    /** 额外配置对象的路径 */
    private extraConfigs: Map<string, string> = new Map();
    /** 配置文件列表 */
    private configMap: Map<string, any> = new Map();

    /** 自定义加载任务 */
    private customTask: Set<ILoadTask<LoadDataType, unknown>> = new Set();

    constructor(
        readonly manager: ILoadManager,
        readonly starter: ILoadTaskStarter
    ) {
        super();
        const { promise, resolve } = Promise.withResolvers<void>();
        this.loadedPromise = promise;
        this.loadResolve = resolve;
    }

    protected createController(
        hook: Partial<IMotaDataLoaderHooks>
    ): IHookController<IMotaDataLoaderHooks> {
        return new HookController(this, hook);
    }

    addCoreConfig(identifier: string, url: string): void {
        this.coreConfigs.set(identifier, url);
    }

    addExtraConfig(identifier: string, url: string): void {
        this.extraConfigs.set(identifier, url);
    }

    addCustomContent<T, L extends LoadDataType>(
        init: ICustomContentInit<T, L>
    ): Promise<T> {
        const task = new LoadTask<L, T>({
            identifier: init.identifier,
            url: this.resolveURL(init.url),
            dataType: init.dataType
        });
        task.setProcessor(init.processor);
        task.setStarter(this.starter);
        this.customTask.add(task);
        return task.loaded();
    }

    addCustomTask<T>(task: ILoadTask<LoadDataType, T>): Promise<T> {
        this.customTask.add(task);
        return task.loaded();
    }

    /**
     * 解析加载路径，统一从静态资源根目录加载
     * @param url 加载路径
     */
    private resolveURL(url: string) {
        const base = import.meta.env?.BASE_URL ?? '';
        return `${base}${url}`;
    }

    async *start(): AsyncIterable<number> {
        if (this.loading || this.dataLoaded) return;
        this.loading = true;

        // 首先加载核心配置
        const processor = new PrefixedJSONCProcessor<ICoreStateCoreConfig>(
            '// --- SYSTEM PREFIX END --- //'
        );
        const corePromises: Promise<void>[] = [];
        for (const [id, url] of this.coreConfigs) {
            const coreTask = new LoadTask<
                LoadDataType.Text,
                ICoreStateCoreConfig
            >({
                identifier: id,
                url: this.resolveURL(url),
                dataType: LoadDataType.Text
            });
            coreTask.setProcessor(processor);
            coreTask.setStarter(this.starter);
            this.manager.addTask(coreTask);
            const promise = coreTask.loaded().then(obj => {
                if (this.configMap.has(id)) {
                    dataStateLogger.error(3, id);
                    return;
                }
                this.configMap.set(id, obj);
            });
            corePromises.push(promise);
        }
        yield* this.manager.load();
        await Promise.all(corePromises);

        await Promise.all(
            this.forEachHook(hook => hook.onCoreConfigLoaded?.(this))
        );

        // 然后加载其他配置文件
        const extraPromises: Promise<void>[] = [];
        for (const [id, url] of this.extraConfigs) {
            const task = new LoadTask({
                identifier: id,
                url: this.resolveURL(`content/${url}`),
                dataType: LoadDataType.Text
            });
            task.setProcessor(processor);
            task.setStarter(this.starter);
            this.manager.addTask(task);
            const promise = task.loaded().then(obj => {
                if (this.configMap.has(id)) {
                    dataStateLogger.error(3, id);
                    return;
                }
                this.configMap.set(id, obj);
            });
            extraPromises.push(promise);
        }

        yield* this.manager.load();
        await Promise.all(extraPromises);

        await Promise.all(
            this.forEachHook(hook => hook.onExtraConfigLoaded?.(this))
        );

        const customPromises: Promise<unknown>[] = [];
        for (const task of this.customTask) {
            this.manager.addTask(task);
            customPromises.push(task.loaded());
        }

        yield* this.manager.load();
        await Promise.all(customPromises);

        this.dataLoaded = true;
        this.loadResolve();
    }

    getConfig<T>(identifier: string): T | null {
        return this.configMap.get(identifier) ?? null;
    }

    setConfig(identifier: string, config: unknown): void {
        this.configMap.set(identifier, config);
    }

    loaded(): Promise<void> {
        return this.loadedPromise;
    }
}
