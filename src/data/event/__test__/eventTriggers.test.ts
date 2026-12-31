import { describe, expect, it, vi } from 'vitest';
import { StatementType } from '@motajs/anon-tokyo';
import { WebLoadStarter } from '@motajs/loader';
import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    FunctionGameEvent,
    GameEvent,
    GameEventGroupRaw,
    IMapRawData,
    ItemCategory,
    TileType,
    parseEventTrigger
} from '@user/data-common';
import { CoreState } from '@user/data-state';
import { customEvents } from '@/content/event';
import eventListRaw from '../../../../public/content/events/.list.jsonc?raw';
import commonEventsRaw from '../../../../public/content/events/common.jsonc?raw';
import sample0EventsRaw from '../../../../public/content/events/sample0.jsonc?raw';
import sample1EventsRaw from '../../../../public/content/events/sample1.jsonc?raw';
import sample2EventsRaw from '../../../../public/content/events/sample2.jsonc?raw';
import sampleTestEventsRaw from '../../../../public/content/events/sampleTest.jsonc?raw';
import allBlocksShowcaseEventsRaw from '../../../../public/content/events/allBlocksShowcase.jsonc?raw';
import sample0MapRaw from '../../../../public/content/maps/sample0.jsonc?raw';
import sample1MapRaw from '../../../../public/content/maps/sample1.jsonc?raw';
import sample2MapRaw from '../../../../public/content/maps/sample2.jsonc?raw';
import { createEventRegistrations } from '../registrations';
import { runCommonEvent } from '../runner';
import {
    DefaultHeroMoveTopImpl,
    DefaultPassPredicateImpl,
    tryRunFirstArrive
} from '../../hero';
import { DefaultDataLoaderHook } from '../../loader';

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

/** 构造用于事件存储与触发测试的完整 CoreState 环境 */
function createEventTestState() {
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
        atk: 10,
        def: 10,
        mdef: 0,
        mana: 0,
        manamax: 0,
        money: 0,
        exp: 0
    });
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

    // 注册门、楼梯与钥匙图块
    state.tileStore.addTile({
        num: 5,
        id: 'upFloor',
        type: TileType.Terrain,
        eventPass: true,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        events: {}
    });
    state.tileStore.addTile({
        num: 6,
        id: 'downFloor',
        type: TileType.Terrain,
        eventPass: true,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        events: {}
    });
    state.tileStore.addTile({
        num: 48,
        id: 'yellowDoor',
        type: TileType.Terrain,
        eventPass: false,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        events: {},
        doorInfo: { keys: { yellowKey: 1 } }
    });
    state.tileStore.addTile({
        num: 52,
        id: 'specialDoor',
        type: TileType.Terrain,
        eventPass: false,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        events: {},
        doorInfo: { canOpen: false }
    });
    state.tileStore.addTile({
        num: 65,
        id: 'yellowKey',
        type: TileType.Item,
        eventPass: true,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        events: {}
    });
    state.itemStore.addItem({
        num: 65,
        name: '黄钥匙',
        text: '打开一扇黄门',
        category: ItemCategory.Consumable,
        hideInToolbox: true
    });

    return state;
}

