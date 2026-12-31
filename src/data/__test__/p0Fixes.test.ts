import { afterAll, describe, expect, it, vi } from 'vitest';
import {
    FlagSystem,
    HeroAttribute,
    HeroItems,
    PercentageModifier,
    ValueModifier
} from '@user/data-base';
import {
    IHeroAttr,
    IItemRawData,
    ItemCategory,
    ItemStore,
    SaveCompression,
    TileStore,
    TileType
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import {
    formatText,
    registerTextFunction,
    registerTextPlaceholder,
    resolveItemText,
    unregisterTextFunction,
    unregisterTextPlaceholder
} from '../misc/text';
import { PathfindingFloorHooks } from '../hook/path';
import { DataShopPlugin } from '../plugin/shop/plugin';
import { ShopTradeResult } from '../plugin/shop/types';
import { EnemyCombatHooks, EnemyPathfindingHooks } from '../enemy/hook';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: true });
    vi.stubGlobal('location', { origin: 'http://localhost' });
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

afterAll(() => {
    vi.unstubAllGlobals();
});

function createBaseAttr(): IHeroAttr {
    return {
        name: 'hero',
        level: 1,
        hp: 1000,
        hpmax: 1000,
        atk: 100,
        def: 80,
        mdef: 10,
        mana: 0,
        manamax: 0,
        money: 200,
        exp: 0
    };
}

function createFakeState() {
    const tileStore = new TileStore();
    const itemStore = new ItemStore<IHeroAttr>(tileStore);
    const flags = new FlagSystem();
    const add = vi.fn();
    const replaySystem = {
        array: { add },
        record: (code: number, ...params: unknown[]) => add(code, params),
        disable: vi.fn(),
        revert: vi.fn(),
        replaying: false
    };
    const baseState = {
        tileStore,
        itemStore,
        flags,
        replaySystem
    } as unknown as ICoreState;

    const attribute = new HeroAttribute<IHeroAttr>(createBaseAttr());
    attribute.registerModifier(
        '@system/value',
        () => new ValueModifier(0) as never
    );
    attribute.registerModifier(
        '@system/percentage',
        () => new PercentageModifier(0) as never
    );
    const items = new HeroItems<IHeroAttr>(baseState);
    const locationHooks = new Set<{ onSetFloor?: (map: unknown) => void }>();

    const heroMover = {
        getConfig: () => ({ ignoreTerrain: false }),
        clear: vi.fn()
    };

    const hero = {
        attribute,
        items,
        getModifiableAttribute: () => attribute,
        location: {
            x: 3,
            y: 5,
            floorId: 'sample0',
            mover: heroMover,
            map: {
                title: '主塔 1 层',
                floorId: 'sample0',
                ratio: 2,
                width: 13,
                height: 13,
                eventLayer: { id: 'event-layer-0' }
            },
            addHook: (hook: { onSetFloor?: (map: unknown) => void }) => {
                locationHooks.add(hook);
                return { dispose: () => locationHooks.delete(hook) };
            },
            triggerSetFloor: (map: unknown) => {
                locationHooks.forEach(h => h.onSetFloor?.(map));
            }
        }
    };

    const saveables = new Map<string, unknown>();
    const state = Object.assign(baseState, {
        hero,
        addSaveableContent: (id: string, content: unknown) => {
            saveables.set(id, content);
        },
        pathfinding: {
            finder: {
                useMapLayer: vi.fn()
            },
            interrupt: vi.fn().mockResolvedValue(undefined)
        },
        enemyContext: {
            clearCache: vi.fn()
        }
    }) as unknown as ICoreState & {
        hero: typeof hero;
        pathfinding: {
            finder: { useMapLayer: ReturnType<typeof vi.fn> };
            interrupt: ReturnType<typeof vi.fn>;
        };
    };

    return { state, tileStore, itemStore, flags, attribute, items, saveables };
}

