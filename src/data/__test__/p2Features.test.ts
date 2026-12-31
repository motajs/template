import { afterAll, describe, expect, it, vi } from 'vitest';
import { logger } from '@motajs/common';
import { WebLoadStarter } from '@motajs/loader';
import { Enemy, ISpecial, ValueModifier } from '@user/data-base';
import {
    Dir4FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    FunctionGameEvent,
    IEnemyAttr,
    IHeroAttr,
    IMapRawData,
    ItemCategory,
    ITileDoorInfo,
    SaveCompression,
    TileType
} from '@user/data-common';
import { CoreState, ICoreState } from '@user/data-state';
import {
    createFloorEnemyContext,
    initializeEnemy,
    ISpecial13Value,
    ISpecial19Value,
    ISpecial9Value,
    MainDamageCalculator
} from '../enemy';
import { EnemyCombatHooks } from '../enemy/hook';
import {
    changeFloorWithEvents,
    DefaultHeroMoveTopImpl,
    DefaultPassPredicateImpl,
    isDoorTile,
    openDoorWithEvents,
    PathPassPredicateImpl,
    tryUseStair
} from '../hero';
import { attachMapData } from '../map';
import {
    EventBattle,
    EventInsertEvent,
    EventInsertEvents,
    EventSetEnemy
} from '../event';
import { mergeConfigDefaults } from '../loader/hook';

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

function createBaseHeroAttr(overrides?: Partial<IHeroAttr>): IHeroAttr {
    return {
        name: 'hero',
        hp: 500,
        hpmax: 0,
        atk: 100,
        def: 20,
        mdef: 0,
        money: 0,
        exp: 0,
        mana: 0,
        manamax: 0,
        level: 1,
        ...overrides
    };
}

function createEnemyAttr(overrides?: Partial<IEnemyAttr>): IEnemyAttr {
    return {
        name: 'slime',
        hp: 50,
        atk: 30,
        def: 0,
        money: 10,
        exp: 5,
        point: 0,
        guard: new Set(),
        ...overrides
    };
}

function makeSpecial<T>(
    state: CoreState,
    code: number,
    value?: T
): ISpecial<T> {
    const creator = state.enemyManager.getSpecial(code);
    if (!creator) {
        throw new Error(`Special ${code} not registered`);
    }
    const sp = creator() as ISpecial<T>;
    if (value !== undefined) {
        sp.setValue(value);
    }
    return sp;
}

function addTestTile(
    state: CoreState,
    num: number,
    id: string,
    type: TileType,
    eventPass: boolean = true,
    inPass: number = 15,
    doorInfo?: ITileDoorInfo
): void {
    state.tileStore.addTile({
        num,
        id,
        type,
        pass: { inPass, outPass: 15, onlyEvents: false },
        eventPass,
        events: {},
        image: 'terrains',
        x: 0,
        y: 0,
        doorInfo
    } as never);
}

function createTestCoreState(heroOverrides?: Partial<IHeroAttr>): CoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [],
        events: []
    });
    const dir4 = new Dir4FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.hero.createAttribute(createBaseHeroAttr(heroOverrides));
    state.hero.registerModifier(
        '@system/value',
        () => new ValueModifier(0) as never
    );
    state.hero.createLocation(
        { x: 0, y: 0, direction: FaceDirection.Right },
        dir4
    );
    initializeEnemy(state);
    state.enemyContext.resize(5, 5);
    return state;
}