/** 创建测试用楼层并添加到状态中 */
function createFloor(
    state: CoreState,
    floorId: string,
    blocks: readonly (readonly [number, number, number])[],
    events: Record<number, Record<number, string>> = {}
) {
    const data = new Array<number>(16).fill(0);
    for (const [x, y, num] of blocks) {
        data[y * 4 + x] = num;
    }
    return state.maps.fromRaw({
        floorId,
        title: floorId,
        width: 4,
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
}

describe('Event trigger parser and FunctionGameEvent', () => {
    // 验证 parseEventTrigger 支持枚举名、合法枚举值及缺省回退
    it('parses numeric and named EventTrigger values safely', () => {
        expect(parseEventTrigger('OnTouch')).toBe(EventTrigger.OnTouch);
        expect(parseEventTrigger('OnBeforeOpenDoor')).toBe(
            EventTrigger.OnBeforeOpenDoor
        );
        expect(parseEventTrigger('OnAfterChangeFloor')).toBe(
            EventTrigger.OnAfterChangeFloor
        );
        expect(parseEventTrigger(EventTrigger.OnAfterBattle)).toBe(
            EventTrigger.OnAfterBattle
        );
        expect(parseEventTrigger(undefined)).toBe(EventTrigger.None);
        expect(parseEventTrigger(999 as EventTrigger)).toBe(EventTrigger.None);
    });

    // 验证函数型事件可通过 runCommonEvent 执行并实时反映 executor.executing 状态
    it('runs FunctionGameEvent via runCommonEvent and tracks executor.executing', async () => {
        const state = createEventTestState();
        const interpreter = state.eventSystem.executor.interpreter;
        let seenExecuting = false;
        let seenHard = '';

        const fnEvent = new FunctionGameEvent(
            interpreter,
            async param => {
                seenExecuting = state.eventSystem.executor.executing;
                seenHard = String(param.custom.hard ?? '');
                await Promise.resolve();
                return 'ok';
            },
            EventTrigger.None
        );
        state.eventStore.addEvent('game-start', fnEvent);

        expect(state.eventSystem.executor.executing).toBe(false);
        const result = await runCommonEvent<string>(state, 'game-start', {
            hard: 'easy'
        });

        expect(seenExecuting).toBe(true);
        expect(seenHard).toBe('easy');
        expect(result).toBe('ok');
        expect(state.eventSystem.executor.executing).toBe(false);
        expect(await runCommonEvent(state, 'missing-event')).toBeNull();
    });
});

describe('Door opening and OnBeforeOpenDoor / OnAfterOpenDoor triggers', () => {
    // 验证撞击黄门时校验钥匙、支持 OnBeforeOpenDoor 拦截、扣除钥匙并执行 OnAfterOpenDoor
    it('validates keys, respects OnBeforeOpenDoor cancellation, and runs OnAfterOpenDoor', async () => {
        const state = createEventTestState();
        const interpreter = state.eventSystem.executor.interpreter;
        const doorIndex = 1 * 4 + 2;
        const map = createFloor(state, 'F1', [[2, 1, 48]], {
            [doorIndex]: {
                10: 'before-door',
                5: 'after-door'
            }
        });
        state.hero.location.setFloor(map);
        state.hero.location.setPos(1, 1);

        let allowOpen = false;
        let afterBlock = -1;
        state.eventStore.addEvent(
            'before-door',
            new FunctionGameEvent(
                interpreter,
                () => allowOpen,
                EventTrigger.OnBeforeOpenDoor
            )
        );
        state.eventStore.addEvent(
            'after-door',
            new FunctionGameEvent(
                interpreter,
                () => {
                    afterBlock = map.eventLayer!.getBlock(2, 1);
                },
                EventTrigger.OnAfterOpenDoor
            )
        );

        const tips: string[] = [];
        state.addHook({ onTip: tip => tips.push(tip) });

        // OnBeforeOpenDoor 返回 false 时拦截开门，即使有钥匙也不消耗
        state.hero.items.addItem('yellowKey', 1);
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(map.eventLayer!.getBlock(2, 1)).toBe(48);
        expect(state.hero.items.itemCount('yellowKey')).toBe(1);
        expect(afterBlock).toBe(-1);

        // 允许开门但缺钥匙时提示且不开启
        allowOpen = true;
        state.hero.items.addItem('yellowKey', -1);
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(map.eventLayer!.getBlock(2, 1)).toBe(48);
        expect(tips).toContain('你没有黄钥匙！');

        // 持有黄钥匙后撞门：扣 1 把钥匙、移除门并触发 OnAfterOpenDoor
        state.hero.items.addItem('yellowKey', 1);
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(state.hero.items.itemCount('yellowKey')).toBe(0);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
        expect(afterBlock).toBe(0);
    });

    // 验证特殊门撞击不会直接开启，但可通过脚本 openDoor 强制开启
    it('blocks direct bump on specialDoor while allowing scripted EventOpenDoor', async () => {
        const state = createEventTestState();
        const map = createFloor(state, 'F1', [[2, 1, 52]]);
        state.hero.location.setFloor(map);
        state.hero.location.setPos(1, 1);

        const tips: string[] = [];
        state.addHook({ onTip: tip => tips.push(tip) });

        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(map.eventLayer!.getBlock(2, 1)).toBe(52);
        expect(tips).toContain('该门无法直接开启！');

        state.eventStore.addEvent(
            'force-open',
            new FunctionGameEvent(
                state.eventSystem.executor.interpreter,
                async (_param, env) => {
                    await state.eventSystem.executor.interpreter.exec(
                        [
                            {
                                type: StatementType.Call,
                                functionName: 'openDoor',
                                builtIn: true,
                                async: true,
                                parameters: { x: 2, y: 1 }
                            }
                        ],
                        {},
                        env
                    );
                },
                EventTrigger.None
            )
        );
        await runCommonEvent(state, 'force-open');
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
    });
});

describe('Stairs and OnBeforeChangeFloor / OnAfterChangeFloor triggers', () => {
    // 验证踩上楼梯支持 OnBeforeChangeFloor 拦截、自动匹配对向楼梯落点并触发 OnAfterChangeFloor
    it('transitions floors via stairs with before-cancel and after-hook support', async () => {
        const state = createEventTestState();
        const interpreter = state.eventSystem.executor.interpreter;
        const stairIndex = 1 * 4 + 2;
        state.maps.setMapList(['F1', 'F2']);
        const f1 = createFloor(state, 'F1', [[2, 1, 5]], {
            [stairIndex]: {
                10: 'before-floor',
                5: 'after-floor'
            }
        });
        const f2 = createFloor(state, 'F2', [[3, 2, 6]]);
        state.hero.location.setFloor(f1);
        state.hero.location.setPos(1, 1);

        let allowChange = false;
        let landedFloor: string | undefined;
        state.eventStore.addEvent(
            'before-floor',
            new FunctionGameEvent(
                interpreter,
                () => allowChange,
                EventTrigger.OnBeforeChangeFloor
            )
        );
        state.eventStore.addEvent(
            'after-floor',
            new FunctionGameEvent(
                interpreter,
                () => {
                    landedFloor = state.hero.location.floorId;
                },
                EventTrigger.OnAfterChangeFloor
            )
        );

        // OnBeforeChangeFloor 返回 false 拦截切层
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(state.hero.location.floorId).toBe('F1');
        expect(landedFloor).toBeUndefined();

        // 允许切层后重新踩入上楼梯，落到 F2 的 downFloor (3, 2)
        allowChange = true;
        state.hero.location.setPos(1, 1);
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(state.hero.location.floorId).toBe('F2');
        expect(state.hero.location.x).toBe(3);
        expect(state.hero.location.y).toBe(2);
        expect(landedFloor).toBe('F2');

        // 离开再踩入 F2 的下楼梯 (3, 2)，回到 F1 的 upFloor (2, 1)
        state.hero.location.setPos(2, 2);
        await state.hero.location.mover.step(FaceDirection.Right, 1).start()!
            .onEnd;
        expect(state.hero.location.floorId).toBe('F1');
        expect(state.hero.location.x).toBe(2);
        expect(state.hero.location.y).toBe(1);
        expect(f2.floorId).toBe('F2');
    });
});

describe('DefaultDataLoaderHook event loading', () => {
    // 验证 DefaultDataLoaderHook 会按配置加载 event-list 与分组事件文件
    it('loads event-list and grouped event files alongside maps', async () => {
        const hook = new DefaultDataLoaderHook();
        const extraConfigs: [string, string][] = [];
        const customUrls: string[] = [];

        const mockLoader = {
            getConfig: (key: string) => {
                if (key === 'core') {
                    return {
                        content: {
                            enemyDir: 'enemy.jsonc',
                            itemDir: 'item.jsonc',
                            mapListDir: 'maps/.list.jsonc',
                            mapsDir: 'maps',
                            eventsDir: 'events',
                            eventListDir: 'events/.list.jsonc',
                            tileDir: 'tile.jsonc',
                            defaults: {
                                enemyDefault: 'defaults/enemy.jsonc',
                                itemDefault: 'defaults/item.jsonc',
                                mapDefault: 'defaults/map.jsonc',
                                tileDefault: 'defaults/tile.jsonc'
                            }
                        }
                    };
                }
                if (key === 'map-list') return ['sample0'];
                if (key === 'event-list') return ['common'];
                return undefined;
            },
            addExtraConfig: (id: string, path: string) => {
                extraConfigs.push([id, path]);
            },
            addCustomContent: (opt: { identifier: string; url: string }) => {
                customUrls.push(opt.url);
                if (opt.identifier.startsWith('event:')) {
                    return Promise.resolve({
                        'game-start': { trigger: 'None', statements: [] }
                    });
                }
                return Promise.resolve({ floorId: 'sample0' });
            }
        };

        await hook.onCoreConfigLoaded(mockLoader as never);
        expect(extraConfigs).toContainEqual([
            'event-list',
            'events/.list.jsonc'
        ]);

        await hook.onExtraConfigLoaded(mockLoader as never);
        await hook.waitLoaded();

        expect(customUrls).toContain('content/events/common.jsonc');
        expect(hook.getLoadedEvents()).toEqual([
            { 'game-start': { trigger: 'None', statements: [] } }
        ]);
    });
});

function parseJsonc<T>(raw: string): T {
    return JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '')) as T;
}

