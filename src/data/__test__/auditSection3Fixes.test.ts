import { describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import { Enemy } from '@user/data-base';
import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    IEnemyAttr,
    IHeroAttr,
    IMapRawData,
    ItemCategory,
    SaveCompression,
    TileType
} from '@user/data-common';
import { CoreState, ICoreState, ShopCurrency } from '@user/data-state';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import { attachMapData } from '../map';
import { initializeEnemy, ISpecial23Value } from '../enemy';
import { EnemyCombatHooks, EnemyMoveHooks } from '../enemy/hook';
import { openDoorWithEvents } from '../hero/door';
import {
    FlyFloorRecordHooks,
    getRecordedFlyLocation,
    resolveFlyTargetPosition
} from '../hero/fly';
import {
    canUseQuickShop,
    DataShopPlugin,
    ShopState,
    ShopSystem,
    ShopTradeResult
} from '../plugin/shop';
import {
    EventHideStatusBar,
    EventRand,
    EventReplaceBlock,
    EventSetAreaActive,
    EventSetFloorActive,
    EventShowStatusBar
} from '../event';
import {
    CoreStateReseter,
    DEFAULT_RANDOM_SEED,
    getSeededRandom,
    nextRandom,
    resetRandom
} from '../misc';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: false });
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
    WeakMap.prototype.getOrInsert ??= function <K extends WeakKey, V>(
        this: WeakMap<K, V>,
        key: K,
        value: V
    ): V {
        const existing = this.get(key);
        if (existing !== undefined) return existing;
        this.set(key, value);
        return value;
    };
});

function createDefaultHeroAttr(overrides: Partial<IHeroAttr> = {}): IHeroAttr {
    return {
        name: '勇士',
        hp: 1000,
        hpmax: 1000,
        mana: 0,
        manamax: 0,
        atk: 100,
        def: 100,
        mdef: 0,
        money: 100,
        exp: 50,
        level: 1,
        ...overrides
    };
}

function createRawMap(
    floorId: string,
    width: number,
    height: number,
    overrides: Partial<IMapRawData> = {}
): IMapRawData {
    return {
        floorId,
        title: floorId,
        width,
        ratio: 1,
        defaultGround: 'ground',
        map: { 0: new Array(width * height).fill(0) },
        layerAlias: { 0: 'event' },
        images: [],
        events: {},
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        cannotMoveDirectly: false,
        underGround: false,
        ...overrides
    };
}

function createBaseState(
    dataPlugins: ConstructorParameters<typeof CoreState>[0]['dataPlugins'] = []
): ICoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins,
        events: []
    });
    const dir4 = new Dir4FaceHandler();
    const dir8 = new Dir8FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.faceManager.register(FaceGroup.Dir8, dir8);
    state.hero.createAttribute(createDefaultHeroAttr());
    state.hero.createLocation(
        { x: 0, y: 0, direction: FaceDirection.Down },
        dir4
    );

    // 基础图块注册
    state.tileStore.addTile({
        num: 1,
        id: 'wall',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: false, inPass: 0, outPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 2,
        id: 'ground',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: false, inPass: 15, outPass: 15 },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 10,
        id: 'yellowKey',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: false, inPass: 15, outPass: 15 },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.itemStore.addItem({
        num: 10,
        category: ItemCategory.Consumable,
        name: '黄钥匙',
        text: '开黄门',
        hideInToolbox: false
    });
    state.tileStore.addTile({
        num: 20,
        id: 'yellowDoor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: false, inPass: 0, outPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: [],
        doorInfo: {
            keys: { yellowKey: 1 },
            time: 0
        }
    });
    state.tileStore.addTile({
        num: 21,
        id: 'steelDoor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: false, inPass: 0, outPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: [],
        doorInfo: {
            keys: { steelKey: 1 },
            time: 0
        }
    });
    state.tileStore.addTile({
        num: 30,
        id: 'upFloor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: false, inPass: 15, outPass: 15 },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 31,
        id: 'downFloor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: false, inPass: 15, outPass: 15 },
        eventPass: true,
        translucence: false,
        faceIds: []
    });

    return state;
}

