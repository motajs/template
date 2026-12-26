import { StatementType } from '@motajs/anon-tokyo';
import { SelectKey } from '@motajs/common';
import { WebLoadStarter } from '@motajs/loader';
import { Enemy, PercentageModifier, ValueModifier } from '@user/data-base';
import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    FunctionGameEvent,
    IEnemyAttr,
    IHeroAttr,
    IReplayArray,
    IReplayArraySnapshot,
    ItemCategory,
    PassBit,
    ReplayArray,
    ReplayCode,
    ReplayCommandWidth,
    ReplayParamValue,
    SaveCompression,
    TileType
} from '@user/data-common';
import { CoreState, ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import { IBlockEventEnv, IBlockEventParam } from '@user/data-system';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { initializeEnemy } from '../enemy';
import { createEventRegistrations, registerCoreDataEvents } from '../event';
import {
    canUseBigKey,
    canUseEarthquake,
    canUseFreezeBadge,
    canUseIcePickaxe,
    canUseJumpShoes,
    canUseSkillDoubleStrike,
    createPathCostFunction,
    DefaultHeroMoveTopImpl,
    equipWithEvents,
    flyToFloor,
    HeroAttributeClampAndLevelHooks,
    markFloorVisited,
    PathPassPredicateImpl,
    turnHeroDirection,
    unequipWithEvents,
    useBigKey,
    useEarthquake,
    useFreezeBadge,
    useIcePickaxe,
    useJumpShoes,
    useSkillDoubleStrike,
    waitLastItemUseEvent
} from '../hero';
import { initializeHooks } from '../hook';
import { DataShopPlugin, ShopTradeResult } from '../plugin/shop';
import { initializeReplay, verifyReplay } from '../replay';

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

const ALL_PASS = PassBit.Up | PassBit.Right | PassBit.Down | PassBit.Left;

const ZERO_HERO_ATTR: Record<SelectKey<IHeroAttr, number>, number> = {
    level: 0,
    hp: 0,
    hpmax: 0,
    atk: 0,
    def: 0,
    mdef: 0,
    mana: 0,
    manamax: 0,
    money: 0,
    exp: 0
};

/** 解包录像数组为可读的 `[command, params]` 列表，用于核对二次录制一致性 */
function listCommands(
    array: IReplayArray
): readonly (readonly [number, readonly ReplayParamValue[]])[] {
    const reader = array.createReadStream(0);
    const list: [number, readonly ReplayParamValue[]][] = [];
    while (true) {
        const step = reader.read();
        if (!step) break;
        list.push([step.command, [...step.params]]);
    }
    return list;
}

/** 从二进制快照构建独立 ReplayArray 实例 */
function buildRoute(snap: IReplayArraySnapshot): ReplayArray {
    const route = new ReplayArray({
        initCommandLength: Math.max(snap.length, 16),
        initParamLength: Math.max(snap.paramArray.byteLength, 64),
        commandExpandMultiplier: 1.5,
        paramExpandMultiplier: 1.5,
        commandWidth: snap.commandWidth as ReplayCommandWidth,
        commandMaxLength: 100_000,
        paramMaxLength: 1_000_000
    });
    route.setReplayArray(
        snap.commandWidth,
        snap.commandArray.slice(0),
        snap.paramArray.slice(0),
        snap.length
    );
    return route;
}

/** 执行一步方向移动并等待完成 */
async function stepHero(state: ICoreState, dir: FaceDirection): Promise<void> {
    const mover = state.hero.location.mover;
    mover.step(dir);
    const ctrl = mover.start();
    if (ctrl) {
        await ctrl.onEnd;
    }
}

/** 创建带完整战斗/寻路/录像/商店插件的无头 CoreState */
function createBaseState(options: {
    readonly verifyMode?: boolean;
    readonly withShop?: boolean;
    readonly levelUp?: ICoreStateCoreConfig['levelUp'];
}): {
    readonly state: ICoreState;
    readonly shopPlugin: DataShopPlugin | null;
} {
    const shopPlugin = options.withShop ? new DataShopPlugin() : null;
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: shopPlugin ? [shopPlugin] : [],
        events: createEventRegistrations(),
        verifyMode: Boolean(options.verifyMode)
    });
    state.awake();

    const dir4 = new Dir4FaceHandler();
    const dir8 = new Dir8FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.faceManager.registerById('dir4', dir4);
    state.faceManager.register(FaceGroup.Dir8, dir8);
    state.faceManager.registerById('dir8', dir8);

    state.hero.createAttribute({
        name: 'hero',
        level: 0,
        hp: 500,
        hpmax: 0,
        atk: 10,
        def: 10,
        mdef: 0,
        mana: 0,
        manamax: 0,
        money: 0,
        exp: 0
    });
    state.hero.registerModifier(
        '@system/value',
        () => new ValueModifier(0) as never
    );
    state.hero.registerModifier(
        '@system/percentage',
        () => new PercentageModifier(0) as never
    );
    state.hero.createLocation(
        { x: 1, y: 1, direction: FaceDirection.Right },
        dir4
    );

    initializeEnemy(state);
    initializeHooks(state);
    initializeReplay(state);
    registerCoreDataEvents(state);
    state.addSaveableContent('@system/flags', state.flags);
    state.addSaveableContent('@system/maps', state.maps);
    state.addSaveableContent('@system/hero', state.hero);
    state.addSaveableContent('@system/enemy', state.enemyManager);
    state.addSaveableContent('@system/replay', state.replaySystem);

    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );
    state.hero.attribute.addHook(new HeroAttributeClampAndLevelHooks(state));
    state.pathfinding.finder.useFaceHandler(dir4);
    state.pathfinding.finder.usePassPredicate(new PathPassPredicateImpl(state));
    state.pathfinding.finder.useCostFunction(
        createPathCostFunction(state, false)
    );
    state.pathfinding.useMover(state.hero.location.mover);
    state.pathfinding.useFallbackPolicy(() => false);

    if (options.levelUp) {
        const fakeCoreConfig: Partial<ICoreStateCoreConfig> = {
            levelUp: options.levelUp
        };
        vi.spyOn(state.loader, 'getConfig').mockImplementation(
            (key: string) => {
                if (key === 'core') return fakeCoreConfig as never;
                return null as never;
            }
        );
    }

    return { state, shopPlugin };
}