describe('P2 combat rules, criticals and switches', () => {
    // 验证反击按总回合数 turn 计算，1 回合击杀亦触发 1 次反击
    it('multiplies counterattack damage by total turns including 1-turn kill', () => {
        const state = createTestCoreState({ hp: 500, atk: 100, def: 10 });
        const enemy = new Enemy(
            'enemy-1',
            1,
            createEnemyAttr({ hp: 50, atk: 10, def: 0 })
        );
        enemy.addSpecial(makeSpecial(state, 6, 50));

        const calculator = new MainDamageCalculator();
        const result = calculator.calculate({
            enemy,
            context: state.enemyContext,
            locator: { x: 1, y: 1 },
            hero: state.hero.getAttribute(),
            state
        });

        expect(result.turn).toBe(1);
        expect(result.damage).toBe(50);
    });

    // 验证坚固与模仿怪在临界二分试探中不会产出假临界
    it('produces no fake criticals for solid or mimic enemies', () => {
        const state = createTestCoreState({ hp: 500, atk: 50, def: 20 });
        const ctx = state.enemyContext;

        const solid = new Enemy(
            'solid-1',
            1,
            createEnemyAttr({ hp: 20, atk: 30, def: 10 })
        );
        solid.addSpecial(makeSpecial(state, 3));
        ctx.setEnemyAt({ x: 0, y: 0 }, solid);

        const mimic = new Enemy(
            'mimic-2',
            2,
            createEnemyAttr({ hp: 100, atk: 10, def: 10 })
        );
        mimic.addSpecial(makeSpecial(state, 8));
        ctx.setEnemyAt({ x: 1, y: 0 }, mimic);

        ctx.buildup();
        const damageSystem = ctx.getDamageSystem()!;
        const solidView = ctx.getEnemyByLoc(0, 0)!;
        const mimicView = ctx.getEnemyByLoc(1, 0)!;

        const solidCrits = [
            ...damageSystem.calculateViewCritical(solidView, 'atk')
        ];
        expect(solidCrits).toHaveLength(0);

        const mimicDamage = damageSystem.getDamageInfo(mimicView)!;
        expect(mimicDamage.turn).toBe(Math.ceil(100 / (50 - 20)));
        expect(Number.isFinite(mimicDamage.damage)).toBe(true);
    });

    // 验证吸血按勇士最终生命值而非基础生命值计算
    it('calculates vampire damage using hero final hp', () => {
        const state = createTestCoreState({ hp: 200, atk: 100, def: 20 });
        state.hero
            .getModifiableAttribute()
            .addModifier('hp', new ValueModifier(300));
        const enemy = new Enemy(
            'vampire-1',
            1,
            createEnemyAttr({ hp: 50, atk: 20, def: 0 })
        );
        enemy.addSpecial(
            makeSpecial<ISpecial9Value>(state, 9, { vampire: 20, add: false })
        );

        const calculator = new MainDamageCalculator();
        const result = calculator.calculate({
            enemy,
            context: state.enemyContext,
            locator: { x: 0, y: 0 },
            hero: state.hero.getAttribute(),
            state
        });

        expect(result.damage).toBe(100);
    });

    // 验证 poisonAdd 开关控制中毒伤害叠加或取最大值，以及退化不使攻防跌破 0
    it('supports poisonAdd stacking switch and clamps degrade above zero', async () => {
        const state = createTestCoreState({ hp: 500, atk: 3, def: 2 });
        const hooks = new EnemyCombatHooks(state);
        const enemy = new Enemy('poison-1', 1, createEnemyAttr());
        enemy.addSpecial(makeSpecial(state, 10, 10));
        enemy.addSpecial(
            makeSpecial<ISpecial19Value>(state, 19, {
                atkValue: 10,
                defValue: 10
            })
        );

        const info = {
            damage: 0,
            turn: 1,
            handler: {
                enemy,
                context: state.enemyContext,
                locator: { x: 0, y: 0 },
                hero: state.hero.getAttribute(),
                state
            }
        };

        state.flags.setFieldValue('poison', 6);
        await hooks.onAfterCombat(info);
        expect(state.flags.getFieldValue<number>('poison')).toBe(10);
        expect(state.hero.getAttribute().getBaseAttribute('atk')).toBe(0);
        expect(state.hero.getAttribute().getBaseAttribute('def')).toBe(0);

        state.flags.setFieldValue('poisonAdd', true);
        await hooks.onAfterCombat(info);
        expect(state.flags.getFieldValue<number>('poison')).toBe(20);
    });

    // 验证 noBattle 拦截非强制战斗、放行强制战斗，并累计 battles 计数
    it('respects noBattle switch and increments battles counter', async () => {
        const state = createTestCoreState({ hp: 500, atk: 100, def: 20 });
        const enemy = new Enemy(
            'enemy-1',
            1,
            createEnemyAttr({ hp: 50, atk: 10, def: 0 })
        );
        state.flags.setFieldValue('noBattle', true);

        await state.combat.battleComputed(enemy, false);
        expect(state.flags.getFieldValue<number>('battles')).toBeUndefined();

        await state.combat.battleComputed(enemy, true);
        expect(state.flags.getFieldValue<number>('battles')).toBe(1);
    });

    // 验证地图伤害开关 no_zone/no_between 与夹击同种怪判定及向下取整半血
    it('enforces map damage switches and same-code between damage formula', () => {
        const state = createTestCoreState({ hp: 101, atk: 10, def: 0 });
        const ctx = state.enemyContext;

        const zoneEnemy = new Enemy('zone-1', 1, createEnemyAttr());
        zoneEnemy.addSpecial(
            makeSpecial<ISpecial13Value>(state, 13, {
                zone: 25,
                range: 1,
                square: false
            })
        );
        ctx.setEnemyAt({ x: 0, y: 0 }, zoneEnemy);

        // 两个同 code=2 的夹击怪夹住 (2, 1)
        const betweenA = new Enemy('between-a', 2, createEnemyAttr());
        betweenA.addSpecial(makeSpecial(state, 14));
        const betweenB = new Enemy('between-b', 2, createEnemyAttr());
        betweenB.addSpecial(makeSpecial(state, 14));
        // 不同 code=3 的夹击怪夹住 (2, 3)，不应触发夹击
        const betweenOther = new Enemy('between-c', 3, createEnemyAttr());
        betweenOther.addSpecial(makeSpecial(state, 14));
        ctx.setEnemyAt({ x: 1, y: 1 }, betweenA);
        ctx.setEnemyAt({ x: 3, y: 1 }, betweenB);
        ctx.setEnemyAt({ x: 1, y: 3 }, betweenA.clone());
        ctx.setEnemyAt({ x: 3, y: 3 }, betweenOther);

        ctx.buildup();
        const mapDamage = ctx.getMapDamage()!;

        expect(mapDamage.getReducedDamage({ x: 1, y: 0 })?.damage).toBe(25);
        expect(mapDamage.getReducedDamage({ x: 2, y: 1 })?.damage).toBe(50);
        expect(mapDamage.getReducedDamage({ x: 2, y: 3 })?.damage ?? 0).toBe(0);

        state.flags.setFieldValue('no_zone', true);
        state.flags.setFieldValue('no_between', true);
        mapDamage.refreshAll();
        expect(mapDamage.getReducedDamage({ x: 1, y: 0 })?.damage ?? 0).toBe(0);
        expect(mapDamage.getReducedDamage({ x: 2, y: 1 })?.damage ?? 0).toBe(0);
    });
});

