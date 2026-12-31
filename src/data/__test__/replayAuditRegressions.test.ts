import { StatementType } from '@motajs/anon-tokyo';
import { logger } from '@motajs/common';
import { WebLoadStarter } from '@motajs/loader';
import {
    CBOREncoder,
    Dir4FaceHandler,
    Dir8FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    GameEvent,
    IReplaySystemSave,
    ItemCategory,
    PassBit,
    ReplayArray,
    ReplayCode,
    ReplayCommandWidth,
    SaveCompression,
    TileType
} from '@user/data-common';
import { CoreState, ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { IClientBase } from '@user/client-base';
import { encodeCurrentReplay } from '@/client/misc/func';
import { createEventRegistrations, registerCoreDataEvents } from '../event';
import { DefaultHeroMoveTopImpl } from '../hero';
import { attachMapData } from '../map';
import { DataShopPlugin, QuickShopTargetType } from '../plugin/shop';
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

function createAuditRoute(): ReplayArray {
    return new ReplayArray({
        initCommandLength: 16,
        initParamLength: 64,
        commandExpandMultiplier: 1.5,
        paramExpandMultiplier: 1.5,
        commandWidth: ReplayCommandWidth.Uint8,
        commandMaxLength: 1000,
        paramMaxLength: 10000
    });
}

function createAuditState(
    options: {
        readonly canUseQuickShop?: boolean;
        readonly coreConfig?: Partial<ICoreStateCoreConfig>;
    } = {}
): {
    readonly state: ICoreState;
    readonly shopPlugin: DataShopPlugin;
} {
    const shopPlugin = new DataShopPlugin();
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [shopPlugin],
        events: createEventRegistrations(),
        verifyMode: true
    });
    state.awake();

    const dir4 = new Dir4FaceHandler();
    const dir8 = new Dir8FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.faceManager.registerById('dir4', dir4);
    state.faceManager.register(FaceGroup.Dir8, dir8);
    state.faceManager.registerById('dir8', dir8);

    initializeReplay(state);
    registerCoreDataEvents(state);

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
    state.itemStore.addItem({
        num: 21,
        name: '黄钥匙',
        category: ItemCategory.Consumable,
        text: '开启黄门',
        hideInToolbox: false
    });

    // 5x5 地图：(1,1)起点，(2,1)空地，(3,1)NPC(choice)，(1,2)空地，(2,2)商店NPC(openShop)
    const mapData = [
        1, 1, 1, 1, 1, 1, 0, 0, 2, 1, 1, 0, 2, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1,
        1
    ];
    state.mapStore.addMap({
        floorId: 'MT0',
        title: '审计测试层',
        width: 5,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: options.canUseQuickShop ?? true,
        cannotViewMap: false,
        defaultGround: '',
        ratio: 1,
        map: { 0: mapData },
        layerAlias: { 0: 'event' },
        events: {
            0: {
                [1 * 5 + 3]: { 0: 'npcChoice' },
                [2 * 5 + 2]: { 0: 'npcOpenShop' }
            }
        }
    });
    state.maps.setMapList(['MT0']);
    const rawMap = state.mapStore.getMap('MT0')!;
    const gameMap = state.maps.fromRaw(rawMap)!;
    attachMapData(gameMap, rawMap);
    gameMap.setActiveStatus(true);

    const interp = state.eventSystem.executor.interpreter;

    // 触发被动 Choice 的 NPC 事件
    const npcChoice = new GameEvent(interp, [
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
                flagKey: 'picked'
            }
        }
    ]);
    npcChoice.setTrigger(EventTrigger.OnTouch);
    state.eventStore.addEvent('npcChoice', npcChoice);

    // 解锁并打开 secretShop 的 NPC 事件
    const npcOpenShop = new GameEvent(interp, [
        {
            type: StatementType.Call,
            functionName: 'openShop',
            builtIn: true,
            async: true,
            parameters: { id: 'secretShop' }
        }
    ]);
    npcOpenShop.setTrigger(EventTrigger.OnTouch);
    state.eventStore.addEvent('npcOpenShop', npcOpenShop);

    // 非快捷商店公共事件（模拟通关或作弊奖励事件）
    state.eventStore.addEvent(
        'secretWinEvent',
        new GameEvent(interp, [
            {
                type: StatementType.Call,
                functionName: 'win',
                builtIn: true,
                async: true,
                parameters: { reason: '偷跑结局', norank: true }
            }
        ])
    );

    // 合法注册为快捷商店的公共事件
    state.eventStore.addEvent(
        'legitShopEvent',
        new GameEvent(interp, [
            {
                type: StatementType.Call,
                functionName: 'setValue',
                builtIn: true,
                async: true,
                parameters: { name: 'status:atk', operator: '+=', value: 5 }
            }
        ])
    );

    // 标记不计榜通关的快捷商店事件（用于测试 summary.norank）
    state.eventStore.addEvent(
        'norankWinShop',
        new GameEvent(interp, [
            {
                type: StatementType.Call,
                functionName: 'win',
                builtIn: true,
                async: true,
                parameters: { reason: '作弊通关', norank: true }
            }
        ])
    );

    // 困难模式开局事件
    state.eventStore.addEvent(
        'hardStart',
        new GameEvent(interp, [
            {
                type: StatementType.Call,
                functionName: 'setValue',
                builtIn: true,
                async: true,
                parameters: { name: 'status:hp', operator: '=', value: 300 }
            }
        ])
    );

    // 默认禁用的道具商店
    const secretShop = shopPlugin.createShopState('secretShop');
    secretShop.addItem(21, 5);
    secretShop.setPrice(21, 20, 10);
    shopPlugin.manager.addShop(secretShop);

    // 默认启用的道具商店
    const openShop = shopPlugin.createShopState('openShop');
    openShop.addItem(21, 5);
    openShop.setPrice(21, 20, 10);
    openShop.enable();
    shopPlugin.manager.addShop(openShop);

    state.hero.createAttribute({
        name: '勇士',
        hp: 1000,
        hpmax: 0,
        atk: 10,
        def: 10,
        mdef: 0,
        mana: 0,
        manamax: 0,
        money: 100,
        exp: 0,
        level: 1
    });
    state.hero.createLocation(
        { x: 1, y: 1, direction: FaceDirection.Down },
        dir4
    );
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );
    state.hero.location.setFloor(gameMap, true);
    state.hero.location.setPos(1, 1);

    if (options.coreConfig) {
        vi.spyOn(state.loader, 'getConfig').mockImplementation(
            (key: string) => {
                if (key === 'core') return options.coreConfig as never;
                return null as never;
            }
        );
    }

    return { state, shopPlugin };
}

