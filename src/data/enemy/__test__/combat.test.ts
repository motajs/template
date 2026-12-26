import { describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    IEnemyAttr,
    IHeroAttr,
    TileType
} from '@user/data-common';
import { Enemy, PercentageModifier, ValueModifier } from '@user/data-base';
import { CoreState } from '@user/data-state';
import { initializeEnemy } from '../initialize';
import { createEventRegistrations } from '../../event';
import { DefaultHeroMoveTopImpl, DefaultPassPredicateImpl } from '../../hero';
import { initializeHooks } from '../../hook';
import { initializeReplay } from '../../replay';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: false });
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

/** 构造用于战斗与地图伤害闭环测试的完整数据端状态 */
function createCombatTestState(heroAttr: Partial<IHeroAttr> = {}) {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [],
        events: createEventRegistrations()
    });
    const dir4 = new Dir4FaceHandler();
    const dir8 = new Dir8FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.faceManager.registerById('dir4', dir4);
    state.faceManager.register(FaceGroup.Dir8, dir8);
    state.faceManager.registerById('dir8', dir8);

    state.hero.createAttribute({
        name: 'hero',
        level: 1,
        hp: 1000,
        hpmax: 1000,
        atk: 50,
        def: 10,
        mdef: 0,
        mana: 0,
        manamax: 0,
        money: 0,
        exp: 0,
        ...heroAttr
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
        { x: 0, y: 0, direction: FaceDirection.Down },
        dir4
    );

    const predicate = new DefaultPassPredicateImpl(state);
    state.pathfinding.finder.usePassPredicate(predicate);
    state.pathfinding.finder.useMapLayer(null);
    state.pathfinding.useMover(state.hero.location.mover);
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );

    const enemyInit = initializeEnemy(state);
    initializeReplay(state);
    initializeHooks(state);

    // 注册不可通行墙体图块
    state.tileStore.addTile({
        num: 1,
        id: 'wall',
        type: TileType.Terrain,
        eventPass: true,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 0, outPass: 15 },
        events: {}
    });

    return { state, mapDamageTrigger: enemyInit.mapDamageTrigger };
}

/** 注册一个怪物图块及预制体，并可选附带特殊属性 */
function registerEnemy(
    state: CoreState,
    num: number,
    id: string,
    attr: Partial<Omit<IEnemyAttr, 'guard'>>,
    specials: readonly (readonly [number, unknown])[] = []
): void {
    state.tileStore.addTile({
        num,
        id,
        type: TileType.Enemy,
        eventPass: false,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        events: {}
    });
    const enemy = new Enemy<IEnemyAttr>(id, num, {
        name: id,
        point: 0,
        hp: 100,
        atk: 20,
        def: 0,
        money: 10,
        exp: 5,
        guard: new Set(),
        ...attr
    });
    for (const [code, value] of specials) {
        const creator = state.enemyManager.getSpecial(code);
        if (!creator) continue;
        const sp = creator();
        if (value !== undefined) {
            sp.setValue(value);
        }
        enemy.addSpecial(sp);
    }
    state.enemyManager.addPrefab(enemy);
}

/** 创建指定尺寸的测试楼层并切换勇士到该楼层 */
function setupFloor(
    state: CoreState,
    width: number,
    height: number,
    blocks: readonly (readonly [number, number, number])[],
    heroX: number,
    heroY: number,
    events: Record<number, Record<number, string>> = {}
) {
    const data = new Array<number>(width * height).fill(0);
    for (const [x, y, num] of blocks) {
        data[y * width + x] = num;
    }
    const map = state.maps.fromRaw({
        floorId: 'F1',
        title: '测试层',
        width,
        ratio: 1,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        layerAlias: { '0': 'event' },
        map: { '0': data },
        events: { '0': events }
    })!;
    state.hero.location.setFloor(map);
    state.hero.location.setPos(heroX, heroY);
    return map;
}

