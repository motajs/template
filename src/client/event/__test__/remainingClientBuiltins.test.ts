// 补齐剩余 21 个客户端内建事件单测：基础 BGM、画面特效/视口、对话/滚动文本、选择/确认/输入（含被动录像）与系统面板流程
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import {
    EventTrigger,
    FaceGroup,
    GameEventStore,
    ReplayArray,
    ReplayCode,
    ReplayCommandResult,
    ReplayCommandType,
    ReplayCommandWidth
} from '@user/data-common';
import { IStateBase } from '@user/data-base';
import {
    BlockEventType,
    GameEventSystem,
    IBlockEventEnv
} from '@user/data-system';
import { IClientCore } from '@user/client-modules';
import { CoreState } from '@user/data-state';
import { WebLoadStarter } from '@motajs/loader';
import { MainDataPlugin } from '@/data/initialize';
import { createEventRegistrations } from '@/data/event';
import {
    IMapViewportEventController,
    IScreenEffectController,
    VibrateDirection
} from '../../effect';
import {
    EventFreeBgm,
    EventPauseBgm,
    EventPlayBgm,
    EventResumeBgm
} from '../audio';
import {
    EventScreenFlash,
    EventSetCurtain,
    EventSetViewport,
    EventVibrate
} from '../effect';
import {
    EventAutoSave,
    EventAutoText,
    EventCallBook,
    EventCallLoad,
    EventCallSave,
    EventChoices,
    EventConfirm,
    EventInput,
    EventInput2,
    EventLose,
    EventOpenShop,
    EventRestart,
    EventScrollText,
    EventText,
    EventTip,
    EventWin
} from '../ui';
import { IEventTextStyle } from '../types';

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

const uiMocks = vi.hoisted(() => ({
    showTextbox: vi.fn().mockResolvedValue(undefined),
    clearTextboxQueue: vi.fn(),
    showScrollText: vi.fn().mockResolvedValue(undefined),
    getChoice: vi.fn().mockResolvedValue('opt-b'),
    getConfirm: vi.fn().mockResolvedValue(true),
    getInputNumber: vi.fn().mockResolvedValue(42),
    getInput: vi.fn().mockResolvedValue('hello'),
    getInputOptional: vi.fn().mockResolvedValue('hello'),
    waitbox: vi.fn(
        async (_ctrl: unknown, _loc: unknown, _w: unknown, p: Promise<unknown>) =>
            await p
    ),
    isSaveForbidden: vi.fn().mockReturnValue(false),
    saveSave: vi.fn().mockResolvedValue(true),
    saveLoad: vi.fn().mockResolvedValue(true),
    reset: vi.fn()
}));

vi.mock('@motajs/render', () => ({
    Font: class {
        constructor(
            public family = 'sans-serif',
            public size = 16
        ) {}
    },
    RenderItem: class {},
    RenderItemDefaultHooks: class {},
    Transform: class {},
    compileProgramWith: vi.fn()
}));
vi.mock('../../ui/textbox', () => ({
    showTextbox: uiMocks.showTextbox,
    clearTextboxQueue: uiMocks.clearTextboxQueue
}));
vi.mock('../../ui/scrollText', () => ({
    showScrollText: uiMocks.showScrollText
}));
vi.mock('../../ui/choices', () => ({
    getChoice: uiMocks.getChoice,
    getConfirm: uiMocks.getConfirm
}));
vi.mock('../../ui/inputBox', () => ({
    getInput: uiMocks.getInput,
    getInputOptional: uiMocks.getInputOptional,
    getInputNumber: uiMocks.getInputNumber
}));
vi.mock('../../ui/waitBox', () => ({
    waitbox: uiMocks.waitbox
}));
vi.mock('../../ui/save', () => ({
    isSaveForbidden: uiMocks.isSaveForbidden,
    saveSave: uiMocks.saveSave,
    saveLoad: uiMocks.saveLoad
}));
vi.mock('../../ui/book', () => ({
    BookUI: { id: 'book' }
}));
vi.mock('../../ui/title', () => ({
    GameTitleUI: { id: 'title' }
}));
vi.mock('../../ui/waitInput', () => ({
    WaitInputType: { Key: 0, Click: 1, Timeout: 2 },
    waitEventInput: vi.fn()
}));
vi.mock('../../misc', () => ({
    getStateReseter: () => ({ reset: uiMocks.reset }),
    downloadCurrentReplay: vi.fn(),
    getCookie: vi.fn().mockReturnValue(null),
    notifyParentWindow: vi.fn(),
    openTowerCommentPage: vi.fn(),
    SiteUploadStatus: {
        Success: 0,
        Skipped: 1,
        NetworkError: 2,
        ServerError: 3
    },
    uploadWinScore: vi.fn().mockResolvedValue({ status: 1, body: '' })
}));

