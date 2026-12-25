import { describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import { Statement } from '@motajs/anon-tokyo';
import {
    Dir4FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    GameEvent,
    IHeroAttr,
    IMapRawData,
    ItemCategory,
    ReplayArray,
    ReplayCode,
    ReplayCommandResult,
    ReplayCommandType,
    ReplayCommandWidth,
    TileType
} from '@user/data-common';
import { CoreState, ICoreState, QuickShopTargetType } from '@user/data-state';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import {
    EventChangeFloor,
    EventDisableShop,
    EventOpenDoor,
    EventSetValue,
    EventSleep,
    EventWaitAsync,
    HeadlessEventInput,
    HeadlessEventTip,
    hydrateEventStatements
} from '../event';
import {
    canUsePickaxe,
    consumeNextFloorTransitionTime,
    DefaultHeroMoveTopImpl,
    DefaultPassPredicateImpl,
    HeroItemUseEventHooks,
    useBigKey,
    useEarthquake,
    useIcePickaxe,
    useJumpShoes,
    waitLastItemUseEvent
} from '../hero';
import { initializeReplay } from '../replay';
import { eventExpressions } from '@/content/event';
import { attachMapData } from '../map';
import { MainCombatScript } from '../enemy/script';
import { DataShopPlugin } from '../plugin/shop';

function createBaseHeroAttr(): IHeroAttr {
    return {
        name: 'hero',
        hp: 1000,
        hpmax: 0,
        atk: 10,
        def: 10,
        mdef: 0,
        money: 0,
        exp: 0,
        mana: 0,
        manamax: 0,
        level: 1
    };
}

function createMinimalState(
    dataPlugins: ConstructorParameters<typeof CoreState>[0]['dataPlugins'] = []
): ICoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins,
        events: []
    });
    const dir4 = new Dir4FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.hero.createAttribute(createBaseHeroAttr());
    state.hero.createLocation(
        { x: 0, y: 0, direction: FaceDirection.Up },
        dir4
    );
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );
    state.tileStore.addTile({
        num: 1,
        id: 'yellowWall',
        type: TileType.Terrain,
        pass: {
            inPass: 0,
            outPass: 0,
            onlyEvents: false
        },
        eventPass: false,
        events: {},
        canBreak: true
    } as never);
    state.tileStore.addTile({
        num: 2,
        id: 'customBreakable',
        type: TileType.Terrain,
        pass: {
            inPass: 0,
            outPass: 0,
            onlyEvents: false
        },
        eventPass: false,
        events: {},
        canBreak: true
    } as never);
    state.tileStore.addTile({
        num: 3,
        id: 'unbreakableYellow',
        type: TileType.Terrain,
        pass: {
            inPass: 0,
            outPass: 0,
            onlyEvents: false
        },
        eventPass: false,
        events: {},
        canBreak: false
    } as never);
    state.tileStore.addTile({
        num: 81,
        id: 'yellowDoor',
        type: TileType.Terrain,
        pass: {
            inPass: 0,
            outPass: 0,
            onlyEvents: false
        },
        eventPass: false,
        events: {},
        doorInfo: {
            keys: { yellowKey: 1 },
            time: 0
        }
    } as never);
    state.tileStore.addTile({
        num: 85,
        id: 'ice',
        type: TileType.Terrain,
        pass: {
            inPass: 0,
            outPass: 0,
            onlyEvents: false
        },
        eventPass: false,
        events: {},
        doorInfo: {
            keys: {},
            time: 0
        }
    } as never);
    state.tileStore.addTile({
        num: 87,
        id: 'upFloor',
        type: TileType.Terrain,
        pass: {
            inPass: 15,
            outPass: 15,
            onlyEvents: false
        },
        eventPass: true,
        events: {}
    } as never);
    state.tileStore.addTile({
        num: 88,
        id: 'downFloor',
        type: TileType.Terrain,
        pass: {
            inPass: 15,
            outPass: 15,
            onlyEvents: false
        },
        eventPass: true,
        events: {}
    } as never);
    state.tileStore.addTile({
        num: 21,
        id: 'yellowKey',
        type: TileType.Item,
        pass: {
            inPass: 15,
            outPass: 15,
            onlyEvents: false
        },
        eventPass: true,
        events: {}
    } as never);
    state.itemStore.addItem({
        num: 21,
        id: 'yellowKey',
        name: '黄钥匙',
        text: '',
        category: ItemCategory.Consumable,
        hideInToolbox: false,
        hideInReplay: false
    } as never);
    return state;
}