describe('Combat flow and battle trigger', () => {
    // 验证撞击怪物后触发战斗、扣血、加金币经验、移除主怪与支援怪并触发提示与属性更新钩子
    it('triggers battle on enemy hit, settles hp/gold/exp, and removes enemy and guard', async () => {
        const { state } = createCombatTestState({
            hp: 500,
            atk: 60,
            def: 10
        });
        registerEnemy(state, 101, 'slime', {
            name: '史莱姆',
            hp: 100,
            atk: 30,
            def: 10,
            money: 15,
            exp: 8
        });
        registerEnemy(
            state,
            102,
            'guardSlime',
            {
                name: '支援怪',
                hp: 50,
                atk: 20,
                def: 10,
                money: 20,
                exp: 12
            },
            [[24, undefined]]
        );

        const map = setupFloor(
            state,
            5,
            5,
            [
                [2, 1, 101],
                [2, 2, 102]
            ],
            1,
            1
        );

        const beforeCalls: number[] = [];
        const hpUpdates: number[] = [];
        const tips: string[] = [];
        state.combat.addHook({
            onBeforeCombat: async info => {
                beforeCalls.push(info.damage);
            }
        });
        state.hero.attribute.addHook({
            onUpdateAttribute: (name, value) => {
                if (name === 'hp') hpUpdates.push(value as number);
            }
        });
        state.addHook({
            onTip: tip => tips.push(tip)
        });

        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;

        // 伤害：打支援怪 1 回合(0 伤)，主怪每回合 20 伤，共 3 回合 -> 主怪打 2 回合 = 40 伤
        expect(beforeCalls).toEqual([40]);
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(460);
        expect(hpUpdates).toEqual([460]);
        expect(state.hero.attribute.getFinalAttribute('money')).toBe(35);
        expect(state.hero.attribute.getFinalAttribute('exp')).toBe(20);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
        expect(map.eventLayer!.getBlock(2, 2)).toBe(0);
        expect(state.enemyContext.getEnemyByLoc(2, 1)).toBeNull();
        expect(state.enemyContext.getEnemyByLoc(2, 2)).toBeNull();
        expect(tips.some(t => t.includes('打败史莱姆'))).toBe(true);
    });

    // 验证无法打败怪物时取消战斗，不触发战前钩子、不扣血且保留怪物图块
    it('aborts battle before onBeforeCombat when enemy damage is lethal', async () => {
        const { state } = createCombatTestState({ hp: 50, atk: 20, def: 0 });
        registerEnemy(state, 101, 'boss', {
            name: '首领',
            hp: 100,
            atk: 100,
            def: 100,
            money: 100,
            exp: 100
        });
        const map = setupFloor(state, 4, 4, [[2, 1, 101]], 1, 1);

        const onBeforeCombat = vi.fn();
        const tips: string[] = [];
        state.combat.addHook({ onBeforeCombat });
        state.addHook({ onTip: tip => tips.push(tip) });

        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;

        expect(onBeforeCombat).not.toHaveBeenCalled();
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(50);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(101);
        expect(tips).toContain('你打不过此怪物！');
    });

    // 验证 OnBeforeBattle 返回 false 可取消战斗，战后 OnAfterBattle 在移除怪物后执行
    it('supports OnBeforeBattle cancellation and OnAfterBattle execution', async () => {
        const { state } = createCombatTestState({
            hp: 500,
            atk: 100,
            def: 10
        });
        registerEnemy(state, 101, 'slime', {
            name: '史莱姆',
            hp: 50,
            atk: 10,
            def: 0
        });
        const pointIndex = 1 * 4 + 2;
        const map = setupFloor(state, 4, 4, [[2, 1, 101]], 1, 1, {
            [pointIndex]: {
                10: 'before-battle-ev',
                5: 'after-battle-ev'
            }
        });

        let allowBattle = false;
        let afterBlockValue = -1;
        state.eventStore.addEvent('before-battle-ev', {
            trigger: EventTrigger.OnBeforeBattle,
            execute: async () => allowBattle
        } as never);
        state.eventStore.addEvent('after-battle-ev', {
            trigger: EventTrigger.OnAfterBattle,
            execute: async () => {
                afterBlockValue = map.eventLayer!.getBlock(2, 1);
            }
        } as never);

        const view = state.enemyContext.getEnemyByLoc(2, 1)!;
        await state.combat.battle(view, false);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(101);
        expect(afterBlockValue).toBe(-1);

        allowBattle = true;
        await state.combat.battle(view, false);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
        expect(afterBlockValue).toBe(0);
    });
});