/** 构造场景 1：装备穿脱、替换、套装切换与 loadEvent/unloadEvent 战前换装 */
async function buildEquipScenario(verifyMode: boolean): Promise<ICoreState> {
    const { state } = createBaseState({ verifyMode });

    state.tileStore.addTile({
        num: 1,
        id: 'wall',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: true, inPass: 0, outPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 31,
        id: 'swordA',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 32,
        id: 'swordB',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 33,
        id: 'shieldA',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 101,
        id: 'guardSlime',
        type: TileType.Enemy,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: false,
        translucence: false,
        faceIds: []
    });

    const interp = state.eventSystem.executor.interpreter;
    const appendEquipLog = (tag: string) =>
        new FunctionGameEvent(
            interp,
            (_param: IBlockEventParam, env: IBlockEventEnv) => {
                const s = env.state as ICoreState;
                const cur = s.flags.getFieldValueDefaults<string>(
                    'equipLog',
                    ''
                );
                s.flags.setFieldValue('equipLog', cur ? `${cur},${tag}` : tag);
            },
            EventTrigger.None
        );
    state.eventStore.addEvent('onLoadSwordA', appendEquipLog('loadA'));
    state.eventStore.addEvent('onUnloadSwordA', appendEquipLog('unloadA'));
    state.eventStore.addEvent('onLoadSwordB', appendEquipLog('loadB'));
    state.eventStore.addEvent('onUnloadSwordB', appendEquipLog('unloadB'));

    state.itemStore.addItem({
        num: 31,
        name: '铁剑A',
        category: ItemCategory.Equipment,
        text: '攻击+10',
        hideInToolbox: false,
        equip: {
            slots: [0, '武器'],
            value: { ...ZERO_HERO_ATTR, atk: 10 },
            percentage: { ...ZERO_HERO_ATTR },
            animate: 'hand',
            loadEvent: 'onLoadSwordA',
            unloadEvent: 'onUnloadSwordA'
        }
    });
    state.itemStore.addItem({
        num: 32,
        name: '钢剑B',
        category: ItemCategory.Equipment,
        text: '攻击+25',
        hideInToolbox: false,
        equip: {
            slots: [0, '武器'],
            value: { ...ZERO_HERO_ATTR, atk: 25 },
            percentage: { ...ZERO_HERO_ATTR },
            animate: 'hand',
            loadEvent: 'onLoadSwordB',
            unloadEvent: 'onUnloadSwordB'
        }
    });
    state.itemStore.addItem({
        num: 33,
        name: '铁盾A',
        category: ItemCategory.Equipment,
        text: '防御+15',
        hideInToolbox: false,
        equip: {
            slots: [1, '盾牌'],
            value: { ...ZERO_HERO_ATTR, def: 15 },
            percentage: { ...ZERO_HERO_ATTR },
            animate: 'hand',
            loadEvent: '',
            unloadEvent: ''
        }
    });

    const slimeAttr: IEnemyAttr = {
        name: '测试怪',
        hp: 100,
        atk: 30,
        def: 15,
        money: 20,
        exp: 10,
        point: 0,
        guard: new Set()
    };
    state.enemyManager.addPrefab(new Enemy('guardSlime', 101, slimeAttr));

    // 7x3 地图：(1,1)起点，(2,1)剑A，(3,1)剑B，(4,1)盾A，(5,1)怪物
    const mapData = [
        1, 1, 1, 1, 1, 1, 1, 1, 0, 31, 32, 33, 101, 1, 1, 1, 1, 1, 1, 1, 1
    ];
    state.mapStore.addMap({
        floorId: 'F0',
        title: '装备测试层',
        width: 7,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: mapData },
        layerAlias: { 0: 'event' },
        events: { 0: {} }
    });
    state.maps.setMapList(['F0']);
    const map = state.maps.fromRaw(state.mapStore.getMap('F0')!)!;
    map.setActiveStatus(true);

    const attr = state.hero.getModifiableAttribute();
    attr.set('hp', 500);
    attr.set('atk', 10);
    attr.set('def', 10);
    attr.set('mdef', 0);
    attr.set('money', 0);
    attr.set('exp', 0);
    state.hero.equip.setSlots(['武器', '盾牌']);

    await state.hero.changeFloor({
        target: map,
        x: 1,
        y: 1,
        face: FaceDirection.Right
    });
    return state;
}