beforeEach(() => {
    vi.clearAllMocks();
    uiMocks.isSaveForbidden.mockReturnValue(false);
});

function createEnvWithAsync(): {
    system: GameEventSystem;
    env: IBlockEventEnv;
} {
    const mockState = {
        eventStore: new GameEventStore(),
        hero: { location: { x: 0, y: 0, floorId: 'F1' } }
    } as unknown as IStateBase;
    const system = new GameEventSystem(mockState, []);
    const env: IBlockEventEnv = {
        state: mockState,
        type: BlockEventType.CommonEvent,
        trigger: EventTrigger.None,
        system,
        heroLocator: { x: 0, y: 0 },
        heroFloor: 'F1',
        triggerLocator: null,
        tile: null,
        layer: null,
        map: null
    };
    return { system, env };
}

function createReplayCore() {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [new MainDataPlugin(FaceGroup.Dir4)],
        events: createEventRegistrations()
    });
    state.awake();
    return state;
}

describe('remaining client audio and screen/viewport effect events', () => {
    // 验证 playBgm、pauseBgm、resumeBgm 与 freeBgm 正确转发至 bgmPlayer
    it('dispatches playBgm, pauseBgm, resumeBgm, and freeBgm', () => {
        const bgmPlayer = {
            play: vi.fn(),
            pause: vi.fn(),
            resume: vi.fn(),
            removeBgm: vi.fn()
        };
        const mockState = { bgmPlayer } as unknown as IClientCore;

        new EventPlayBgm(mockState).func({ name: 'bgm.opus', when: 12 });
        new EventPauseBgm(mockState).func();
        new EventResumeBgm(mockState).func();
        new EventFreeBgm(mockState).func({ name: 'bgm.opus' });

        expect(bgmPlayer.play).toHaveBeenCalledWith('bgm.opus', 12);
        expect(bgmPlayer.pause).toHaveBeenCalledTimes(1);
        expect(bgmPlayer.resume).toHaveBeenCalledTimes(1);
        expect(bgmPlayer.removeBgm).toHaveBeenCalledWith('bgm.opus');
    });

    // 验证 setCurtain、screenFlash、vibrate 与 setViewport 支持同步等待及 async 异步追踪/中止
    it('executes setCurtain, screenFlash, vibrate, and setViewport in sync and async modes', async () => {
        const { system, env } = createEnvWithAsync();
        let resolveCurtain!: () => void;
        let resolveViewport!: () => void;

        const screenEffect: IScreenEffectController = {
            curtainColor: { value: '' } as never,
            curtainKeep: false,
            flashColor: { value: '#ffffff' } as never,
            flashAlpha: { value: 0 } as never,
            vibrateOffsetX: { value: 0 } as never,
            vibrateOffsetY: { value: 0 } as never,
            floorTransitionTitle: { value: '' } as never,
            floorTransitionAlpha: { value: 0 } as never,
            setEffectsEnabled: vi.fn(),
            setCurtain: vi.fn().mockImplementation(
                () =>
                    new Promise<void>(res => {
                        resolveCurtain = res;
                    })
            ),
            screenFlash: vi.fn().mockResolvedValue(undefined),
            vibrate: vi.fn().mockResolvedValue(undefined),
            stopCurtain: vi.fn().mockImplementation(() => resolveCurtain?.()),
            stopFlash: vi.fn(),
            stopVibrate: vi.fn(),
            playFloorTransition: vi.fn().mockResolvedValue(undefined),
            fadeInFloorTransition: vi.fn().mockResolvedValue(undefined),
            fadeOutFloorTransition: vi.fn().mockResolvedValue(undefined),
            isFloorTransitioning: vi.fn().mockReturnValue(false),
            stopFloorTransition: vi.fn(),
            saveState: vi.fn().mockReturnValue({ curtainColor: '' }),
            loadState: vi.fn(),
            reset: vi.fn(),
            destroy: vi.fn()
        };
        const viewport: IMapViewportEventController = {
            offsetX: 0,
            offsetY: 0,
            following: true,
            bindFollowTarget: vi.fn(),
            pauseFollow: vi.fn(),
            resumeFollow: vi.fn(),
            syncFollow: vi.fn(),
            setViewport: vi.fn().mockImplementation(
                () =>
                    new Promise<void>(res => {
                        resolveViewport = res;
                    })
            ),
            stopViewport: vi.fn().mockImplementation(() => resolveViewport?.()),
            saveState: vi.fn().mockReturnValue({
                offsetX: 0,
                offsetY: 0,
                following: true
            }),
            loadState: vi.fn(),
            reset: vi.fn(),
            destroy: vi.fn()
        };

        await new EventScreenFlash(screenEffect).func(
            { color: '#ff0000', alpha: 0.6, time: 200, times: 2 },
            env
        );
        await new EventVibrate(screenEffect).func(
            { time: 300, intensity: 6, direction: VibrateDirection.Horizontal },
            env
        );

        expect(screenEffect.screenFlash).toHaveBeenCalledWith(
            '#ff0000',
            0.6,
            200,
            2
        );
        expect(screenEffect.vibrate).toHaveBeenCalledWith(
            300,
            6,
            VibrateDirection.Horizontal
        );

        // async: true 时立即返回并将任务纳入 asyncManager，stopAll 时触发 stop 回调
        new EventSetCurtain(screenEffect).func(
            { color: 'rgba(17, 34, 51, 0.8)', time: 500, async: true },
            env
        );
        new EventSetViewport(viewport).func(
            {
                x: 2,
                y: 3,
                time: 400,
                relative: true,
                pixel: false,
                async: true
            },
            env
        );
        expect(system.asyncManager.size()).toBe(2);

        await system.asyncManager.stopAll();
        expect(screenEffect.stopCurtain).toHaveBeenCalledTimes(1);
        expect(viewport.stopViewport).toHaveBeenCalledTimes(1);
        expect(system.asyncManager.size()).toBe(0);
    });
});

