import { afterAll, describe, expect, it, vi } from 'vitest';
import { SelectKey } from '@motajs/common';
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
    ObjectMoveType,
    TileType
} from '@user/data-common';
import { CoreState, ICoreStateCoreConfig } from '@user/data-state';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import {
    initializeEnemy,
    ISpecial9Value,
    MainDamageCalculator
} from '../enemy';
import { EnemyCombatHooks } from '../enemy/hook';
import {
    checkCanFlyTo,
    DefaultHeroMoveTopImpl,
    DefaultPassPredicateImpl,
    equipWithEvents,
    getFlyableFloors,
    markFloorVisited,
    pickNextItem,
    unequipWithEvents
} from '../hero';
import {
    EventJumpHero,
    EventLoadEquip,
    EventMoveHero,
    EventUnloadEquip
} from '../event';
import { CoreStateReseter } from '../misc/reseter';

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
    inPass: number = 15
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
        y: 0
    } as never);
}

function createTestState(heroOverrides?: Partial<IHeroAttr>): CoreState {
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
    state.hero.equip.setSlots(['武器', '盾牌']);
    initializeEnemy(state);
    state.enemyContext.resize(6, 6);
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );
    return state;
}

function createBlockEnv(state: CoreState): IBlockEventEnv {
    const map = state.hero.location.map;
    return {
        state,
        type: BlockEventType.CommonEvent,
        trigger: EventTrigger.None,
        system: state.eventSystem,
        heroLocator: state.hero.location,
        heroFloor: state.hero.location.floorId,
        triggerLocator: null,
        tile: null,
        layer: map?.eventLayer ?? null,
        map
    };
}