/** 构造场景 2：滑冰、推箱子 + afterPushBox、破冰镐、冰冻徽章、跳跃靴、大黄门钥匙、地震卷轴 */
async function buildTerrainToolsScenario(
    verifyMode: boolean
): Promise<ICoreState> {
    const { state } = createBaseState({ verifyMode });

    const addTile = (
        num: number,
        id: string,
        type: TileType,
        eventPass: boolean,
        extra: {
            readonly canBreak?: boolean;
            readonly canFreeze?: boolean;
            readonly hitPass?: boolean;
            readonly doorInfo?: { readonly keys?: Record<string, number> };
        } = {}
    ) => {
        const allowPass = eventPass || Boolean(extra.hitPass);
        state.tileStore.addTile({
            num,
            id,
            type,
            events: {},
            pass: {
                onlyEvents: true,
                inPass: allowPass ? ALL_PASS : 0,
                outPass: allowPass ? ALL_PASS : 0
            },
            eventPass,
            translucence: false,
            faceIds: [],
            canBreak: extra.canBreak,
            canFreeze: extra.canFreeze,
            doorInfo: extra.doorInfo
        });
    };

    addTile(1, 'wall', TileType.Terrain, false);
    addTile(2, 'yellowWall', TileType.Terrain, false, { canBreak: true });
    addTile(3, 'ski', TileType.Terrain, true);
    addTile(4, 'box', TileType.Terrain, false, { hitPass: true });
    addTile(5, 'flower', TileType.Terrain, true);
    addTile(6, 'boxed', TileType.Terrain, false, { hitPass: true });
    addTile(7, 'ice', TileType.Animate, false);
    addTile(8, 'lava', TileType.Animate, false, { canFreeze: true });
    addTile(9, 'yellowDoor', TileType.Animate, false, {
        hitPass: true,
        doorInfo: { keys: { yellowKey: 1 } }
    });

    const addTool = (
        num: number,
        id: string,
        name: string,
        category: ItemCategory,
        effect: {
            readonly canUse?: (item: unknown, s: ICoreState) => boolean;
            readonly useEffect?: (item: unknown, s: ICoreState) => void;
        }
    ) => {
        addTile(num, id, TileType.Item, true);
        state.itemStore.addItem({
            num,
            name,
            category,
            text: '',
            hideInToolbox: false,
            effect: effect as never
        });
    };

    addTool(41, 'icePickaxe', '破冰镐', ItemCategory.Consumable, {
        canUse: (_i, s) => canUseIcePickaxe(s),
        useEffect: (_i, s) => {
            void useIcePickaxe(s);
        }
    });
    addTool(42, 'freezeBadge', '冰冻徽章', ItemCategory.Constant, {
        canUse: (_i, s) => canUseFreezeBadge(s),
        useEffect: (_i, s) => useFreezeBadge(s)
    });
    addTool(43, 'jumpShoes', '跳跃靴', ItemCategory.Consumable, {
        canUse: (_i, s) => canUseJumpShoes(s),
        useEffect: (_i, s) => {
            void useJumpShoes(s);
        }
    });
    addTool(44, 'bigKey', '大黄门钥匙', ItemCategory.Consumable, {
        canUse: (_i, s) => canUseBigKey(s),
        useEffect: (_i, s) => {
            void useBigKey(s);
        }
    });
    addTool(45, 'earthquake', '地震卷轴', ItemCategory.Consumable, {
        canUse: (_i, s) => canUseEarthquake(s),
        useEffect: (_i, s) => useEarthquake(s)
    });

    const interp = state.eventSystem.executor.interpreter;
    state.eventStore.addEvent(
        'afterPushBox',
        new FunctionGameEvent(
            interp,
            (_p: IBlockEventParam, env: IBlockEventEnv) => {
                (env.state as ICoreState).flags.setFieldValue(
                    'afterPushBoxFired',
                    true
                );
            },
            EventTrigger.None
        )
    );

    // 11x6 地图：
    // y=1: (1,1)起点 -> (2,1)(3,1)(4,1)三格滑冰 -> (5,1)空地停下 -> (6,1)空地 -> (7,1)空地 -> (8,1)冰墙 -> (9,1)空地
    // y=2: (5,2)箱子，(8,2)岩浆，(9,2)硬墙(给跳跃靴越过)
    // y=3: (5,3)花格，(9,3)空地
    // y=4: (2,4)黄门，(3,4)黄门，(4,4)可破黄墙，(5,4)可破黄墙
    const W = 11;
    const H = 6;
    const grid = new Array<number>(W * H).fill(0);
    for (let x = 0; x < W; x++) {
        grid[0 * W + x] = 1;
        grid[(H - 1) * W + x] = 1;
    }
    for (let y = 0; y < H; y++) {
        grid[y * W + 0] = 1;
        grid[y * W + (W - 1)] = 1;
    }
    grid[1 * W + 2] = 3; // ski
    grid[1 * W + 3] = 3; // ski
    grid[1 * W + 4] = 3; // ski
    grid[2 * W + 5] = 4; // box
    grid[3 * W + 5] = 5; // flower
    grid[1 * W + 8] = 7; // ice
    grid[2 * W + 8] = 8; // lava
    grid[2 * W + 9] = 1; // wall to jump over vertically from (9,1) -> (9,3)
    grid[4 * W + 2] = 9; // yellowDoor
    grid[4 * W + 3] = 9; // yellowDoor
    grid[4 * W + 4] = 2; // yellowWall
    grid[4 * W + 5] = 2; // yellowWall

    state.mapStore.addMap({
        floorId: 'F0',
        title: '地形道具层',
        width: W,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: grid },
        layerAlias: { 0: 'event' },
        events: { 0: {} }
    });
    state.maps.setMapList(['F0']);
    const map = state.maps.fromRaw(state.mapStore.getMap('F0')!)!;
    map.setActiveStatus(true);

    const attr = state.hero.getModifiableAttribute();
    attr.set('hp', 500);
    attr.set('atk', 10);
    attr.set('def', 10);
    state.hero.items.addItem('icePickaxe', 1);
    state.hero.items.addItem('freezeBadge', 1);
    state.hero.items.addItem('jumpShoes', 1);
    state.hero.items.addItem('bigKey', 1);
    state.hero.items.addItem('earthquake', 1);

    await state.hero.changeFloor({
        target: map,
        x: 1,
        y: 1,
        face: FaceDirection.Right
    });
    return state;
}

