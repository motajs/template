// 测试数据端内建事件：地图/图层/朝向/门、玩家位置与换层、怪物属性与全局标志、触发器与异步控制
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Statement, StatementType } from '@motajs/anon-tokyo';
import {
    EventTrigger,
    FaceDirection,
    GameEvent,
    IMapRawData,
    TileType
} from '@user/data-common';
import { CoreState } from '@user/data-state';
import { WebLoadStarter } from '@motajs/loader';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import {
    createEventRegistrations,
    registerCoreDataEvents
} from '../registrations';
import { hydrateEventStatements } from '../expression';
import { MainDataPlugin } from '../../initialize';
import { FaceGroup } from '@user/data-common';
import { DataShopPlugin } from '../../plugin/shop';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: true });
    vi.stubGlobal('location', { origin: 'http://localhost' });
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
    vi.stubGlobal('main', { replayChecking: true });
    vi.stubGlobal('location', { origin: 'http://localhost' });
});

function createRawMap(floorId: string): IMapRawData {
    return {
        floorId,
        title: floorId,
        width: 4,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        ratio: 1,
        map: {
            0: new Array(16).fill(0),
            20: new Array(16).fill(0),
            30: new Array(16).fill(0)
        },
        layerAlias: {
            0: 'bg',
            20: 'event',
            30: 'fg'
        },
        events: {
            0: {},
            20: {},
            30: {}
        }
    };
}

