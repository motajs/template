import { logger } from '@motajs/common';
import { LoadDataType } from '@motajs/loader';
import { IMapRawData } from '@user/data-common';
import {
    ICoreStateCoreConfig,
    IMotaDataLoader,
    IMotaDataLoaderHooks,
    PrefixedJSONCProcessor
} from '@user/data-state';

export interface IDefaultDataLoaderHook extends IMotaDataLoaderHooks {
    /**
     * 等待所有已注册的地图自定义加载任务全部完成
     */
    waitLoaded(): Promise<void>;

    /**
     * 获取所有已加载的地图原始数据
     */
    getLoadedMaps(): readonly IMapRawData[];
}

export class DefaultDataLoaderHook implements IDefaultDataLoaderHook {
    /** 当前已加载完成的地图 */
    private readonly loadedMaps: IMapRawData[] = [];
    /** 等待全部地图任务完成的 Promise */
    private pendingLoad: Promise<void> = Promise.resolve();

    waitLoaded(): Promise<void> {
        return this.pendingLoad;
    }

    getLoadedMaps(): readonly IMapRawData[] {
        return this.loadedMaps;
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

        const processor = new PrefixedJSONCProcessor<IMapRawData>(
            '// --- SYSTEM PREFIX END --- //'
        );
        const tasks: Promise<IMapRawData>[] = [];
        for (const floorId of mapList) {
            const task = loader.addCustomContent<
                IMapRawData,
                LoadDataType.Text
            >({
                identifier: `map:${floorId}`,
                url: `content/${coreConfig.content.mapsDir}/${floorId}.jsonc`,
                dataType: LoadDataType.Text,
                processor
            });
            tasks.push(task);
        }
        this.pendingLoad = Promise.all(tasks).then(maps => {
            this.loadedMaps.length = 0;
            this.loadedMaps.push(...maps);
        });
    }
}