/** 构造场景 3：25x25 大地图寻路瞬移与跨层楼传 */
async function buildLargeMapScenario(verifyMode: boolean): Promise<ICoreState> {
    const { state } = createBaseState({ verifyMode });

    state.tileStore.addTile({
        num: 1,
        id: 'wall',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: true, inPass: 0, outPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 5,
        id: 'upFloor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 6,
        id: 'downFloor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 21,
        id: 'yellowKey',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 90,
        id: 'fly',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });

    state.itemStore.addItem({
        num: 21,
        name: '黄钥匙',
        category: ItemCategory.Consumable,
        text: '',
        hideInToolbox: false
    });
    state.itemStore.addItem({
        num: 90,
        name: '楼层传送器',
        category: ItemCategory.Constant,
        text: '',
        hideInToolbox: false
    });

    const W = 25;
    const makeBigGrid = () => {
        const g = new Array<number>(W * W).fill(0);
        for (let i = 0; i < W; i++) {
            g[0 * W + i] = 1;
            g[(W - 1) * W + i] = 1;
            g[i * W + 0] = 1;
            g[i * W + (W - 1)] = 1;
        }
        // 内部两道隔墙，迫使寻路在 25x25 大地图内绕行长通道
        for (let y = 1; y < 22; y++) {
            g[y * W + 8] = 1;
        }
        for (let y = 3; y < 24; y++) {
            g[y * W + 16] = 1;
        }
        return g;
    };

    const g0 = makeBigGrid();
    g0[22 * W + 23] = 21; // (23,22) 黄钥匙
    g0[23 * W + 23] = 5; // (23,23) 上楼梯

    const g1 = makeBigGrid();
    g1[23 * W + 23] = 6; // (23,23) 下楼梯
    g1[2 * W + 22] = 21; // (22,2) 黄钥匙

    state.mapStore.addMap({
        floorId: 'BIG0',
        title: '大地图0层',
        width: W,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: g0 },
        layerAlias: { 0: 'event' },
        events: { 0: {} }
    });
    state.mapStore.addMap({
        floorId: 'BIG1',
        title: '大地图1层',
        width: W,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: g1 },
        layerAlias: { 0: 'event' },
        events: { 0: {} }
    });
    state.maps.setMapList(['BIG0', 'BIG1']);
    const m0 = state.maps.fromRaw(state.mapStore.getMap('BIG0')!)!;
    const m1 = state.maps.fromRaw(state.mapStore.getMap('BIG1')!)!;
    m0.setActiveStatus(true);
    m1.setActiveStatus(true);

    const attr = state.hero.getModifiableAttribute();
    attr.set('hp', 500);
    attr.set('atk', 10);
    attr.set('def', 10);
    state.hero.items.addItem('fly', 1);
    markFloorVisited(state, 'BIG0');

    await state.hero.changeFloor({
        target: m0,
        x: 1,
        y: 1,
        face: FaceDirection.Right
    });
    return state;
}

