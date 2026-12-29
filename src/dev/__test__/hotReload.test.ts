import { StatementType } from '@motajs/anon-tokyo';
import { WebLoadStarter } from '@motajs/loader';
import {
    Dir4FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    GameEventGroupRaw,
    IEnemyAttr,
    IEnemyRawData,
    IHeroAttr,
    IItemRawData,
    IMapRawData,
    ITileRawData,
    ItemCategory,
    SaveCompression,
    TileType
} from '@user/data-common';
import {
    CoreState,
    ICoreState,
    ICoreStateCoreConfig,
    QuickShopTargetType
} from '@user/data-state';
import { initializeEnemy } from '@/data/enemy';
import { createEventRegistrations } from '@/data/event';
import { CoreStateReseter } from '@/data/misc';
import { DataShopPlugin, IShopPlugin } from '@/data/plugin/shop';
import { initializeReplay } from '@/data/replay';
import { describe, expect, it, vi } from 'vitest';
import {
    applyCoreConfigHotReload,
    applyCustomEventsHotReload,
    applyEnemyHotReload,
    applyEventGroupHotReload,
    applyItemHotReload,
    applyMapHotReload,
    applyTileHotReload,
    parsePrefixedJsonc
} from '../hotReloadCore';

vi.hoisted(() => {
    Map.prototype.getOrInsert ??= function <K, V>(
        this: Map<K, V>,
        key: K,
        value: V
    ): V {
        const existing = this.get(key);
        if (existing !== undefined) return existing;
        this.set(key, value);
        return value;
    };
    Map.prototype.getOrInsertComputed ??= function <K, V>(
        this: Map<K, V>,
        key: K,
        callback: (key: K) => V
    ): V {
        const existing = this.get(key);
        if (existing !== undefined) return existing;
        const value = callback(key);
        this.set(key, value);
        return value;
    };
});

function createHeroAttr(): IHeroAttr {
    return {
        name: '勇士',
        level: 1,
        hpmax: 1000,
        hp: 1000,
        mana: 0,
        manamax: 100,
        atk: 10,
        def: 10,
        mdef: 0,
        money: 0,
        exp: 0
    };
}

function createCoreConfig(): ICoreStateCoreConfig {
    return {
        name: 'hot-test',
        title: '热重载测试',
        version: '3.0-test',
        levelChoose: [],
        floorAreas: [],
        content: {
            defaults: {
                enemyDefault: 'defaults/enemy.jsonc',
                itemDefault: 'defaults/item.jsonc',
                mapDefault: 'defaults/map.jsonc',
                tileDefault: 'defaults/tile.jsonc'
            },
            mapsDir: 'maps',
            mapListDir: 'maps/.list.jsonc',
            eventsDir: 'events',
            eventListDir: 'events/.list.jsonc',
            enemyDir: 'enemy.jsonc',
            itemDir: 'item.jsonc',
            itemEffectDir: 'item.ts',
            tileDir: 'tile.jsonc'
        },
        init: {
            startEvent: '',
            hero: {
                x: 0,
                y: 0,
                floorId: 'F0',
                direction: FaceDirection.Down,
                equipSlots: ['weapon'],
                attribute: createHeroAttr()
            },
            shop: [],
            quickShops: []
        },
        flag: {
            flyNearStair: false,
            flyRecordLocation: false,
            itemHint: false,
            enableNegativeDamage: false,
            betweenDamageMax: false,
            enablePick: false,
            ignoreChangeFLoor: false,
            allowDeadZone: false,
            enableTeleport: true,
            enableRouteFolding: false,
            enableTeleportMerge: false
        },
        levelUp: []
    };
}

function createTile(num: number, id: string, type: TileType): ITileRawData {
    return {
        num,
        id,
        type,
        eventPass: true,
        pass: { onlyEvents: false, outPass: 15, inPass: 15 },
        canBreak: false,
        canFreeze: false,
        translucence: false,
        faceIds: [],
        events: {}
    };
}

