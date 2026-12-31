import { StatementType } from '@motajs/anon-tokyo';
import { WebLoadStarter } from '@motajs/loader';
import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    GameEvent,
    IReplayArraySnapshot,
    ItemCategory,
    PassBit,
    ReplayArray,
    ReplayCode,
    ReplayCommandWidth,
    SaveCompression,
    TileType
} from '@user/data-common';
import { CoreState, ICoreState } from '@user/data-state';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createEventRegistrations, registerCoreDataEvents } from '../event';
import { DefaultHeroMoveTopImpl, turnHeroDirection } from '../hero';
import {
    initializeReplay,
    ReplayRouteFoldingHooks,
    verifyReplay
} from '../replay';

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
});

afterAll(() => {
    vi.unstubAllGlobals();
});

const ALL_PASS = PassBit.Up | PassBit.Right | PassBit.Down | PassBit.Left;

/** 构造一个完整的 5x5 纯数据无头 CoreState（含墙壁、NPC 选择事件、黄钥匙、铁剑与路线折叠钩子） */
function createReadyHeadlessState(verifyMode: boolean = false): ICoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [],
        events: createEventRegistrations(),
        verifyMode
    });

    const dir4 = new Dir4FaceHandler();
    const dir8 = new Dir8FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.faceManager.registerById('dir4', dir4);
    state.faceManager.register(FaceGroup.Dir8, dir8);
    state.faceManager.registerById('dir8', dir8);

    initializeReplay(state);
    registerCoreDataEvents(state);

    // 注册图块与道具定义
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
        num: 2,
        id: 'npc',
        type: TileType.Npc,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: false,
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
        num: 30,
        id: 'sword1',
        type: TileType.Item,
        events: {},
        pass: { onlyEvents: true, inPass: ALL_PASS, outPass: ALL_PASS },
        eventPass: true,
        translucence: false,
        faceIds: []
    });

    const zeroAttr = {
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

    state.itemStore.addItem({
        num: 21,
        name: '黄钥匙',
        category: ItemCategory.Consumable,
        text: '开启黄门',
        hideInToolbox: false
    });
    state.itemStore.addItem({
        num: 30,
        name: '铁剑',
        category: ItemCategory.Equipment,
        text: '普通铁剑',
        hideInToolbox: false,
        equip: {
            slots: ['武器'],
            value: { ...zeroAttr, atk: 10 },
            percentage: { ...zeroAttr },
            animate: 'hand',
            loadEvent: '',
            unloadEvent: ''
        }
    });

    // 构建 5x5 测试地图
    const mapData = [
        1, 1, 1, 1, 1, 1, 0, 0, 2, 1, 1, 21, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1,
        1
    ];
    state.mapStore.addMap({
        floorId: 'MT0',
        title: '0层',
        width: 5,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: mapData },
        layerAlias: { 0: 'event' },
        events: {
            0: {
                [1 * 5 + 3]: { 0: 'npcChoice' }
            }
        }
    });
    state.maps.setMapList(['MT0']);
    const gameMap = state.maps.fromRaw(state.mapStore.getMap('MT0')!)!;
    gameMap.setActiveStatus(true);

    // 注册 NPC 被动选择事件与提示事件
    const interp = state.eventSystem.executor.interpreter;
    const npcEvent = new GameEvent(interp, [
        {
            type: StatementType.Call,
            functionName: 'choices',
            builtIn: true,
            async: true,
            parameters: {
                choices: [
                    ['a', '选项A'],
                    ['b', '选项B']
                ] as never,
                flagKey: 'pickedChoice'
            }
        },
        {
            type: StatementType.Call,
            functionName: 'tip',
            builtIn: true,
            async: true,
            parameters: { text: '选择了 ${flag:pickedChoice}' }
        }
    ]);
    npcEvent.setTrigger(EventTrigger.OnTouch);
    state.eventStore.addEvent('npcChoice', npcEvent);

    // 初始化勇士属性、位置、移动实现与路线折叠钩子
    state.hero.createAttribute({
        name: '勇士',
        hp: 1000,
        hpmax: 0,
        atk: 100,
        def: 100,
        mdef: 0,
        mana: 0,
        manamax: 0,
        money: 100,
        exp: 0,
        level: 1
    });
    state.hero.equip.setSlots(['武器']);
    state.hero.createLocation(
        { x: 1, y: 1, direction: FaceDirection.Down },
        dir4
    );
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );
    state.hero.location.mover.addHook(new ReplayRouteFoldingHooks(state));
    state.hero.location.setFloor(gameMap, true);
    state.hero.location.setPos(1, 1);

    state.addSaveableContent('@system/flags', state.flags);
    state.addSaveableContent('@system/maps', state.maps);
    state.addSaveableContent('@system/hero', state.hero);
    state.addSaveableContent('@system/replay', state.replaySystem);

    return state;
}

