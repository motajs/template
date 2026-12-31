import { afterAll, describe, expect, it, vi } from 'vitest';
import {
    FlagSystem,
    HeroAttribute,
    HeroItems,
    PercentageModifier,
    ValueModifier
} from '@user/data-base';
import {
    Dir4FaceHandler,
    FaceDirection,
    FaceGroup,
    IHeroAttr,
    ItemCategory,
    ItemStore,
    ReplayCode,
    SaveCompression,
    TileStore,
    TileType
} from '@user/data-common';
import { ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import {
    canUseBigKey,
    canUseBomb,
    canUseCenterFly,
    canUseEarthquake,
    canUseFreezeBadge,
    canUseIcePickaxe,
    canUseJumpShoes,
    canUsePickaxe,
    canUseSkillDoubleStrike,
    canUseSuperWine,
    checkCanFlyFrom,
    checkCanFlyTo,
    DOUBLE_STRIKE_MANA_COST,
    flyToFloor,
    getLevelName,
    getNextLevelUpNeed,
    HeroAttributeClampAndLevelHooks,
    markFloorVisited,
    recordFlyLocation,
    resolveFlyTargetPosition,
    useBigKey,
    useBomb,
    useCenterFly,
    useEarthquake,
    useFreezeBadge,
    useIcePickaxe,
    useJumpShoes,
    useLifeWand,
    usePack,
    usePickaxe,
    useSkillDoubleStrike,
    useSuperPotion,
    useSuperWine
} from '../hero';
import { DataShopPlugin, QuickShopTargetType } from '../plugin/shop';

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

function createBaseAttr(overrides?: Partial<IHeroAttr>): IHeroAttr {
    return {
        name: 'hero',
        level: 0,
        hp: 500,
        hpmax: 0,
        atk: 50,
        def: 40,
        mdef: 10,
        mana: 10,
        manamax: 0,
        money: 100,
        exp: 0,
        ...overrides
    };
}

function createSimpleLayer(width: number, height: number) {
    const data = new Uint32Array(width * height);
    return {
        width,
        height,
        data,
        getMapData: () => new Uint32Array(data),
        putMapData: (array: Uint32Array) => {
            data.set(array);
        },
        getBlock: (x: number, y: number) => data[y * width + x] ?? 0,
        setBlock: (x: number, y: number, num: number) => {
            data[y * width + x] = num;
        },
        removeBlock: (x: number, y: number) => {
            data[y * width + x] = 0;
        },
        openDoor: async (x: number, y: number) => {
            data[y * width + x] = 0;
        },
        inMap: (x: number, y: number) =>
            x >= 0 && y >= 0 && x < width && y < height
    };
}

function createMockMap(
    floorId: string,
    title: string,
    width: number = 5,
    height: number = 5,
    attached?: Record<string, unknown>
) {
    const eventLayer = createSimpleLayer(width, height);
    const attachedData = {
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        cannotMoveDirectly: false,
        underGround: false,
        upFloor: null,
        downFloor: null,
        flyPoint: null,
        ...attached
    };
    return {
        floorId,
        title,
        width,
        height,
        eventLayer,
        getSaveableAttachedData: () => ({
            getData: () => attachedData
        })
    };
}

function createTestEnv(coreConfigOverrides?: Partial<ICoreStateCoreConfig>) {
    const tileStore = new TileStore();
    const itemStore = new ItemStore<IHeroAttr>(tileStore);
    const flags = new FlagSystem();
    const recorded: [ReplayCode, unknown[]][] = [];
    const replaySystem = {
        array: {
            add: (code: ReplayCode, params: unknown[]) => {
                recorded.push([code, params]);
            }
        },
        record: (code: ReplayCode, ...params: unknown[]) => {
            recorded.push([code, params]);
        },
        disable: vi.fn(),
        revert: vi.fn(),
        replaying: false
    };

    const addTile = (
        num: number,
        id: string,
        type: TileType,
        extra?: { canBreak?: boolean; canFreeze?: boolean }
    ) => {
        tileStore.addTile({
            num,
            id,
            events: {},
            type,
            pass: { onlyEvents: false, inPass: 15, outPass: 15 },
            eventPass: true,
            translucence: false,
            faceIds: [],
            ...extra
        });
    };

    addTile(5, 'upFloor', TileType.Terrain);
    addTile(6, 'downFloor', TileType.Terrain);
    addTile(36, 'yellowWall', TileType.Terrain, { canBreak: true });
    addTile(40, 'lava', TileType.Terrain, { canFreeze: true });
    addTile(41, 'ice', TileType.Terrain);
    addTile(48, 'yellowDoor', TileType.Terrain);
    addTile(90, 'fly', TileType.Item);
    addTile(201, 'slime', TileType.Enemy);
    addTile(202, 'boss', TileType.Enemy);

    itemStore.addItem({
        num: 90,
        category: ItemCategory.Constant,
        name: '楼层传送器',
        text: '楼层传送器',
        hideInToolbox: false
    });

    const f0 = createMockMap('f0', '第 0 层', 5, 5);
    const f1 = createMockMap('f1', '第 1 层', 5, 5);
    f0.eventLayer.setBlock(2, 0, 5); // upFloor
    f1.eventLayer.setBlock(2, 4, 6); // downFloor
    const mapLookup = new Map([
        ['f0', f0],
        ['f1', f1]
    ]);

    const coreConfig: Partial<ICoreStateCoreConfig> = {
        levelUp: [
            { need: 0, title: '见习勇者' },
            {
                need: 20,
                title: '初级勇者',
                add: { hp: 200, atk: 5, def: 5 }
            },
            {
                need: 50,
                title: '高级勇者',
                add: { hp: 500, atk: 10 },
                clear: true
            }
        ],
        ...coreConfigOverrides
    };

    const attribute = new HeroAttribute<IHeroAttr>(createBaseAttr());
    attribute.registerModifier(
        '@system/value',
        () => new ValueModifier(0) as never
    );
    attribute.registerModifier(
        '@system/percentage',
        () => new PercentageModifier(0) as never
    );

    const baseState = {
        tileStore,
        itemStore,
        flags,
        replaySystem,
        emitTip: vi.fn(),
        loader: {
            getConfig: (key: string) =>
                key === 'core' ? coreConfig : undefined
        },
        maps: {
            maps: ['f0', 'f1'],
            getMap: (id: string) => mapLookup.get(id) ?? null,
            iterateActiveMaps: () => mapLookup.entries()
        },
        mapStore: {
            getMap: () => null
        },
        eventStore: {
            getEvent: () => null
        },
        eventSystem: {
            collectEvent: () => [],
            executor: {
                execute: vi.fn().mockResolvedValue([])
            }
        },
        faceManager: {
            get: (group: FaceGroup) =>
                group === FaceGroup.Dir4 ? new Dir4FaceHandler() : null
        },
        enemyContext: {
            getEnemyByLoc: () => null,
            getDamageSystem: () => ({ markAllDirty: vi.fn() })
        },
        enemyManager: {
            getPrefab: (num: number) => ({
                hasSpecial: (code: number) => num === 202 && code === 27
            })
        },
        addSaveableContent: vi.fn()
    } as unknown as ICoreState;

    const items = new HeroItems<IHeroAttr>(baseState);
    let moverIgnoreTerrain = false;
    let pendingJump: [number, number] | null = null;
    const location = {
        x: 2,
        y: 2,
        floorId: 'f0',
        map: f0,
        mover: {
            faceDirection: FaceDirection.Up,
            getConfig: () => ({ ignoreTerrain: moverIgnoreTerrain }),
            config: (cfg: { ignoreTerrain?: boolean }) => {
                if (cfg.ignoreTerrain !== undefined) {
                    moverIgnoreTerrain = cfg.ignoreTerrain;
                }
            },
            jump: (x: number, y: number) => {
                pendingJump = [x, y];
            },
            start: () => {
                if (pendingJump) {
                    location.x = pendingJump[0];
                    location.y = pendingJump[1];
                    pendingJump = null;
                }
                return { onEnd: Promise.resolve() };
            }
        },
        setPos: (x: number, y: number) => {
            location.x = x;
            location.y = y;
        }
    };
    const hero = {
        attribute,
        items,
        location,
        getModifiableAttribute: () => attribute,
        changeFloor: vi.fn(
            async (info: { target: typeof f0; x: number; y: number }) => {
                location.map = info.target;
                location.floorId = info.target.floorId;
                location.x = info.x;
                location.y = info.y;
            }
        )
    };

    const state = Object.assign(baseState, {
        hero
    }) as unknown as ICoreState & {
        hero: typeof hero;
    };

    return { state, attribute, items, flags, f0, f1, recorded };
}

describe('P1 level-up system and hp/mana clamping', () => {
    // 验证 hpmax 与 manamax 为 0 时不限上限，大于 0 时自动钳制且读档过程不误钳制
    it('clamps hp and mana only when max > 0 and skips during loadState', () => {
        const { state, attribute } = createTestEnv();
        attribute.addHook(new HeroAttributeClampAndLevelHooks(state));

        attribute.add('hp', 500);
        expect(attribute.getFinalAttribute('hp')).toBe(1000);

        attribute.set('hpmax', 600);
        expect(attribute.getFinalAttribute('hp')).toBe(600);

        attribute.add('hp', 300);
        expect(attribute.getFinalAttribute('hp')).toBe(600);

        attribute.set('manamax', 20);
        attribute.add('mana', 50);
        expect(attribute.getFinalAttribute('mana')).toBe(20);
        attribute.add('mana', -100);
        expect(attribute.getFinalAttribute('mana')).toBe(0);

        const snap = attribute.saveState(SaveCompression.NoCompression);
        attribute.loadState(snap, SaveCompression.NoCompression);
        expect(attribute.getFinalAttribute('hp')).toBe(600);
    });

    // 验证经验达到阈值时自动升级、连续升级、清空经验和更新称号与下一级需求
    it('auto levels up on exp gain and reports titles and next need', () => {
        const { state, attribute } = createTestEnv();
        attribute.addHook(new HeroAttributeClampAndLevelHooks(state));

        expect(getLevelName(state)).toBe('见习勇者');
        expect(getNextLevelUpNeed(state)).toBe(20);

        attribute.add('exp', 20);
        expect(attribute.getFinalAttribute('level')).toBe(1);
        expect(attribute.getFinalAttribute('hp')).toBe(700);
        expect(attribute.getFinalAttribute('atk')).toBe(55);
        expect(getLevelName(state)).toBe('初级勇者');
        expect(getNextLevelUpNeed(state)).toBe(30);

        // 达到 50 经验升至 2 级并按 clear: true 扣除 50 经验
        attribute.add('exp', 35);
        expect(attribute.getFinalAttribute('level')).toBe(2);
        expect(attribute.getFinalAttribute('exp')).toBe(5);
        expect(attribute.getFinalAttribute('hp')).toBe(1200);
        expect(getLevelName(state)).toBe('高级勇者');
        expect(getNextLevelUpNeed(state)).toBe(0);
    });
});

describe('P1 floor fly and plane fly', () => {
    // 验证楼层传送前置校验（道具、楼梯邻近、访问记录）、平面楼传记录落点及录像写入
    it('validates fly rules, resolves landing coords, and records ReplayCode.Fly', async () => {
        const { state, items, flags, f0, recorded } = createTestEnv();

        expect(checkCanFlyFrom(state, true).ok).toBe(false);
        items.addItem('fly', 1);
        expect(checkCanFlyFrom(state, true).ok).toBe(true);

        // 启用楼梯邻近限制
        flags.setFieldValue('flyNearStair', true);
        expect(checkCanFlyFrom(state, true).ok).toBe(false);
        state.hero.location.setPos(2, 1); // 邻近 (2,0) 的 upFloor
        expect(checkCanFlyFrom(state, true).ok).toBe(true);
        flags.setFieldValue('flyNearStair', false);

        // 未到访 f1 不可飞
        expect(checkCanFlyTo(state, 'f1').ok).toBe(false);
        markFloorVisited(state, 'f1');
        expect(checkCanFlyTo(state, 'f1').ok).toBe(true);

        // 向上飞优先落在目标层 downFloor (2,4)
        expect(resolveFlyTargetPosition(state, 'f1')).toEqual([2, 4]);

        // 开启平面楼传记录后，优先落回历史离开坐标
        flags.setFieldValue('flyRecordLocation', true);
        recordFlyLocation(state, 'f1', 1, 3);
        expect(resolveFlyTargetPosition(state, 'f1')).toEqual([1, 3]);

        const res = await flyToFloor(state, 'f1');
        expect(res.ok).toBe(true);
        expect(state.hero.location.floorId).toBe('f1');
        expect(state.hero.location.x).toBe(1);
        expect(state.hero.location.y).toBe(3);
        expect(recorded).toContainEqual([ReplayCode.Fly, ['f1']]);

        // 确认从 f0 离开时的位置也被记录下来
        expect(resolveFlyTargetPosition(state, f0.floorId)).toEqual([2, 1]);
    });
});

describe('P1 classic built-in items', () => {
    // 验证大黄门钥匙、破墙镐、破冰镐、炸弹（含不可轰炸 27）、冰冻徽章与地震卷轴行为
    it('executes wall, door, ice, lava, and bomb item rules accurately', async () => {
        const { state, f0 } = createTestEnv();
        const layer = f0.eventLayer;

        // 勇士在 (2,2) 朝上，面前是 (2,1)
        layer.setBlock(0, 0, 48); // yellowDoor
        layer.setBlock(4, 4, 48);
        expect(canUseBigKey(state)).toBe(true);
        await useBigKey(state);
        expect(layer.getBlock(0, 0)).toBe(0);
        expect(layer.getBlock(4, 4)).toBe(0);

        layer.setBlock(2, 1, 36); // yellowWall
        expect(canUsePickaxe(state)).toBe(true);
        usePickaxe(state);
        expect(layer.getBlock(2, 1)).toBe(0);

        layer.setBlock(2, 1, 41); // ice
        expect(canUseIcePickaxe(state)).toBe(true);
        await useIcePickaxe(state);
        expect(layer.getBlock(2, 1)).toBe(0);

        layer.setBlock(2, 1, 40); // lava
        expect(canUseFreezeBadge(state)).toBe(true);
        useFreezeBadge(state);
        expect(layer.getBlock(2, 1)).toBe(0);

        // 普通怪物可炸，不可轰炸(27) 怪物不可炸
        layer.setBlock(2, 1, 202);
        expect(canUseBomb(state)).toBe(false);
        layer.setBlock(2, 1, 201);
        expect(canUseBomb(state)).toBe(true);
        useBomb(state);
        expect(layer.getBlock(2, 1)).toBe(0);

        // 地震卷轴清空全部可破坏墙体
        layer.setBlock(1, 1, 36);
        layer.setBlock(3, 3, 36);
        expect(canUseEarthquake(state)).toBe(true);
        useEarthquake(state);
        expect(layer.getBlock(1, 1)).toBe(0);
        expect(layer.getBlock(3, 3)).toBe(0);
    });

    // 验证对称飞、跳跃靴、圣水、万能药、钱袋、生命魔杖与二倍斩技能
    it('executes movement, recovery, cure, and double-strike items accurately', async () => {
        const { state, attribute, flags } = createTestEnv();

        // 对称飞：(1,1) -> (3,3) on 5x5
        state.hero.location.setPos(1, 1);
        expect(canUseCenterFly(state)).toBe(true);
        useCenterFly(state);
        expect(state.hero.location.x).toBe(3);
        expect(state.hero.location.y).toBe(3);

        // 跳跃靴：朝上从 (3,3) 跳至 (3,1)
        expect(canUseJumpShoes(state)).toBe(true);
        await useJumpShoes(state);
        expect(state.hero.location.x).toBe(3);
        expect(state.hero.location.y).toBe(1);

        // 圣水翻倍、生命魔杖+100、钱袋+500
        useSuperPotion(state);
        expect(attribute.getFinalAttribute('hp')).toBe(1000);
        useLifeWand(state);
        expect(attribute.getFinalAttribute('hp')).toBe(1100);
        usePack(state);
        expect(attribute.getFinalAttribute('money')).toBe(600);

        // 万能药清除中毒/衰弱/诅咒
        flags.setFieldValue('poison', 10);
        flags.setFieldValue('weakValue', 0.2);
        flags.setFieldValue('curse', true);
        expect(canUseSuperWine(state)).toBe(true);
        useSuperWine(state);
        expect(canUseSuperWine(state)).toBe(false);

        // 二倍斩技能开关与魔力门槛校验
        expect(canUseSkillDoubleStrike(state)).toBe(true);
        useSkillDoubleStrike(state);
        expect(flags.getFieldValue('skill')).toBe(1);
        attribute.set('mana', DOUBLE_STRIKE_MANA_COST - 1);
        // 已开启时仍允许关闭
        expect(canUseSkillDoubleStrike(state)).toBe(true);
        useSkillDoubleStrike(state);
        expect(flags.getFieldValue('skill')).toBe(0);
        // 魔力不足时不允许开启
        expect(canUseSkillDoubleStrike(state)).toBe(false);
    });
});

describe('P1 quick-shop registry and shop replay recording', () => {
    // 验证快捷商店注册表增删改与存读档，以及道具买卖自动写入录像指令
    it('manages quick-shop entries across save/load and records shop trades', () => {
        const { state, recorded } = createTestEnv();
        const plugin = new DataShopPlugin();
        plugin.awake(state);

        plugin.quickShop.register({
            id: 'attr-shop-1',
            title: '金币商店',
            type: QuickShopTargetType.Event,
            target: 'shop-gold-1',
            enabled: false
        });
        expect(plugin.quickShop.listEnabled()).toHaveLength(0);
        plugin.quickShop.enable('attr-shop-1');
        expect(plugin.quickShop.listEnabled()).toHaveLength(1);

        const saved = plugin.quickShop.saveState(SaveCompression.NoCompression);
        plugin.quickShop.clear();
        expect(plugin.quickShop.listAll()).toHaveLength(0);
        plugin.quickShop.loadState(saved, SaveCompression.NoCompression);
        expect(plugin.quickShop.get('attr-shop-1')?.enabled).toBe(true);

        const shop = plugin.createShopState('item-shop');
        shop.enable();
        shop.addItem('fly', 2);
        shop.setPrice('fly', 30, 15);
        plugin.manager.addShop(shop);
        plugin.shop.openShop(shop);
        plugin.shop.buyItem('fly', 1);
        plugin.shop.sellItem('fly', 1);

        expect(recorded).toContainEqual([
            ReplayCode.ShopBuy,
            ['item-shop', 90, 1]
        ]);
        expect(recorded).toContainEqual([
            ReplayCode.ShopSell,
            ['item-shop', 90, 1]
        ]);
    });
});
