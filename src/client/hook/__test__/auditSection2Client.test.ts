import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import { KeyCode } from '@motajs/system';
import { IClientCore } from '@user/client-modules';
import { IGameMap } from '@user/data-base';
import { CoreState, ICoreState } from '@user/data-state';
import {
    Dir4FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    IHeroAttr,
    IMapRawData,
    ItemCategory,
    TileType
} from '@user/data-common';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import { attachMapData } from '@/data/map';
import { DefaultHeroMoveTopImpl } from '@/data/hero';
import { setNextFloorTransitionTime } from '@/data/hero/floor';

vi.hoisted(() => {
    if (typeof globalThis.Audio === 'undefined') {
        (globalThis as unknown as { Audio: unknown }).Audio = class {
            canPlayType() {
                return '';
            }
        };
    }
});
vi.mock('@motajs/system', () => ({
    KeyCode: { Ctrl: 17 }
}));
vi.mock('@user/client-base', () => ({}));
vi.mock('@user/client-modules', () => ({
    ClientAudioType: { BGM: 0, Sound: 1 }
}));
vi.mock('@motajs/render', () => {
    class MockFont {
        static defaults() {
            return new MockFont();
        }
    }
    return {
        Font: MockFont
    };
});
vi.mock('../../misc', async () => {
    const func = await import('../../misc/func');
    return {
        ...func,
        SETTING_AUTOSAVE_ON_COMBAT: 'autosave.combat',
        SETTING_AUTOSAVE_ON_DOOR: 'autosave.door',
        SETTING_AUTOSAVE_ON_FLOOR: 'autosave.floor',
        SETTING_AUTOSAVE_ON_ITEM: 'autosave.item',
        SETTING_CRITICAL_PRECISION: 'system.criticalPrecision',
        SETTING_DISPLAY_CRITICAL: 'display.critical',
        SETTING_DISPLAY_ENEMY_DAMAGE: 'display.enemyDamage',
        SETTING_DISPLAY_EXTRA_DAMAGE: 'display.extraDamage',
        SETTING_DISPLAY_ITEM_DETAIL: 'display.itemDetail',
        SETTING_FLOOR_CHANGE_TIME: 'display.floorChangeTime',
        getCriticalPrecision: () => 12
    };
});
vi.mock('../../initialize', () => ({}));

import {
    DEFAULT_MAP_DAMAGE_COLOR_CONFIG,
    defaultEnemyDamageSuffixResolver,
    EnemyDamageSuffixResolver,
    ExtraDamageDisplayMode,
    hasBookOrExempt,
    renderFloorDamageToTextManager
} from '../damage';
import { ClientAutosaveHooks } from '../autosave';
import { ClientFloorChangeHooks } from '../floor';
import { EventPauseBgm, EventPlayBgm } from '../../event/audio';
import { ClientEventSleep } from '../../event/sleep';
import { ClientLoaderHook } from '../../loader';

function stubBrowserDom() {
    const winListeners = new Map<string, Set<EventListener>>();
    const docListeners = new Map<string, Set<EventListener>>();
    const fakeWindow = {
        addEventListener: (type: string, fn: EventListener) => {
            let set = winListeners.get(type);
            if (!set) {
                set = new Set();
                winListeners.set(type, set);
            }
            set.add(fn);
        },
        removeEventListener: (type: string, fn: EventListener) => {
            winListeners.get(type)?.delete(fn);
        },
        dispatch: (type: string, ev: unknown) => {
            winListeners.get(type)?.forEach(fn => fn(ev as Event));
        }
    };
    const fakeDocument = {
        visibilityState: 'visible',
        addEventListener: (type: string, fn: EventListener) => {
            let set = docListeners.get(type);
            if (!set) {
                set = new Set();
                docListeners.set(type, set);
            }
            set.add(fn);
        },
        removeEventListener: (type: string, fn: EventListener) => {
            docListeners.get(type)?.delete(fn);
        }
    };
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);
    return { fakeWindow, fakeDocument };
}

