import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    FaceDirection,
    FaceGroup,
    IEnemyAttr,
    IEnemyRawData,
    IFacedTileLocator,
    IHeroAttr,
    IItemRawData,
    ITileRawData
} from '@user/data-common';
import { ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import { ICombatWeakHandler, initializeEnemy } from './enemy';
import { initializeReplay } from './replay';
import { logger } from '@motajs/common';
import { DefaultHeroMoveTopImpl, DefaultPassPredicateImpl } from './hero';
import { DefaultDataLoaderHook, IDefaultDataLoaderHook } from './loader';
import { IDataMainPlugin } from './types';
import { initializeHooks } from './hook';

export class MainDataPlugin implements IDataMainPlugin {
    readonly id: string = 'main-data-plugin';
    readonly dataDeps: string[] = [];

    weak!: ICombatWeakHandler;

    /** 加载器钩子 */
    private readonly loaderHook: IDefaultDataLoaderHook =
        new DefaultDataLoaderHook();

    constructor(readonly heroFace: FaceGroup) {}

    awake(state: ICoreState): void {
        // 朝向组初始化
        const dir4 = new Dir4FaceHandler();
        const dir8 = new Dir8FaceHandler();
        state.faceManager.register(FaceGroup.Dir4, dir4);
        state.faceManager.registerById('dir4', dir4);
        state.faceManager.register(FaceGroup.Dir8, dir8);
        state.faceManager.registerById('dir8', dir8);

        // 寻路初始化
        const predicate = new DefaultPassPredicateImpl(state);
        state.pathfinding.finder.usePassPredicate(predicate);
        // 初始状态下勇士不在任何楼层，切换楼层后再具体设置
        state.pathfinding.finder.useMapLayer(null);
        state.pathfinding.useMover(state.hero.location.mover);

        // 勇士同步初始化
        const heroMoveTopImpl = new DefaultHeroMoveTopImpl(state);
        state.hero.location.mover.useTopImplementation(heroMoveTopImpl);

        // 加载
        state.loader.addHook(this.loaderHook);

        // 其他复杂初始化
        const enemyReturns = initializeEnemy(state);
        initializeReplay(state);
        initializeHooks(state);

        this.weak = enemyReturns.weak;

        // 存档初始化
        state.addSaveableContent('@system/hero', state.hero);
        state.addSaveableContent('@system/flags', state.flags);
        state.addSaveableContent('@system/maps', state.maps);
        state.addSaveableContent('@system/enemy', state.enemyManager);
        state.addSaveableContent('@system/replay', state.replaySystem);
    }

    async initialize(): Promise<void> {}

    async afterLoad(state: ICoreState): Promise<void> {
        // 进行勇士的加载后初始化
        const coreConfig = state.loader.getConfig<ICoreStateCoreConfig>('core');
        if (!coreConfig) {
            logger.error(79, 'Data');
            return;
        }

        // 注册图块、怪物与道具原始数据
        const tiles = state.loader.getConfig<ITileRawData[]>('tile') ?? [];
        for (const tile of tiles) {
            state.tileStore.addTile(tile);
        }
        const enemies =
            state.loader.getConfig<IEnemyRawData<IEnemyAttr>[]>('enemy') ?? [];
        for (const enemy of enemies) {
            state.enemyStore.addEnemy(enemy);
        }
        const items =
            state.loader.getConfig<IItemRawData<IHeroAttr>[]>('item') ?? [];
        for (const item of items) {
            state.itemStore.addItem(item);
        }

        // 注册并初始化所有楼层地图
        const mapList = state.loader.getConfig<string[]>('map-list') ?? [];
        state.maps.setMapList(mapList);
        for (const map of this.loaderHook.getLoadedMaps()) {
            state.mapStore.addMap(map);
            state.maps.fromRaw(map);
        }
        if (coreConfig.floorAreas.length > 0) {
            state.maps.setArea(new Set([coreConfig.floorAreas]));
        }

        const dir = state.faceManager.get(this.heroFace);
        if (!dir) {
            logger.error(80);
            return;
        }
        state.hero.createAttribute(coreConfig.init.hero.attribute);
        const location: IFacedTileLocator = {
            x: coreConfig.init.hero.x,
            y: coreConfig.init.hero.y,
            direction: FaceDirection.Down
        };
        state.hero.createLocation(location, dir);
        const initFloor = state.maps.getMap(coreConfig.init.hero.floorId);
        state.hero.location.setFloor(initFloor);
    }
}