function createEnemyRaw(
    num: number,
    name: string,
    hp: number
): IEnemyRawData<IEnemyAttr> {
    return {
        num,
        attribute: {
            name,
            hp,
            atk: 20,
            def: 5,
            money: 1,
            exp: 1,
            point: 0,
            guard: new Set()
        },
        special: {}
    };
}

function createItemRaw(num: number, name: string): IItemRawData<IHeroAttr> {
    return {
        num,
        category: ItemCategory.Pick,
        name,
        text: '',
        hideInToolbox: false
    };
}

function createMapRaw(floorId: string, cells: number[]): IMapRawData {
    return {
        floorId,
        title: '第 0 层',
        width: 4,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        ratio: 1,
        map: { 0: cells },
        layerAlias: { 0: 'event' },
        events: { 0: {} },
        tileEvents: { 0: {} }
    };
}

function createTestState(): ICoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'content/core.jsonc',
        dataPlugins: [new DataShopPlugin()],
        events: createEventRegistrations()
    });
    state.awake();

    const dir4 = new Dir4FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.addSaveableContent('@system/maps', state.maps);
    state.addSaveableContent('@system/enemy', state.enemyManager);
    state.addSaveableContent('@system/hero', state.hero);
    state.addSaveableContent('@system/flags', state.flags);
    state.addSaveableContent('@system/replay', state.replaySystem);

    const tiles: ITileRawData[] = [
        createTile(1, 'ground', TileType.Terrain),
        createTile(71, 'redGem', TileType.Item),
        createTile(75, 'redPotion', TileType.Item),
        createTile(127, 'greenSlime', TileType.Enemy),
        createTile(128, 'redSlime', TileType.Enemy)
    ];
    for (const tile of tiles) {
        state.tileStore.addTile(tile);
    }

    const enemies = [
        createEnemyRaw(127, '绿头怪', 50),
        createEnemyRaw(128, '红头怪', 80)
    ];
    for (const enemy of enemies) {
        state.enemyStore.addEnemy(enemy);
    }

    const items = [createItemRaw(71, '红宝石'), createItemRaw(75, '红血瓶')];
    for (const item of items) {
        state.itemStore.addItem(item);
    }

    const rawMap = createMapRaw(
        'F0',
        [0, 0, 127, 75, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    );
    state.mapStore.addMap(rawMap);

    const coreConfig = createCoreConfig();
    state.loader.setConfig('core', coreConfig);
    state.loader.setConfig('map-list', ['F0']);
    state.loader.setConfig('tile', tiles);
    state.loader.setConfig('enemy', enemies);
    state.loader.setConfig('item', items);

    state.hero.createAttribute(coreConfig.init.hero.attribute);
    state.hero.createLocation(
        { x: 0, y: 0, direction: FaceDirection.Down },
        dir4
    );
    initializeReplay(state);
    initializeEnemy(state);
    const reseter = new CoreStateReseter(state);
    reseter.reset();
    return state;
}