function buildRoute(snapshot: IReplayArraySnapshot): ReplayArray {
    const route = new ReplayArray({
        initCommandLength: Math.max(snapshot.length, 16),
        initParamLength: Math.max(snapshot.paramArray.byteLength, 64),
        commandExpandMultiplier: 1.2,
        paramExpandMultiplier: 1.2,
        commandWidth: snapshot.commandWidth as ReplayCommandWidth,
        commandMaxLength: 10000,
        paramMaxLength: 100000
    });
    route.setReplayArray(
        snapshot.commandWidth,
        snapshot.commandArray.slice(0),
        snapshot.paramArray.slice(0),
        snapshot.length
    );
    return route;
}

function listCommands(arr: {
    length: number;
    get(i: number): { command: number; params: readonly unknown[] };
}) {
    const result: Array<[number, readonly unknown[]]> = [];
    for (let i = 0; i < arr.length; i++) {
        const s = arr.get(i);
        result.push([s.command, s.params]);
    }
    return result;
}

describe('Replay deep capabilities (headless data)', () => {
    // 验证 ReplayArray 的 peekLast、pop 与 slice 二进制切片正确无损
    it('supports O(1) peekLast, pop, and lossless binary slice on ReplayArray', () => {
        const arr = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 1.5,
            paramExpandMultiplier: 1.5,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        arr.add(ReplayCode.Right, []);
        arr.add(ReplayCode.Choice, ['b']);
        arr.add(ReplayCode.Turn, [FaceDirection.Left]);
        arr.add(ReplayCode.Down, []);

        expect(arr.peekLast()?.command).toBe(ReplayCode.Down);
        const popped = arr.pop();
        expect(popped?.command).toBe(ReplayCode.Down);
        expect(arr.length).toBe(3);

        const tail = arr.slice(1, 3);
        const cloned = buildRoute(tail);
        expect(listCommands(cloned)).toEqual([
            [ReplayCode.Choice, ['b']],
            [ReplayCode.Turn, [FaceDirection.Left]]
        ]);
    });

    // 验证撞墙不录进录像、原地转向录制以及事件换装不误录
    it('skips wall bumps, records Turn, and disables recording for event equip', async () => {
        const state = createReadyHeadlessState();
        const mover = state.hero.location.mover;

        // (1,1) 向上是墙 (1,0)，撞墙不应记入录像
        await mover.step(FaceDirection.Up).start()!.onEnd;
        expect(state.replaySystem.array.length).toBe(0);

        // 原地转向应记入 ReplayCode.Turn
        const dir = turnHeroDirection(state, FaceDirection.Right);
        expect(dir).toBe(FaceDirection.Right);
        expect(listCommands(state.replaySystem.array)).toEqual([
            [ReplayCode.Turn, [FaceDirection.Right]]
        ]);

        // 通过事件内建函数穿脱装备不应产生录像记录
        state.hero.items.addItem(30, 1);
        const event = new GameEvent(state.eventSystem.executor.interpreter, [
            {
                type: StatementType.Call,
                functionName: 'loadEquip',
                builtIn: true,
                async: true,
                parameters: { item: 30, slot: 0 }
            },
            {
                type: StatementType.Call,
                functionName: 'unloadEquip',
                builtIn: true,
                async: true,
                parameters: { slot: 0 }
            }
        ]);
        state.eventStore.addEvent('equipTest', event);
        const map = state.hero.location.map!;
        await state.eventSystem.executor.execute(
            [
                {
                    id: 'equipTest',
                    env: {
                        state,
                        type: 0,
                        trigger: EventTrigger.None,
                        system: state.eventSystem,
                        heroLocator: state.hero.location,
                        heroFloor: map.floorId,
                        triggerLocator: { x: 1, y: 1 },
                        tile: null,
                        layer: map.eventLayer!,
                        map
                    }
                }
            ],
            { custom: {} }
        );
        expect(state.replaySystem.array.length).toBe(1);
    });

    // 验证业务自录下的二次录制一致性：原子移动后接被动 Choice、中途存档拆分 remaining 与续播
    it('preserves full re-recording consistency across Move->Passive, mid-replay save, and rest-replay', async () => {
        const state = createReadyHeadlessState();
        const initialSnap = state.saveState(SaveCompression.NoCompression);

        const source = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 1.5,
            paramExpandMultiplier: 1.5,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        source.add(ReplayCode.Right, []); // (1,1) -> (2,1)
        source.add(ReplayCode.Right, []); // 撞 (3,1) NPC -> 触发 Choice
        source.add(ReplayCode.Choice, ['b']); // 被动选项
        source.add(ReplayCode.Left, []); // (2,1) -> (1,1)
        source.add(ReplayCode.Turn, [FaceDirection.Down]);
        source.add(ReplayCode.Pick, []); // 轻按拾取 (1,2) 黄钥匙

        const sandbox = state.replaySystem.createReplaySandbox({
            route: source,
            reseter: {
                reset: () =>
                    state.loadState(initialSnap, SaveCompression.NoCompression)
            },
            startIndex: 0
        });
        const midResult = await sandbox.playTo(3);
        expect(midResult.ok).toBe(true);
        expect(midResult.replayed).toBe(3);
        expect(state.flags.getFieldValue('pickedChoice')).toBe('b');

        // 业务自录的 replaySystem.array 应严格包含前 3 条（含被动 Choice）
        expect(listCommands(state.replaySystem.array)).toEqual([
            [ReplayCode.Right, []],
            [ReplayCode.Right, []],
            [ReplayCode.Choice, ['b']]
        ]);

        // 回放中途存档：主字段仅含已执行 3 步，remaining 仅含剩余 3 步
        const midSave = state.replaySystem.saveState(
            SaveCompression.NoCompression
        );
        expect(midSave.length).toBe(3);
        expect(midSave.remaining?.length).toBe(3);

        // 用剩余切片续播，确认余下 Left + Turn + Pick 全部被业务自录进 array
        const restRoute = buildRoute(midSave.remaining!);
        const restSandbox = state.replaySystem.createReplaySandbox({
            route: restRoute,
            reseter: { reset: () => {} },
            startIndex: 0
        });
        const endResult = await restSandbox.runToEnd();
        expect(endResult.ok).toBe(true);
        expect(state.hero.items.itemCount('yellowKey')).toBe(1);
        expect(listCommands(state.replaySystem.array)).toEqual([
            [ReplayCode.Right, []],
            [ReplayCode.Right, []],
            [ReplayCode.Choice, ['b']],
            [ReplayCode.Left, []],
            [ReplayCode.Turn, [FaceDirection.Down]],
            [ReplayCode.Pick, []]
        ]);
    });

    // 验证路线折叠开关：支持多层嵌套无副作用折返折叠，且有拾取或自定义 Flag 副作用时不折叠
    it('folds nested side-effect-free opposite moves only when enableRouteFolding is enabled', async () => {
        const state = createReadyHeadlessState();
        const mover = state.hero.location.mover;

        // 默认关闭不折叠
        await mover.step(FaceDirection.Right).start()!.onEnd;
        await mover.step(FaceDirection.Left).start()!.onEnd;
        expect(state.replaySystem.array.length).toBe(2);

        // 开启路线折叠后，多层嵌套无副作用折返（右 -> 下 -> 上 -> 左）应全部折叠
        state.flags.setFieldValue('enableRouteFolding', true);
        await mover.step(FaceDirection.Right).start()!.onEnd;
        await mover.step(FaceDirection.Down).start()!.onEnd;
        await mover.step(FaceDirection.Up).start()!.onEnd;
        await mover.step(FaceDirection.Left).start()!.onEnd;
        expect(state.replaySystem.array.length).toBe(2);

        // 移动后若期间修改了自定义 Flag，后续折返不得跨副作用折叠
        await mover.step(FaceDirection.Right).start()!.onEnd;
        state.flags.setFieldValue('customSwitch', true);
        await mover.step(FaceDirection.Left).start()!.onEnd;
        expect(state.replaySystem.array.length).toBe(4);

        // 向下踩 (1,2) 拾取黄钥匙后再向上返回 (1,1)，因存在拾取副作用不得折叠
        await mover.step(FaceDirection.Down).start()!.onEnd;
        await mover.step(FaceDirection.Up).start()!.onEnd;
        expect(state.hero.items.itemCount('yellowKey')).toBe(1);
        expect(state.replaySystem.array.length).toBe(6);
    });

    // 验证独立无头 verifyReplay 可正确通过合法录像、收集 Tip 日志并精准报告撞墙失败步
    it('verifies replays headlessly on an independent CoreState and reports Tip logs and failures', async () => {
        const good = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 1.5,
            paramExpandMultiplier: 1.5,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        good.add(ReplayCode.Right, []);
        good.add(ReplayCode.Right, []);
        good.add(ReplayCode.Choice, ['a']);
        good.add(ReplayCode.Left, []);
        good.add(ReplayCode.Down, []); // 拾取 (1,2) 黄钥匙

        const goodState = createReadyHeadlessState(true);
        const progressSteps: number[] = [];
        const resOk = await verifyReplay(good.slice(), {
            coreState: goodState,
            yieldIntervalMs: 0,
            onProgress: p => progressSteps.push(p.replayed)
        });

        expect(goodState.verifyMode).toBe(true);
        expect(resOk.ok).toBe(true);
        expect(resOk.replayed).toBe(5);
        expect(resOk.summary.x).toBe(1);
        expect(resOk.summary.y).toBe(2);
        expect(resOk.logs.some(l => l.text.includes('选择了 a'))).toBe(true);
        expect(resOk.logs.some(l => l.text.includes('黄钥匙'))).toBe(true);
        expect(progressSteps.at(-1)).toBe(5);

        // 构造一条第 2 步撞墙的非法录像
        const bad = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 1.5,
            paramExpandMultiplier: 1.5,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        bad.add(ReplayCode.Right, []);
        bad.add(ReplayCode.Up, []); // (2,0) 是墙，必败

        const badState = createReadyHeadlessState(true);
        const resBad = await verifyReplay(bad.slice(), {
            coreState: badState,
            yieldIntervalMs: 0
        });

        expect(resBad.ok).toBe(false);
        expect(resBad.replayed).toBe(1);
        expect(resBad.failedStep?.command).toBe(ReplayCode.Up);
    });

    // 验证首层 firstArrive 与切层后新楼层 firstArrive 弹出 choices 时 verifyReplay 均能正确消费并校验通过
    it('consumes choices inside both initial floor firstArrive and stair target floor firstArrive during verifyReplay', async () => {
        const state = createReadyHeadlessState(true);
        const interp = state.eventSystem.executor.interpreter;

        // 注册楼梯图块与目标楼层 MT1（挂载带 choices 的 firstArrive）
        state.tileStore.addTile({
            num: 87,
            id: 'upFloor',
            type: TileType.Terrain,
            eventPass: true,
            pass: { inPass: 0x0f, outPass: 0x0f, onlyEvents: false },
            translucence: false,
            events: {},
            faceIds: []
        });
        state.eventStore.addEvent(
            'mt0:firstArrive',
            new GameEvent(interp, [
                {
                    type: StatementType.Call,
                    functionName: 'choices',
                    builtIn: true,
                    async: true,
                    parameters: {
                        flagKey: 'f0Pick',
                        choices: [
                            ['alpha', '甲'],
                            ['beta', '乙']
                        ] as never
                    }
                }
            ])
        );
        state.eventStore.addEvent(
            'mt1:firstArrive',
            new GameEvent(interp, [
                {
                    type: StatementType.Call,
                    functionName: 'choices',
                    builtIn: true,
                    async: true,
                    parameters: {
                        flagKey: 'f1Pick',
                        choices: [
                            ['left', '左路'],
                            ['right', '右路']
                        ] as never
                    }
                }
            ])
        );

        const mt0Raw = state.mapStore.getMap('MT0')!;
        state.mapStore.addMap({ ...mt0Raw, firstArrive: 'mt0:firstArrive' });
        const mt1Raw = {
            ...mt0Raw,
            floorId: 'MT1',
            title: '1层',
            firstArrive: 'mt1:firstArrive',
            events: {},
            map: { 0: Array(25).fill(0) }
        };
        state.mapStore.addMap(mt1Raw);
        state.maps.setMapList(['MT0', 'MT1']);
        const mt1Map = state.maps.fromRaw(mt1Raw)!;
        mt1Map.setActiveStatus(true);

        // 在 MT0 的 (2,1) 放置上楼梯，(1,1) 右移一步即切入 MT1
        state.maps.getMap('MT0')!.eventLayer!.setBlock(87, 2, 1);

        const route = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 1.5,
            paramExpandMultiplier: 1.5,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        route.add(ReplayCode.Choice, ['beta']);
        route.add(ReplayCode.Right, []);
        route.add(ReplayCode.Choice, ['right']);

        const res = await verifyReplay(route.slice(), {
            coreState: state,
            yieldIntervalMs: 0
        });

        expect(res.ok).toBe(true);
        expect(res.replayed).toBe(3);
        expect(res.summary.floorId).toBe('MT1');
        expect(state.flags.getFieldValue('f0Pick')).toBe('beta');
        expect(state.flags.getFieldValue('f1Pick')).toBe('right');
    });

    // 验证开启路线折叠时回放折返路线不会弹出 replaySystem.array 中的已重录步骤
    it('does not fold replayed back-and-forth moves while a replay sandbox is active', async () => {
        const state = createReadyHeadlessState(false);
        state.flags.setFieldValue('enableRouteFolding', true);

        const route = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 1.5,
            paramExpandMultiplier: 1.5,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        route.add(ReplayCode.Right, []);
        route.add(ReplayCode.Left, []);

        const sandbox = state.replaySystem.createReplaySandbox({
            route,
            reseter: { reset: () => {} },
            startIndex: 0
        });

        const res = await sandbox.runToEnd();
        expect(res.ok).toBe(true);
        expect(res.replayed).toBe(2);
        expect(state.replaySystem.array.length).toBe(2);
    });
});
