import { logger } from '@motajs/common';
import { LoadDataType } from '@motajs/loader';
import { GameEventGroupRaw, IMapRawData } from '@user/data-common';
import {
    ICoreStateCoreConfig,
    IMotaDataLoader,
    IMotaDataLoaderHooks,
    PrefixedJSONCProcessor
} from '@user/data-state';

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
            logger.error(69, 'Data');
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

        this.pendingLoad = Promise.all([
            Promise.all(mapTasks),
            Promise.all(eventTasks)
        ]).then(([maps, events]) => {
            this.loadedMaps.length = 0;
            this.loadedMaps.push(...maps);
            this.loadedEvents.length = 0;
            this.loadedEvents.push(...events);
        });
    }
}