describe('P2 doors, terrain, allowDeadZone and eachArrive', () => {
    // 验证基于图块 doorInfo 的开门逻辑：消耗钥匙、不消耗钥匙、多钥匙原子校验与特殊门禁止直开
    it('opens doors driven by tile doorInfo including requireKeys and canOpen', async () => {
        const state = createTestCoreState();
        addTestTile(state, 201, 'steelDoor', TileType.Terrain, false, 0, {
            keys: { steelKey: 1 }
        });
        addTestTile(state, 202, 'masterDoor', TileType.Terrain, false, 0, {
            requireKeys: { masterKey: 1 },
            keys: { steelKey: 1 }
        });
        addTestTile(state, 203, 'specialDoor', TileType.Terrain, false, 0, {
            canOpen: false
        });
        addTestTile(state, 301, 'steelKey', TileType.Item, true, 15);
        addTestTile(state, 302, 'masterKey', TileType.Item, true, 15);
        state.itemStore.addItem({
            num: 301,
            id: 'steelKey',
            name: '铁钥匙',
            category: ItemCategory.Constant,
            hideInToolbox: false,
            text: ''
        } as never);
        state.itemStore.addItem({
            num: 302,
            id: 'masterKey',
            name: '万能钥匙',
            category: ItemCategory.Constant,
            hideInToolbox: false,
            text: ''
        } as never);

        expect(isDoorTile(state, 201)).toBe(true);
        expect(isDoorTile(state, 203)).toBe(true);
        expect(isDoorTile(state, 301)).toBe(false);

        const map = state.maps.createMap('f1', 5, 5);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        layer.setBlock(201, 1, 1);
        layer.setBlock(202, 2, 1);
        layer.setBlock(203, 3, 1);

        // 无铁钥匙不能开铁门
        const denied = await openDoorWithEvents(
            state,
            state.eventSystem,
            layer,
            1,
            1,
            true
        );
        expect(denied).toBe(false);
        expect(layer.getBlock(1, 1)).toBe(201);

        // 持有铁钥匙后可开铁门并扣除
        state.hero.items.addItem('steelKey', 1);
        const opened = await openDoorWithEvents(
            state,
            state.eventSystem,
            layer,
            1,
            1,
            true
        );
        expect(opened).toBe(true);
        expect(state.hero.items.itemCount('steelKey')).toBe(0);

        // 仅持铁钥匙缺少不消耗钥匙 masterKey 时拒绝开门，且不扣除铁钥匙
        state.hero.items.addItem('steelKey', 1);
        const missingMaster = await openDoorWithEvents(
            state,
            state.eventSystem,
            layer,
            2,
            1,
            true
        );
        expect(missingMaster).toBe(false);
        expect(state.hero.items.itemCount('steelKey')).toBe(1);

        // 补齐 masterKey 后可开启：扣除 steelKey，保留 masterKey
        state.hero.items.addItem('masterKey', 1);
        const openedMaster = await openDoorWithEvents(
            state,
            state.eventSystem,
            layer,
            2,
            1,
            true
        );
        expect(openedMaster).toBe(true);
        expect(state.hero.items.itemCount('steelKey')).toBe(0);
        expect(state.hero.items.itemCount('masterKey')).toBe(1);

        // canOpen: false 的特殊门无法直接撞开，但脚本强制开门可开启
        const specialDenied = await openDoorWithEvents(
            state,
            state.eventSystem,
            layer,
            3,
            1,
            true
        );
        expect(specialDenied).toBe(false);
        const specialForced = await openDoorWithEvents(
            state,
            state.eventSystem,
            layer,
            3,
            1,
            false
        );
        expect(specialForced).toBe(true);
    });

    // 验证岩浆、毒衰咒网地形效果与护符免疫
    it('applies negative terrain effects and respects amulet immunity', async () => {
        const state = createTestCoreState({ hp: 500, atk: 50, def: 50 });
        addTestTile(state, 10, 'lava', TileType.Terrain);
        addTestTile(state, 11, 'lavaNet', TileType.Terrain);
        addTestTile(state, 12, 'poisonNet', TileType.Terrain);
        addTestTile(state, 13, 'curseNet', TileType.Terrain);
        addTestTile(state, 14, 'amulet', TileType.Item);
        state.itemStore.addItem({
            num: 14,
            id: 'amulet',
            name: '护符',
            category: ItemCategory.Constant,
            hideInToolbox: false,
            text: ''
        } as never);

        const map = state.maps.createMap('f1', 5, 5);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        layer.setBlock(10, 1, 0);
        layer.setBlock(11, 2, 0);
        layer.setBlock(12, 3, 0);
        layer.setBlock(13, 4, 0);
        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        const moverImpl = new DefaultHeroMoveTopImpl(state);
        state.hero.location.mover.useTopImplementation(moverImpl);
        const stepRight = async () => {
            state.hero.location.mover.step(FaceDirection.Right, 1);
            const ctrl = state.hero.location.mover.start();
            if (ctrl) await ctrl.onEnd;
        };

        await stepRight();
        expect(state.hero.attribute.getBaseAttribute('hp')).toBe(400);
        expect(state.flags.getFieldValue<number>('steps')).toBe(1);

        // 血网纳入 MapDamage，按旧版惯例为永久地形，走上去扣血且不自动移除
        expect(
            state.enemyContext.getMapDamage()?.getReducedDamage({ x: 2, y: 0 })
                ?.damage
        ).toBe(100);
        await stepRight();
        expect(state.hero.attribute.getBaseAttribute('hp')).toBe(300);
        expect(layer.getBlock(2, 0)).toBe(11);
        expect(
            state.enemyContext.getMapDamage()?.getReducedDamage({ x: 2, y: 0 })
                ?.damage
        ).toBe(100);

        await stepRight();
        expect(state.flags.getFieldValue<number>('poison')).toBe(10);
        // 毒网与咒网按旧版惯例为永久地形，踩过后不自动移除
        expect(layer.getBlock(3, 0)).toBe(12);

        await stepRight();
        expect(state.flags.getFieldValue<boolean>('curse')).toBe(true);
        expect(layer.getBlock(4, 0)).toBe(13);

        // 清除前述毒网附加的中毒状态后，再验证持有护符踩岩浆不掉血
        state.flags.setFieldValue('poison', 0);
        const hpBeforeAmulet = state.hero.attribute.getBaseAttribute('hp');
        state.hero.items.addItem('amulet', 1);
        state.hero.location.setPos(0, 0);
        await stepRight();
        expect(state.hero.attribute.getBaseAttribute('hp')).toBe(
            hpBeforeAmulet
        );
    });

    // 验证推箱子到花格转换为 boxed 并在无剩余 box 时触发 afterPushBox
    it('pushes box onto flower and triggers afterPushBox when cleared', async () => {
        const state = createTestCoreState();
        addTestTile(state, 20, 'box', TileType.Terrain, false, 15);
        addTestTile(state, 21, 'boxed', TileType.Terrain, false, 15);
        addTestTile(state, 22, 'flower', TileType.Terrain, true, 15);

        const map = state.maps.createMap('f1', 5, 5);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        layer.setBlock(20, 1, 0);
        layer.setBlock(22, 2, 0);
        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        const afterPushSpy = vi.fn();
        state.eventStore.addEvent(
            'afterPushBox',
            new FunctionGameEvent(
                state.eventSystem.executor.interpreter,
                () => {
                    afterPushSpy();
                },
                EventTrigger.None
            )
        );

        const moverImpl = new DefaultHeroMoveTopImpl(state);
        await moverImpl.hit({
            state,
            floorId: 'f1',
            currLoc: { x: 0, y: 0 },
            nextLoc: { x: 1, y: 0 },
            direction: FaceDirection.Right,
            face: state.faceManager.get<FaceDirection>(FaceGroup.Dir4)!
        });

        expect(layer.getBlock(1, 0)).toBe(0);
        expect(layer.getBlock(2, 0)).toBe(21);
        expect(afterPushSpy).toHaveBeenCalledTimes(1);
    });

    // 验证 allowDeadZone 关闭时禁止踏入致死地图伤害格，开启后允许通过
    it('blocks lethal map damage tiles unless allowDeadZone is enabled', async () => {
        const state = createTestCoreState({ hp: 50, atk: 10, def: 0 });
        const map = state.maps.createMap('f1', 5, 5);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        const ctx = state.enemyContext;
        ctx.resize(5, 5);
        const zoneEnemy = new Enemy('zone-dead', 1, createEnemyAttr());
        zoneEnemy.addSpecial(
            makeSpecial<ISpecial13Value>(state, 13, {
                zone: 60,
                range: 1,
                square: false
            })
        );
        ctx.setEnemyAt({ x: 1, y: 1 }, zoneEnemy);
        ctx.buildup();

        const predicate = new DefaultPassPredicateImpl(state);
        const check = () =>
            predicate.canPass({
                state,
                map,
                currLoc: { x: 0, y: 0 },
                nextLoc: { x: 1, y: 0 },
                direction: FaceDirection.Right
            });

        expect(check()).toBe(false);

        state.flags.setFieldValue('allowDeadZone', true);
        expect(check()).toBe(true);
    });

    // 验证每次进入楼层均会执行 eachArrive 事件
    it('executes eachArrive event on every arrival to the floor', async () => {
        const state = createTestCoreState();
        const rawF1: IMapRawData = {
            floorId: 'f1',
            title: 'F1',
            width: 3,
            height: 3,
            map: { event: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
            eventLayer: 'event',
            events: {},
            eachArrive: 'onEachF1'
        } as unknown as IMapRawData;
        const rawF2: IMapRawData = {
            floorId: 'f2',
            title: 'F2',
            width: 3,
            height: 3,
            map: { event: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
            eventLayer: 'event',
            events: {}
        } as unknown as IMapRawData;
        state.mapStore.addMap(rawF1);
        state.mapStore.addMap(rawF2);
        const m1 = state.maps.createMap('f1', 3, 3);
        m1.setEventLayer(m1.addLayer('event'));
        const m2 = state.maps.createMap('f2', 3, 3);
        m2.setEventLayer(m2.addLayer('event'));

        const spy = vi.fn();
        state.eventStore.addEvent(
            'onEachF1',
            new FunctionGameEvent(
                state.eventSystem.executor.interpreter,
                () => {
                    spy();
                },
                EventTrigger.None
            )
        );

        await changeFloorWithEvents(state, state.eventSystem, {
            target: m1,
            x: 1,
            y: 1,
            face: FaceDirection.Down
        });
        await changeFloorWithEvents(state, state.eventSystem, {
            target: m2,
            x: 1,
            y: 1,
            face: FaceDirection.Down
        });
        await changeFloorWithEvents(state, state.eventSystem, {
            target: m1,
            x: 1,
            y: 1,
            face: FaceDirection.Down
        });

        expect(spy).toHaveBeenCalledTimes(2);
    });
});

describe('P2 events, config default merge and floor preview context', () => {
    // 验证 EventBattle 离图怪物默认 force=true，且 EventSetEnemy 支持增删特殊能力
    it('supports EventBattle default force and EventSetEnemy special add/remove', async () => {
        const state = createTestCoreState({ hp: 100, atk: 50, def: 10 });
        const prefab = new Enemy(
            'ev-battle-10',
            10,
            createEnemyAttr({ hp: 20 })
        );
        prefab.addSpecial(makeSpecial(state, 1));
        state.enemyManager.addPrefab(prefab);

        const battleComputed = vi.fn().mockResolvedValue({ skipped: false });
        const mockState = {
            ...state,
            enemyManager: state.enemyManager,
            enemyContext: state.enemyContext,
            combat: { battleComputed }
        } as unknown as ICoreState;

        const battleFn = new EventBattle(mockState);
        await battleFn.func({ enemy: 10 });
        expect(battleComputed).toHaveBeenCalledWith(expect.anything(), true);

        const setEnemyFn = new EventSetEnemy();
        setEnemyFn.func(
            {
                enemy: 10,
                special: { remove: [1], add: [[6, 50]] }
            },
            { state } as never
        );
        const updated = state.enemyManager.createEnemy(10)!;
        expect(updated.hasSpecial(1)).toBe(false);
        expect(updated.getSpecial<number>(6)?.value).toBe(50);
    });

    // 验证 EventSetEnemy 动态添加光环后会立即重建怪物上下文，使光环内外同种怪计算属性区分生效
    it('rebuilds enemyContext when EventSetEnemy adds an aura special to an active floor enemy', () => {
        const state = createTestCoreState({ hp: 1000, atk: 100, def: 50 });
        state.enemyContext.resize(13, 13);

        const auraPrefab = new Enemy(
            'aura-src-20',
            20,
            createEnemyAttr({ hp: 100, atk: 50, def: 10 })
        );
        const guardPrefab = new Enemy(
            'guard-21',
            21,
            createEnemyAttr({ hp: 400, atk: 120, def: 40 })
        );
        state.enemyManager.addPrefab(auraPrefab);
        state.enemyManager.addPrefab(guardPrefab);

        state.enemyContext.setEnemyAt(
            { x: 1, y: 1 },
            state.enemyManager.createEnemy(20)!
        );
        state.enemyContext.setEnemyAt(
            { x: 3, y: 2 },
            state.enemyManager.createEnemy(21)!
        );
        state.enemyContext.setEnemyAt(
            { x: 11, y: 1 },
            state.enemyManager.createEnemy(21)!
        );
        state.enemyContext.buildup();

        expect(
            state.enemyContext
                .getEnemyByLoc(3, 2)!
                .getComputedEnemy()
                .getAttribute('hp')
        ).toBe(400);

        const setEnemyFn = new EventSetEnemy();
        setEnemyFn.func(
            {
                enemy: 20,
                special: {
                    add: [
                        [
                            23,
                            {
                                range: 3,
                                square: true,
                                hpBuff: 50,
                                atkBuff: 0,
                                defBuff: 0,
                                add: false
                            }
                        ]
                    ]
                }
            },
            { state } as never
        );

        expect(
            state.enemyContext
                .getEnemyByLoc(3, 2)!
                .getComputedEnemy()
                .getAttribute('hp')
        ).toBe(600);
        expect(
            state.enemyContext
                .getEnemyByLoc(11, 1)!
                .getComputedEnemy()
                .getAttribute('hp')
        ).toBe(400);
    });

    // 验证多次连续 buildup 后不叠加光环与线性光环仍按当前轮次正确重新计算
    it('resets non-stacking aura records across repeated buildups', () => {
        const state = createTestCoreState({ hp: 1000, atk: 100, def: 50 });
        state.enemyContext.resize(13, 13);

        const aura20 = new Enemy('aura-20', 30, createEnemyAttr({ hp: 100 }));
        const aura50 = new Enemy('aura-50', 31, createEnemyAttr({ hp: 100 }));
        const aura10 = new Enemy('aura-10', 32, createEnemyAttr({ hp: 100 }));
        const guard = new Enemy('guard-33', 33, createEnemyAttr({ hp: 400 }));
        state.enemyManager.addPrefab(aura20);
        state.enemyManager.addPrefab(aura50);
        state.enemyManager.addPrefab(aura10);
        state.enemyManager.addPrefab(guard);

        state.enemyContext.setEnemyAt(
            { x: 1, y: 1 },
            state.enemyManager.createEnemy(30)!
        );
        state.enemyContext.setEnemyAt(
            { x: 3, y: 1 },
            state.enemyManager.createEnemy(31)!
        );
        state.enemyContext.setEnemyAt(
            { x: 5, y: 1 },
            state.enemyManager.createEnemy(32)!
        );
        state.enemyContext.setEnemyAt(
            { x: 3, y: 2 },
            state.enemyManager.createEnemy(33)!
        );
        state.enemyContext.buildup();

        const setEnemyFn = new EventSetEnemy();
        setEnemyFn.func(
            {
                enemy: 30,
                special: {
                    add: [
                        [
                            23,
                            {
                                range: 3,
                                square: true,
                                hpBuff: 20,
                                atkBuff: 0,
                                defBuff: 0,
                                add: false
                            }
                        ]
                    ]
                }
            },
            { state } as never
        );
        setEnemyFn.func(
            {
                enemy: 31,
                special: {
                    add: [
                        [
                            23,
                            {
                                range: 3,
                                square: true,
                                hpBuff: 50,
                                atkBuff: 0,
                                defBuff: 0,
                                add: false
                            }
                        ]
                    ]
                }
            },
            { state } as never
        );
        setEnemyFn.func(
            {
                enemy: 32,
                special: {
                    add: [
                        [
                            23,
                            {
                                range: 3,
                                square: true,
                                hpBuff: 10,
                                atkBuff: 0,
                                defBuff: 0,
                                add: true
                            }
                        ]
                    ]
                }
            },
            { state } as never
        );

        // 400 + max(80, 200) + 40 = 640，且连续多次 setEnemy 在首次读取前只合并触发 1 次惰性 buildup
        let buildupCount = 0;
        const hook = state.enemyContext.addHook({
            onBuildup: () => {
                buildupCount++;
            }
        });
        expect(
            state.enemyContext
                .getEnemyByLoc(3, 2)!
                .getComputedEnemy()
                .getAttribute('hp')
        ).toBe(640);
        expect(buildupCount).toBe(1);
        hook.unload();
    });

    // 验证无参数特殊属性与 setEnemy 动态添加特技在存读档时不触发 120 警告并能完整还原
    it('saves and loads dynamically added no-property specials without warn 120', () => {
        const state = createTestCoreState();
        const prefab = new Enemy('dyn-40', 40, createEnemyAttr({ hp: 100 }));
        state.enemyManager.addPrefab(prefab);
        state.enemyManager.compareWith(
            new Map([[40, state.enemyManager.getPrefab(40)!]])
        );

        const setEnemyFn = new EventSetEnemy();
        setEnemyFn.func(
            {
                enemy: 40,
                special: {
                    add: [
                        [25, null],
                        [17, null]
                    ]
                }
            },
            { state } as never
        );
        const saved = state.enemyManager.saveState(
            SaveCompression.NoCompression
        );

        // 移除动态添加的特技模拟跨局读档，并验证 loadState 不触发 120 警告且完整恢复特技
        setEnemyFn.func({ enemy: 40, special: { remove: [25, 17] } }, {
            state
        } as never);
        const warnSpy = vi.spyOn(logger, 'warn');
        try {
            state.enemyManager.loadState(saved, SaveCompression.NoCompression);
            const restored = state.enemyManager.createEnemy(40)!;
            expect(restored.hasSpecial(25)).toBe(true);
            expect(restored.hasSpecial(17)).toBe(true);
            expect(warnSpy.mock.calls.some(args => args[0] === 120)).toBe(
                false
            );
        } finally {
            warnSpy.mockRestore();
        }
    });

    // 验证踩上冰面后连续滑行至非冰面格，且不残留队列步骤、不重复记录录像
    it('slides continuously across ski tiles without leftover queue steps or duplicate replay', async () => {
        const state = createTestCoreState();
        state.tileStore.addTile({
            num: 13,
            id: 'ski',
            type: TileType.Terrain,
            translucence: false,
            faceIds: [],
            eventPass: true,
            pass: { onlyEvents: true, inPass: 15, outPass: 15 },
            events: {}
        });
        const map = state.maps.createMap('iceFloor', 7, 1);
        const bg = map.addLayer('bg');
        const event = map.addLayer('event');
        map.setEventLayer(event);
        bg.setBlock(13, 2, 0);
        bg.setBlock(13, 3, 0);
        bg.setBlock(13, 4, 0);

        state.hero.location.mover.useTopImplementation(
            new DefaultHeroMoveTopImpl(state)
        );
        state.hero.location.mover.speed(0);
        state.hero.location.setFloor(map, false);
        state.hero.location.setPos(1, 0);
        state.hero.location.mover.setFaceDir(FaceDirection.Right);

        const beforeReplayLen = state.replaySystem.array.length;
        const ctrl = state.hero.location.mover
            .clear()
            .step(FaceDirection.Right, 1)
            .start();
        if (ctrl) await ctrl.onEnd;

        expect(state.hero.location.x).toBe(5);
        expect(state.replaySystem.array.length - beforeReplayLen).toBe(1);
    });

    // 验证 EventInsertEvents 与 EventInsertEvent 透传 custom 参数对象
    it('forwards custom parameters in EventInsertEvents and EventInsertEvent', async () => {
        const execute = vi.fn().mockResolvedValue(undefined);
        const exec = vi.fn().mockResolvedValue(undefined);
        const env = {
            state: {
                eventStore: {
                    getEvent: (id: string) => ({ id })
                }
            },
            system: {
                executor: {
                    execute,
                    interpreter: { exec }
                }
            }
        } as never;

        await new EventInsertEvents().func(
            { ids: ['evA', 'evB'], custom: { answer: 42 } },
            env
        );
        expect(execute).toHaveBeenLastCalledWith(
            [
                { id: 'evA', env },
                { id: 'evB', env }
            ],
            { custom: { answer: 42 } }
        );

        const statements = [{ type: 'call', name: 'noop', param: {} }];
        await new EventInsertEvent().func(
            { statements, custom: { tag: 'ok' } } as never,
            env
        );
        expect(exec).toHaveBeenLastCalledWith(
            statements,
            { custom: { tag: 'ok' } },
            env
        );
    });

    // 验证 mergeConfigDefaults 递归补齐缺省字段且显式字段优先、数组不共享引用
    it('recursively merges config defaults without overriding explicit fields', () => {
        interface SampleCfg {
            id: string;
            ratio?: number;
            nested?: { a: number; b?: number };
            tags?: string[];
        }
        const defaults: Partial<SampleCfg> = {
            ratio: 1,
            nested: { a: 10, b: 20 },
            tags: ['base']
        };
        const merged = mergeConfigDefaults<SampleCfg>(
            { id: 'f1', nested: { a: 99 } },
            defaults
        );

        expect(merged).toEqual({
            id: 'f1',
            ratio: 1,
            nested: { a: 99, b: 20 },
            tags: ['base']
        });
        expect(merged.tags).not.toBe(defaults.tags);
        expect(mergeConfigDefaults<SampleCfg>({ id: 'f2' }, null)).toEqual({
            id: 'f2'
        });
    });

    // 验证 createFloorEnemyContext 可为非当前楼层构建独立怪物上下文与伤害系统
    it('builds independent floor enemy context for ViewMap preview', () => {
        const state = createTestCoreState({ hp: 500, atk: 50, def: 10 });
        addTestTile(state, 501, 'slime', TileType.Enemy, false, 15);
        state.enemyManager.addPrefab(
            new Enemy(
                'slime-501',
                501,
                createEnemyAttr({ hp: 40, atk: 20, def: 10 })
            )
        );
        const map = state.maps.createMap('previewFloor', 4, 4);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        layer.setBlock(501, 2, 1);

        const previewCtx = createFloorEnemyContext(state, 'previewFloor');
        expect(previewCtx).not.toBeNull();
        const view = previewCtx!.getEnemyByLoc(2, 1);
        expect(view).not.toBeNull();
        const damageInfo = previewCtx!.getDamageSystem()!.getDamageInfo(view!);
        expect(damageInfo?.turn).toBe(1);
        expect(damageInfo?.damage).toBe(0);
    });

    // 验证楼梯切层优先读取目标楼层附着数据中的自定义 upFloor/downFloor 落点
    it('prefers custom upFloor and downFloor attached landing coords in tryUseStair', async () => {
        const state = createTestCoreState();
        addTestTile(state, 401, 'upFloor', TileType.Terrain, true, 15);
        addTestTile(state, 402, 'downFloor', TileType.Terrain, true, 15);

        const m1 = state.maps.createMap('f1', 5, 5);
        const l1 = m1.addLayer('event');
        m1.setEventLayer(l1);
        l1.setBlock(401, 1, 1);

        const m2 = state.maps.createMap('f2', 5, 5);
        const l2 = m2.addLayer('event');
        m2.setEventLayer(l2);
        l2.setBlock(402, 0, 0);
        attachMapData(m2, {
            floorId: 'f2',
            title: 'F2',
            width: 5,
            height: 5,
            map: {},
            eventLayer: 'event',
            events: {},
            canFlyTo: true,
            canFlyFrom: true,
            canUseQuickShop: true,
            cannotViewMap: false,
            downFloor: [3, 4]
        } as unknown as IMapRawData);

        state.maps.setMapList(['f1', 'f2']);
        await state.hero.changeFloor({
            target: m1,
            x: 1,
            y: 1,
            face: FaceDirection.Down
        });

        const moved = await tryUseStair(state, 1, 1, 'f1');
        expect(moved).toBe(true);
        expect(state.hero.location.floorId).toBe('f2');
        expect(state.hero.location.x).toBe(3);
        expect(state.hero.location.y).toBe(4);
    });

    // 验证 PathPassPredicateImpl 依据 ignoreChangeFLoor 控制寻路是否绕开途经楼梯
    it('routes around stairs when ignoreChangeFLoor is false and through when true', () => {
        const state = createTestCoreState();
        addTestTile(state, 401, 'upFloor', TileType.Terrain, true, 15);

        const map = state.maps.createMap('f1', 5, 3);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        // 在 (1, 0) 放置楼梯，(0, 0) -> (2, 0) 若不穿过楼梯必须绕行 y=1
        layer.setBlock(401, 1, 0);

        state.pathfinding.finder.useFaceHandler(
            state.faceManager.get<FaceDirection>(FaceGroup.Dir4)!
        );
        state.pathfinding.finder.useMapLayer(layer);
        state.pathfinding.finder.usePassPredicate(
            new PathPassPredicateImpl(state)
        );

        state.flags.setFieldValue('ignoreChangeFLoor', false);
        const around = state.pathfinding.finder.find(
            { x: 0, y: 0 },
            { x: 2, y: 0 }
        );
        expect(around.path.length).toBe(4);
        expect(around.path.some(s => s.to.x === 1 && s.to.y === 0)).toBe(false);

        // 点击楼梯本身依然可达
        const toStair = state.pathfinding.finder.find(
            { x: 0, y: 0 },
            { x: 1, y: 0 }
        );
        expect(toStair.path.length).toBe(1);

        // 开启 ignoreChangeFLoor 后允许直接穿过楼梯
        state.flags.setFieldValue('ignoreChangeFLoor', true);
        const through = state.pathfinding.finder.find(
            { x: 0, y: 0 },
            { x: 2, y: 0 }
        );
        expect(through.path.length).toBe(2);
        expect(through.path[0].to).toEqual({ x: 1, y: 0 });
    });
});
