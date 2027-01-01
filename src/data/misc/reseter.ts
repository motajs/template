import { MapArea } from '@user/data-base';
import {
    FaceDirection,
    ignoreReplay,
    ISaveRead,
    IStateReseter,
    ReplayCommandWidth,
    SaveCompression
} from '@user/data-common';
import { ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import { buildEnemyPrefabsFromConfig } from '../enemy';
import { markFloorVisited } from '../hero/fly';
import { attachMapData } from '../map';
import {
    DEFAULT_RANDOM_SEED,
    getInitialRandomSeed,
    resetRandom
} from './random';
import { IShopPlugin } from '../plugin/shop';

export interface IStateResetOptions {
    /** 显式指定本局开局随机种子；省略时沿用 `core.init.seed ?? DEFAULT_RANDOM_SEED` */
    readonly seed?: number;
}

export interface ICoreStateReseter extends IStateReseter {
    /**
     * 注册重置钩子（例如渲染端用于清理幕布、图片覆盖层、天气、跟随者与撤回栈）
     * @param hook 重置回调
     * @returns 用于注销该钩子的清理函数
     */
    addResetHook(hook: () => void): () => void;

    /**
     * 将游戏状态重置为初始状态或指定存档数据：
     * 不传 `save` 时直接从已加载的配置文件与原始 Store 现算全部初始运行态，不依赖开局快照。
     * @param save 可选，存档数据映射；不传时从配置现算重置
     * @param compression 存档压缩等级，传入 `save` 时生效，默认为 `SaveCompression.HighCompression`
     */
    reset(
        save?: ReadonlyMap<string, unknown>,
        compression?: SaveCompression,
        options?: IStateResetOptions
    ): void;

    /**
     * 使用完整的 {@link ISaveRead} 对象重置游戏状态；不传时从配置现算初始状态
     * @param save 可选，包含数据与压缩等级的存档读取结果
     */
    resetFromSave(save?: ISaveRead<ReadonlyMap<string, unknown>> | null): void;
}

/**
 * 从 `mapStore` 和 `map-list` 原始配置重建全部楼层状态并建立 `compareWith` 压缩基准
 */
function rebuildMapsFromConfig(
    state: ICoreState,
    coreConfig: ICoreStateCoreConfig
): void {
    const mapList = state.loader.getConfig<string[]>('map-list') ?? [];
    state.maps.clear();
    state.maps.setMapList(mapList);

    const refMaps = new Map<string, Map<number, Uint32Array>>();
    for (const floorId of mapList) {
        const raw = state.mapStore.getMap(floorId);
        if (!raw) continue;
        const gameMap = state.maps.fromRaw(raw);
        if (!gameMap) continue;
        attachMapData(gameMap, raw);

        const layerRefs = new Map<number, Uint32Array>();
        for (const [zStr, arr] of Object.entries(raw.map)) {
            layerRefs.set(Number(zStr), new Uint32Array(arr));
        }
        refMaps.set(floorId, layerRefs);
    }

    state.maps.compareWith(refMaps);

    const areas = new Set<MapArea>();
    if (coreConfig.floorAreas.length > 0) {
        if (Array.isArray(coreConfig.floorAreas[0])) {
            for (const entry of coreConfig.floorAreas) {
                if (Array.isArray(entry) && entry.length > 0) {
                    areas.add(entry);
                }
            }
        } else {
            areas.add(coreConfig.floorAreas as MapArea);
        }
    }

    if (areas.size > 0) {
        state.maps.setArea(areas);
        state.maps.useAutoActivitor(true);
        state.maps.activeArea(coreConfig.init.hero.floorId);
    } else {
        state.maps.useAutoActivitor(false);
        for (const [, gameMap] of state.maps.iterateAllMaps()) {
            gameMap.setActiveStatus(true);
        }
    }
}

/**
 * 从 `coreConfig.init.shop` 重建商店初始状态
 */
function rebuildShopsFromConfig(
    state: ICoreState,
    coreConfig: ICoreStateCoreConfig
): void {
    const shopPlugin = state.getDataPlugin<IShopPlugin>('data-shop-plugin');
    if (!shopPlugin) return;
    const manager = shopPlugin.plugin.manager;
    const existingIds = [...manager.iterateShops()].map(([id]) => id);
    for (const id of existingIds) {
        manager.removeShop(id);
    }
    const initShops = coreConfig.init.shop ?? [];
    for (const conf of initShops) {
        const shop = shopPlugin.plugin.createShopState(conf.id);
        if (conf.currency) {
            shop.setCurrency(conf.currency);
        }
        if (conf.enabled) {
            shop.enable();
        } else {
            shop.disable();
        }
        for (const [itemNum, count] of conf.items) {
            shop.addItem(itemNum, count);
        }
        if (conf.prices) {
            for (const [itemNum, buyPrice, sellPrice] of conf.prices) {
                shop.setPrice(itemNum, buyPrice, sellPrice);
            }
        }
        manager.addShop(shop);
    }

    const quickShop = shopPlugin.plugin.quickShop;
    quickShop.clear();
    const initQuickShops = coreConfig.init.quickShops ?? [];
    for (const entry of initQuickShops) {
        quickShop.register(entry);
    }
}

export class CoreStateReseter implements ICoreStateReseter {
    /** 外部挂载的重置钩子（例如渲染端清理临时视觉与撤回栈） */
    private readonly resetHooks: Set<() => void> = new Set();

    constructor(private readonly state: ICoreState) {}

    addResetHook(hook: () => void): () => void {
        this.resetHooks.add(hook);
        return () => {
            this.resetHooks.delete(hook);
        };
    }

    /**
     * 直接依据已加载的核心配置与原始 Store 现算全部单局初始运行态
     */
    private resetFromConfig(options?: IStateResetOptions): void {
        const state = this.state;
        const coreConfig = state.loader.getConfig<ICoreStateCoreConfig>('core');
        if (!coreConfig) return;

        state.replaySystem.array.clearDisableFlag();
        state.replaySystem.disable();

        // 1. 重建全部楼层、参考基准与激活状态
        rebuildMapsFromConfig(state, coreConfig);

        // 2. 重建全部怪物原型与参考基准
        buildEnemyPrefabsFromConfig(state);

        // 3. 重置全局标志位为配置初始值并重置确定性随机种子
        state.flags.loadState(
            { fields: new Map(Object.entries(coreConfig.flag)) },
            SaveCompression.NoCompression
        );
        const initialSeed =
            typeof options?.seed === 'number' && Number.isFinite(options.seed)
                ? options.seed
                : (coreConfig.init.seed ?? DEFAULT_RANDOM_SEED);
        resetRandom(state, initialSeed);

        // 4. 重置商店状态
        rebuildShopsFromConfig(state, coreConfig);

        // 5. 重置勇士属性、背包、装备槽与坐标朝向（保持对象引用不变，所有钩子继续有效）
        const heroInit = coreConfig.init.hero;
        state.hero.getModifiableAttribute().loadState(
            {
                values: structuredClone(heroInit.attribute),
                modifiers: []
            },
            SaveCompression.NoCompression
        );
        state.hero.items.loadState(
            {
                items: [],
                equipStore: { equipments: [] }
            },
            SaveCompression.NoCompression
        );
        state.hero.equip.loadState(
            {
                equipped: new Map(),
                slots: [...heroInit.equipSlots]
            },
            SaveCompression.NoCompression
        );
        const initDir = heroInit.direction ?? FaceDirection.Down;
        state.hero.location.mover.setFaceDir(initDir);
        state.hero.location.mover.setMoveDir(initDir);
        state.hero.location.setPos(heroInit.x, heroInit.y);

        // 6. 清空录像记录（预留与 ReplaySystem 默认一致的初始容量，避免首次写入立即扩容）并初始化开局确定性元信息
        state.replaySystem.loadState(
            {
                length: 0,
                commandWidth: ReplayCommandWidth.Uint8,
                commandArray: new ArrayBuffer(1000 * 2),
                paramArray: new ArrayBuffer(10000),
                meta: {
                    name: coreConfig.name,
                    version: coreConfig.version,
                    seed: getInitialRandomSeed(state)
                }
            },
            SaveCompression.NoCompression
        );

        // 7. 触发外部/渲染端重置钩子（重置外观、跟随者、幕布、覆盖层、天气、撤回栈等）
        for (const hook of this.resetHooks) {
            hook();
        }

        // 8. 最后切入初始楼层，统一驱动怪物上下文、主地图渲染器、显伤与 BGM 更新，并标记初始层已到访
        const initFloor = state.maps.getMap(heroInit.floorId);
        state.hero.location.setFloor(initFloor, true);
        if (initFloor) {
            markFloorVisited(state, initFloor.floorId);
        }

        state.replaySystem.revert();
    }

    @ignoreReplay('Resetting game state does not record replay commands.')
    reset(
        save?: ReadonlyMap<string, unknown>,
        compression: SaveCompression = SaveCompression.HighCompression,
        options?: IStateResetOptions
    ): void {
        if (save) {
            this.state.loadState(save, compression);
            return;
        }
        this.resetFromConfig(options);
    }

    resetFromSave(save?: ISaveRead<ReadonlyMap<string, unknown>> | null): void {
        if (save) {
            this.state.loadState(save.data, save.compression);
            return;
        }
        this.reset();
    }
}