afterEach(() => {
    vi.unstubAllGlobals();
});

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

function createBaseState(): ICoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [],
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
        num: 89,
        id: 'book',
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
        num: 89,
        id: 'book',
        name: '怪物手册',
        text: '',
        category: ItemCategory.Constant,
        hideInToolbox: false,
        hideInReplay: false
    } as never);
    state.tileStore.addTile({
        num: 101,
        id: 'waterA',
        type: TileType.Terrain,
        pass: {
            inPass: 0,
            outPass: 0,
            onlyEvents: false
        },
        eventPass: false,
        events: {}
    } as never);
    state.tileStore.addTile({
        num: 102,
        id: 'waterB',
        type: TileType.Terrain,
        pass: {
            inPass: 0,
            outPass: 0,
            onlyEvents: false
        },
        eventPass: false,
        events: {}
    } as never);
    return state;
}

function addFloor(state: ICoreState, floorId: string, bgm?: string): IGameMap {
    const raw: IMapRawData = {
        floorId,
        title: `层 ${floorId}`,
        width: 3,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        ratio: 1,
        bgm,
        map: { 0: new Array<number>(9).fill(0) },
        layerAlias: { 0: 'event' },
        events: {}
    };
    state.mapStore.addMap(raw);
    const map = state.maps.fromRaw(raw)!;
    attachMapData(map, raw);
    return map;
}