function createTestCore() {
    const shopPlugin = new DataShopPlugin();
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [new MainDataPlugin(FaceGroup.Dir4), shopPlugin],
        events: createEventRegistrations()
    });
    state.awake();
    registerCoreDataEvents(state);

    state.tileStore.addTile({
        num: 1,
        id: 'wall',
        events: {},
        type: TileType.Terrain,
        pass: { onlyEvents: false, outPass: 0, inPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 10,
        id: 'npcDown',
        events: {},
        type: TileType.Npc,
        pass: { onlyEvents: false, outPass: 0, inPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 11,
        id: 'npcUp',
        events: {},
        type: TileType.Npc,
        pass: { onlyEvents: false, outPass: 0, inPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 20,
        id: 'yellowDoor',
        events: {},
        type: TileType.Terrain,
        pass: { onlyEvents: false, outPass: 0, inPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 201,
        id: 'greenSlime',
        events: {},
        type: TileType.Enemy,
        pass: { onlyEvents: false, outPass: 0, inPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });

    state.roleFace.malloc(10, FaceDirection.Down);
    state.roleFace.bind(11, 10, FaceDirection.Up);

    state.maps.fromRaw(createRawMap('F1'));
    state.maps.fromRaw(createRawMap('F2'));

    const dir4 = state.faceManager.get(FaceGroup.Dir4)!;
    state.hero.createAttribute({
        name: 'hero',
        level: 1,
        hpmax: 1000,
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
        { x: 0, y: 0, direction: FaceDirection.Down },
        dir4
    );
    state.hero.location.setFloor(state.maps.getMap('F1'));

    return { state, shopPlugin };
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

describe('data-side event built-ins', () => {
    // 验证 setBgFgBlock、turnBlock、openDoor 与 closeDoor 能正确操作指定图层和图块
    it('handles setBgFgBlock, turnBlock, openDoor, and closeDoor', async () => {
        const { state } = createTestCore();
        const f1 = state.maps.getMap('F1')!;
        const env = createEnv(state);
        const interpreter = state.eventSystem.executor.interpreter;

        const script: Statement[] = [
            {
                type: StatementType.Call,
                functionName: 'setBgFgBlock',
                builtIn: true,
                async: true,
                parameters: { layer: 'fg', x: 1, y: 1, tile: 'wall' }
            },
            {
                type: StatementType.Call,
                functionName: 'setBlock',
                builtIn: true,
                async: true,
                parameters: { x: 2, y: 1, tile: 'npcDown' }
            },
            {
                type: StatementType.Call,
                functionName: 'turnBlock',
                builtIn: true,
                async: true,
                parameters: { x: 2, y: 1, direction: FaceDirection.Up }
            },
            {
                type: StatementType.Call,
                functionName: 'closeDoor',
                builtIn: true,
                async: true,
                parameters: { x: 3, y: 1, tile: 'yellowDoor' }
            }
        ];

        await interpreter.exec(script, {}, env);

        const fgLayer = [...f1.layerList].find(l => l.alias === 'fg')!;
        expect(fgLayer.getBlock(1, 1)).toBe(1);
        expect(f1.eventLayer!.getBlock(2, 1)).toBe(11);
        expect(f1.eventLayer!.getBlock(3, 1)).toBe(20);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'openDoor',
                    builtIn: true,
                    async: true,
                    parameters: { x: 3, y: 1 }
                }
            ],
            {},
            env
        );
        expect(f1.eventLayer!.getBlock(3, 1)).toBe(0);
    });

    // 验证 changePos、changeFloor、setGlobalValue、setGlobalFlag 与 disableShop 能修改对应状态
    it('handles changePos, changeFloor, flags, and disableShop', async () => {
        const { state, shopPlugin } = createTestCore();
        const shop = shopPlugin.createShopState('shop-1');
        shopPlugin.manager.addShop(shop);
        shop.enable();

        const env = createEnv(state);
        const interpreter = state.eventSystem.executor.interpreter;

        const script: Statement[] = [
            {
                type: StatementType.Call,
                functionName: 'changePos',
                builtIn: true,
                async: true,
                parameters: { x: 2, y: 3, direction: FaceDirection.Left }
            },
            {
                type: StatementType.Call,
                functionName: 'changeFloor',
                builtIn: true,
                async: true,
                parameters: {
                    floorId: 'F2',
                    x: 1,
                    y: 2,
                    direction: FaceDirection.Up
                }
            },
            {
                type: StatementType.Call,
                functionName: 'setGlobalValue',
                builtIn: true,
                async: true,
                parameters: { key: 'score', value: 42 }
            },
            {
                type: StatementType.Call,
                functionName: 'setGlobalFlag',
                builtIn: true,
                async: true,
                parameters: { key: 'cleared', value: true }
            },
            {
                type: StatementType.Call,
                functionName: 'disableShop',
                builtIn: true,
                async: true,
                parameters: { id: 'shop-1' }
            }
        ];

        await interpreter.exec(script, {}, env);

        expect(state.hero.location.floorId).toBe('F2');
        expect(state.hero.location.x).toBe(1);
        expect(state.hero.location.y).toBe(2);
        expect(state.hero.location.mover.faceDirection).toBe(FaceDirection.Up);
        expect(state.flags.getFieldValue('score')).toBe(42);
        expect(state.flags.getFieldValue('cleared')).toBe(true);
        expect(shop.enabled).toBe(false);
    });

    // 验证 trigger 能按坐标收集点事件执行，以及 sleep 配合 async/stopAsync 能被立即取消
    it('handles trigger by coordinate and cancellable async sleep via stopAsync', async () => {
        const { state } = createTestCore();
        const f1 = state.maps.getMap('F1')!;
        const interpreter = state.eventSystem.executor.interpreter;

        const pointEv = new GameEvent(interpreter, [
            {
                type: StatementType.Call,
                functionName: 'setGlobalFlag',
                builtIn: true,
                async: true,
                parameters: { key: 'triggered', value: true }
            }
        ]);
        pointEv.setTrigger(EventTrigger.OnTouch);
        state.eventStore.addEvent('pt-touch', pointEv);
        f1.eventLayer!.event(1, 1)!.set(10, 'pt-touch');

        const env = createEnv(state);
        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'trigger',
                    builtIn: true,
                    async: true,
                    parameters: { x: 1, y: 1 }
                },
                {
                    type: StatementType.Call,
                    functionName: 'sleep',
                    builtIn: true,
                    async: true,
                    parameters: { time: 10000, async: true }
                },
                {
                    type: StatementType.Call,
                    functionName: 'stopAsync',
                    builtIn: true,
                    async: true,
                    parameters: {}
                },
                {
                    type: StatementType.Call,
                    functionName: 'waitAsync',
                    builtIn: true,
                    async: true,
                    parameters: {}
                }
            ],
            {},
            env
        );

        expect(state.flags.getFieldValue('triggered')).toBe(true);
        expect(state.eventSystem.asyncManager.size()).toBe(0);
    });

    // 验证内建 $expr:status:/item:/flag: 前缀表达式在事件执行中可直接读取勇士状态、道具与变量
    it('resolves built-in status:, item:, and flag: $expr prefixes at runtime', async () => {
        const { state } = createTestCore();
        state.tileStore.addTile({
            num: 65,
            id: 'yellowKey',
            events: {},
            type: TileType.Item,
            pass: { onlyEvents: false, outPass: 15, inPass: 15 },
            eventPass: true,
            translucence: false,
            faceIds: []
        });
        state.itemStore.addItem({
            num: 65,
            name: '黄钥匙',
            desc: '',
            type: 0,
            useInBook: false,
            canUse: false,
            hideInToolbox: false
        } as never);
        state.hero.getModifiableAttribute().set('hp', 555);
        state.hero.items.addItem('yellowKey', 3);
        state.flags.setFieldValue('bonus', 42);

        const rawStmts: Statement[] = [
            {
                type: StatementType.Call,
                functionName: 'setValue',
                builtIn: true,
                parameters: {
                    name: 'flag:copiedHp',
                    operator: '=',
                    value: { $expr: 'status:hp' } as never
                }
            },
            {
                type: StatementType.Call,
                functionName: 'setValue',
                builtIn: true,
                parameters: {
                    name: 'flag:copiedKeys',
                    operator: '=',
                    value: { $expr: 'item:yellowKey' } as never
                }
            },
            {
                type: StatementType.Call,
                functionName: 'setValue',
                builtIn: true,
                parameters: {
                    name: 'flag:copiedBonus',
                    operator: '=',
                    value: { $expr: 'flag:bonus' } as never
                }
            }
        ];

        const hydrated = hydrateEventStatements(rawStmts, {});
        const env = createEnv(state);
        await state.eventSystem.executor.interpreter.exec(hydrated, {}, env);

        expect(state.flags.getFieldValue('copiedHp')).toBe(555);
        expect(state.flags.getFieldValue('copiedKeys')).toBe(3);
        expect(state.flags.getFieldValue('copiedBonus')).toBe(42);
    });
});