describe('Audit Section 1 regression fixes', () => {
    // 验证点击寻路步行不触发 onAfterTeleportTo，中毒仅逐格扣一次血，避免重复扣毒
    it('does not fire onAfterTeleportTo or double-deduct poison when walking via pathfinding', async () => {
        const state = createTestState({ hp: 100 });
        const map = state.maps.createMap('f1', 5, 1);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        state.flags.setFieldValue('poison', 10);
        const onAfterTeleport = vi.fn();
        state.pathfinding.addHook({ onAfterTeleportTo: onAfterTeleport });
        state.pathfinding.useMover(state.hero.location.mover);
        state.pathfinding.finder.useMapLayer(layer);
        state.pathfinding.finder.useFaceHandler(
            state.faceManager.get<FaceDirection>(FaceGroup.Dir4)!
        );
        state.pathfinding.finder.usePassPredicate(
            new DefaultPassPredicateImpl(state)
        );

        const moveCtrl = state.pathfinding.moveTo({ x: 3, y: 0 });
        expect(moveCtrl).not.toBeNull();
        await moveCtrl!.controller.onEnd;

        expect(onAfterTeleport).not.toHaveBeenCalled();
        expect(state.hero.location.x).toBe(3);
        expect(state.hero.attribute.getBaseAttribute('hp')).toBe(70);
    });

    // 验证 moveHero 与 jumpHero 默认忽略地形穿墙并自动恢复 ignoreTerrain，显式传 false 时受墙阻挡
    it('defaults moveHero and jumpHero to ignoreTerrain and restores mover config afterwards', async () => {
        const state = createTestState();
        addTestTile(state, 50, 'wall', TileType.Terrain, false, 0);
        const map = state.maps.createMap('f1', 5, 1);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        layer.setBlock(50, 1, 0);
        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        const env = createBlockEnv(state);
        const moveEv = new EventMoveHero();
        const jumpEv = new EventJumpHero();

        // 默认 ignoreTerrain=true 可以穿过 (1,0) 墙体
        await moveEv.func(
            {
                steps: [
                    {
                        type: ObjectMoveType.Dir,
                        move: FaceDirection.Right
                    },
                    {
                        type: ObjectMoveType.Dir,
                        move: FaceDirection.Right
                    }
                ]
            },
            env
        );
        expect(state.hero.location.x).toBe(2);
        expect(state.hero.location.mover.getConfig().ignoreTerrain).toBe(false);

        // 显式 ignoreTerrain=false 向左撞墙停在 (2,0)
        await moveEv.func(
            {
                steps: [
                    {
                        type: ObjectMoveType.Dir,
                        move: FaceDirection.Left
                    },
                    {
                        type: ObjectMoveType.Dir,
                        move: FaceDirection.Left
                    }
                ],
                ignoreTerrain: false
            },
            env
        );
        expect(state.hero.location.x).toBe(2);
        expect(state.hero.location.mover.getConfig().ignoreTerrain).toBe(false);

        // jumpHero 默认 ignoreTerrain=true 并恢复配置
        await jumpEv.func({ x: 4, y: 0 }, env);
        expect(state.hero.location.x).toBe(4);
        expect(state.hero.location.mover.getConfig().ignoreTerrain).toBe(false);
    });

    // 验证隐藏的 bg/fg 图层不再阻挡通行，也不再触发冰面滑行
    it('ignores hidden bg and fg layers for passability and ice sliding', async () => {
        const state = createTestState();
        addTestTile(state, 50, 'wall', TileType.Terrain, false, 0);
        addTestTile(state, 51, 'ski', TileType.Terrain, true, 15);

        const map = state.maps.createMap('f1', 5, 1);
        const bg = map.addLayer('bg');
        const event = map.addLayer('event');
        const fg = map.addLayer('fg');
        map.setEventLayer(event);

        bg.setBlock(51, 1, 0);
        fg.setBlock(50, 2, 0);

        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        const pred = new DefaultPassPredicateImpl(state);
        expect(
            pred.canPass({
                state,
                map,
                currLoc: { x: 1, y: 0 },
                nextLoc: { x: 2, y: 0 },
                direction: FaceDirection.Right
            })
        ).toBe(false);

        fg.setVisible(false);
        expect(
            pred.canPass({
                state,
                map,
                currLoc: { x: 1, y: 0 },
                nextLoc: { x: 2, y: 0 },
                direction: FaceDirection.Right
            })
        ).toBe(true);

        // 隐藏 bg 层后踩到 (1,0) 不应滑行到 (2,0)
        bg.setVisible(false);
        state.hero.location.mover.step(FaceDirection.Right, 1);
        const ctrl = state.hero.location.mover.start();
        if (ctrl) await ctrl.onEnd;
        expect(state.hero.location.x).toBe(1);
    });

    // 验证血网纳入 MapDamage，受 allowDeadZone 拦截且随护符与 lavaDamage 响应式刷新
    it('integrates lavaNet into MapDamage with allowDeadZone and reactive amulet/lavaDamage updates', async () => {
        const state = createTestState({ hp: 80 });
        addTestTile(state, 11, 'lavaNet', TileType.Terrain, true, 15);
        addTestTile(state, 14, 'amulet', TileType.Item, true, 15);
        state.itemStore.addItem({
            num: 14,
            id: 'amulet',
            name: '护符',
            category: ItemCategory.Constant,
            hideInToolbox: false,
            text: ''
        } as never);

        const map = state.maps.createMap('f1', 4, 1);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        layer.setBlock(11, 1, 0);
        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        const mapDamage = state.enemyContext.getMapDamage()!;
        const pred = new DefaultPassPredicateImpl(state);
        const canEnter = () =>
            pred.canPass({
                state,
                map,
                currLoc: { x: 0, y: 0 },
                nextLoc: { x: 1, y: 0 },
                direction: FaceDirection.Right
            });

        // 默认 lavaDamage=100 >= hp(80)，死区拦截生效
        expect(mapDamage.getReducedDamage({ x: 1, y: 0 })?.damage).toBe(100);
        expect(canEnter()).toBe(false);

        // 调低 lavaDamage 后立即刷新并可进入
        state.flags.setFieldValue('lavaDamage', 50);
        expect(mapDamage.getReducedDamage({ x: 1, y: 0 })?.damage).toBe(50);
        expect(canEnter()).toBe(true);

        // 获得护符后血网伤害归零清除
        state.hero.items.addItem('amulet', 1);
        expect(mapDamage.getReducedDamage({ x: 1, y: 0 })).toBeNull();
    });

    // 验证吸血/破甲/反击/净化分步向下取整、多支援怪回合累计与仇恨击杀后仍累加 hatred
    it('applies per-step Math.floor, multi-guard turn accumulation, and hatred post-kill increment', async () => {
        const state = createTestState({ hp: 103, atk: 15, def: 13, mdef: 7 });
        const calc = new MainDamageCalculator();

        // 吸血 33% * 103 = 33.99 -> floor = 33；add=true 加到自身后 monHp=67+33=100 -> 10 回合（若未 floor 则是 100.99 -> 11 回合）
        const vampire = new Enemy(
            'vamp',
            1,
            createEnemyAttr({ hp: 67, atk: 13, def: 5 })
        );
        vampire.addSpecial(
            makeSpecial<ISpecial9Value>(state, 9, { vampire: 33, add: true })
        );
        const vampRes = calc.calculate({
            enemy: vampire,
            context: state.enemyContext,
            locator: { x: 0, y: 0 },
            hero: state.hero.getAttribute(),
            state
        });
        expect(vampRes.turn).toBe(10);
        expect(vampRes.damage).toBe(26);

        // 破甲 15% * 13 = 1.95 -> floor = 1；反击 15% * 15 = 2.25 -> floor = 2（2回合=4）；净化 1.5 * 7 = 10.5 -> floor = 10
        const combo = new Enemy(
            'combo',
            2,
            createEnemyAttr({ hp: 20, atk: 13, def: 5 })
        );
        combo.addSpecial(makeSpecial(state, 5, 15));
        combo.addSpecial(makeSpecial(state, 6, 15));
        combo.addSpecial(makeSpecial(state, 7, 1.5));
        const comboRes = calc.calculate({
            enemy: combo,
            context: state.enemyContext,
            locator: { x: 0, y: 0 },
            hero: state.hero.getAttribute(),
            state
        });
        // turn = ceil(20/10) = 2; damage = 1 + 2*2 + 10 - mdef(7) = 8
        expect(comboRes.turn).toBe(2);
        expect(comboRes.damage).toBe(8);

        // 多支援怪：G1(2回合,每回合伤10), G2(2回合,每回合伤10), 主怪(2回合,每回合伤10)，mdef=0
        const state2 = createTestState({ hp: 500, atk: 20, def: 0, mdef: 0 });
        const g1 = new Enemy('g1', 10, createEnemyAttr({ hp: 40, atk: 10 }));
        const g2 = new Enemy('g2', 11, createEnemyAttr({ hp: 40, atk: 10 }));
        const boss = new Enemy(
            'boss',
            12,
            createEnemyAttr({ hp: 40, atk: 10 })
        );
        state2.enemyContext.setEnemyAt({ x: 0, y: 0 }, g1);
        state2.enemyContext.setEnemyAt({ x: 1, y: 0 }, g2);
        state2.enemyContext.setEnemyAt({ x: 2, y: 0 }, boss);
        state2.enemyContext.buildup();
        const g1View = state2.enemyContext.getEnemyByLoc(0, 0)!;
        const g2View = state2.enemyContext.getEnemyByLoc(1, 0)!;
        boss.getAttribute('guard').add(g1View);
        boss.getAttribute('guard').add(g2View);
        const bossRes = calc.calculate({
            enemy: boss,
            context: state2.enemyContext,
            locator: { x: 2, y: 0 },
            hero: state2.hero.getAttribute(),
            state: state2
        });
        // G1: (2-1)*10 = 10 (t=2); G2: (2+2-1)*10 = 30 (t=4); Boss: (2+4-1)*10 = 50 -> 总计 90
        expect(bossRes.turn).toBe(6);
        expect(bossRes.damage).toBe(90);

        // 仇恨怪击杀后先折半再加 hatred
        const combatHooks = new EnemyCombatHooks(state2);
        const hatredEnemy = new Enemy('h1', 13, createEnemyAttr());
        hatredEnemy.addSpecial(makeSpecial(state2, 15));
        state2.flags.setFieldValue('currHatred', 11);
        state2.flags.setFieldValue('hatred', 2);
        await combatHooks.onAfterCombat({
            damage: 0,
            turn: 1,
            handler: {
                enemy: hatredEnemy,
                context: state2.enemyContext,
                locator: { x: 0, y: 0 },
                hero: state2.hero.getAttribute(),
                state: state2
            }
        });
        expect(state2.flags.getFieldValue<number>('currHatred')).toBe(7);
    });

    // 验证二维 floorAreas 多分区激活，且楼传列表与校验过滤未激活分区楼层
    it('supports 2D multi-partition floorAreas and excludes inactive floors from fly', () => {
        const state = createTestState();
        const floors = ['f0', 'f1', 'f2', 'f3'];
        for (const id of floors) {
            const raw: IMapRawData = {
                floorId: id,
                title: id.toUpperCase(),
                width: 3,
                height: 3,
                map: { 0: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
                layerAlias: { 0: 'event' },
                eventLayer: 0,
                canFlyTo: true,
                events: {}
            } as unknown as IMapRawData;
            state.mapStore.addMap(raw);
        }

        const coreConfig: ICoreStateCoreConfig = {
            name: 'test',
            title: 'test',
            version: '1.0',
            levelChoose: [],
            floorAreas: [[{ start: 0, end: 1 }], [{ start: 2, end: 3 }]],
            content: {
                mapsDir: 'maps',
                mapListDir: 'maps/.list.jsonc',
                enemyDir: 'enemy.jsonc',
                itemDir: 'item.jsonc',
                itemEffectDir: 'item.js',
                tileDir: 'tile.jsonc',
                defaults: {
                    enemyDefault: '',
                    itemDefault: '',
                    mapDefault: '',
                    tileDefault: ''
                }
            },
            init: {
                startEvent: '',
                hero: {
                    x: 1,
                    y: 1,
                    floorId: 'f0',
                    equipSlots: ['武器'],
                    attribute: createBaseHeroAttr()
                },
                shop: []
            },
            flag: {
                flyNearStair: false,
                flyRecordLocation: true,
                itemHint: true,
                enableNegativeDamage: false,
                betweenDamageMax: true,
                enablePick: true,
                ignoreChangeFLoor: true,
                allowDeadZone: false,
                enableTeleport: true,
                enableRouteFolding: false,
                enableTeleportMerge: false
            }
        };
        vi.spyOn(state.loader, 'getConfig').mockImplementation(
            (key: string) => {
                if (key === 'core') return coreConfig as never;
                if (key === 'map-list') return floors as never;
                if (key === 'enemy') return [] as never;
                return undefined;
            }
        );

        const reseter = new CoreStateReseter(state);
        reseter.reset();

        expect(state.maps.isMapActive('f0')).toBe(true);
        expect(state.maps.isMapActive('f1')).toBe(true);
        expect(state.maps.isMapActive('f2')).toBe(false);
        expect(state.maps.isMapActive('f3')).toBe(false);

        markFloorVisited(state, 'f0');
        markFloorVisited(state, 'f1');
        markFloorVisited(state, 'f2');

        const flyable = getFlyableFloors(state).map(([id]) => id);
        expect(flyable).toEqual(['f0', 'f1']);
        expect(checkCanFlyTo(state, 'f2').ok).toBe(false);
    });

    // 验证统一换装工具与 EventLoadEquip/EventUnloadEquip 均触发装备的 loadEvent 与 unloadEvent
    it('triggers equip loadEvent and unloadEvent consistently via helpers and events', async () => {
        const state = createTestState();
        const eventsFired: string[] = [];

        state.eventStore.addEvent(
            'onLoadSword',
            new FunctionGameEvent(
                state.eventSystem.executor.interpreter,
                () => {
                    eventsFired.push('load');
                },
                EventTrigger.None
            )
        );
        state.eventStore.addEvent(
            'onUnloadSword',
            new FunctionGameEvent(
                state.eventSystem.executor.interpreter,
                () => {
                    eventsFired.push('unload');
                },
                EventTrigger.None
            )
        );

        addTestTile(state, 401, 'magicSword', TileType.Item, true, 15);
        state.itemStore.addItem({
            num: 401,
            name: '魔剑',
            text: '',
            category: ItemCategory.Equipment,
            hideInToolbox: false,
            equip: {
                slots: [0, '武器'],
                animate: 'hand',
                value: { atk: 20 } as Record<
                    SelectKey<IHeroAttr, number>,
                    number
                >,
                percentage: {} as Record<SelectKey<IHeroAttr, number>, number>,
                loadEvent: 'onLoadSword',
                unloadEvent: 'onUnloadSword'
            }
        });

        state.hero.items.addItem(401, 1);
        const uid = state.hero.items.equipment.instancesOf(401)[0].uid;

        // 通过统一辅助函数穿脱
        await equipWithEvents(state, uid, 0, true, false);
        await unequipWithEvents(state, 0, false);

        // 通过事件内建函数穿脱
        const env = createBlockEnv(state);
        await new EventLoadEquip().func({ uid, slot: 0 }, env);
        await new EventUnloadEquip().func({ slot: 0 }, env);

        expect(eventsFired).toEqual(['load', 'unload', 'load', 'unload']);
    });

    // 验证勇士站在单向箭头格上时，仍允许通过轻按拾取相邻道具而不被离开方向通行性拦截
    it('allows pickNextItem to pick an adjacent item while standing on a one-way arrow tile', async () => {
        const state = createTestState({ hp: 500, atk: 10, def: 10 });
        // 仅允许向上离开的单向箭头（outPass = 1）
        state.tileStore.addTile({
            num: 201,
            id: 'arrowUp',
            events: {},
            type: TileType.Terrain,
            pass: { onlyEvents: false, outPass: 1, inPass: 14 },
            eventPass: true,
            translucence: false,
            faceIds: []
        });
        addTestTile(state, 202, 'yellowKey', TileType.Item, true, 15);
        state.itemStore.addItem({
            num: 202,
            id: 'yellowKey',
            name: '黄钥匙',
            category: ItemCategory.Consumable,
            hideInToolbox: false,
            text: ''
        } as never);

        const map = state.maps.createMap('f1', 3, 3);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);
        layer.setBlock(201, 1, 1);
        layer.setBlock(202, 2, 1);

        await state.hero.changeFloor({
            target: map,
            x: 1,
            y: 1,
            face: FaceDirection.Right
        });

        const picked = await pickNextItem(state);
        expect(picked).toBe(true);
        expect(layer.getBlock(2, 1)).toBe(0);
        expect(state.hero.items.itemCount('yellowKey')).toBe(1);
    });
});