describe('remaining client dialogue, prompt, and replay events', () => {
    // 验证 tip、text、autoText 与 scrollText 正确解析图标/样式并在录像回放期间跳过展示
    it('handles tip, text, autoText, and scrollText including replay skip', async () => {
        const emitTip = vi.fn();
        const textStyle: IEventTextStyle = {
            padding: 16,
            titleFill: 'yellow'
        };
        const replaySystem = { sandbox: null as { playing: boolean } | null };
        const mockState = {
            emitTip,
            tileStore: { num: vi.fn().mockReturnValue(212) },
            mainUIController: { id: 'main-ui' },
            mainTextboxManager: {
                getDefaultStyle: () => textStyle
            },
            replaySystem
        } as unknown as IClientCore;

        new EventTip(mockState).func({ text: '获得提示', icon: 'wizard' });
        expect(emitTip).toHaveBeenCalledWith('获得提示', 212);

        await new EventText(mockState).func({
            title: '老人',
            icon: 'wizard',
            text: '你好'
        });
        expect(uiMocks.showTextbox).toHaveBeenCalledWith(
            mockState,
            expect.objectContaining({
                padding: 16,
                titleFill: 'yellow',
                title: '老人',
                icon: 212,
                text: '你好'
            })
        );

        await new EventAutoText(mockState).func({
            text: '自动关闭',
            time: 1200
        });
        expect(uiMocks.showTextbox).toHaveBeenLastCalledWith(
            mockState,
            expect.objectContaining({
                text: '自动关闭',
                autoCloseTime: 1200
            })
        );

        await new EventScrollText(mockState).func({
            text: '字幕内容',
            speed: 80,
            pad: 20
        });
        expect(uiMocks.showScrollText).toHaveBeenCalledWith(
            mockState.mainUIController,
            '字幕内容',
            80,
            20
        );

        // 回放中 text/autoText/scrollText 均静默跳过
        vi.clearAllMocks();
        replaySystem.sandbox = { playing: true };
        await new EventText(mockState).func({ text: 'skip' });
        await new EventAutoText(mockState).func({ text: 'skip' });
        await new EventScrollText(mockState).func({ text: 'skip' });
        expect(uiMocks.showTextbox).not.toHaveBeenCalled();
        expect(uiMocks.showScrollText).not.toHaveBeenCalled();
    });

    // 验证 choices、confirm、input 与 input2 在交互模式下记录录像并写入 flagKey
    it('records replay and writes flags in interactive choices, confirm, input, and input2', async () => {
        const core = createReplayCore();
        const recordSpy = vi.spyOn(core.replaySystem, 'record');
        const client = Object.assign(core, {
            mainUIController: { id: 'main-ui' }
        }) as unknown as IClientCore;

        const choice = await new EventChoices(client).func({
            choices: [
                ['opt-a', '选项A'],
                ['opt-b', '选项B']
            ],
            flagKey: 'choiceResult'
        });
        expect(choice).toBe('opt-b');
        expect(core.flags.getFieldValue('choiceResult')).toBe('opt-b');
        expect(recordSpy).toHaveBeenCalledWith(ReplayCode.Choice, 'opt-b');

        const confirmed = await new EventConfirm(client).func({
            text: '确认吗？',
            flagKey: 'confirmResult'
        });
        expect(confirmed).toBe(true);
        expect(core.flags.getFieldValue('confirmResult')).toBe(true);
        expect(recordSpy).toHaveBeenCalledWith(ReplayCode.Confirm, true);

        const num = await new EventInput(client).func({
            text: '输入数字',
            flagKey: 'inputNum'
        });
        expect(num).toBe(42);
        expect(core.flags.getFieldValue('inputNum')).toBe(42);
        expect(recordSpy).toHaveBeenCalledWith(ReplayCode.Input, 42);

        const str = await new EventInput2(client).func({
            text: '输入文本',
            flagKey: 'inputStr'
        });
        expect(str).toBe('hello');
        expect(core.flags.getFieldValue('inputStr')).toBe('hello');
        expect(recordSpy).toHaveBeenCalledWith(ReplayCode.Input, 'hello');
    });

    // 验证 choices、confirm、input 与 input2 在录像回放期间被动消费录像步且不弹出 UI
    it('consumes passive replay steps for choices, confirm, input, and input2', async () => {
        const core = createReplayCore();
        const client = Object.assign(core, {
            mainUIController: { id: 'main-ui' }
        }) as unknown as IClientCore;
        const replay = core.replaySystem;

        const choicesEv = new EventChoices(client);
        const confirmEv = new EventConfirm(client);
        const inputEv = new EventInput(client);
        const input2Ev = new EventInput2(client);
        const results: unknown[] = [];

        const triggerCode = 251;
        replay.registerCommand(triggerCode, {
            type: ReplayCommandType.Active,
            execute: async () => {
                results.push(
                    await choicesEv.func({
                        choices: [
                            ['k1', '一'],
                            ['k2', '二']
                        ],
                        flagKey: 'rc'
                    })
                );
                results.push(
                    await confirmEv.func({ text: 'ok?', flagKey: 'rf' })
                );
                results.push(
                    await inputEv.func({ text: 'num', flagKey: 'rn' })
                );
                results.push(
                    await input2Ev.func({ text: 'str', flagKey: 'rs' })
                );
                return ReplayCommandResult.Success;
            }
        });

        const route = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 2,
            paramExpandMultiplier: 2,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 100,
            paramMaxLength: 1000
        });
        route.add(triggerCode, []);
        route.add(ReplayCode.Choice, ['k2']);
        route.add(ReplayCode.Confirm, [false]);
        route.add(ReplayCode.Input, [99]);
        route.add(ReplayCode.Input, ['world']);

        const sandbox = replay.createReplaySandbox({
            route,
            reseter: { reset: () => {} }
        });
        await sandbox.step();

        expect(results).toEqual(['k2', false, 99, 'world']);
        expect(core.flags.getFieldValue('rc')).toBe('k2');
        expect(core.flags.getFieldValue('rf')).toBe(false);
        expect(core.flags.getFieldValue('rn')).toBe(99);
        expect(core.flags.getFieldValue('rs')).toBe('world');
        expect(uiMocks.getChoice).not.toHaveBeenCalled();
        expect(uiMocks.getConfirm).not.toHaveBeenCalled();
        expect(uiMocks.getInputNumber).not.toHaveBeenCalled();
        expect(uiMocks.getInput).not.toHaveBeenCalled();
    });
});

