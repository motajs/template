// 补齐剩余 13 个数据端内建事件单测：insertEvents/insertEvent、moveBlock/jumpBlock/removeBlock、moveHero/stepHero/jumpHero、battle/setEnemy、useItem/loadEquip/unloadEquip
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SelectKey } from '@motajs/common';
import { Statement, StatementType } from '@motajs/anon-tokyo';
import { WebLoadStarter } from '@motajs/loader';
import {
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
import { Enemy } from '@user/data-base';
import { CoreState } from '@user/data-state';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import { MainDataPlugin } from '../../initialize';
import { initializeEnemy } from '../../enemy';
import { DefaultHeroMoveTopImpl } from '../../hero';
import {
    createEventRegistrations,
    registerCoreDataEvents
} from '../registrations';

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
});

beforeAll(() => {
    vi.stubGlobal('main', { replayChecking: false });
    vi.stubGlobal('location', { origin: 'http://localhost' });
});

function createRawMap(floorId: string): IMapRawData {
    return {
        floorId,
        title: floorId,
        width: 5,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        ratio: 1,
        map: {
            0: new Array<number>(25).fill(0)
        },
        layerAlias: {
            0: 'event'
        },
        events: {
            0: {}
        }
    };
}

function createFullDataState() {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [new MainDataPlugin(FaceGroup.Dir4)],
        events: createEventRegistrations()
    });
    state.awake();
    registerCoreDataEvents(state);

    state.tileStore.addTile({
        num: 1,
        id: 'wall',
        events: {},
        type: TileType.Terrain,
        pass: { onlyEvents: true, outPass: 0, inPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 10,
        id: 'thief',
        events: {},
        type: TileType.Npc,
        pass: { onlyEvents: true, outPass: 15, inPass: 15 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 201,
        id: 'greenSlime',
        events: {},
        type: TileType.Enemy,
        pass: { onlyEvents: true, outPass: 15, inPass: 15 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 301,
        id: 'potionItem',
        events: {},
        type: TileType.Item,
        pass: { onlyEvents: true, outPass: 15, inPass: 15 },
        eventPass: true,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 401,
        id: 'sword1',
        events: {},
        type: TileType.Item,
        pass: { onlyEvents: true, outPass: 15, inPass: 15 },
        eventPass: true,
        translucence: false,
        faceIds: []
    });

    const dir4 = state.faceManager.get(FaceGroup.Dir4)!;
    state.hero.createAttribute({
        name: 'hero',
        level: 1,
        hpmax: 0,
        hp: 1000,
        mana: 0,
        manamax: 0,
        atk: 100,
        def: 100,
        mdef: 0,
        money: 0,
        exp: 0
    });
    state.hero.createLocation(
        { x: 1, y: 1, direction: FaceDirection.Right },
        dir4
    );
    state.hero.equip.setSlots(['武器', '盾牌']);
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );
    initializeEnemy(state);
    state.enemyManager.addPrefab(
        new Enemy<IEnemyAttr>('greenSlime', 201, {
            name: '绿头怪',
            point: 0,
            hp: 50,
            atk: 20,
            def: 1,
            money: 5,
            exp: 3,
            guard: new Set()
        })
    );

    const map = state.maps.fromRaw(createRawMap('F1'))!;
    state.hero.location.setFloor(map);
    return { state, map };
}

function createEnv(state: CoreState): IBlockEventEnv {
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
        layer: map ? map.eventLayer : null,
        map
    };
}

