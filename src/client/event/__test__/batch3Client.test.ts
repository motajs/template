// 测试第三批客户端内建事件：音频扩展、文本样式/移动/清空、wait 被动录像消费与 exit 立即中止
import { describe, expect, it, vi } from 'vitest';
import { Statement, StatementType } from '@motajs/anon-tokyo';
import {
    EventTrigger,
    FaceGroup,
    FaceManager,
    ReplayArray,
    ReplayCode,
    ReplayCommandResult,
    ReplayCommandType,
    ReplayCommandWidth,
    RoleFaceBinder,
    TileStore,
    TileType
} from '@user/data-common';
import { IExcitation } from '@motajs/animate';
import { IMapRenderer } from '../../../../packages-user/client-base/src/map/types';
import { MapHeroRenderer } from '../../../../packages-user/client-base/src/map/extension/hero';
import { IClientCore } from '@user/client-modules';
import { CoreState } from '@user/data-state';
import { WebLoadStarter } from '@motajs/loader';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import {
    EventLoadBgm,
    EventPlaySound,
    EventSetBgmSpeed,
    EventSetVolume,
    EventStopSound
} from '../audio';
import {
    EventFollow,
    EventHideHero,
    EventSetHeroIcon,
    EventSetHeroOpacity,
    EventShowHero,
    EventUnfollow
} from '../hero';
import {
    EventClearTextBox,
    EventExit,
    EventMoveTextBox,
    EventSetText,
    EventWait
} from '../ui';
import { AudioVolumeTarget, IEventTextStyle } from '../types';
import { WaitInputType } from '../../ui/waitInput';
import { MainDataPlugin } from '@/data/initialize';
import { createEventRegistrations } from '@/data/event';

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

vi.mock('@motajs/render', () => ({
    Font: class {
        constructor(
            public family = 'sans-serif',
            public size = 16
        ) {}
    },
    TextureRowSplitter: class {},
    RenderItem: class {},
    RenderItemDefaultHooks: class {},
    Transform: class {},
    compileProgramWith: vi.fn()
}));

vi.mock('../../ui/textbox', () => ({
    showTextbox: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../ui/waitInput', () => ({
    WaitInputType: {
        Key: 0,
        Click: 1,
        Timeout: 2
    },
    waitEventInput: vi.fn().mockResolvedValue({
        type: 0,
        keyCode: 13,
        x: -1,
        y: -1,
        px: -1,
        py: -1
    })
}));
vi.mock('../../ui/choices', () => ({
    getChoice: vi.fn(),
    getConfirm: vi.fn()
}));
vi.mock('../../ui/inputBox', () => ({
    getInput: vi.fn(),
    getInputNumber: vi.fn()
}));
vi.mock('../../ui/scrollText', () => ({
    showScrollText: vi.fn()
}));
vi.mock('../../ui/save', () => ({
    isSaveForbidden: vi.fn().mockReturnValue(false),
    saveLoad: vi.fn(),
    saveSave: vi.fn()
}));
vi.mock('../../ui/book', () => ({
    BookUI: {}
}));
vi.mock('../../ui/title', () => ({
    GameTitleUI: {}
}));
vi.mock('../../ui/waitBox', () => ({
    waitbox: vi.fn()
}));
vi.mock('../../misc', () => ({
    getStateReseter: vi.fn()
}));