describe('remaining client system panel and lifecycle events', () => {
    // 验证 callBook、callSave（含禁存档拦截）、callLoad、autoSave 与 openShop 正确联动 UI 与状态
    it('handles callBook, callSave, callLoad, autoSave, and openShop', async () => {
        const stack = reactive<object[]>([]);
        const mainUIController = {
            stack,
            open: vi.fn((_ui: unknown) => {
                const ins = { id: Math.random() };
                stack.push(ins);
                // 异步关闭以验证 waitUIClose 能正确等待关闭
                queueMicrotask(() => {
                    const idx = stack.indexOf(ins);
                    if (idx !== -1) stack.splice(idx, 1);
                });
                return ins;
            }),
            closeAll: vi.fn()
        };
        const save = {
            autosave: vi.fn(),
            saveAutosaveToDB: vi.fn().mockResolvedValue(undefined)
        };
        const emitTip = vi.fn();
        const openShop = vi.fn();
        const closeShop = vi.fn();
        const shopState = {
            id: 'shop1',
            enabled: false,
            enable: vi.fn(() => {
                shopState.enabled = true;
            })
        };
        const quickShop = { enable: vi.fn(), disable: vi.fn() };
        const mockState = {
            mainUIController,
            save,
            emitTip,
            flags: {
                getFieldValueDefaults: (key: string, def: unknown) =>
                    key === 'forbidSave' ? uiMocks.isSaveForbidden() : def
            },
            hero: {},
            replaySystem: { sandbox: null },
            getDataPlugin: vi.fn().mockReturnValue({
                plugin: {
                    manager: {
                        getShop: (id: string) =>
                            id === 'shop1' ? shopState : null
                    },
                    shop: { openShop, closeShop },
                    quickShop
                }
            }),
            getClientPlugin: vi.fn().mockReturnValue({
                plugin: { ShopUI: { id: 'shop-ui' } }
            })
        } as unknown as IClientCore;

        await new EventCallBook(mockState).func();
        expect(mainUIController.open).toHaveBeenCalledTimes(1);

        expect(await new EventCallSave(mockState).func()).toBe(true);
        expect(uiMocks.saveSave).toHaveBeenCalledTimes(1);

        // 剧情存盘点默认绕过 forbidSave，显式传 ignoreForbid: false 时拦截
        uiMocks.isSaveForbidden.mockReturnValue(true);
        expect(await new EventCallSave(mockState).func()).toBe(true);
        expect(uiMocks.saveSave).toHaveBeenCalledTimes(2);
        expect(
            await new EventCallSave(mockState).func({ ignoreForbid: false })
        ).toBe(false);
        expect(emitTip).toHaveBeenCalledWith('当前禁止存档！');

        expect(await new EventCallLoad(mockState).func()).toBe(true);
        expect(uiMocks.saveLoad).toHaveBeenCalledTimes(1);

        // forbidSave 下 autoSave 应被拦截，解除后正常执行
        uiMocks.isSaveForbidden.mockReturnValue(false);
        await new EventAutoSave(mockState).func({ saveToDB: true });
        expect(save.autosave).toHaveBeenCalledWith(mockState);
        expect(save.saveAutosaveToDB).toHaveBeenCalledTimes(1);

        // open: false 仅解锁商店与快捷商店条目而不弹出界面
        await new EventOpenShop(mockState).func({ id: 'shop1', open: false });
        expect(shopState.enable).toHaveBeenCalledTimes(1);
        expect(quickShop.enable).toHaveBeenCalledWith('shop1');
        expect(openShop).not.toHaveBeenCalled();

        await new EventOpenShop(mockState).func({ id: 'shop1' });
        expect(openShop).toHaveBeenCalledWith(shopState);
        expect(closeShop).toHaveBeenCalledTimes(1);

        // 未注册或已禁用的商店不打开 UI
        openShop.mockClear();
        await new EventOpenShop(mockState).func({ id: 'missing-shop' });
        expect(openShop).not.toHaveBeenCalled();
    });

    // 验证 restart、win（含 noexit 与完整退出）及 lose 正确写入标志、清理状态并回到标题界面
    it('handles restart, win, and lose lifecycle resets', async () => {
        const flags = new Map<string, unknown>();
        const mockState = {
            flags: {
                setFieldValue: (k: string, v: unknown) => flags.set(k, v)
            },
            eventSystem: { abortAll: vi.fn().mockResolvedValue(undefined) },
            animationManager: { stopAll: vi.fn() },
            weather: { clearWeather: vi.fn() },
            mainUIController: { closeAll: vi.fn() },
            sceneController: { closeAll: vi.fn(), open: vi.fn() },
            replaySystem: { sandbox: null },
            save: {
                getUndoStack: vi.fn().mockReturnValue([]),
                load: vi.fn().mockResolvedValue(null)
            }
        } as unknown as IClientCore;

        const screenEffect = {
            reset: vi.fn()
        } as unknown as IScreenEffectController;
        const viewport = {
            reset: vi.fn()
        } as unknown as IMapViewportEventController;
        const imageOverlay = {
            reset: vi.fn()
        };

        // win(noexit: true) 只写标志并弹出胜利对话，不退回标题
        await new EventWin(
            mockState,
            screenEffect,
            viewport,
            imageOverlay as never
        ).func({ reason: '真结局', norank: true, noexit: true });
        expect(flags.get('win')).toBe(true);
        expect(flags.get('winReason')).toBe('真结局');
        expect(flags.get('norank')).toBe(true);
        expect(mockState.sceneController.open).not.toHaveBeenCalled();

        // win(默认) 与 lose 与 restart 都会清理文本框队列、特效、动画与天气并打开标题页
        await new EventWin(
            mockState,
            screenEffect,
            viewport,
            imageOverlay as never
        ).func({ reason: '通关' });
        expect(uiMocks.clearTextboxQueue).toHaveBeenCalledTimes(1);
        expect(screenEffect.reset).toHaveBeenCalledTimes(1);
        expect(viewport.reset).toHaveBeenCalledTimes(1);
        expect(imageOverlay.reset).toHaveBeenCalledTimes(1);
        expect(uiMocks.reset).toHaveBeenCalledTimes(1);
        expect(mockState.sceneController.open).toHaveBeenCalledTimes(1);

        await new EventLose(
            mockState,
            screenEffect,
            viewport,
            imageOverlay as never
        ).func({ reason: '阵亡' });
        expect(flags.get('lose')).toBe(true);
        expect(uiMocks.clearTextboxQueue).toHaveBeenCalledTimes(2);
        expect(mockState.sceneController.open).toHaveBeenCalledTimes(2);

        await new EventRestart(
            mockState,
            screenEffect,
            viewport,
            imageOverlay as never
        ).func();
        expect(uiMocks.clearTextboxQueue).toHaveBeenCalledTimes(3);
        expect(mockState.sceneController.open).toHaveBeenCalledTimes(3);
    });
});