describe('dev hot reload', () => {
    // 验证带系统前缀与单行注释的 JSONC 解析，并在语法错误时安全返回 null
    it('parses prefixed jsonc and returns null on syntax error', async () => {
        const valid = [
            '// Type: test',
            '// --- SYSTEM PREFIX END --- //',
            '{',
            '    // comment',
            '    "hp": 100',
            '}'
        ].join('\n');
        expect(await parsePrefixedJsonc<{ hp: number }>(valid)).toEqual({
            hp: 100
        });
        expect(await parsePrefixedJsonc('{ invalid json')).toBeNull();
    });

    // 验证地图差异热重载保留已打怪与已吃血瓶进度、仅放入编辑器新增宝石，且存读档压缩基准一致
    it('diff-patches map blocks while preserving in-game progress and updating save reference', () => {
        const state = createTestState();
        const oldRaw = state.mapStore.getMap('F0')!;
        const gameMap = state.maps.getMap('F0')!;
        const eventLayer = gameMap.eventLayer!;

        // 模拟玩家局内打掉 (2,0) 的绿头怪并吃掉 (3,0) 的红血瓶
        eventLayer.removeBlock(2, 0);
        eventLayer.removeBlock(3, 0);
        expect(eventLayer.getBlock(2, 0)).toBe(0);
        expect(eventLayer.getBlock(3, 0)).toBe(0);

        // 编辑器仅在怪前面 (1,0) 放了一颗红宝石 (#71)，未改动 (2,0) 和 (3,0)
        const nextCells = [...oldRaw.map[0]];
        nextCells[1] = 71;
        const newRaw: IMapRawData = {
            ...oldRaw,
            title: '热重载测试层',
            map: { 0: nextCells }
        };

        const replayLenBefore = state.replaySystem.array.length;
        const result = applyMapHotReload(state, oldRaw, newRaw);

        expect(result.changedBlocks).toBe(1);
        expect(result.rebuilt).toBe(false);
        // 已打掉的怪与已吃的血瓶保持清空
        expect(eventLayer.getBlock(2, 0)).toBe(0);
        expect(eventLayer.getBlock(3, 0)).toBe(0);
        // 新放的红宝石立即出现
        expect(eventLayer.getBlock(1, 0)).toBe(71);
        expect(gameMap.title).toBe('热重载测试层');
        // 热重载不污染录像
        expect(state.replaySystem.array.length).toBe(replayLenBefore);

        // 基于更新后的参考基准做高压缩存读档往返，验证已打怪/已吃药与新宝石状态均保持
        const saved = state.saveState(SaveCompression.HighCompression);
        eventLayer.setBlock(127, 2, 0);
        eventLayer.setBlock(75, 3, 0);
        eventLayer.setBlock(0, 1, 0);
        state.loadState(saved, SaveCompression.HighCompression);

        expect(eventLayer.getBlock(2, 0)).toBe(0);
        expect(eventLayer.getBlock(3, 0)).toBe(0);
        expect(eventLayer.getBlock(1, 0)).toBe(71);
    });

    // 验证地图点事件与图块事件的差异热重载只替换改动坐标
    it('diff-patches map pointEvents and tileEvents cleanly', () => {
        const state = createTestState();
        const oldRaw = state.mapStore.getMap('F0')!;
        const gameMap = state.maps.getMap('F0')!;

        const targetIndex = 2 * oldRaw.width + 3;
        const newRaw: IMapRawData = {
            ...oldRaw,
            events: {
                0: {
                    [targetIndex]: { 0: 'hotPointEvent' }
                }
            },
            tileEvents: {
                0: {
                    [targetIndex]: { 5: 'hotTileEvent' }
                }
            }
        };

        const result = applyMapHotReload(state, oldRaw, newRaw);
        expect(result.changedPointEvents).toBe(1);
        expect(result.changedTileEvents).toBe(1);

        const view = gameMap.eventLayer!.event(3, 2)!;
        expect(view.get().get(0)).toBe('hotPointEvent');
    });

    // 验证怪物配置热重载仅更新被修改的怪物，保留未修改怪物的局内动态改动
    it('hot-reloads changed enemies while preserving untouched in-game enemy modifications', () => {
        const state = createTestState();
        const oldList =
            state.loader.getConfig<IEnemyRawData<IEnemyAttr>[]>('enemy') ?? [];

        // 模拟局内事件动态修改红头怪 (#128) 的血量
        state.enemyManager.modifyPrefabAttribute(128, prefab => {
            prefab.setAttribute('hp', 9999);
            return prefab;
        });

        // 编辑器仅把绿头怪 (#127) 的血量改为 777
        const newList = oldList.map(item =>
            item.num === 127
                ? {
                      ...item,
                      attribute: { ...item.attribute, hp: 777 }
                  }
                : item
        );

        const changed = applyEnemyHotReload(state, oldList, newList);
        expect(changed).toBe(1);
        expect(state.enemyManager.getPrefab(127)?.getAttribute('hp')).toBe(777);
        expect(state.enemyManager.getPrefab(128)?.getAttribute('hp')).toBe(
            9999
        );
    });

    // 验证事件 JSONC 与自定义脚本事件/表达式的热替换及已删除事件清理
    it('hot-reloads jsonc event groups and custom events with expression re-hydration', () => {
        const state = createTestState();
        const group: GameEventGroupRaw = {
            hotJsonEvent: {
                trigger: 'OnTouch',
                statements: [
                    {
                        type: StatementType.Call,
                        functionName: 'tip',
                        builtIn: true,
                        parameters: { text: { $expr: 'hot:msg' } as never }
                    }
                ]
            },
            tempRemovedEvent: {
                trigger: 'None',
                statements: []
            }
        };

        const customIds = new Set<string>(['hotCustomFn']);
        applyEventGroupHotReload(
            state,
            null,
            group,
            { 'hot:msg': () => 'v1' },
            customIds
        );
        expect(state.eventStore.getEvent('hotJsonEvent')).not.toBeNull();
        expect(state.eventStore.getEvent('tempRemovedEvent')).not.toBeNull();

        const shrunkGroup: GameEventGroupRaw = {
            hotJsonEvent: group.hotJsonEvent
        };
        applyEventGroupHotReload(
            state,
            group,
            shrunkGroup,
            { 'hot:msg': () => 'v1' },
            customIds
        );
        expect(state.eventStore.getEvent('tempRemovedEvent')).toBeNull();

        const loadedGroups = new Map<string, GameEventGroupRaw>([
            ['common', shrunkGroup]
        ]);
        const nextIds = applyCustomEventsHotReload(
            state,
            customIds,
            {
                hotCustomFn2: {
                    trigger: EventTrigger.OnTouch,
                    handler: () => 'ok'
                }
            },
            { 'hot:msg': () => 'v2' },
            loadedGroups
        );
        expect(nextIds.has('hotCustomFn2')).toBe(true);
        expect(state.eventStore.getEvent('hotCustomFn')).toBeNull();
        expect(state.eventStore.getEvent('hotCustomFn2')).not.toBeNull();
    });

    // 验证道具配置、item.ts 效果映射与图块配置热重载立即生效
    it('hot-reloads items, item.ts effects, and tiles', () => {
        const state = createTestState();
        const oldItems =
            state.loader.getConfig<IItemRawData<IHeroAttr>[]>('item') ?? [];
        const target = oldItems.find(item => item.num === 71)!;
        const newItems: IItemRawData<IHeroAttr>[] = [
            ...oldItems.filter(item => item.num !== 71),
            {
                ...target,
                name: '热重载红宝石',
                category: ItemCategory.Pick
            }
        ];

        applyItemHotReload(state, oldItems, newItems, {
            item071: {
                attrEffect(attr) {
                    attr.add('atk', 99);
                }
            }
        });

        const updatedItem = state.itemStore.getData(71)!;
        expect(updatedItem.name).toBe('热重载红宝石');
        expect(updatedItem.effect?.attrEffect).toBeDefined();

        const oldTiles = state.loader.getConfig<ITileRawData[]>('tile') ?? [];
        const sampleTile = oldTiles[0];
        const newTiles: ITileRawData[] = [
            {
                ...sampleTile,
                canBreak: !sampleTile.canBreak,
                type: TileType.Terrain
            },
            ...oldTiles.slice(1)
        ];
        applyTileHotReload(state, oldTiles, newTiles);
        expect(state.tileStore.getData(sampleTile.num)?.canBreak).toBe(
            !sampleTile.canBreak
        );
    });

    // 验证 core.jsonc 热重载同步更新快捷商店配置
    it('hot-reloads core.jsonc quickShops configuration', () => {
        const state = createTestState();
        const oldCore = state.loader.getConfig<ICoreStateCoreConfig>('core')!;
        const newCore: ICoreStateCoreConfig = {
            ...oldCore,
            init: {
                ...oldCore.init,
                quickShops: [
                    {
                        id: 'hotQuickShop',
                        title: '热重载商店',
                        type: QuickShopTargetType.Event,
                        target: 'common:shop',
                        enabled: true
                    }
                ]
            }
        };

        applyCoreConfigHotReload(state, oldCore, newCore);
        const shopPlugin = state.getDataPlugin<IShopPlugin>('data-shop-plugin');
        expect(shopPlugin?.plugin.quickShop.get('hotQuickShop')?.title).toBe(
            '热重载商店'
        );
    });
});