/** 构造场景 4：道具买卖商店、二倍斩、加点事件、自动升级与重生怪跨层重生 */
async function buildGrowthCombatScenario(verifyMode: boolean): Promise<{
    readonly state: ICoreState;
    readonly shopPlugin: DataShopPlugin;
}> {
    const { state, shopPlugin } = createBaseState({
        verifyMode,
        withShop: true,
        levelUp: [
            { need: 0, title: '初级勇士' },
            {
                need: 100,
                title: '进阶勇士',
                add: { hp: 80, atk: 5, def: 3 }
            }
        ]
    });

    state.tileStore.addTile({
        num: 1,
        id: 'wall',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: true, inPass: 0, outPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 5,
        id: 'upFloor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 6,
        id: 'downFloor',
        type: TileType.Terrain,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 21,
        id: 'yellowKey',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 114,
        id: 'skill1',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 102,
        id: 'rebirthSlime',
        type: TileType.Enemy,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: false,
        translucence: false,
        faceIds: []
    });

    state.itemStore.addItem({
        num: 21,
        name: '黄钥匙',
        category: ItemCategory.Consumable,
        text: '',
        hideInToolbox: false
    });
    state.itemStore.addItem({
        num: 114,
        name: '二倍斩',
        category: ItemCategory.Constant,
        text: '',
        hideInToolbox: false,
        effect: {
            canUse: (_i, s) => canUseSkillDoubleStrike(s as ICoreState),
            useEffect: (_i, s) => useSkillDoubleStrike(s as ICoreState)
        }
    });

    // 注册带加点与重生（special 21）的怪物
    const rebirthEnemy = new Enemy<IEnemyAttr>('rebirthSlime', 102, {
        name: '重生史莱姆',
        hp: 100,
        atk: 25,
        def: 15,
        money: 30,
        exp: 100,
        point: 2,
        guard: new Set()
    });
    const rebirthSpecial = state.enemyManager.getSpecial(21)!();
    rebirthEnemy.addSpecial(rebirthSpecial);
    state.enemyManager.addPrefab(rebirthEnemy);

    // 注册战后加点事件：每获得 1 点加点消费 1 个被动 Choice
    const interp = state.eventSystem.executor.interpreter;
    state.eventStore.addEvent(
        'addPoint',
        new FunctionGameEvent(
            interp,
            async (param: IBlockEventParam, env: IBlockEventEnv) => {
                const s = env.state as ICoreState;
                const hero = s.hero.getModifiableAttribute();
                const total =
                    typeof param.custom?.point === 'number'
                        ? param.custom.point
                        : 1;
                for (let i = 0; i < total; i++) {
                    await env.system.executor.interpreter.exec(
                        [
                            {
                                type: StatementType.Call,
                                functionName: 'choices',
                                builtIn: true,
                                async: true,
                                parameters: {
                                    flagKey: 'addPointChoice',
                                    choices: [
                                        ['atk', '攻击+2'],
                                        ['def', '防御+4']
                                    ] as never
                                }
                            }
                        ],
                        {},
                        env
                    );
                    const picked =
                        s.flags.getFieldValue<string>('addPointChoice');
                    if (picked === 'atk') hero.add('atk', 2);
                    else if (picked === 'def') hero.add('def', 4);
                }
            },
            EventTrigger.None
        )
    );

    // 注册道具买卖商店
    const shopState = shopPlugin!.createShopState('itemShop');
    shopState.addItem(21, 5);
    shopState.setPrice(21, 40, 25);
    shopState.enable();
    shopPlugin!.manager.addShop(shopState);

    // 两层 5x3 地图：F0 (1,1)起点 -> (2,1)重生怪 -> (3,1)上楼梯；F1 (3,1)下楼梯
    const f0 = [1, 1, 1, 1, 1, 1, 0, 102, 5, 1, 1, 1, 1, 1, 1];
    const f1 = [1, 1, 1, 1, 1, 1, 0, 0, 6, 1, 1, 1, 1, 1, 1];
    state.mapStore.addMap({
        floorId: 'F0',
        title: '养成0层',
        width: 5,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: f0 },
        layerAlias: { 0: 'event' },
        events: { 0: {} }
    });
    state.mapStore.addMap({
        floorId: 'F1',
        title: '养成1层',
        width: 5,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: f1 },
        layerAlias: { 0: 'event' },
        events: { 0: {} }
    });
    state.maps.setMapList(['F0', 'F1']);
    const m0 = state.maps.fromRaw(state.mapStore.getMap('F0')!)!;
    const m1 = state.maps.fromRaw(state.mapStore.getMap('F1')!)!;
    m0.setActiveStatus(true);
    m1.setActiveStatus(true);

    const attr = state.hero.getModifiableAttribute();
    attr.set('level', 0);
    attr.set('hp', 500);
    attr.set('atk', 20);
    attr.set('def', 10);
    attr.set('mana', 20);
    attr.set('money', 100);
    attr.set('exp', 0);
    state.flags.setFieldValue('enableAddPoint', true);
    state.hero.items.addItem('skill1', 1);

    await state.hero.changeFloor({
        target: m0,
        x: 1,
        y: 1,
        face: FaceDirection.Right
    });
    return { state, shopPlugin: shopPlugin! };
}