describe('Replay audit security and stability regressions', () => {
    // 验证 QuickShop 指令拒绝未注册或未启用的公共事件，仅放行已启用的事件快捷商店
    it('rejects unauthorized or disabled events in QuickShop and allows enabled quick-shop events', async () => {
        const { state: s1 } = createAuditState();
        const forged = createAuditRoute();
        forged.add(ReplayCode.QuickShop, ['secretWinEvent']);

        const r1 = await verifyReplay(forged.slice(), {
            coreState: s1,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r1.ok).toBe(false);
        expect(r1.summary.win).toBe(false);

        // 已注册但未启用时也必须拒绝
        const { state: s2, shopPlugin: p2 } = createAuditState();
        p2.quickShop.register({
            id: 'qs1',
            title: '加攻商店',
            type: QuickShopTargetType.Event,
            target: 'legitShopEvent',
            enabled: false
        });
        const disabledRoute = createAuditRoute();
        disabledRoute.add(ReplayCode.QuickShop, ['legitShopEvent']);
        const r2 = await verifyReplay(disabledRoute.slice(), {
            coreState: s2,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r2.ok).toBe(false);
        expect(r2.summary.atk).toBe(10);

        // 启用后应允许执行
        const { state: s3, shopPlugin: p3 } = createAuditState();
        p3.quickShop.register({
            id: 'qs1',
            title: '加攻商店',
            type: QuickShopTargetType.Event,
            target: 'legitShopEvent',
            enabled: true
        });
        const r3 = await verifyReplay(disabledRoute.slice(), {
            coreState: s3,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r3.ok).toBe(true);
        expect(r3.summary.atk).toBe(15);
    });

    // 验证 ShopBuy/ShopSell 拒绝未启用商店与禁快捷商店层的远程交易，并支持无头 openShop 解锁与当次会话交易
    it('enforces shop enabled/access checks and unlocks shops via HeadlessEventOpenShop', async () => {
        // 1. 未启用商店在允许快捷商店的楼层也应拒绝交易
        const { state: s1 } = createAuditState({ canUseQuickShop: true });
        const buyDisabled = createAuditRoute();
        buyDisabled.add(ReplayCode.ShopBuy, ['secretShop', 21, 1]);
        const r1 = await verifyReplay(buyDisabled.slice(), {
            coreState: s1,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r1.ok).toBe(false);
        expect(s1.hero.items.itemCount(21)).toBe(0);

        // 2. 已启用商店在禁止快捷商店的楼层未经 openShop 事件打开应拒绝交易
        const { state: s2 } = createAuditState({ canUseQuickShop: false });
        const remoteBuy = createAuditRoute();
        remoteBuy.add(ReplayCode.ShopBuy, ['openShop', 21, 1]);
        const r2 = await verifyReplay(remoteBuy.slice(), {
            coreState: s2,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r2.ok).toBe(false);

        // 3. 在禁止快捷商店的楼层，先触发 NPC 的 openShop 解锁并打开 secretShop，随后买卖应成功
        const { state: s3 } = createAuditState({ canUseQuickShop: false });
        const visitAndTrade = createAuditRoute();
        visitAndTrade.add(ReplayCode.Down, []); // (1,1) -> (1,2)
        visitAndTrade.add(ReplayCode.Right, []); // 撞 (2,2) NPC 触发 openShop('secretShop')
        visitAndTrade.add(ReplayCode.ShopBuy, ['secretShop', 21, 2]);
        visitAndTrade.add(ReplayCode.ShopSell, ['secretShop', 21, 1]);
        const r3 = await verifyReplay(visitAndTrade.slice(), {
            coreState: s3,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r3.ok).toBe(true);
        expect(s3.hero.items.itemCount(21)).toBe(1);
        expect(r3.summary.money).toBe(70);

        // 4. 离开商店（执行非商店移动指令）后，在禁止快捷商店层再次远程 ShopBuy 应被拒绝
        const { state: s4 } = createAuditState({ canUseQuickShop: false });
        const leaveThenBuy = createAuditRoute();
        leaveThenBuy.add(ReplayCode.Down, []);
        leaveThenBuy.add(ReplayCode.Right, []); // openShop('secretShop')
        leaveThenBuy.add(ReplayCode.Up, []); // 离开商店，关闭会话
        leaveThenBuy.add(ReplayCode.ShopBuy, ['secretShop', 21, 1]);
        const r4 = await verifyReplay(leaveThenBuy.slice(), {
            coreState: s4,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r4.ok).toBe(false);
        expect(r4.failedStep?.command).toBe(ReplayCode.ShopBuy);
    });

    // 验证被动步缺失应答与多余孤立被动步均会导致 verifyReplay 判定失败
    it('fails verification on both missing passive responses and orphan passive steps', async () => {
        vi.spyOn(logger, 'error').mockImplementation(() => {});
        vi.spyOn(logger, 'warn').mockImplementation(() => {});

        // 1. 触发 NPC choices 但录像缺失 Choice 被动步
        const { state: s1 } = createAuditState();
        const missingChoice = createAuditRoute();
        missingChoice.add(ReplayCode.Right, []); // (1,1) -> (2,1)
        missingChoice.add(ReplayCode.Right, []); // 撞 (3,1) NPC -> 需要 Choice
        missingChoice.add(ReplayCode.Left, []); // 伪造：跳过 Choice 直接走左
        const r1 = await verifyReplay(missingChoice.slice(), {
            coreState: s1,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r1.ok).toBe(false);

        // 2. 主动步未触发交互却夹带孤立被动步 Choice
        const { state: s2 } = createAuditState();
        const orphanChoice = createAuditRoute();
        orphanChoice.add(ReplayCode.Right, []); // (1,1) -> (2,1)，无交互
        orphanChoice.add(ReplayCode.Choice, ['a']); // 多余孤立被动步
        const r2 = await verifyReplay(orphanChoice.slice(), {
            coreState: s2,
            yieldIntervalMs: 0,
            runStartEvents: false
        });
        expect(r2.ok).toBe(false);
        expect(r2.failedStep?.command).toBe(ReplayCode.Choice);
    });

    // 验证 verifyReplay 摘要正确暴露 hard、win、winReason 与 norank 字段
    it('exposes hard, winReason, and norank in verifyReplay summary', async () => {
        const { state, shopPlugin } = createAuditState();
        shopPlugin.quickShop.register({
            id: 'norankWin',
            title: '不计榜通关',
            type: QuickShopTargetType.Event,
            target: 'norankWinShop',
            enabled: true
        });
        const route = createAuditRoute();
        route.add(ReplayCode.QuickShop, ['norankWinShop']);

        const res = await verifyReplay(route.slice(), {
            coreState: state,
            hard: 'Hard',
            yieldIntervalMs: 0
        });
        expect(res.ok).toBe(true);
        expect(res.summary.hard).toBe('Hard');
        expect(res.summary.win).toBe(true);
        expect(res.summary.winReason).toBe('作弊通关');
        expect(res.summary.norank).toBe(true);
    });

    // 验证录像导出 CBOR 携带 hard 难度标识，且 verifyReplay 自动沿用快照中的难度执行开局事件
    it('persists starting hard difficulty in exported CBOR replay and applies it during verifyReplay', async () => {
        const cbor = new CBOREncoder();
        const { state: live } = createAuditState();
        live.flags.setFieldValue('hard', 'Hard');
        live.replaySystem.record(ReplayCode.Right);

        const clientLike = {
            flags: live.flags,
            replaySystem: live.replaySystem,
            cbor
        } as unknown as IClientBase;

        const bytes = encodeCurrentReplay(
            clientLike,
            SaveCompression.NoCompression
        );
        const decoded = cbor.fromCBOR<IReplaySystemSave>(bytes);
        expect(decoded.data.hard).toBe('Hard');

        // 独立验证时不显式传 options.hard，应自动从 snapshot.hard 读取并触发 hardStart 事件将 HP 改为 300
        const { state: verifyState } = createAuditState({
            coreConfig: {
                init: { startEvent: '' } as never,
                levelChoose: [
                    {
                        title: '困难',
                        name: 'Hard',
                        hard: 2,
                        color: '#ff0000',
                        event: 'hardStart'
                    }
                ]
            }
        });
        const res = await verifyReplay(decoded.data, {
            coreState: verifyState,
            yieldIntervalMs: 0
        });
        expect(res.ok).toBe(true);
        expect(res.summary.hard).toBe('Hard');
        expect(res.summary.hp).toBe(300);
    });

    // 验证空录像在预置取消信号下返回 canceled=true 且 ok=false，不再误判通过
    it('honors pre-set cancellation on an empty replay without running start events', async () => {
        const { state } = createAuditState({
            coreConfig: {
                init: { startEvent: '' } as never,
                levelChoose: [
                    {
                        title: '困难',
                        name: 'Hard',
                        hard: 2,
                        color: '#ff0000',
                        event: 'hardStart'
                    }
                ]
            }
        });
        const empty = createAuditRoute();
        const res = await verifyReplay(empty.slice(), {
            coreState: state,
            hard: 'Hard',
            isCanceled: () => true,
            yieldIntervalMs: 0
        });

        expect(res.ok).toBe(false);
        expect(res.canceled).toBe(true);
        // 取消后不应执行开局难度事件（HP 保持初始 1000）
        expect(res.summary.hp).toBe(1000);
    });
});