function createEnv(state: ICoreState): IBlockEventEnv {
    const map = state.hero.location.map;
    return {
        state,
        type: BlockEventType.CommonEvent,
        trigger: EventTrigger.None,
        system: state.eventSystem,
        heroLocator: state.hero.location,
        heroFloor: state.hero.location.floorId,
        triggerLocator: {
            x: state.hero.location.x,
            y: state.hero.location.y
        },
        tile: null,
        layer: map?.eventLayer ?? null,
        map
    };
}

function addEnemyDefinition(
    state: ICoreState,
    num: number,
    id: string,
    special: [number, unknown][]
): void {
    state.tileStore.addTile({
        num,
        id,
        type: TileType.Enemy,
        events: {},
        pass: { onlyEvents: false, inPass: 0, outPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    const enemy = new Enemy<IEnemyAttr>(id, num, {
        name: id,
        hp: 100,
        atk: 100,
        def: 100,
        money: 1,
        exp: 1,
        point: 0,
        guard: new Set()
    });
    for (const [code, val] of special) {
        const creator = state.enemyManager.getSpecial(code);
        if (!creator) continue;
        const sp = creator();
        if (val !== undefined) {
            sp.setValue(val);
        }
        enemy.addSpecial(sp);
    }
    state.enemyManager.addPrefab(enemy);
}

describe('Section 3 Audit — Seeded PRNG & rand Event', () => {
    // 验证同一种子产生完全一致的确定性随机序列且支持存读档恢复
    it('generates deterministic sequences and round-trips through saveState/loadState', () => {
        const state = createBaseState();
        resetRandom(state, 42);
        const firstRun = [
            nextRandom(state, 100),
            nextRandom(state, 100),
            nextRandom(state)
        ];

        const saved = getSeededRandom(state).saveState();
        const afterSave1 = [nextRandom(state, 50), nextRandom(state, 50)];

        getSeededRandom(state).loadState(saved);
        const afterSave2 = [nextRandom(state, 50), nextRandom(state, 50)];
        expect(afterSave2).toEqual(afterSave1);

        resetRandom(state, 42);
        const secondRun = [
            nextRandom(state, 100),
            nextRandom(state, 100),
            nextRandom(state)
        ];
        expect(secondRun).toEqual(firstRun);
        expect(firstRun[2]).toBeGreaterThanOrEqual(0);
        expect(firstRun[2]).toBeLessThan(1);
    });

    // 验证 rand 事件按上限生成整数并可写入指定 flagKey
    it('executes EventRand and writes optional flagKey', () => {
        const state = createBaseState();
        resetRandom(state, DEFAULT_RANDOM_SEED);
        const expected = nextRandom(state, 10);

        resetRandom(state, DEFAULT_RANDOM_SEED);
        const ev = new EventRand();
        const value = ev.func({ max: 10, flagKey: 'roll' }, createEnv(state));

        expect(value).toBe(expected);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(10);
        expect(state.flags.getFieldValue('roll')).toBe(expected);
    });
});

describe('Section 3 Audit — Enemy Specials (Non-Stacking Aura, Fixed Weak, zoneSquare)', () => {
    // 验证光环 add: false 同类不叠加仅取最高值，且与线性叠加光环互不干扰
    it('applies non-stacking auras by taking the max and stacks add: true auras on top', () => {
        const state = createBaseState();
        initializeEnemy(state);

        addEnemyDefinition(state, 101, 'target', []);
        addEnemyDefinition(state, 102, 'auraLow', [
            [
                23,
                {
                    range: 0,
                    square: true,
                    hpBuff: 20,
                    atkBuff: 10,
                    defBuff: 0,
                    add: false
                } satisfies ISpecial23Value
            ]
        ]);
        addEnemyDefinition(state, 103, 'auraHigh', [
            [
                23,
                {
                    range: 0,
                    square: true,
                    hpBuff: 50,
                    atkBuff: 5,
                    defBuff: 0,
                    add: false
                } satisfies ISpecial23Value
            ]
        ]);
        addEnemyDefinition(state, 104, 'auraStack', [
            [
                23,
                {
                    range: 0,
                    square: true,
                    hpBuff: 10,
                    atkBuff: 0,
                    defBuff: 0,
                    add: true
                } satisfies ISpecial23Value
            ]
        ]);

        const raw = createRawMap('MT0', 5, 5);
        const map = state.maps.fromRaw(raw)!;
        const layer = map.eventLayer!;
        layer.setBlock(101, 2, 2);
        layer.setBlock(102, 0, 0);
        layer.setBlock(103, 4, 0);
        layer.setBlock(104, 0, 4);
        state.hero.location.setFloor(map, true);

        const targetView = state.enemyContext.getEnemyByLoc(2, 2);
        expect(targetView).not.toBeNull();
        const computed = targetView!.getComputedEnemy();
        // hp: 100 + max(20, 50) [不叠加] + 10 [叠加] = 160
        expect(computed.getAttribute('hp')).toBe(160);
        // atk: 100 + max(10, 5) [不叠加] = 110
        expect(computed.getAttribute('atk')).toBe(110);
    });

    // 验证虚弱值 >= 1 采用固定值扣减攻防，0 < weakValue < 1 采用百分比扣减攻防
    it('supports fixed subtraction when weakValue >= 1 and percentage reduction when 0 < weakValue < 1', () => {
        const state = createBaseState();
        const hooks = new EnemyCombatHooks(state);

        hooks.setWeakValue(0.25);
        expect(state.hero.attribute.getFinalAttribute('atk')).toBe(75);
        expect(state.hero.attribute.getFinalAttribute('def')).toBe(75);

        hooks.setWeakValue(15);
        expect(state.hero.attribute.getFinalAttribute('atk')).toBe(85);
        expect(state.hero.attribute.getFinalAttribute('def')).toBe(85);

        hooks.setWeakValue(0);
        expect(state.hero.attribute.getFinalAttribute('atk')).toBe(100);
        expect(state.hero.attribute.getFinalAttribute('def')).toBe(100);
    });

    // 验证 flags.zoneSquare 开启时阻击与捕捉扩展为九宫格 8 方向，且阻击目标为不可通行地形时不后退
    it('expands repulse and ambush to 8-way under zoneSquare and respects terrain passability on repulse', async () => {
        const state = createBaseState();
        initializeEnemy(state);
        state.flags.setFieldValue('zoneSquare', true);

        addEnemyDefinition(state, 110, 'repulser', [[16, 30]]);

        const raw = createRawMap('MT0', 5, 5, {
            map: {
                [-1]: new Array(25).fill(0),
                0: new Array(25).fill(0)
            },
            layerAlias: { [-1]: 'bg', 0: 'event' }
        });
        const map = state.maps.fromRaw(raw)!;
        const bg = [...map.layerList].find(l => l !== map.eventLayer)!;
        const eventLayer = map.eventLayer!;
        // (1, 1) 放阻击怪，(0, 0) 放置不可通行背景墙阻止其沿对角线后退
        eventLayer.setBlock(110, 1, 1);
        bg.setBlock(1, 0, 0);
        state.hero.location.setFloor(map, true);

        const mapDamage = state.enemyContext.getMapDamage();
        // 对角线格 (2, 2) 在 zoneSquare 下受阻击伤害
        const diag = mapDamage?.getReducedDamage({ x: 2, y: 2 });
        expect(diag?.damage).toBe(30);
        expect(diag?.extra.repulse.size).toBe(1);

        // 触发地图伤害结算：因目标格 (0, 0) 地形不可通行，怪物应留在 (1, 1)
        const moveHooks = new EnemyMoveHooks(state);
        state.hero.location.setPos(2, 2);
        await (
            moveHooks as unknown as {
                handleMapDamage: (
                    loc: unknown,
                    mover: unknown
                ) => Promise<void>;
            }
        ).handleMapDamage(state.hero.location, state.hero.location.mover);

        expect(eventLayer.getBlock(1, 1)).toBe(110);
        expect(eventLayer.getBlock(0, 0)).toBe(0);
    });
});

describe('Section 3 Audit — Shop Currency, QuickShop Damage Lock, Doors, Fly & Events', () => {
    // 验证经验商店使用 exp 扣款与收款且支持货币类型存档恢复
    it('supports ShopCurrency.Exp in ShopState and ShopSystem', () => {
        const state = createBaseState();
        const shop = new ShopState('expShop', state);
        shop.enable();
        shop.setCurrency(ShopCurrency.Exp);
        shop.addItem('yellowKey', 5);
        shop.setPrice('yellowKey', 20, 10);

        const system = new ShopSystem(state);
        system.bindHero(state.hero);
        system.openShop(shop);

        expect(system.buyItem('yellowKey', 2)).toBe(ShopTradeResult.Success);
        expect(state.hero.attribute.getBaseAttribute('exp')).toBe(10);
        expect(state.hero.attribute.getBaseAttribute('money')).toBe(100);
        expect(state.hero.items.itemCount('yellowKey')).toBe(2);

        // 经验不足时返回 MoneyLack
        expect(system.buyItem('yellowKey', 1)).toBe(ShopTradeResult.MoneyLack);

        // 售出返还经验而非金币
        expect(system.sellItem('yellowKey', 1)).toBe(ShopTradeResult.Success);
        expect(state.hero.attribute.getBaseAttribute('exp')).toBe(20);
        expect(state.hero.attribute.getBaseAttribute('money')).toBe(100);

        // 存档后恢复保留 Exp 货币类型
        const saved = shop.saveState();
        const restored = new ShopState('expShop', state);
        restored.loadState(saved);
        expect(restored.currency).toBe(ShopCurrency.Exp);
    });

    // 验证 disableShopOnDamage 开启且勇士处于地图伤害格时禁止打开快捷商店
    it('blocks canUseQuickShop when disableShopOnDamage is enabled on a damaged tile', () => {
        const state = createBaseState();
        initializeEnemy(state);
        addEnemyDefinition(state, 120, 'zoner', [
            [13, { zone: 50, square: false, range: 1 }]
        ]);

        const raw = createRawMap('MT0', 5, 5);
        const map = state.maps.fromRaw(raw)!;
        attachMapData(map, raw);
        map.eventLayer!.setBlock(120, 2, 2);
        state.hero.location.setFloor(map, true);

        state.hero.location.setPos(2, 1);
        expect(canUseQuickShop(state)).toBe(true);

        state.flags.setFieldValue('disableShopOnDamage', true);
        expect(canUseQuickShop(state)).toBe(false);

        state.hero.location.setPos(0, 0);
        expect(canUseQuickShop(state)).toBe(true);
    });

    // 验证 steelDoorWithoutKey 开启时无钥匙即可开启铁门，但不影响普通黄门
    it('allows opening steelDoor without key when flags.steelDoorWithoutKey is enabled', async () => {
        const state = createBaseState();
        const map = state.maps.fromRaw(createRawMap('MT0', 5, 5))!;
        const layer = map.eventLayer!;
        layer.setBlock(20, 1, 1);
        layer.setBlock(21, 2, 1);

        // 关闭开关时铁门无钥匙无法开启
        expect(
            await openDoorWithEvents(
                state,
                state.eventSystem,
                layer,
                2,
                1,
                true
            )
        ).toBe(false);

        state.flags.setFieldValue('steelDoorWithoutKey', true);
        // 铁门免钥匙开启，黄门依然需要黄钥匙
        expect(
            await openDoorWithEvents(
                state,
                state.eventSystem,
                layer,
                2,
                1,
                true
            )
        ).toBe(true);
        expect(layer.getBlock(2, 1)).toBe(0);
        expect(
            await openDoorWithEvents(
                state,
                state.eventSystem,
                layer,
                1,
                1,
                true
            )
        ).toBe(false);
    });

    // 验证飞往地下层（underGround）时优先落到回地面的上楼梯（upFloor）
    it('lands on upFloor when flying to an underGround floor listed after surface floors', () => {
        const state = createBaseState();
        const surfaceRaw = createRawMap('MT0', 5, 5);
        const surface = state.maps.fromRaw(surfaceRaw)!;
        attachMapData(surface, surfaceRaw);

        const underRaw = createRawMap('B1', 5, 5, { underGround: true });
        const under = state.maps.fromRaw(underRaw)!;
        attachMapData(under, underRaw);
        under.eventLayer!.setBlock(30, 1, 1); // upFloor
        under.eventLayer!.setBlock(31, 4, 4); // downFloor

        state.maps.setMapList(['MT0', 'B1']);
        state.hero.location.setFloor(surface, true);

        expect(resolveFlyTargetPosition(state, 'B1')).toEqual([1, 1]);

        // 非平面楼传飞回当前层：地下层回到上楼梯 (1,1)，地上层回到下楼梯 (3,3)
        surface.eventLayer!.setBlock(30, 0, 0); // upFloor
        surface.eventLayer!.setBlock(31, 3, 3); // downFloor
        state.hero.location.setPos(2, 2);
        expect(resolveFlyTargetPosition(state, 'MT0')).toEqual([3, 3]);

        state.hero.location.setFloor(under, true);
        state.hero.location.setPos(2, 2);
        expect(resolveFlyTargetPosition(state, 'B1')).toEqual([1, 1]);

        // 开启平面楼传记录后，飞回当前层保持原位
        state.flags.setFieldValue('flyRecordLocation', true);
        expect(resolveFlyTargetPosition(state, 'B1')).toEqual([2, 2]);
    });

    // 验证通过 hero.changeFloor 切层时记录的是源层离开坐标，而非目标层落点坐标
    it('records departure coordinates rather than target coordinates during changeFloor', async () => {
        const state = createBaseState();
        const fA = state.maps.fromRaw(createRawMap('FA', 13, 13))!;
        const fB = state.maps.fromRaw(createRawMap('FB', 13, 13))!;
        state.maps.setMapList(['FA', 'FB']);
        state.flags.setFieldValue('flyRecordLocation', true);

        const flyHooks = new FlyFloorRecordHooks(state);
        state.hero.addHook(flyHooks);
        state.hero.location.addHook(flyHooks);

        state.hero.location.setPos(6, 11);
        state.hero.location.setFloor(fA, true);

        // 从 FA (6,11) 切层到 FB (8,3)，源层 FA 记录的离开坐标必须为 (6,11) 而非 (8,3)
        await state.hero.changeFloor({
            target: fB,
            x: 8,
            y: 3,
            face: FaceDirection.Down
        });

        expect(getRecordedFlyLocation(state, 'FA')).toEqual([6, 11]);
        expect(resolveFlyTargetPosition(state, 'FA')).toEqual([6, 11]);
    });

    // 验证 replaceBlock、setFloorActive、setAreaActive 与 hideStatusBar(toolbox) 事件行为
    it('executes replaceBlock, setFloorActive, setAreaActive and hideStatusBar(toolbox)', () => {
        const state = createBaseState();
        const m0 = state.maps.fromRaw(createRawMap('MT0', 4, 4))!;
        const l0 = m0.eventLayer!;
        l0.setBlock(1, 0, 0);
        l0.setBlock(1, 2, 2);
        l0.setBlock(10, 1, 1);

        state.maps.fromRaw(createRawMap('MT1', 4, 4));
        state.maps.setMapList(['MT0', 'MT1']);
        state.maps.setArea(new Set([[{ start: 0, end: 1 }]]));
        state.hero.location.setFloor(m0, true);

        const env = createEnv(state);
        const replaced = new EventReplaceBlock().func(
            { from: 'wall', to: 'yellowKey' },
            env
        );
        expect(replaced).toBe(2);
        expect(l0.getBlock(0, 0)).toBe(10);
        expect(l0.getBlock(2, 2)).toBe(10);

        new EventSetFloorActive().func({ floorId: 'MT1', active: false }, env);
        expect(state.maps.isMapActive('MT1')).toBe(false);
        new EventSetFloorActive().func({ floorId: 'MT1', active: true }, env);
        expect(state.maps.isMapActive('MT1')).toBe(true);

        new EventSetAreaActive().func({ floorId: 'MT0', active: false }, env);
        expect(state.maps.isMapActive('MT0')).toBe(false);
        expect(state.maps.isMapActive('MT1')).toBe(false);
        new EventSetAreaActive().func({ floorId: 'MT0', active: true }, env);
        expect(state.maps.isMapActive('MT0')).toBe(true);
        expect(state.maps.isMapActive('MT1')).toBe(true);

        new EventHideStatusBar().func({ toolbox: true }, env);
        expect(state.flags.getFieldValue('hideStatusBar')).toBe(true);
        expect(state.flags.getFieldValue('hideToolbox')).toBe(true);
        new EventShowStatusBar().func({}, env);
        expect(state.flags.getFieldValue('hideStatusBar')).toBe(false);
        expect(state.flags.getFieldValue('hideToolbox')).toBe(false);
    });

    // 验证 CoreStateReseter 应用配置中的初始勇士朝向、随机种子与商店货币类型
    it('applies init hero direction, random seed, and shop currency on reseter.reset()', () => {
        const shopPlugin = new DataShopPlugin();
        const state = createBaseState([shopPlugin]);
        shopPlugin.awake(state);

        const rawMap = createRawMap('MT0', 3, 3);
        state.mapStore.addMap(rawMap);

        const coreConfig = {
            name: 'test',
            title: '测试塔',
            version: '1.0',
            levelChoose: [],
            floorAreas: [{ start: 0, end: 0 }],
            content: {
                defaults: {
                    enemyDefault: '',
                    itemDefault: '',
                    mapDefault: '',
                    tileDefault: ''
                },
                mapsDir: '',
                mapListDir: '',
                enemyDir: '',
                itemDir: '',
                itemEffectDir: '',
                tileDir: ''
            },
            init: {
                startEvent: '',
                seed: 777,
                hero: {
                    x: 1,
                    y: 1,
                    direction: FaceDirection.Right,
                    floorId: 'MT0',
                    equipSlots: ['武器'],
                    attribute: createDefaultHeroAttr()
                },
                shop: [
                    {
                        id: 'expShop',
                        enabled: true,
                        currency: ShopCurrency.Exp,
                        items: [[10, 3]],
                        prices: [[10, 15, 5]]
                    }
                ]
            },
            flag: {
                flyNearStair: false,
                flyRecordLocation: false,
                itemHint: false,
                enableNegativeDamage: false,
                betweenDamageMax: false,
                enablePick: true,
                ignoreChangeFLoor: false,
                allowDeadZone: false,
                enableTeleport: true,
                enableRouteFolding: false,
                enableTeleportMerge: false
            }
        };

        vi.spyOn(state.loader, 'getConfig').mockImplementation(
            (key: string) => {
                if (key === 'core') return coreConfig as never;
                if (key === 'map-list') return ['MT0'] as never;
                return null as never;
            }
        );

        const reseter = new CoreStateReseter(state);
        reseter.reset();

        expect(state.hero.location.mover.faceDirection).toBe(
            FaceDirection.Right
        );
        expect(getSeededRandom(state).getSeed()).toBe(777);
        const restoredShop = shopPlugin.manager.getShop('expShop');
        expect(restoredShop?.currency).toBe(ShopCurrency.Exp);
        expect(restoredShop?.getCount(10)).toBe(3);

        const save = state.saveState(SaveCompression.NoCompression);
        expect(save.size).toBeGreaterThan(0);
    });
});