describe('P0 text placeholder registry', () => {
    // 验证内置命名空间 hero、item、flag、floor、fn 与转义语法解析正确
    it('resolves built-in namespaces, function table, and escaped dollar signs', () => {
        const { state, tileStore, itemStore, flags, items } = createFakeState();
        tileStore.addTile({
            num: 21,
            id: 'yellowKey',
            events: {},
            type: TileType.Item,
            pass: { onlyEvents: false, inPass: 15, outPass: 15 },
            eventPass: true,
            translucence: false,
            faceIds: []
        });
        itemStore.addItem({
            num: 21,
            category: ItemCategory.Constant,
            name: '黄钥匙',
            text: '黄钥匙',
            hideInToolbox: false
        });
        items.addItem(21, 4);
        flags.setFieldValue('score', 99);

        registerTextFunction('mulAtk', (s, arg) => {
            const k = Number(arg ?? 1);
            return s.hero.attribute.getFinalAttribute('atk') * k;
        });
        registerTextPlaceholder('custom', key => `C:${key}`);

        const text = formatText(
            'HP=${hero:hp},POS=(${hero:x},${hero:y}),KEY=${item:yellowKey}/${item:21},FLAG=${flag:score},FL=${floor:title}x${floor:ratio},FN=${fn:mulAtk:3},CUSTOM=${custom:ok},RAW=\\${hero:hp},UNK=${none:x}',
            state
        );

        unregisterTextFunction('mulAtk');
        unregisterTextPlaceholder('custom');

        expect(text).toBe(
            'HP=1000,POS=(3,5),KEY=4/4,FLAG=99,FL=主塔 1 层x2,FN=300,CUSTOM=C:ok,RAW=${hero:hp},UNK=${none:x}'
        );
    });

    // 验证 resolveItemText 优先使用 effect.getText 并在回退 item.text 时展开占位符
    it('prefers effect.getText over item.text and formats placeholders', () => {
        const { state } = createFakeState();
        const dynamicItem: IItemRawData<IHeroAttr> = {
            num: 31,
            category: ItemCategory.Pick,
            name: '红宝石',
            text: '静态说明',
            hideInToolbox: false,
            effect: {
                getText: (_item, s) =>
                    `攻击+${(s as ICoreState).hero.location?.map?.ratio ?? 1}`
            }
        };
        const templateItem: IItemRawData<IHeroAttr> = {
            num: 32,
            category: ItemCategory.Pick,
            name: '蓝宝石',
            text: '当前防御 ${hero:def}',
            hideInToolbox: false
        };

        expect(resolveItemText(dynamicItem, state)).toBe('攻击+2');
        expect(resolveItemText(templateItem, state)).toBe('当前防御 80');
    });
});

describe('P0 pathfinding floor sync', () => {
    // 验证切换楼层时 PathfindingFloorHooks 自动同步寻路器目标图层
    it('updates pathfinder map layer on floor change and clears on null', () => {
        const { state } = createFakeState();
        const hook = new PathfindingFloorHooks(state);
        const layer = { id: 'layer-1' };

        hook.onSetFloor({ eventLayer: layer } as never);
        expect(state.pathfinding.interrupt).toHaveBeenCalledTimes(1);
        expect(state.pathfinding.finder.useMapLayer).toHaveBeenCalledWith(
            layer
        );

        hook.onSetFloor(null);
        expect(state.pathfinding.interrupt).toHaveBeenCalledTimes(2);
        expect(state.pathfinding.finder.useMapLayer).toHaveBeenLastCalledWith(
            null
        );
    });
});