describe('Map damage effects', () => {
    // 验证踩中领域伤害会掉血并派发属性更新，且在伤害格上撞墙不会重复扣血
    it('applies zone damage on step and does not re-trigger on blocked bump', async () => {
        const { state } = createCombatTestState({
            hp: 500,
            atk: 50,
            def: 10
        });
        registerEnemy(
            state,
            103,
            'mage',
            { name: '法师', hp: 100, atk: 10, def: 0 },
            [[13, { zone: 80, square: false, range: 1 }]]
        );
        setupFloor(
            state,
            5,
            5,
            [
                [2, 2, 103],
                [2, 0, 1]
            ],
            1,
            1
        );

        const hpUpdates: number[] = [];
        state.hero.attribute.addHook({
            onUpdateAttribute: (name, value) => {
                if (name === 'hp') hpUpdates.push(value as number);
            }
        });

        // 从 (1,1) 右移至 (2,1) 进入 (2,2) 法师的十字领域
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(420);
        expect(hpUpdates).toEqual([420]);

        // 在 (2,1) 向上撞墙 (2,0)，不应再次扣除领域伤害
        await state.hero.location.mover.step(FaceDirection.Up, 1).start()!
            .onEnd;
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(420);
        expect(hpUpdates).toEqual([420]);
    });

    // 验证阻击在怪物身后为空时将其向远离勇士方向推退一格，身后有墙时不推退，且两种情况都会触发地图伤害反馈钩子
    it('repulses enemy back one tile when clear and skips when blocked', async () => {
        const { state, mapDamageTrigger } = createCombatTestState({
            hp: 500,
            atk: 50,
            def: 10
        });
        registerEnemy(
            state,
            104,
            'knight',
            { name: '阻击骑士', hp: 100, atk: 10, def: 0 },
            [[16, 60]]
        );
        // 骑士在 (2,2)，身后 (2,3) 为空
        const map = setupFloor(state, 5, 5, [[2, 2, 104]], 1, 1);

        const triggeredDamages: number[] = [];
        mapDamageTrigger.addHook({
            onTriggerMapDamage: dmg => {
                triggeredDamages.push(dmg.damage);
            }
        });

        // 勇士从 (1,1) 走到 (2,1)，骑士应退到 (2,3) 并造成 60 点阻击伤害，同时触发反馈钩子
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(440);
        expect(map.eventLayer!.getBlock(2, 2)).toBe(0);
        expect(map.eventLayer!.getBlock(2, 3)).toBe(104);
        expect(triggeredDamages).toEqual([60]);

        // 在 (2,4) 放墙后再向下走到 (2,2)，骑士受阻于墙留在 (2,3) 但仍触发 60 点伤害与反馈钩子
        map.eventLayer!.setBlock(1, 2, 4);
        await state.hero.location.mover.step(FaceDirection.Down, 1).start()!
            .onEnd;
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(380);
        expect(map.eventLayer!.getBlock(2, 3)).toBe(104);
        expect(triggeredDamages).toEqual([60, 60]);
    });

    // 验证捕捉怪会拉近到勇士格并强制触发战斗，战后正确结算并清除怪物图块
    it('triggers ambush catch movement and forced combat settlement', async () => {
        const { state } = createCombatTestState({
            hp: 500,
            atk: 60,
            def: 10
        });
        registerEnemy(
            state,
            105,
            'ambusher',
            {
                name: '伏击怪',
                hp: 100,
                atk: 30,
                def: 10,
                money: 25,
                exp: 10
            },
            [[25, undefined]]
        );
        const map = setupFloor(state, 5, 5, [[2, 2, 105]], 1, 1);

        // 勇士右移至 (2,1)，触发 (2,2) 伏击怪捕捉并强制战斗（2 回合，掉 20 血）
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(480);
        expect(state.hero.attribute.getFinalAttribute('money')).toBe(25);
        expect(state.hero.attribute.getFinalAttribute('exp')).toBe(10);
        expect(map.eventLayer!.getBlock(2, 2)).toBe(0);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
    });
});