describe('remaining data-side built-in events', () => {
    // 验证 insertEvents 顺序执行存在的事件并忽略缺失 id，insertEvent 直接执行内联语句列表
    it('executes nested scripts via insertEvents and insertEvent', async () => {
        const { state } = createFullDataState();
        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);
        const trace: string[] = [];

        state.eventStore.addEvent(
            'ev-a',
            new FunctionGameEvent(
                interpreter,
                () => {
                    trace.push('a');
                },
                EventTrigger.None
            )
        );
        state.eventStore.addEvent(
            'ev-b',
            new FunctionGameEvent(
                interpreter,
                () => {
                    trace.push('b');
                },
                EventTrigger.None
            )
        );

        const inlineStatements: Statement[] = [
            {
                type: StatementType.Call,
                functionName: 'setGlobalFlag',
                builtIn: true,
                async: true,
                parameters: { key: 'inlineRan', value: true }
            }
        ];

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'insertEvents',
                    builtIn: true,
                    async: true,
                    parameters: {
                        ids: ['ev-a', 'not-exist', 'ev-b']
                    } as Record<string, any>
                },
                {
                    type: StatementType.Call,
                    functionName: 'insertEvent',
                    builtIn: true,
                    async: true,
                    parameters: {
                        statements: inlineStatements
                    } as Record<string, any>
                }
            ],
            {},
            env
        );

        expect(trace).toEqual(['a', 'b']);
        expect(state.flags.getFieldValueDefaults('inlineRan', false)).toBe(
            true
        );
    });

    // 验证 moveBlock（含 keep: false 不覆盖终点）、jumpBlock 与 removeBlock（含 dynamic/clearEvent）
    it('handles moveBlock, jumpBlock, and removeBlock options', async () => {
        const { state, map } = createFullDataState();
        const layer = map.eventLayer!;
        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);

        // 放置 NPC 与终点已有障碍，验证 keep: false 移动结束后删除动态图块且不覆盖终点
        layer.setBlock(10, 0, 0);
        layer.setBlock(1, 2, 0);
        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'moveBlock',
                    builtIn: true,
                    async: true,
                    parameters: {
                        x: 0,
                        y: 0,
                        keep: false,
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
                    } as Record<string, any>
                }
            ],
            {},
            env
        );
        expect(layer.getBlock(0, 0)).toBe(0);
        expect(layer.getBlock(2, 0)).toBe(1);
        expect([...layer.iterateDynamicTiles()]).toHaveLength(0);

        // 验证 jumpBlock（相对跳跃）落回静态图块，以及 removeBlock 清理动态图块与点事件
        layer.setBlock(10, 1, 2);
        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'jumpBlock',
                    builtIn: true,
                    async: true,
                    parameters: { x: 1, y: 2, toX: 2, toY: 1, rel: true }
                }
            ],
            {},
            env
        );
        expect(layer.getBlock(1, 2)).toBe(0);
        expect(layer.getBlock(3, 3)).toBe(10);

        layer.event(3, 3)!.set(0, 'some-event');
        const dyn = layer.createDynamic(10, 3, 3);
        expect(dyn).not.toBeNull();

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'removeBlock',
                    builtIn: true,
                    async: true,
                    parameters: {
                        x: 3,
                        y: 3,
                        dynamic: true,
                        clearEvent: true
                    }
                }
            ],
            {},
            env
        );
        expect(layer.getBlock(3, 3)).toBe(0);
        expect([...layer.getDynamicTilesAt(3, 3)]).toHaveLength(0);
        expect(layer.getPointEvent(3, 3)?.size ?? 0).toBe(0);
    });

    // 验证 moveHero、stepHero 与 jumpHero 移动勇士并正确恢复录像系统启用状态
    it('moves and jumps hero via moveHero, stepHero, and jumpHero', async () => {
        const { state } = createFullDataState();
        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);
        const disableSpy = vi.spyOn(state.replaySystem, 'disable');
        const revertSpy = vi.spyOn(state.replaySystem, 'revert');

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'moveHero',
                    builtIn: true,
                    async: true,
                    parameters: {
                        steps: [
                            {
                                type: ObjectMoveType.Dir,
                                move: FaceDirection.Right
                            }
                        ]
                    } as Record<string, any>
                },
                {
                    type: StatementType.Call,
                    functionName: 'stepHero',
                    builtIn: true,
                    async: true,
                    parameters: {}
                },
                {
                    type: StatementType.Call,
                    functionName: 'jumpHero',
                    builtIn: true,
                    async: true,
                    parameters: { x: 0, y: 2, rel: true }
                }
            ],
            {},
            env
        );

        // 起点 (1,1) 右移 1 -> (2,1)，前进 1 -> (3,1)，相对跳 (0,+2) -> (3,3)
        expect(state.hero.location.x).toBe(3);
        expect(state.hero.location.y).toBe(3);
        expect(disableSpy).toHaveBeenCalledTimes(3);
        expect(revertSpy).toHaveBeenCalledTimes(3);
    });

    // 验证 setEnemy 修改怪物原型属性与增量，battle 支持坐标强战与按 id 直接战斗结算
    it('modifies enemy prefabs with setEnemy and resolves combat via battle', async () => {
        const { state, map } = createFullDataState();
        const layer = map.eventLayer!;
        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);

        layer.setBlock(201, 2, 2);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'setEnemy',
                    builtIn: true,
                    async: true,
                    parameters: {
                        enemy: 'greenSlime',
                        attr: { money: 20 } as Partial<IEnemyAttr>,
                        add: { exp: 7 }
                    } as Record<string, any>
                },
                {
                    type: StatementType.Call,
                    functionName: 'battle',
                    builtIn: true,
                    async: true,
                    parameters: { x: 2, y: 2, force: true }
                }
            ],
            {},
            env
        );

        expect(layer.getBlock(2, 2)).toBe(0);
        expect(state.hero.getAttribute().getFinalAttribute('money')).toBe(20);
        expect(state.hero.getAttribute().getFinalAttribute('exp')).toBe(10);

        // 直接按怪物 id 触发非地图战斗同样结算金币和经验
        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'battle',
                    builtIn: true,
                    async: true,
                    parameters: { enemy: 'greenSlime' }
                }
            ],
            {},
            env
        );
        expect(state.hero.getAttribute().getFinalAttribute('money')).toBe(40);
        expect(state.hero.getAttribute().getFinalAttribute('exp')).toBe(20);
    });

    // 验证 useItem 触发道具使用效果与消耗，loadEquip/unloadEquip 穿戴卸下装备并更新属性
    it('uses items via useItem and equips/unequips via loadEquip and unloadEquip', async () => {
        const { state } = createFullDataState();
        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);
        let usedCount = 0;

        state.itemStore.addItem({
            num: 301,
            name: '测试药水',
            text: '恢复 50 生命',
            category: ItemCategory.Consumable,
            hideInToolbox: false,
            effect: {
                canUse: () => true,
                useEffect: (_item, s) => {
                    usedCount++;
                    (s as CoreState).hero
                        .getModifiableAttribute()
                        .add('hp', 50);
                }
            }
        });
        state.itemStore.addItem({
            num: 401,
            name: '铁剑',
            text: '攻击+30',
            category: ItemCategory.Equipment,
            hideInToolbox: false,
            equip: {
                slots: [0, '武器'],
                animate: 'hand',
                value: { atk: 30 } as Record<
                    SelectKey<IHeroAttr, number>,
                    number
                >,
                percentage: {} as Record<SelectKey<IHeroAttr, number>, number>,
                loadEvent: null,
                unloadEvent: null
            }
        });

        state.hero.items.addItem(301, 2);
        state.hero.items.addItem(401, 1);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'useItem',
                    builtIn: true,
                    async: true,
                    parameters: { item: 'potionItem' }
                },
                {
                    type: StatementType.Call,
                    functionName: 'loadEquip',
                    builtIn: true,
                    async: true,
                    parameters: { item: 'sword1', slot: 0 }
                }
            ],
            {},
            env
        );

        expect(usedCount).toBe(1);
        expect(state.hero.items.itemCount(301)).toBe(1);
        expect(state.hero.getAttribute().getFinalAttribute('hp')).toBe(1050);
        expect(state.hero.getAttribute().getFinalAttribute('atk')).toBe(130);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'unloadEquip',
                    builtIn: true,
                    async: true,
                    parameters: { slot: 0 }
                }
            ],
            {},
            env
        );

        expect(state.hero.getAttribute().getFinalAttribute('atk')).toBe(100);
    });
});