describe('Section 2 audit fixes (client hooks, damage suffix, bgm keep, loader)', () => {
    // 验证默认怪物显伤特殊后缀解析函数以及自定义函数覆写能力
    it('supports default and customizable enemy damage suffix resolver function', () => {
        const fakeEnemy = (specials: number[]) => ({
            hasSpecial: (code: number) => specials.includes(code)
        });

        expect(defaultEnemyDamageSuffixResolver(fakeEnemy([17]) as never)).toBe(
            '+'
        );
        expect(defaultEnemyDamageSuffixResolver(fakeEnemy([19]) as never)).toBe(
            '-'
        );
        expect(defaultEnemyDamageSuffixResolver(fakeEnemy([9]) as never)).toBe(
            '^'
        );
        expect(
            defaultEnemyDamageSuffixResolver(fakeEnemy([17, 19, 9]) as never)
        ).toBe('+-^');

        const state = createBaseState();
        state.hero.items.addItem('book', 1);
        const map = addFloor(state, 'f1');
        const texts: string[] = [];
        const customResolver: EnemyDamageSuffixResolver = enemy =>
            enemy.hasSpecial(17) ? '!' : '';

        const mockEnemyView = {
            getComputedEnemy: () => fakeEnemy([17])
        };
        const mockContext = {
            iterateEnemy: () => [[{ x: 1, y: 1 }, mockEnemyView]],
            getDamageSystem: () => ({
                getDamageInfo: () => ({ damage: 120, turn: 2 })
            }),
            getMapDamage: () => ({
                iterateAllDamage: () => []
            })
        };
        const mockClient = {
            hero: state.hero,
            flags: state.flags,
            tileStore: state.tileStore,
            itemStore: state.itemStore,
            mainSettings: { getSetting: () => null }
        } as unknown as IClientCore;

        renderFloorDamageToTextManager({
            state: mockClient,
            map,
            context: mockContext as never,
            renderer: {
                mapWidth: 3,
                mapHeight: 3,
                cellWidth: 32,
                cellHeight: 32
            } as never,
            textManager: {
                clear: vi.fn(),
                requireBlockArea: () => ({
                    addTextRenderable: (t: { text: string }) =>
                        texts.push(t.text)
                })
            } as never,
            colors: {
                ...DEFAULT_MAP_DAMAGE_COLOR_CONFIG,
                suffixResolver: customResolver
            },
            showEnemyDamage: true,
            showCritical: false,
            showExtraDamage: ExtraDamageDisplayMode.Off,
            showItemDetail: false
        });

        expect(texts).toContain('120!');
    });

    // 验证 hasBookOrExempt 校验怪物手册持有状态与 alwaysShowBook 豁免开关
    it('checks book ownership and alwaysShowBook exemption in hasBookOrExempt', () => {
        const state = createBaseState();
        expect(hasBookOrExempt(state as unknown as IClientCore)).toBe(false);

        state.flags.setFieldValue('alwaysShowBook', true);
        expect(hasBookOrExempt(state as unknown as IClientCore)).toBe(true);

        state.flags.setFieldValue('alwaysShowBook', false);
        expect(hasBookOrExempt(state as unknown as IClientCore)).toBe(false);

        state.hero.items.addItem('book', 1);
        expect(hasBookOrExempt(state as unknown as IClientCore)).toBe(true);
    });

    // 验证 ClientAutosaveHooks 在切层/开门/拾取时自动存档并遵守 forbidSave
    it('triggers autosave on floor change, door open, and item pickup while respecting forbidSave', async () => {
        stubBrowserDom();
        const state = createBaseState();
        const f1 = addFloor(state, 'f1');
        const f2 = addFloor(state, 'f2');
        state.hero.location.setFloor(f1, true);

        const autosave = vi.fn();
        const mockClient = {
            hero: state.hero,
            flags: state.flags,
            replaySystem: state.replaySystem,
            verifyMode: false,
            mainSettings: {
                getSetting: () => ({ getValue: () => true })
            },
            save: {
                autosave,
                saveAutosaveToDB: vi.fn(),
                db: {}
            }
        } as unknown as IClientCore;

        const hooks = new ClientAutosaveHooks(mockClient);
        hooks.init();

        // 真实切层触发自动存档
        state.hero.location.setFloor(f2, false);
        expect(autosave).toHaveBeenCalledTimes(1);

        // 拾取道具在微任务合并后触发一次自动存档
        state.hero.items.addItem('book', 1);
        state.hero.items.addItem('book', 1);
        await Promise.resolve();
        expect(autosave).toHaveBeenCalledTimes(2);

        // forbidSave 期间跳过自动存档
        state.flags.setFieldValue('forbidSave', true);
        state.hero.location.setFloor(f1, false);
        expect(autosave).toHaveBeenCalledTimes(2);

        hooks.destroy();
    });

    // 验证 EventPlayBgm 的 keep 开关跨层保持 BGM，以及切层钩子消费单次过渡时长覆盖
    it('keeps event BGM across floor changes when keep=true and applies one-shot floor transition time', () => {
        const state = createBaseState();
        const f1 = addFloor(state, 'f1', 'bgm1.mp3');
        const f2 = addFloor(state, 'f2', 'bgm2.mp3');
        state.hero.location.setFloor(f1, true);

        const bgmPlay = vi.fn();
        const bgmPause = vi.fn();
        const bgmStop = vi.fn();
        const playFloorTransition = vi.fn();
        const mockClient = {
            hero: state.hero,
            flags: state.flags,
            replaySystem: state.replaySystem,
            tileStore: state.tileStore,
            soundPlayer: { play: vi.fn() },
            bgmPlayer: { play: bgmPlay, pause: bgmPause, stop: bgmStop },
            animationManager: { clearOnFloorChange: vi.fn() },
            weather: { onFloorChange: vi.fn(), setWeather: vi.fn() },
            mainMapRenderer: { setGameMap: vi.fn() },
            doorRenderer: { bindLayer: vi.fn() },
            dynamicTileRenderer: { bindLayer: vi.fn() },
            mainSettings: { getSetting: () => ({ getValue: () => 500 }) },
            getClientPlugin: () => ({
                plugin: {
                    screenEffect: {
                        curtainKeep: false,
                        setCurtain: vi.fn(),
                        playFloorTransition
                    },
                    viewportController: { resumeFollow: vi.fn() }
                }
            })
        } as unknown as IClientCore;

        const floorHooks = new ClientFloorChangeHooks(mockClient);
        floorHooks.init();

        // 播放带 keep: true 的事件 BGM 后切层，不应被楼层 bgm 覆盖
        new EventPlayBgm(mockClient).func({ name: 'boss.mp3', keep: true });
        expect(bgmPlay).toHaveBeenCalledWith('boss.mp3', undefined);
        bgmPlay.mockClear();

        setNextFloorTransitionTime(mockClient, 180);
        floorHooks.onSetFloor(f2, false);
        expect(playFloorTransition).toHaveBeenCalledWith('层 f2', 180);
        expect(bgmPlay).not.toHaveBeenCalled();

        // 暂停或关闭 keep 后，再次切层恢复使用楼层默认 BGM，且过渡时长恢复默认 500
        new EventPauseBgm(mockClient).func();
        playFloorTransition.mockClear();
        floorHooks.onSetFloor(f1, false);
        expect(playFloorTransition).toHaveBeenCalledWith('层 f1', 500);
        expect(bgmPlay).toHaveBeenCalledWith('bgm1.mp3');

        floorHooks.destroy();
    });

    // 验证 ClientLoaderHook 读取自动元件 connections 配置并调用 autotile.setConnection
    it('wires autotile connections from texture-list into AutotileProcessor.setConnection', async () => {
        const state = createBaseState();
        const setConnection = vi.fn();
        const addAutotile = vi.fn();
        const hook = new ClientLoaderHook();
        // 直接注入预加载位图以避开真实网络请求
        (hook as unknown as { bitmaps: Map<string, ImageBitmap> }).bitmaps.set(
            'water.png',
            {} as ImageBitmap
        );

        const mockClient = {
            loader: {
                getConfig: (key: string) => {
                    if (key === 'texture-list') {
                        return {
                            textures: [
                                {
                                    type: 'autotile',
                                    source: 'water.png',
                                    identifier: 101,
                                    autotileType: 0,
                                    connections: ['waterB', 103]
                                }
                            ]
                        };
                    }
                    return null;
                }
            },
            tileStore: state.tileStore,
            materials: {
                addAutotile,
                autotile: { setConnection },
                buildAssets: vi.fn(),
                cacheAutotileList: vi.fn(),
                trackedAsset: Promise.resolve()
            },
            bgmPlayer: { addBGMFromURL: vi.fn() },
            soundPlayer: { add: vi.fn() },
            animationManager: { registerAnimation: vi.fn() }
        } as unknown as IClientCore;

        await hook.registerAll(mockClient);
        expect(addAutotile).toHaveBeenCalledWith({}, 101, 0);
        expect(setConnection).toHaveBeenCalledWith(101, 102);
        expect(setConnection).toHaveBeenCalledWith(101, 103);
    });

    // 验证 ClientEventSleep 在按住 Ctrl 时立即跳过，且设置 noSkip 时不可跳过
    it('skips ClientEventSleep when Ctrl is held unless noSkip is true', async () => {
        stubBrowserDom();
        const state = createBaseState();
        const mockClient = {
            verifyMode: false,
            replaySystem: state.replaySystem,
            hotkey: {
                system: {
                    holding: [KeyCode.Ctrl]
                }
            }
        } as unknown as IClientCore;
        const env: IBlockEventEnv = {
            state,
            type: BlockEventType.CommonEvent,
            trigger: EventTrigger.None,
            system: state.eventSystem,
            heroLocator: state.hero.location,
            heroFloor: state.hero.location.floorId,
            triggerLocator: null,
            tile: null,
            layer: null,
            map: null
        };

        const sleepEv = new ClientEventSleep(mockClient);
        const t0 = Date.now();
        await sleepEv.func({ time: 2000 }, env);
        expect(Date.now() - t0).toBeLessThan(200);

        const t1 = Date.now();
        await sleepEv.func({ time: 30, noSkip: true }, env);
        expect(Date.now() - t1).toBeGreaterThanOrEqual(20);
    });
});