describe('End-to-end replay integration for uncovered native mechanics', () => {
    // 验证装备穿脱、替换、套装切换与 loadEvent/unloadEvent 在录制、离线验证、二次录制和回退重播中完全一致
    it('replays equipment equip, replace, unequip, and load/unload events consistently', async () => {
        const live = await buildEquipScenario(false);

        // 拾取剑A、剑B、盾A
        await stepHero(live, FaceDirection.Right);
        await stepHero(live, FaceDirection.Right);
        await stepHero(live, FaceDirection.Right);

        const uidA = live.hero.items.equipment.instancesOf(31)[0].uid;
        const uidB = live.hero.items.equipment.instancesOf(32)[0].uid;
        const uidShield = live.hero.items.equipment.instancesOf(33)[0].uid;

        // 穿剑A -> 穿盾A -> 用剑B替换剑A -> 打怪 -> 卸盾A -> 切回剑A
        await equipWithEvents(live, uidA, 0);
        await equipWithEvents(live, uidShield, 1);
        await equipWithEvents(live, uidB, 0);
        await stepHero(live, FaceDirection.Right);
        await unequipWithEvents(live, 1);
        await equipWithEvents(live, uidA, 0);

        const recorded = listCommands(live.replaySystem.array);
        const snap = live.replaySystem.array.slice();
        const liveHp = live.hero.attribute.getFinalAttribute('hp');
        const liveAtk = live.hero.attribute.getFinalAttribute('atk');
        const liveDef = live.hero.attribute.getFinalAttribute('def');
        const liveLog = live.flags.getFieldValue<string>('equipLog');

        // 攻击 10+25=35 vs 怪防 15 => 每回合20伤、5回合；怪攻30 vs 防10+15=25 => 4*5=20 伤 => hp=480
        expect(liveHp).toBe(480);
        expect(liveAtk).toBe(20);
        expect(liveDef).toBe(10);
        expect(liveLog).toBe('loadA,unloadA,loadB,unloadB,loadA');

        // 独立无头验证 + 二次录制字节级一致
        const verifyState = await buildEquipScenario(true);
        const res = await verifyReplay(snap, {
            coreState: verifyState,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(res.ok).toBe(true);
        expect(res.summary.hp).toBe(liveHp);
        expect(res.summary.atk).toBe(liveAtk);
        expect(res.summary.def).toBe(liveDef);
        expect(verifyState.flags.getFieldValue('equipLog')).toBe(liveLog);
        expect(verifyState.hero.equip.getEquipped(0)).toBe(uidA);
        expect(verifyState.hero.equip.getEquipped(1)).toBeUndefined();
        expect(listCommands(verifyState.replaySystem.array)).toEqual(recorded);

        // 回放沙箱中途存档读档回退并续播剩余切片，终态与完整回放一致
        const stepState = await buildEquipScenario(false);
        const initSave = stepState.saveState(SaveCompression.NoCompression);
        const sandbox = stepState.replaySystem.createReplaySandbox({
            route: buildRoute(snap),
            reseter: {
                reset: () =>
                    stepState.loadState(initSave, SaveCompression.NoCompression)
            },
            startIndex: 0
        });
        const mid = await sandbox.playTo(5);
        expect(mid.ok).toBe(true);
        const midSave = stepState.saveState(SaveCompression.NoCompression);
        const midReplaySave = stepState.replaySystem.saveState(
            SaveCompression.NoCompression
        );
        expect(await sandbox.step()).toBe(true);
        await sandbox.stop();

        // 读回第 5 步存档并用 remaining 切片续播至结尾
        stepState.loadState(midSave, SaveCompression.NoCompression);
        const restSandbox = stepState.replaySystem.createReplaySandbox({
            route: buildRoute(midReplaySave.remaining!),
            reseter: { reset: () => {} },
            startIndex: 0
        });
        const end = await restSandbox.runToEnd();
        expect(end.ok).toBe(true);
        expect(stepState.hero.attribute.getFinalAttribute('hp')).toBe(liveHp);
        expect(stepState.flags.getFieldValue('equipLog')).toBe(liveLog);
        expect(listCommands(stepState.replaySystem.array)).toEqual(recorded);
    });

    // 验证滑冰派生步不重复入录像，并与推箱子、破冰镐、冰冻徽章、跳跃靴、大黄门钥匙、地震卷轴构成完整录像闭环
    it('replays ice skating, box pushing, and directional/global tools with exact re-recording', async () => {
        const live = await buildTerrainToolsScenario(false);

        // 1. 滑冰：单次 Right 跨越 (2,1)(3,1)(4,1) 停在 (5,1)，仅录 1 步 Right
        await stepHero(live, FaceDirection.Right);
        expect(live.hero.location.x).toBe(5);
        expect(live.replaySystem.array.length).toBe(1);

        // 2. 推箱子：从 (5,1) 向下推 (5,2) 箱子到 (5,3) 花格，触发 afterPushBox，再回到 (5,1) 走至 (7,1)
        await stepHero(live, FaceDirection.Down);
        expect(live.hero.location.x).toBe(5);
        expect(live.hero.location.y).toBe(2);
        expect(live.flags.getFieldValue('afterPushBoxFired')).toBe(true);

        await stepHero(live, FaceDirection.Up);
        await stepHero(live, FaceDirection.Right);
        await stepHero(live, FaceDirection.Right);
        // 3. 在 (7,1) 面向右用破冰镐破坏 (8,1) 冰墙
        expect(live.hero.items.useItem('icePickaxe')).toBe(true);
        await waitLastItemUseEvent(live);

        // 走到 (8,1) 后转向下方，用冰冻徽章消除 (8,2) 熔岩
        await stepHero(live, FaceDirection.Right);
        turnHeroDirection(live, FaceDirection.Down);
        expect(live.hero.items.useItem('freezeBadge')).toBe(true);

        // 走到 (9,1) 后转向下方，用跳跃靴越过 (9,2) 硬墙落到 (9,3)
        await stepHero(live, FaceDirection.Right);
        turnHeroDirection(live, FaceDirection.Down);
        expect(live.hero.items.useItem('jumpShoes')).toBe(true);
        await waitLastItemUseEvent(live);
        expect(live.hero.location.x).toBe(9);
        expect(live.hero.location.y).toBe(3);

        // 4. 大黄门钥匙开启本层全部黄门 + 地震卷轴破坏全部可破黄墙
        expect(live.hero.items.useItem('bigKey')).toBe(true);
        await waitLastItemUseEvent(live);
        expect(live.hero.items.useItem('earthquake')).toBe(true);

        const recorded = listCommands(live.replaySystem.array);
        const snap = live.replaySystem.array.slice();
        const liveLayer = live.maps.getMap('F0')!.eventLayer!;
        expect(liveLayer.getBlock(8, 1)).toBe(0);
        expect(liveLayer.getBlock(8, 2)).toBe(0);
        expect(liveLayer.getBlock(2, 4)).toBe(0);
        expect(liveLayer.getBlock(3, 4)).toBe(0);
        expect(liveLayer.getBlock(4, 4)).toBe(0);
        expect(liveLayer.getBlock(5, 4)).toBe(0);

        // 离线验证 + 二次录制完全一致
        const verifyState = await buildTerrainToolsScenario(true);
        const res = await verifyReplay(snap, {
            coreState: verifyState,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(res.ok).toBe(true);
        expect(res.summary.x).toBe(9);
        expect(res.summary.y).toBe(3);
        expect(verifyState.flags.getFieldValue('afterPushBoxFired')).toBe(true);
        const verifyLayer = verifyState.maps.getMap('F0')!.eventLayer!;
        expect(verifyLayer.getBlock(5, 3)).toBe(6); // boxed
        expect(verifyLayer.getBlock(8, 1)).toBe(0);
        expect(verifyLayer.getBlock(8, 2)).toBe(0);
        expect(verifyLayer.getBlock(2, 4)).toBe(0);
        expect(verifyLayer.getBlock(5, 4)).toBe(0);
        expect(listCommands(verifyState.replaySystem.array)).toEqual(recorded);
    });

    // 验证 25x25 大地图跨隔墙寻路瞬移、上楼与跨层楼传的录像闭环与回退重播
    it('replays large 25x25 map teleportation and cross-floor fly consistently', async () => {
        const live = await buildLargeMapScenario(false);

        // 在 25x25 大地图上跨两道长隔墙瞬移到 (23, 21)
        const tp1 = live.pathfinding.teleportTo({ x: 23, y: 21 });
        expect(tp1).not.toBeNull();
        await tp1!.controller.onEnd;

        // 向下拾取 (23,22) 黄钥匙，再向下踩 (23,23) 上楼梯到达 BIG1
        await stepHero(live, FaceDirection.Down);
        await stepHero(live, FaceDirection.Down);
        expect(live.hero.location.floorId).toBe('BIG1');

        // 在 BIG1 大地图上瞬移到 (22, 3)，向上拾取 (22, 2) 黄钥匙
        const tp2 = live.pathfinding.teleportTo({ x: 22, y: 3 });
        expect(tp2).not.toBeNull();
        await tp2!.controller.onEnd;
        await stepHero(live, FaceDirection.Up);
        expect(live.hero.items.itemCount('yellowKey')).toBe(2);

        // 使用楼层传送器飞回 BIG0，再瞬移到 (1, 2)
        const flyRes = await flyToFloor(live, 'BIG0');
        expect(flyRes.ok).toBe(true);
        const tp3 = live.pathfinding.teleportTo({ x: 1, y: 2 });
        expect(tp3).not.toBeNull();
        await tp3!.controller.onEnd;

        const recorded = listCommands(live.replaySystem.array);
        const snap = live.replaySystem.array.slice();

        // 离线验证 + 二次录制一致
        const verifyState = await buildLargeMapScenario(true);
        const res = await verifyReplay(snap, {
            coreState: verifyState,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(res.ok).toBe(true);
        expect(res.summary.floorId).toBe('BIG0');
        expect(res.summary.x).toBe(1);
        expect(res.summary.y).toBe(2);
        expect(verifyState.hero.items.itemCount('yellowKey')).toBe(2);
        expect(listCommands(verifyState.replaySystem.array)).toEqual(recorded);

        // 沙箱中途暂停后单步推进并播完剩余步骤
        const stepState = await buildLargeMapScenario(false);
        const initSave = stepState.saveState(SaveCompression.NoCompression);
        const sandbox = stepState.replaySystem.createReplaySandbox({
            route: buildRoute(snap),
            reseter: {
                reset: () =>
                    stepState.loadState(initSave, SaveCompression.NoCompression)
            },
            startIndex: 0
        });
        const mid = await sandbox.playTo(recorded.length - 2);
        expect(mid.ok).toBe(true);
        expect(await sandbox.step()).toBe(true);
        const end = await sandbox.runToEnd();
        expect(end.ok).toBe(true);
        expect(stepState.hero.location.floorId).toBe('BIG0');
        expect(stepState.hero.location.x).toBe(1);
        expect(stepState.hero.location.y).toBe(2);
        expect(listCommands(stepState.replaySystem.array)).toEqual(recorded);
    });

    // 验证道具商店买卖、二倍斩技能消耗、战后加点被动选项、自动升级与重生怪跨层重生的完整录像闭环
    it('replays item shop buy/sell, double-strike skill, addPoint choices, levelUp, and rebirth enemy', async () => {
        const { state: live, shopPlugin } =
            await buildGrowthCombatScenario(false);

        // 1. 商店买 2 把黄钥匙（-80 金币），再卖 1 把（+25 金币）=> money=45, yk=1
        const shopState = shopPlugin.manager.getShop('itemShop')!;
        shopPlugin.shop.openShop(shopState);
        expect(shopPlugin.shop.buyItem(21, 2)).toBe(ShopTradeResult.Success);
        expect(shopPlugin.shop.sellItem(21, 1)).toBe(ShopTradeResult.Success);
        shopPlugin.shop.closeShop();

        // 2. 开启二倍斩技能（消耗 5 魔力，战斗时 atk 翻倍 20 -> 40）
        expect(live.hero.items.useItem('skill1')).toBe(true);
        expect(live.flags.getFieldValue('skill')).toBe(1);

        // 构造完整录像（含 2 次加点被动 Choice + 上楼触发重生 + 下楼再战 + 2 次加点 Choice）
        // 先收集前面已录的主动步，再追加后续完整操作序列用于 verifyReplay 闭环校验
        const route = new ReplayArray({
            initCommandLength: 32,
            initParamLength: 128,
            commandExpandMultiplier: 1.5,
            paramExpandMultiplier: 1.5,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        for (const [cmd, params] of listCommands(live.replaySystem.array)) {
            route.add(cmd, [...params]);
        }
        // 首次击杀 (2,1) 重生史莱姆（二倍斩：atk=40 vs def=15 => 4回合，3*15=45伤，mana 20->15，exp 0->100 自动升级 hp+80 atk+5 def+3）
        route.add(ReplayCode.Right, []);
        route.add(ReplayCode.Choice, ['atk']); // 加点1：atk+2
        route.add(ReplayCode.Choice, ['def']); // 加点2：def+4
        // 走过 (2,1) 踩 (3,1) 上楼到 F1，再踩 (3,1) 原地不行，左移一格再右移踩下楼回 F0 触发重生
        route.add(ReplayCode.Right, []);
        route.add(ReplayCode.Right, []); // (2,1) -> (3,1) 上楼到 F1(3,1)
        route.add(ReplayCode.Left, []); // F1(3,1) -> F1(2,1)
        route.add(ReplayCode.Right, []); // F1(2,1) -> F1(3,1) 下楼回 F0(3,1)，重生史莱姆在 (2,1) 复活
        // 不开二倍斩再次向左击杀复活的重生史莱姆（此时 atk=27, def=17）
        route.add(ReplayCode.Left, []);
        route.add(ReplayCode.Choice, ['atk']); // 加点3：atk+2
        route.add(ReplayCode.Choice, ['def']); // 加点4：def+4

        const expectedCommands = listCommands(route);
        const snap = route.slice();

        // 在全新无头 CoreState 上运行 verifyReplay
        const { state: verifyState } = await buildGrowthCombatScenario(true);
        const res = await verifyReplay(snap, {
            coreState: verifyState,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(res.ok).toBe(true);
        expect(res.replayed).toBe(expectedCommands.length);

        // 数值核对：
        // 商店后 money=45, yk=1
        // 战1（二倍斩 atk=40, def=10）：4 回合受伤 3*(25-10)=45，mana=15，money=75，exp=100 升级(level=1, hp+80, atk+5, def+3)
        //   加点1+2：atk=20+5+2=27, def=10+3+4=17，hp=500-45+80=535
        // 跨层回 F0 重生史莱姆复活于 (2,1)
        // 战2（普攻 atk=27, def=17）：heroPer=12 => ceil(100/12)=9回合，受伤 8*(25-17)=64 => hp=471
        //   money=105, exp=200，加点3+4 => atk=29, def=21
        expect(verifyState.hero.attribute.getFinalAttribute('level')).toBe(1);
        expect(verifyState.hero.attribute.getFinalAttribute('hp')).toBe(471);
        expect(verifyState.hero.attribute.getFinalAttribute('atk')).toBe(29);
        expect(verifyState.hero.attribute.getFinalAttribute('def')).toBe(21);
        expect(verifyState.hero.attribute.getFinalAttribute('mana')).toBe(15);
        expect(verifyState.hero.attribute.getFinalAttribute('money')).toBe(105);
        expect(verifyState.hero.attribute.getFinalAttribute('exp')).toBe(200);
        expect(verifyState.hero.items.itemCount('yellowKey')).toBe(1);
        expect(verifyState.flags.getFieldValue('battles')).toBe(2);
        expect(verifyState.flags.getFieldValue('skill')).toBe(0);
        // 二次录制应与输入录像逐条完全一致（含 ShopBuy/ShopSell/UseItem/Move/被动 Choice）
        expect(listCommands(verifyState.replaySystem.array)).toEqual(
            expectedCommands
        );
    });
});