const EVENT_GROUP_RAW_MAP: Record<string, string> = {
    common: commonEventsRaw,
    sample0: sample0EventsRaw,
    sample1: sample1EventsRaw,
    sample2: sample2EventsRaw,
    sampleTest: sampleTestEventsRaw,
    allBlocksShowcase: allBlocksShowcaseEventsRaw
};

const SAMPLE_MAP_RAW_LIST: readonly [string, string][] = [
    ['sample0', sample0MapRaw],
    ['sample1', sample1MapRaw],
    ['sample2', sample2MapRaw]
];

describe('Migrated sample map events and firstArrive', () => {
    // 验证所有样板地图绑定的事件与 firstArrive 都能解析到真实事件定义
    it('resolves every map event and firstArrive reference across sample0, sample1, and sample2', () => {
        const list = parseJsonc<string[]>(eventListRaw);
        const definedIds = new Set<string>(Object.keys(customEvents));
        for (const name of list) {
            const raw = EVENT_GROUP_RAW_MAP[name];
            expect(raw).toBeDefined();
            const group = parseJsonc<GameEventGroupRaw>(raw);
            for (const id of Object.keys(group)) {
                definedIds.add(id);
            }
        }

        const missing: string[] = [];
        let refCount = 0;
        for (const [floor, rawMap] of SAMPLE_MAP_RAW_LIST) {
            const map = parseJsonc<IMapRawData>(rawMap);
            if (map.firstArrive) {
                refCount++;
                if (!definedIds.has(map.firstArrive)) {
                    missing.push(`${floor}:firstArrive:${map.firstArrive}`);
                }
            }
            for (const byIndex of Object.values(map.events)) {
                for (const byPri of Object.values(byIndex)) {
                    for (const id of Object.values(byPri)) {
                        refCount++;
                        if (!definedIds.has(id)) {
                            missing.push(`${floor}:${id}`);
                        }
                    }
                }
            }
        }

        expect(refCount).toBeGreaterThan(50);
        expect(missing).toEqual([]);
    });

    // 验证撞击 sample0 第三列老人会播放对话并移除自身图块与点事件
    it('runs sample0 column-2 wizard dialogue and clears block + point event', async () => {
        const state = createEventTestState();
        const interpreter = state.eventSystem.executor.interpreter;
        const texts: string[] = [];
        state.eventSystem.registerBuiltIn({
            name: 'text',
            func(param: { text: string }) {
                texts.push(param.text);
            }
        });
        state.tileStore.addTile({
            num: 212,
            id: 'wizard',
            type: TileType.Npc,
            eventPass: false,
            translucence: false,
            faceIds: [],
            pass: { onlyEvents: true, inPass: 15, outPass: 15 },
            events: {}
        });

        const sample0Events = parseJsonc<GameEventGroupRaw>(sample0EventsRaw);
        const rawWizard = sample0Events['sample0:npc_2_8'];
        const wizardEvent = new GameEvent(interpreter, rawWizard.statements);
        wizardEvent.setTrigger(parseEventTrigger(rawWizard.trigger));
        state.eventStore.addEvent('sample0:npc_2_8', wizardEvent);

        const data = new Array<number>(13 * 13).fill(0);
        data[8 * 13 + 2] = 212;
        const map = state.maps.fromRaw({
            floorId: 'sample0',
            title: '样板 0 层',
            width: 13,
            canFlyTo: true,
            canFlyFrom: true,
            canUseQuickShop: true,
            cannotViewMap: false,
            defaultGround: 'ground',
            ratio: 1,
            map: { 0: data },
            layerAlias: { 0: 'event' },
            events: {
                0: {
                    [8 * 13 + 2]: { 0: 'sample0:npc_2_8' }
                }
            }
        })!;
        await state.hero.changeFloor({
            target: map,
            x: 2,
            y: 9,
            face: FaceDirection.Up
        });

        await state.hero.location.mover.step(FaceDirection.Up, 1).start()!
            .onEnd;

        expect(texts.length).toBe(3);
        expect(texts[1]).toContain('[icon=greenSlime]');
        expect(map.eventLayer!.getBlock(2, 8)).toBe(0);
        expect(map.eventLayer!.getPointEvent(2, 8)?.size ?? 0).toBe(0);
    });

    // 验证 firstArrive 仅在首次到达楼层时触发一次
    it('executes floor firstArrive only on the first visit', async () => {
        const state = createEventTestState();
        const interpreter = state.eventSystem.executor.interpreter;
        let runCount = 0;

        state.eventStore.addEvent(
            'floor-first',
            new FunctionGameEvent(
                interpreter,
                () => {
                    runCount++;
                },
                EventTrigger.None
            )
        );
        const rawMap: IMapRawData = {
            floorId: 'F_FIRST',
            title: 'F_FIRST',
            width: 4,
            canFlyTo: true,
            canFlyFrom: true,
            canUseQuickShop: true,
            cannotViewMap: false,
            defaultGround: 'ground',
            ratio: 1,
            firstArrive: 'floor-first',
            map: { 0: new Array<number>(16).fill(0) },
            layerAlias: { 0: 'event' },
            events: {}
        };
        state.mapStore.addMap(rawMap);
        const map = state.maps.fromRaw(rawMap)!;
        await state.hero.changeFloor({
            target: map,
            x: 1,
            y: 1,
            face: FaceDirection.Down
        });

        expect(
            await tryRunFirstArrive(state, state.eventSystem, 'F_FIRST')
        ).toBe(true);
        expect(
            await tryRunFirstArrive(state, state.eventSystem, 'F_FIRST')
        ).toBe(false);
        expect(runCount).toBe(1);
    });

    // 验证 sample1 双怪战后自动开启机关门与弹窗输入加攻函数型事件
    it('runs sample1 door guard afterBattle and input recluse FunctionGameEvents', async () => {
        const state = createEventTestState();
        const interpreter = state.eventSystem.executor.interpreter;
        const texts: string[] = [];
        const tips: string[] = [];
        state.eventSystem.registerBuiltIns([
            {
                name: 'text',
                func(param: { text: string }) {
                    texts.push(param.text);
                }
            },
            {
                name: 'tip',
                func(param: { text: string }) {
                    tips.push(param.text);
                }
            },
            {
                name: 'input',
                func(param: { flagKey?: string }) {
                    if (param.flagKey) {
                        state.flags.setFieldValue(param.flagKey, 25);
                    }
                }
            }
        ]);

        for (const [id, def] of Object.entries(customEvents)) {
            state.eventStore.addEvent(
                id,
                new FunctionGameEvent(
                    interpreter,
                    def.handler,
                    parseEventTrigger(def.trigger)
                )
            );
        }

        const data = new Array<number>(13 * 13).fill(0);
        data[5 * 13 + 10] = 52;
        const map = state.maps.fromRaw({
            floorId: 'sample1',
            title: '样板 1 层',
            width: 13,
            canFlyTo: true,
            canFlyFrom: true,
            canUseQuickShop: true,
            cannotViewMap: false,
            defaultGround: 'ground',
            ratio: 1,
            map: { 0: data },
            layerAlias: { 0: 'event' },
            events: {
                0: {
                    [6 * 13 + 9]: { 0: 'sample1:afterBattle_door' },
                    [6 * 13 + 11]: { 0: 'sample1:afterBattle_door' },
                    [11 * 13 + 12]: { 0: 'sample1:npc_12_11' }
                }
            }
        })!;
        await state.hero.changeFloor({
            target: map,
            x: 1,
            y: 1,
            face: FaceDirection.Down
        });

        // 第一只守卫怪战后门不开启，第二只战后自动开启 (10,5) 机关门
        const inv1 = state.eventSystem.collectEvent(
            map.eventLayer!,
            EventTrigger.OnAfterBattle,
            9,
            6
        );
        await state.eventSystem.executor.execute(inv1, { custom: {} });
        expect(map.eventLayer!.getBlock(10, 5)).toBe(52);

        const inv2 = state.eventSystem.collectEvent(
            map.eventLayer!,
            EventTrigger.OnAfterBattle,
            11,
            6
        );
        await state.eventSystem.executor.execute(inv2, { custom: {} });
        expect(map.eventLayer!.getBlock(10, 5)).toBe(0);

        // 弹窗输入加攻事件正确增加攻击力
        const beforeAtk = state.hero.getAttribute().getFinalAttribute('atk');
        const invInput = state.eventSystem.collectEvent(
            map.eventLayer!,
            EventTrigger.OnTouch,
            12,
            11
        );
        await state.eventSystem.executor.execute(invInput, { custom: {} });
        expect(state.hero.getAttribute().getFinalAttribute('atk')).toBe(
            beforeAtk + 25
        );
        expect(tips).toContain('操作成功，攻击+25');
        expect(texts.length).toBeGreaterThanOrEqual(4);
    });
});