describe('P0 shop plugin and trade system', () => {
    // 验证商店插件初始化自动绑定 manager 与 hero，买卖正确增减金币、商店库存与勇士背包，hasShop 拒绝空值
    it('binds manager and hero on awake and trades items accurately', () => {
        const { state, tileStore, itemStore, items, attribute } =
            createFakeState();
        tileStore.addTile({
            num: 21,
            id: 'yellowKey',
            events: {},
            type: TileType.Item,
            pass: { onlyEvents: false, inPass: 15, outPass: 15 },
            eventPass: true,
            translucence: false,
            faceIds: []
        });
        itemStore.addItem({
            num: 21,
            category: ItemCategory.Constant,
            name: '黄钥匙',
            text: '黄钥匙',
            hideInToolbox: false
        });

        const plugin = new DataShopPlugin();
        plugin.awake(state);

        expect(plugin.shop.manager).toBe(plugin.manager);
        expect(plugin.shop.hero).toBe(state.hero);
        expect(plugin.manager.hasShop('missing')).toBe(false);

        const shop = plugin.createShopState('shop1');
        shop.enable();
        shop.addItem('yellowKey', 5);
        shop.setPrice('yellowKey', 20, 10);
        plugin.manager.addShop(shop);
        expect(plugin.manager.hasShop('shop1')).toBe(true);

        plugin.shop.openShop(shop);

        const buyRes = plugin.shop.buyItem('yellowKey', 3);
        expect(buyRes).toBe(ShopTradeResult.Success);
        expect(attribute.getBaseAttribute('money')).toBe(140);
        expect(shop.getCount('yellowKey')).toBe(2);
        expect(items.itemCount('yellowKey')).toBe(3);

        const sellRes = plugin.shop.sellItem('yellowKey', 2);
        expect(sellRes).toBe(ShopTradeResult.Success);
        expect(attribute.getBaseAttribute('money')).toBe(160);
        expect(shop.getCount('yellowKey')).toBe(4);
        expect(items.itemCount('yellowKey')).toBe(1);
    });
});

describe('P0 weak status and poison teleport damage', () => {
    // 验证衰弱修饰器在读档与重开后仍正常生效与清除
    it('persists weak status via flags across save/load and clears on reset', () => {
        const { state, flags, attribute } = createFakeState();
        const hooks = new EnemyCombatHooks(state);

        hooks.setWeakValue(0.2);
        expect(attribute.getFinalAttribute('atk')).toBe(80);
        expect(attribute.getFinalAttribute('def')).toBe(64);
        expect(flags.getFieldValue('weak')).toBe(true);
        expect(flags.getFieldValue('weakValue')).toBe(0.2);

        const savedAttr = attribute.saveState(SaveCompression.NoCompression);
        const savedFlags = flags.saveState();

        // 模拟清空重开
        attribute.loadState(
            new HeroAttribute<IHeroAttr>(createBaseAttr()).saveState(
                SaveCompression.NoCompression
            ),
            SaveCompression.NoCompression
        );
        flags.loadState({ fields: new Map() });
        expect(attribute.getFinalAttribute('atk')).toBe(100);
        expect(attribute.getFinalAttribute('def')).toBe(80);

        // 模拟读档恢复
        attribute.loadState(savedAttr, SaveCompression.NoCompression);
        flags.loadState(savedFlags);
        expect(attribute.getFinalAttribute('atk')).toBe(80);
        expect(attribute.getFinalAttribute('def')).toBe(64);

        // 恢复正常状态
        hooks.setWeakValue(0);
        expect(attribute.getFinalAttribute('atk')).toBe(100);
        expect(attribute.getFinalAttribute('def')).toBe(80);
        expect(flags.getFieldValue('weak')).toBe(false);
    });

    // 验证瞬移寻路中毒按路径步数乘以中毒伤害扣除生命
    it('deducts poison damage multiplied by teleport path length', () => {
        const { state, flags, attribute } = createFakeState();
        flags.setFieldValue('poison', 15);
        const pathHooks = new EnemyPathfindingHooks(state);

        pathHooks.onAfterTeleportTo(
            { path: [0, 1, 2, 3], cost: 4 } as never,
            { state, mover: state.hero.location.mover } as never
        );

        expect(attribute.getFinalAttribute('hp')).toBe(940);
    });
});