describe('batch 3 client audio and ui event built-ins', () => {
    // 验证 loadBgm、setBgmSpeed、playSound(pitch)、stopSound(name) 与 setVolume(time) 正确调用播放器接口
    it('dispatches extended audio events to bgmPlayer and soundPlayer', async () => {
        const bgmPlayer = {
            loadBgm: vi.fn().mockResolvedValue(undefined),
            setSpeed: vi.fn(),
            setVolume: vi.fn()
        };
        const soundPlayer = {
            play: vi.fn(() => 7),
            stop: vi.fn(),
            waitSound: vi.fn(() => Promise.resolve()),
            stopAllSounds: vi.fn(),
            stopByName: vi.fn(),
            setVolume: vi.fn()
        };
        const track = vi.fn();
        const mockState = { bgmPlayer, soundPlayer } as unknown as IClientCore;
        const mockEnv = {
            system: { asyncManager: { track } }
        } as unknown as IBlockEventEnv;

        await new EventLoadBgm(mockState).func({ name: 'boss.mp3' });
        new EventSetBgmSpeed(mockState).func({
            speed: 1.5,
            preservesPitch: false
        });
        new EventPlaySound(mockState).func(
            {
                name: 'attack.mp3',
                pitch: 1.25
            },
            mockEnv
        );
        expect(track).toHaveBeenCalledWith(
            expect.any(Promise),
            expect.any(Function),
            'sound'
        );
        new EventStopSound(mockState).func({ name: 'attack.mp3' });
        new EventStopSound(mockState).func({});
        new EventSetVolume(mockState).func({
            target: AudioVolumeTarget.Bgm,
            volume: 0.5,
            time: 800
        });

        expect(bgmPlayer.loadBgm).toHaveBeenCalledWith('boss.mp3');
        expect(bgmPlayer.setSpeed).toHaveBeenCalledWith(1.5, false);
        expect(soundPlayer.play).toHaveBeenCalledWith(
            'attack.mp3',
            undefined,
            undefined,
            1.25
        );
        expect(soundPlayer.stopByName).toHaveBeenCalledWith('attack.mp3');
        expect(soundPlayer.stopAllSounds).toHaveBeenCalledTimes(1);
        expect(bgmPlayer.setVolume).toHaveBeenCalledWith(0.5, 800);
    });

    // 验证 setText 更新样式配置、moveTextBox 与 clearTextBox 调用主文本框管理器
    it('updates shared textStyle and controls mainTextboxManager', () => {
        const defaultStyle: IEventTextStyle = {};
        const deleteAllTextbox = vi.fn();
        const deleteTextbox = vi.fn();
        const moveTextbox = vi.fn().mockResolvedValue(undefined);
        const stopTextboxMove = vi.fn();
        const mockState = {
            replaySystem: { sandbox: null },
            mainTextboxManager: {
                getDefaultStyle: () => defaultStyle,
                setDefaultStyle: (style: IEventTextStyle, reset?: boolean) => {
                    if (reset) {
                        for (const key of Object.keys(defaultStyle)) {
                            delete (defaultStyle as Record<string, unknown>)[
                                key
                            ];
                        }
                    }
                    Object.assign(defaultStyle, style);
                },
                moveTextbox,
                stopTextboxMove,
                deleteAllTextbox,
                deleteTextbox
            }
        } as unknown as IClientCore;

        new EventSetText(mockState).func({
            loc: [10, 20, 300, 120],
            interval: 25,
            padding: 16,
            titleFill: '#ffcc00'
        });
        expect(defaultStyle.loc).toEqual([10, 20, 300, 120]);
        expect(defaultStyle.interval).toBe(25);
        expect(defaultStyle.padding).toBe(16);
        expect(defaultStyle.titleFill).toBe('#ffcc00');

        new EventSetText(mockState).func({ reset: true });
        expect(defaultStyle.loc).toBeUndefined();
        expect(defaultStyle.interval).toBeUndefined();

        new EventMoveTextBox(mockState).func({
            code: 2,
            loc: [100, 120, 300, 150],
            anc: [0.5, 0.5]
        });
        expect(moveTextbox).toHaveBeenCalledWith(
            2,
            [100, 120, 300, 150],
            [0.5, 0.5],
            0,
            expect.any(Function)
        );

        new EventClearTextBox(mockState).func({ code: 2 });
        expect(deleteTextbox).toHaveBeenCalledWith(2);

        new EventClearTextBox(mockState).func({});
        expect(deleteAllTextbox).toHaveBeenCalledTimes(1);
    });

    // 验证 EventWait 在录像回放期间走被动消费，并将结果写入 flags
    it('consumes passive ReplayCode.Wait step during replay', async () => {
        const state = new CoreState({
            loadStarter: new WebLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [new MainDataPlugin(FaceGroup.Dir4)],
            events: createEventRegistrations()
        });
        state.awake();

        const replay = state.replaySystem;
        let waitResult: unknown = null;
        const waitEvent = new EventWait(state as unknown as IClientCore);

        const testTriggerCode = 250;
        replay.registerCommand(testTriggerCode, {
            type: ReplayCommandType.Active,
            execute: async () => {
                waitResult = await waitEvent.func({});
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
        route.add(testTriggerCode, []);
        route.add(ReplayCode.Wait, [WaitInputType.Click, 0, 3, 4, 96, 128]);

        const sandbox = replay.createReplaySandbox({
            route,
            reseter: { reset: () => {} }
        });
        await sandbox.step();

        expect(waitResult).toEqual({
            type: WaitInputType.Click,
            keyCode: 0,
            x: 3,
            y: 4,
            px: 96,
            py: 128
        });
        expect(state.flags.getFieldValue('type')).toBe(WaitInputType.Click);
        expect(state.flags.getFieldValue('x')).toBe(3);
        expect(state.flags.getFieldValue('y')).toBe(4);
    });

    // 验证 EventExit 通过 abortAll 立即中止当前事件脚本后续语句
    it('aborts subsequent event statements on EventExit', async () => {
        const state = new CoreState({
            loadStarter: new WebLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [new MainDataPlugin(FaceGroup.Dir4)],
            events: createEventRegistrations()
        });
        state.awake();

        state.eventSystem.registerBuiltIn(
            new EventExit(state as unknown as IClientCore)
        );

        const env: IBlockEventEnv = {
            state,
            type: BlockEventType.CommonEvent,
            trigger: EventTrigger.None,
            system: state.eventSystem,
            heroLocator: state.hero.location,
            heroFloor: undefined,
            triggerLocator: null,
            tile: null,
            layer: null,
            map: null
        };

        const script: Statement[] = [
            {
                type: StatementType.Call,
                functionName: 'exit',
                builtIn: true,
                async: true,
                parameters: {}
            },
            {
                type: StatementType.Call,
                functionName: 'setGlobalFlag',
                builtIn: true,
                async: true,
                parameters: { key: 'afterExit', value: true }
            }
        ];

        await state.eventSystem.executor.interpreter.exec(script, {}, env);
        expect(state.flags.getFieldValue('afterExit')).toBeUndefined();
    });

    // 验证渲染端 follow/unfollow/showHero/hideHero/setHeroOpacity/setHeroIcon 与 MapHeroRenderer 存读档持久化
    it('handles client hero rendering & follower events with MapHeroRenderer save/load', async () => {
        const tileStore = new TileStore();
        tileStore.addTile({
            num: 101,
            id: 'npc1',
            events: {},
            type: TileType.Npc,
            pass: { onlyEvents: false, outPass: 0, inPass: 0 },
            eventPass: false,
            translucence: false,
            faceIds: []
        });
        tileStore.addTile({
            num: 102,
            id: 'npc2',
            events: {},
            type: TileType.Npc,
            pass: { onlyEvents: false, outPass: 0, inPass: 0 },
            eventPass: false,
            translucence: false,
            faceIds: []
        });

        const mockExcitation = {
            add: vi.fn().mockReturnValue({ revoke: vi.fn() }),
            remove: vi.fn(),
            payload: vi.fn().mockReturnValue(0)
        } as unknown as IExcitation<number>;
        const mockMapRenderer = {
            manager: {
                getImageByAlias: vi.fn().mockReturnValue(null)
            }
        } as unknown as IMapRenderer;
        const heroRenderer = new MapHeroRenderer(
            mockMapRenderer,
            mockExcitation,
            new FaceManager(),
            new RoleFaceBinder()
        );

        const mockState = {
            replaySystem: { sandbox: null },
            tileStore,
            heroRenderer
        } as unknown as IClientCore;

        new EventFollow(mockState).func({ tile: 'npc1' });
        new EventFollow(mockState).func({ tile: 'npc2' });
        new EventHideHero(mockState).func();
        new EventSetHeroOpacity(mockState).func({ opacity: 0.55 });
        new EventSetHeroIcon(mockState).func({ icon: 'hero_alt.png' });

        expect(heroRenderer.getFollowerCount()).toBe(2);
        expect(heroRenderer.getVisible()).toBe(false);
        expect(heroRenderer.getAlpha()).toBeCloseTo(0.55);
        expect(heroRenderer.getIcon()).toBe('hero_alt.png');

        const saved = heroRenderer.saveState();
        heroRenderer.removeAllFollowers();
        heroRenderer.setVisible(true);
        heroRenderer.setAlpha(1);
        heroRenderer.setIcon('');

        heroRenderer.loadState(saved);
        expect(heroRenderer.getFollowerCount()).toBe(2);
        expect(heroRenderer.getFollowerList()[0].tile).toBe(101);
        expect(heroRenderer.getVisible()).toBe(false);
        expect(heroRenderer.getAlpha()).toBeCloseTo(0.55);
        expect(heroRenderer.getIcon()).toBe('hero_alt.png');

        await new EventUnfollow(mockState).func({ tile: 'npc1' });
        new EventShowHero(mockState).func();
        expect(heroRenderer.getFollowerCount()).toBe(1);
        expect(heroRenderer.getFollowerList()[0].tile).toBe(102);
        expect(heroRenderer.getVisible()).toBe(true);

        heroRenderer.destroy();
    });
});
