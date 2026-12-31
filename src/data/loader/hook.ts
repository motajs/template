import { LoadDataType } from '@motajs/loader';
import { GameEventGroupRaw, IMapRawData } from '@user/data-common';
import {
    ICoreStateCoreConfig,
    IMotaDataLoader,
    IMotaDataLoaderHooks,
    PrefixedJSONCProcessor
} from '@user/data-state';
import { dataLogger } from '../logger';

/**
 * 判断值是否为可递归合并的普通对象（排除数组与 null）
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null) return false;
    if (Array.isArray(value)) return false;
    return Object.getPrototypeOf(value) === Object.prototype;
}

/**
 * 将默认配置递归合并到原始配置对象上：显式字段始终覆盖默认值，仅补齐缺失字段
 */
export function mergeConfigDefaults<T>(
    raw: Partial<T>,
    defaults: Partial<T> | null | undefined
): T {
    if (!defaults || !isPlainObject(defaults) || !isPlainObject(raw)) {
        return raw as T;
    }
    const result: Record<string, unknown> = {};
    for (const [key, defVal] of Object.entries(defaults)) {
        if (defVal === undefined) continue;
        if (isPlainObject(defVal)) {
            result[key] = mergeConfigDefaults({}, defVal);
        } else if (Array.isArray(defVal)) {
            result[key] = [...defVal];
        } else {
            result[key] = defVal;
        }
    }
    for (const [key, rawVal] of Object.entries(raw)) {
        if (rawVal === undefined) continue;
        const baseVal = result[key];
        if (isPlainObject(rawVal) && isPlainObject(baseVal)) {
            result[key] = mergeConfigDefaults(rawVal, baseVal);
        } else {
            result[key] = rawVal;
        }
    }
    return result as T;
}

export interface IDefaultDataLoaderHook extends IMotaDataLoaderHooks {
    /**
     * 等待所有已注册的地图与事件自定义加载任务全部完成
     */
    waitLoaded(): Promise<void>;

    /**
     * 获取所有已加载的地图原始数据
     */
    getLoadedMaps(): readonly IMapRawData[];

    /**
     * 获取所有已加载的事件分组原始数据
     */
    getLoadedEvents(): readonly GameEventGroupRaw[];
}

export class DefaultDataLoaderHook implements IDefaultDataLoaderHook {
    /** 当前已加载完成的地图 */
    private readonly loadedMaps: IMapRawData[] = [];
    /** 当前已加载完成的事件分组 */
    private readonly loadedEvents: GameEventGroupRaw[] = [];
    /** 等待全部地图与事件任务完成的 Promise */
    private pendingLoad: Promise<void> = Promise.resolve();

    waitLoaded(): Promise<void> {
        return this.pendingLoad;
    }

    getLoadedMaps(): readonly IMapRawData[] {
        return this.loadedMaps;
    }

    getLoadedEvents(): readonly GameEventGroupRaw[] {
        return this.loadedEvents;
    }

    onCoreConfigLoaded(loader: IMotaDataLoader): Promise<void> {
        const coreConfig = loader.getConfig<ICoreStateCoreConfig>('core');
        if (!coreConfig) {
            dataLogger.error(1, 'Data');
            return Promise.resolve();
        }
        const content = coreConfig.content;
        loader.addExtraConfig('enemy', content.enemyDir);
        loader.addExtraConfig('item', content.itemDir);
        loader.addExtraConfig('map-list', content.mapListDir);
        if (content.eventListDir) {
            loader.addExtraConfig('event-list', content.eventListDir);
        }
        loader.addExtraConfig('tile', content.tileDir);
        const defaults = content.defaults;
        loader.addExtraConfig('enemy-default', defaults.enemyDefault);
        loader.addExtraConfig('item-default', defaults.itemDefault);
        loader.addExtraConfig('map-default', defaults.mapDefault);
        loader.addExtraConfig('tile-default', defaults.tileDefault);

        return Promise.resolve();
    }

    async onExtraConfigLoaded(loader: IMotaDataLoader): Promise<void> {
        const coreConfig = loader.getConfig<ICoreStateCoreConfig>('core');
        const mapList = loader.getConfig<string[]>('map-list');
        if (!coreConfig || !mapList) return;

        const mapProcessor = new PrefixedJSONCProcessor<IMapRawData>(
            '// --- SYSTEM PREFIX END --- //'
        );
        const mapTasks: Promise<IMapRawData>[] = [];
        for (const floorId of mapList) {
            const task = loader.addCustomContent<
                IMapRawData,
                LoadDataType.Text
            >({
                identifier: `map:${floorId}`,
                url: `content/${coreConfig.content.mapsDir}/${floorId}.jsonc`,
                dataType: LoadDataType.Text,
                processor: mapProcessor
            });
            mapTasks.push(task);
        }

        const eventList = loader.getConfig<string[]>('event-list') ?? [];
        const eventsDir = coreConfig.content.eventsDir;
        const eventTasks: Promise<GameEventGroupRaw>[] = [];
        if (eventsDir && eventList.length > 0) {
            const eventProcessor =
                new PrefixedJSONCProcessor<GameEventGroupRaw>(
                    '// --- SYSTEM PREFIX END --- //'
                );
            for (const groupName of eventList) {
                const task = loader.addCustomContent<
                    GameEventGroupRaw,
                    LoadDataType.Text
                >({
                    identifier: `event:${groupName}`,
                    url: `content/${eventsDir}/${groupName}.jsonc`,
                    dataType: LoadDataType.Text,
                    processor: eventProcessor
                });
                eventTasks.push(task);
            }
        }

        const mapDefaults =
            loader.getConfig<Partial<IMapRawData>>('map-default');
        this.pendingLoad = Promise.all([
            Promise.all(mapTasks),
            Promise.all(eventTasks)
        ]).then(([maps, events]) => {
            this.loadedMaps.length = 0;
            for (const map of maps) {
                this.loadedMaps.push(mergeConfigDefaults(map, mapDefaults));
            }
            this.loadedEvents.length = 0;
            this.loadedEvents.push(...events);
        });
    }
}