function addSimpleFloor(
    state: ICoreState,
    floorId: string,
    blocks: number[],
    extra?: Partial<IMapRawData>
) {
    const raw: IMapRawData = {
        floorId,
        title: floorId,
        width: 5,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        ratio: 1,
        map: { 0: blocks },
        layerAlias: { 0: 'event' },
        events: {},
        ...extra
    };
    state.mapStore.addMap(raw);
    const map = state.maps.fromRaw(raw)!;
    attachMapData(map, raw);
    return map;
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

describe('Section 2 audit fixes (data layer)', () => {
    // 验证 canBreak 属性决定破墙镐与地震卷轴能否破坏对应墙体
    it('honors tile canBreak attribute for pickaxe and earthquake', () => {
        const state = createMinimalState();
        const blocks = new Array<number>(25).fill(0);
        // (2,1) 放置自定义可破坏图块，(3,2) 放置不可破坏墙
        blocks[1 * 5 + 2] = 2;
        blocks[2 * 5 + 3] = 3;
        const map = addSimpleFloor(state, 'f1', blocks);
        state.hero.location.setFloor(map, true);
        state.hero.location.setPos(2, 2);
        state.hero.location.mover.setFaceDir(FaceDirection.Up);

        expect(canUsePickaxe(state)).toBe(true);
        useEarthquake(state);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
        expect(map.eventLayer!.getBlock(3, 2)).toBe(3);
    });

    // 验证大黄门钥匙、破冰镐经过开门流程触发钩子，且跳跃靴通过 mover 跳跃并恢复 ignoreTerrain
    it('routes bigKey and icePickaxe through openDoor and animates jumpShoes', async () => {
        const state = createMinimalState();
        const blocks = new Array<number>(25).fill(0);
        blocks[0 * 5 + 1] = 81;
        blocks[1 * 5 + 2] = 85;
        const map = addSimpleFloor(state, 'f1', blocks);
        state.hero.location.setFloor(map, true);
        state.hero.location.setPos(2, 2);
        state.hero.location.mover.setFaceDir(FaceDirection.Up);

        const openDoorSpy = vi.spyOn(map.eventLayer!, 'openDoor');
        await useBigKey(state);
        expect(openDoorSpy).toHaveBeenCalledWith(1, 0);
        expect(map.eventLayer!.getBlock(1, 0)).toBe(0);

        await useIcePickaxe(state);
        expect(openDoorSpy).toHaveBeenCalledWith(2, 1);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);

        const prevIgnore = state.hero.location.mover.getConfig().ignoreTerrain;
        await useJumpShoes(state);
        expect(state.hero.location.x).toBe(2);
        expect(state.hero.location.y).toBe(0);
        expect(state.hero.location.mover.getConfig().ignoreTerrain).toBe(
            prevIgnore
        );
    });

    // 验证同步触发破冰镐后，waitLastItemUseEvent 会完整等待开门动画结束才返回
    it('awaits icePickaxe openDoor animation through waitLastItemUseEvent', async () => {
        const state = createMinimalState();
        const blocks = new Array<number>(25).fill(0);
        blocks[1 * 5 + 2] = 85;
        const map = addSimpleFloor(state, 'f1', blocks);
        state.hero.location.setFloor(map, true);
        state.hero.location.setPos(2, 2);
        state.hero.location.mover.setFaceDir(FaceDirection.Up);

        const animGate = Promise.withResolvers<void>();
        map.eventLayer!.addHook({
            onOpenDoor: () => animGate.promise
        });

        // 模拟同步 useEffect 不 await 直接调用 useIcePickaxe
        void useIcePickaxe(state);
        let settled = false;
        const waiting = waitLastItemUseEvent(state).then(() => {
            settled = true;
        });

        await Promise.resolve();
        await Promise.resolve();
        expect(settled).toBe(false);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(85);

        animGate.resolve();
        await waiting;
        expect(settled).toBe(true);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
    });

    // 验证数据端 EventSleep 在常规模式下等待指定时长，并在 verifyMode 下立刻跳过
    it('awaits duration in EventSleep and skips immediately in verifyMode', async () => {
        const state = createMinimalState();
        const env = createEnv(state);
        const sleepEv = new EventSleep();

        const t0 = Date.now();
        await sleepEv.func({ time: 30 }, env);
        expect(Date.now() - t0).toBeGreaterThanOrEqual(20);

        (state as unknown as { verifyMode: boolean }).verifyMode = true;
        const t1 = Date.now();
        await sleepEv.func({ time: 2000 }, env);
        expect(Date.now() - t1).toBeLessThan(200);
    });

    // 验证录像沙箱自然完成触发 onCompleteReplay、出错触发 onReplayError，手动 stop 不触发完成回调
    it('fires onCompleteReplay on natural end and onReplayError on command failure', async () => {
        const state = createMinimalState();
        const onComplete = vi.fn();
        const onError = vi.fn();
        let shouldFail = false;

        state.replaySystem.registerCommand(ReplayCode.Turn, {
            type: ReplayCommandType.Active,
            execute: async () => {
                return shouldFail
                    ? ReplayCommandResult.Failed
                    : ReplayCommandResult.Success;
            }
        });

        const makeRoute = () =>
            new ReplayArray({
                initCommandLength: 16,
                initParamLength: 64,
                commandExpandMultiplier: 2,
                paramExpandMultiplier: 2,
                commandWidth: ReplayCommandWidth.Uint8,
                commandMaxLength: 100,
                paramMaxLength: 1000
            });
        const route = makeRoute();
        route.add(ReplayCode.Turn, []);

        const sandbox = state.replaySystem.createReplaySandbox({
            route,
            reseter: { reset: () => {} }
        });
        sandbox.addHook({
            onCompleteReplay: onComplete,
            onReplayError: onError
        });
        sandbox.setSpeed(100);
        sandbox.play();
        await new Promise(resolve => setTimeout(resolve, 40));
        expect(onComplete).toHaveBeenCalledTimes(1);
        expect(onError).not.toHaveBeenCalled();

        // 手动 stop 不触发 onCompleteReplay
        const route2 = makeRoute();
        route2.add(ReplayCode.Turn, []);
        route2.add(ReplayCode.Turn, []);
        const sandbox2 = state.replaySystem.createReplaySandbox({
            route: route2,
            reseter: { reset: () => {} }
        });
        const onComplete2 = vi.fn();
        sandbox2.addHook({ onCompleteReplay: onComplete2 });
        sandbox2.stop();
        expect(onComplete2).not.toHaveBeenCalled();

        // 指令失败时触发 onReplayError
        shouldFail = true;
        const route3 = makeRoute();
        route3.add(ReplayCode.Turn, []);
        const sandbox3 = state.replaySystem.createReplaySandbox({
            route: route3,
            reseter: { reset: () => {} }
        });
        const onError3 = vi.fn();
        sandbox3.addHook({ onReplayError: onError3 });
        await sandbox3.step();
        expect(onError3).toHaveBeenCalledTimes(1);
    });

    // 验证 enableAddPoint 开启时战斗结算将怪物与支援怪的 point 累计写入 flags.point
    it('settles enemy and guard point into flags.point when enableAddPoint is enabled', async () => {
        const state = createMinimalState();
        state.flags.setFieldValue('enableAddPoint', true);
        state.flags.setFieldValue('point', 5);
        state.hero.getModifiableAttribute().set('hp', 1000);
        state.hero.getModifiableAttribute().set('atk', 50);

        const guardView = {
            getBaseEnemy: () => ({ code: 201 }),
            getComputedEnemy: () => ({
                getAttribute: (k: string) =>
                    k === 'point' ? 3 : k === 'money' || k === 'exp' ? 0 : null
            })
        };
        const mainEnemy = {
            getAttribute: (k: string) => {
                if (k === 'point') return 7;
                if (k === 'money') return 10;
                if (k === 'exp') return 4;
                if (k === 'guard') return new Set([guardView]);
                if (k === 'name') return '史莱姆';
                return 0;
            }
        };
        const fakeHandler = {
            state,
            hero: state.hero.attribute,
            enemy: mainEnemy,
            onMap: false,
            locator: null,
            context: {
                floor: null,
                getEnemyLocatorByView: () => null
            }
        };
        const fakeInfo = {
            damage: 0,
            handler: fakeHandler
        };

        const script = new MainCombatScript();
        await script.after(fakeInfo as never, fakeHandler as never);
        expect(state.flags.getFieldValue('point')).toBe(15);
    });

    // 验证声明式 setValue 支持 status/item/flag 赋值与四则/取模运算
    it('handles declarative setValue across status, item, and flag targets', () => {
        const state = createMinimalState();
        const env = createEnv(state);
        const ev = new EventSetValue();

        ev.func({ name: 'status:atk', value: 25 }, env);
        ev.func({ name: 'status:atk', operator: '+=', value: 15 }, env);
        expect(state.hero.attribute.getBaseAttribute('atk')).toBe(40);

        ev.func({ name: 'item:yellowKey', value: 3 }, env);
        ev.func({ name: 'item:yellowKey', operator: '-=', value: 1 }, env);
        expect(state.hero.items.itemCount('yellowKey')).toBe(2);

        ev.func({ name: 'flag:score', value: 10 }, env);
        ev.func({ name: 'score', operator: '*=', value: 3 }, env);
        ev.func({ name: 'score', operator: '/=', value: 2 }, env);
        expect(state.flags.getFieldValue('score')).toBe(15);

        ev.func({ name: 'score', operator: '%=', value: 4 }, env);
        expect(state.flags.getFieldValue('score')).toBe(3);

        // 除数为 0 时安全返回原值不产生 NaN/Infinity
        ev.func({ name: 'score', operator: '/=', value: 0 }, env);
        expect(state.flags.getFieldValue('score')).toBe(3);
    });

    // 验证 EventOpenDoor 透传 needKey 参数校验并消耗对应钥匙
    it('forwards needKey in EventOpenDoor', async () => {
        const state = createMinimalState();
        const blocks = new Array<number>(25).fill(0);
        blocks[1 * 5 + 2] = 81;
        const map = addSimpleFloor(state, 'f1', blocks);
        state.hero.location.setFloor(map, true);
        const env = createEnv(state);
        const openDoor = new EventOpenDoor();

        // 无钥匙时 needKey: true 不应开门
        await openDoor.func({ x: 2, y: 1, needKey: true }, env);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(81);

        // 拥有黄钥匙时开门并消耗 1 把黄钥匙
        state.hero.items.addItem('yellowKey', 2);
        await openDoor.func({ x: 2, y: 1, needKey: true }, env);
        expect(map.eventLayer!.getBlock(2, 1)).toBe(0);
        expect(state.hero.items.itemCount('yellowKey')).toBe(1);
    });

    // 验证 EventChangeFloor 支持 :before/:next/:now、stair 自动落点与单次 time 覆盖
    it('supports relative floor aliases, stair landing, and transition time override in EventChangeFloor', async () => {
        const state = createMinimalState();
        const f1Blocks = new Array<number>(25).fill(0);
        f1Blocks[4 * 5 + 1] = 87;
        const f2Blocks = new Array<number>(25).fill(0);
        f2Blocks[0 * 5 + 3] = 88;

        const map1 = addSimpleFloor(state, 'MT1', f1Blocks);
        addSimpleFloor(state, 'MT2', f2Blocks);
        state.hero.location.setFloor(map1, true);
        state.hero.location.setPos(2, 2);

        const changeFloor = new EventChangeFloor();
        await changeFloor.func(
            { floorId: ':next', stair: 'downFloor', time: 120 },
            createEnv(state)
        );
        expect(state.hero.location.floorId).toBe('MT2');
        expect(state.hero.location.x).toBe(3);
        expect(state.hero.location.y).toBe(0);
        expect(consumeNextFloorTransitionTime(state)).toBe(120);
        expect(consumeNextFloorTransitionTime(state)).toBeUndefined();

        await changeFloor.func(
            { floorId: ':before', stair: 'upFloor' },
            createEnv(state)
        );
        expect(state.hero.location.floorId).toBe('MT1');
        expect(state.hero.location.x).toBe(1);
        expect(state.hero.location.y).toBe(4);

        await changeFloor.func(
            { floorId: ':now', x: 0, y: 0 },
            createEnv(state)
        );
        expect(state.hero.location.floorId).toBe('MT1');
        expect(state.hero.location.x).toBe(0);
        expect(state.hero.location.y).toBe(0);
    });

    // 验证 EventWaitAsync 默认排除 sound、支持 excludeAnim 排除 animate、支持 includeSound 等待 sound
    it('filters animate and sound tagged tasks cleanly via asyncManager in EventWaitAsync', async () => {
        const state = createMinimalState();
        let resolveAnim!: () => void;
        let resolveNormal!: () => void;
        let resolveSound!: () => void;
        const animTask = new Promise<void>(r => {
            resolveAnim = r;
        });
        const normalTask = new Promise<void>(r => {
            resolveNormal = r;
        });
        const soundTask = new Promise<void>(r => {
            resolveSound = r;
        });

        state.eventSystem.asyncManager.track(animTask, undefined, 'animate');
        state.eventSystem.asyncManager.track(soundTask, undefined, 'sound');
        state.eventSystem.asyncManager.track(normalTask);

        const waitAsync = new EventWaitAsync();
        let waitFinished = false;
        const waitPromise = waitAsync
            .func({ excludeAnim: true, includeSound: true }, createEnv(state))
            .then(() => {
                waitFinished = true;
            });

        resolveNormal();
        await Promise.resolve();
        await Promise.resolve();
        // sound 任务尚未结束，includeSound 下仍在等待
        expect(waitFinished).toBe(false);

        resolveSound();
        await waitPromise;
        // animate 任务仍在运行，但 excludeAnim 允许先行结束
        expect(waitFinished).toBe(true);

        // 默认不传 includeSound 时，sound 任务不会阻塞 waitAsync
        let resolveSound2!: () => void;
        const soundTask2 = new Promise<void>(r => {
            resolveSound2 = r;
        });
        state.eventSystem.asyncManager.track(soundTask2, undefined, 'sound');
        await waitAsync.func({ excludeAnim: true }, createEnv(state));

        resolveAnim();
        resolveSound2();
    });

    // 验证 EventDisableShop 同步更新 QuickShopRegistry 启用状态
    it('syncs QuickShopRegistry enabled state in EventDisableShop', () => {
        const shopPlugin = new DataShopPlugin();
        const state = createMinimalState([shopPlugin]);
        shopPlugin.awake(state);

        const shop = shopPlugin.createShopState('shopA');
        shopPlugin.manager.addShop(shop);
        shopPlugin.quickShop.register({
            id: 'shopA',
            title: '道具店',
            type: QuickShopTargetType.Shop,
            target: 'shopA',
            enabled: true
        });

        const ev = new EventDisableShop(state);
        ev.func({ id: 'shopA', enabled: false });
        expect(shop.enabled).toBe(false);
        expect(shopPlugin.quickShop.get('shopA')?.enabled).toBe(false);

        ev.func({ id: 'shopA', enabled: true });
        expect(shop.enabled).toBe(true);
        expect(shopPlugin.quickShop.get('shopA')?.enabled).toBe(true);
    });

    // 验证楼层坐标级 cannotMove 与 cannotMoveIn 方向通行限制及调试穿墙豁免
    it('enforces coordinate-level cannotMove and cannotMoveIn passability overrides', () => {
        const state = createMinimalState();
        const blocks = new Array<number>(25).fill(0);
        const map = addSimpleFloor(state, 'f1', blocks, {
            cannotMove: {
                '2,2': [FaceDirection.Right]
            },
            cannotMoveIn: {
                '2,1': [FaceDirection.Up]
            }
        });
        state.hero.location.setFloor(map, true);

        const predicate = new DefaultPassPredicateImpl(state);
        expect(
            predicate.canPass({
                state,
                currLoc: { x: 2, y: 2 },
                nextLoc: { x: 3, y: 2 },
                direction: FaceDirection.Right,
                map
            })
        ).toBe(false);
        expect(
            predicate.canPass({
                state,
                currLoc: { x: 2, y: 2 },
                nextLoc: { x: 2, y: 1 },
                direction: FaceDirection.Up,
                map
            })
        ).toBe(false);
        expect(
            predicate.canPass({
                state,
                currLoc: { x: 2, y: 2 },
                nextLoc: { x: 1, y: 2 },
                direction: FaceDirection.Left,
                map
            })
        ).toBe(true);

        // 调试穿墙模式下绕过坐标级限制
        state.flags.setFieldValue('debugPass', true);
        expect(
            predicate.canPass({
                state,
                currLoc: { x: 2, y: 2 },
                nextLoc: { x: 3, y: 2 },
                direction: FaceDirection.Right,
                map
            })
        ).toBe(true);
    });

    // 验证生命魔杖 JSONC 事件经由表达式表反序列化后，可完整执行批量回放（仅 2 步录像）、取消与单持直接回血
    it('hydrates and replays common.jsonc useLifeWand via eventExpressions and passive ReplayCode.Input', async () => {
        const state = createMinimalState();
        state.tileStore.addTile({
            num: 110,
            id: 'lifeWand',
            type: TileType.Item,
            pass: { inPass: 15, outPass: 15, onlyEvents: false },
            eventPass: true,
            events: {}
        } as never);
        state.itemStore.addItem({
            num: 110,
            id: 'lifeWand',
            name: '生命魔杖',
            text: '',
            category: ItemCategory.Consumable,
            hideInToolbox: false,
            hideInReplay: false,
            effect: {
                manualConsume: true,
                useEvent: 'useLifeWand'
            }
        } as never);
        state.eventSystem.registerBuiltIns([
            new EventSetValue(),
            new HeadlessEventInput(state),
            new HeadlessEventTip(state)
        ]);

        const rawStatements = [
            {
                type: 3,
                branches: [
                    {
                        condition: { $expr: 'useLifeWand:hasMultiple' },
                        body: [
                            {
                                type: 1,
                                functionName: 'input',
                                builtIn: true,
                                async: true,
                                parameters: {
                                    text: '请输入要使用的生命魔杖次数（1~${item:lifeWand}）：',
                                    placeholder: '1~${item:lifeWand}',
                                    defaultValue: '1',
                                    flagKey: 'input'
                                }
                            },
                            {
                                type: 3,
                                branches: [
                                    {
                                        condition: {
                                            $expr: 'useLifeWand:isValidCount'
                                        },
                                        body: [
                                            {
                                                type: 1,
                                                functionName: 'setValue',
                                                builtIn: true,
                                                parameters: {
                                                    name: 'status:hp',
                                                    operator: '+=',
                                                    value: {
                                                        $expr: 'useLifeWand:healAmount'
                                                    }
                                                }
                                            },
                                            {
                                                type: 1,
                                                functionName: 'setValue',
                                                builtIn: true,
                                                parameters: {
                                                    name: 'item:lifeWand',
                                                    operator: '-=',
                                                    value: {
                                                        $expr: 'useLifeWand:count'
                                                    }
                                                }
                                            },
                                            {
                                                type: 1,
                                                functionName: 'tip',
                                                builtIn: true,
                                                parameters: {
                                                    text: {
                                                        $expr: 'useLifeWand:usedTip'
                                                    }
                                                }
                                            }
                                        ]
                                    }
                                ]
                            }
                        ]
                    }
                ],
                otherwise: [
                    {
                        type: 1,
                        functionName: 'setValue',
                        builtIn: true,
                        parameters: {
                            name: 'status:hp',
                            operator: '+=',
                            value: 100
                        }
                    },
                    {
                        type: 1,
                        functionName: 'setValue',
                        builtIn: true,
                        parameters: {
                            name: 'item:lifeWand',
                            operator: '-=',
                            value: 1
                        }
                    }
                ]
            }
        ] as unknown as Statement[];
        const hydrated = hydrateEventStatements(
            rawStatements,
            eventExpressions
        );
        const lifeWandEvent = new GameEvent(
            state.eventSystem.executor.interpreter,
            hydrated
        );
        lifeWandEvent.setTrigger(EventTrigger.None);
        state.eventStore.addEvent('useLifeWand', lifeWandEvent);

        state.hero.items.addHook(new HeroItemUseEventHooks(state));
        initializeReplay(state);

        state.hero.items.addItem('lifeWand', 100);
        const startHp = state.hero.attribute.getFinalAttribute('hp');

        const route = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 2,
            paramExpandMultiplier: 2,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 100,
            paramMaxLength: 1000
        });
        // 第一次持有 100 输入 0（取消不扣），第二次输入 99（留 1 个），第三次仅剩 1 个直接回血不弹输入
        route.add(ReplayCode.UseItem, [110]);
        route.add(ReplayCode.Input, [0]);
        route.add(ReplayCode.UseItem, [110]);
        route.add(ReplayCode.Input, [99]);
        route.add(ReplayCode.UseItem, [110]);

        const sandbox = state.replaySystem.createReplaySandbox({
            route,
            reseter: { reset: () => {} }
        });
        const result = await sandbox.runToEnd();

        expect(result.ok).toBe(true);
        expect(state.hero.items.itemCount('lifeWand')).toBe(0);
        expect(state.hero.attribute.getFinalAttribute('hp')).toBe(
            startHp + 10000
        );
    });
});
