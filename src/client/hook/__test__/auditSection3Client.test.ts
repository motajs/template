import { describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import { IClientCore } from '@user/client-modules';
import { MapHeroRenderer } from '../../../../packages-user/client-base/src/map/extension/hero';
import { FaceManager, RoleFaceBinder } from '@user/data-common';
import { Enemy } from '@user/data-base';
import { CoreState } from '@user/data-state';
import {
    Dir4FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    IEnemyAttr,
    IHeroAttr,
    IMapRawData,
    TileType
} from '@user/data-common';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import { initializeEnemy } from '@/data/enemy';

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
        Font: MockFont,
        TextureRowSplitter: class {}
    };
});
vi.mock('../../misc', async () => {
    const func = await import('../../misc/func');
    return {
        ...func,
        SETTING_CRITICAL_PRECISION: 'system.criticalPrecision',
        SETTING_DISPLAY_CRITICAL: 'display.critical',
        SETTING_DISPLAY_ENEMY_DAMAGE: 'display.enemyDamage',
        SETTING_DISPLAY_EXTRA_DAMAGE: 'display.extraDamage',
        SETTING_DISPLAY_ITEM_DETAIL: 'display.itemDetail',
        SETTING_FLOOR_CHANGE_TIME: 'display.floorChangeTime',
        getCriticalPrecision: () => 12
    };
});

import {
    DEFAULT_MAP_DAMAGE_COLOR_CONFIG,
    ExtraDamageDisplayMode,
    renderFloorDamageToTextManager
} from '../damage';
import { EventSetHeroOpacity } from '../../event/hero';
import { ScreenEffectController } from '../../effect/screen';
import { ClientFgBlurHooks, ClientFloorChangeHooks } from '../floor';
import { FG_BLUR_ALPHA, FG_EVENT_BLUR_ALPHA } from '../../config';
import { MAIN_CLIENT_PLUGIN_ID } from '../../constant';

function createFakeExcitation() {
    const listeners = new Set<{ excited: (ts: number) => void }>();
    return {
        add(item: { excited: (ts: number) => void }) {
            listeners.add(item);
        },
        remove(item: { excited: (ts: number) => void }) {
            listeners.delete(item);
        },
        tick(timestamp: number) {
            for (const item of [...listeners]) {
                item.excited(timestamp);
            }
        }
    };
}

function createHeroAttr(): IHeroAttr {
    return {
        name: '勇士',
        hp: 1000,
        hpmax: 1000,
        mana: 0,
        manamax: 0,
        atk: 100,
        def: 100,
        mdef: 0,
        money: 0,
        exp: 0,
        level: 1
    };
}

function createMinimalCoreState(): CoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [],
        events: []
    });
    const dir4 = new Dir4FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.hero.createAttribute(createHeroAttr());
    state.hero.createLocation(
        { x: 0, y: 0, direction: FaceDirection.Down },
        dir4
    );
    return state;
}

describe('Section 3 Audit — Client Features', () => {
    // 验证三态额外地图伤害模式（隐藏 / 仅数值 / 类型简标+数值）
    it('supports 3-state extra damage display modes', () => {
        const state = createMinimalCoreState();
        initializeEnemy(state);

        state.tileStore.addTile({
            num: 120,
            id: 'zoner',
            type: TileType.Enemy,
            events: {},
            pass: { onlyEvents: false, inPass: 0, outPass: 0 },
            eventPass: false,
            translucence: false,
            faceIds: []
        });
        const enemy = new Enemy<IEnemyAttr>('zoner', 120, {
            name: '领域怪',
            hp: 100,
            atk: 10,
            def: 0,
            money: 1,
            exp: 1,
            point: 0,
            guard: new Set()
        });
        const sp = state.enemyManager.getSpecial(13)!();
        sp.setValue({ zone: 50, square: false, range: 1 });
        enemy.addSpecial(sp);
        state.enemyManager.addPrefab(enemy);

        const raw: IMapRawData = {
            floorId: 'MT0',
            title: 'MT0',
            width: 5,
            ratio: 1,
            defaultGround: 'ground',
            map: { 0: new Array(25).fill(0) },
            layerAlias: { 0: 'event' },
            images: [],
            events: {},
            canFlyTo: true,
            canFlyFrom: true,
            canUseQuickShop: true,
            cannotViewMap: false,
            cannotMoveDirectly: false,
            underGround: false
        };
        const map = state.maps.fromRaw(raw)!;
        map.eventLayer!.setBlock(120, 2, 2);
        state.hero.location.setFloor(map, true);

        const collectTexts = (mode: ExtraDamageDisplayMode) => {
            const texts: string[] = [];
            const textManager = {
                clear: vi.fn(),
                requireBlockArea: () => ({
                    addTextRenderable: (entry: { text: string }) => {
                        texts.push(entry.text);
                    }
                })
            };
            const renderer = {
                mapWidth: 5,
                mapHeight: 5,
                cellWidth: 32,
                cellHeight: 32
            };
            renderFloorDamageToTextManager({
                state: state as never,
                map,
                context: state.enemyContext,
                renderer: renderer as never,
                textManager: textManager as never,
                colors: DEFAULT_MAP_DAMAGE_COLOR_CONFIG,
                showEnemyDamage: false,
                showCritical: false,
                showExtraDamage: mode,
                showItemDetail: false
            });
            return texts;
        };

        expect(collectTexts(ExtraDamageDisplayMode.Off)).toEqual([]);
        expect(collectTexts(ExtraDamageDisplayMode.NumberOnly)).toContain('50');
        expect(collectTexts(ExtraDamageDisplayMode.WithTypeLabel)).toContain(
            '域50'
        );
    });

    // 验证 EventSetHeroOpacity 委托 MapHeroRenderer.transitionAlpha 平滑过渡并在完成时精准落到目标不透明度
    it('tweens heroRenderer alpha smoothly when EventSetHeroOpacity receives time > 0', async () => {
        const excitation = createFakeExcitation();
        const heroRenderer = new MapHeroRenderer(
            {
                manager: {
                    getImageByAlias: () => null,
                    getTile: () => null
                }
            } as never,
            excitation as never,
            new FaceManager(),
            new RoleFaceBinder()
        );

        const state = createMinimalCoreState();
        const client = Object.assign(state, {
            gameExcitation: excitation,
            heroRenderer
        }) as unknown as IClientCore;

        const env: IBlockEventEnv = {
            state,
            type: BlockEventType.CommonEvent,
            trigger: EventTrigger.None,
            system: state.eventSystem,
            heroLocator: state.hero.location,
            heroFloor: state.hero.location.floorId,
            triggerLocator: { x: 0, y: 0 },
            tile: null,
            layer: null,
            map: null
        };

        const ev = new EventSetHeroOpacity(client);
        const promise = ev.func({ opacity: 0.2, time: 200 }, env);

        excitation.tick(1000);
        excitation.tick(1100);
        expect(heroRenderer.getAlpha()).toBeCloseTo(0.6, 5);

        excitation.tick(1200);
        await promise;
        expect(heroRenderer.getAlpha()).toBeCloseTo(0.2, 5);

        // time <= 0 时立即同步生效
        ev.func({ opacity: 0.9 }, env);
        expect(heroRenderer.getAlpha()).toBeCloseTo(0.9, 5);
        heroRenderer.destroy();
    });

    // 验证切层过渡在屏幕完全变黑瞬间才切换楼层与勇士坐标，且淡出结束前始终处于锁定态
    it('switches floor and hero position only at full black and unlocks after fade-out completes', async () => {
        const excitation = createFakeExcitation();
        const screenEffect = new ScreenEffectController(excitation as never);
        const state = createMinimalCoreState();
        const makeMap = (floorId: string, title: string) =>
            state.maps.fromRaw({
                floorId,
                title,
                width: 5,
                ratio: 1,
                defaultGround: 'ground',
                map: { 0: new Array(25).fill(0) },
                layerAlias: { 0: 'event' },
                images: [],
                events: {},
                canFlyTo: true,
                canFlyFrom: true,
                canUseQuickShop: true,
                cannotViewMap: false,
                cannotMoveDirectly: false,
                underGround: false
            })!;
        const f0 = makeMap('F0', '0 层');
        const f1 = makeMap('F1', '1 层');
        state.hero.location.setPos(1, 1);
        state.hero.location.setFloor(f0, true);

        const client = Object.assign(state, {
            mainMapRenderer: { setGameMap: vi.fn() },
            doorRenderer: { bindLayer: vi.fn() },
            dynamicTileRenderer: { bindLayer: vi.fn() },
            animationManager: { clearOnFloorChange: vi.fn() },
            weather: { onFloorChange: vi.fn(), setWeather: vi.fn() },
            heroRenderer: { stopAnimate: vi.fn() },
            soundPlayer: { play: vi.fn() },
            bgmPlayer: { play: vi.fn() },
            mainSettings: {
                getSetting: () => ({ getValue: () => 500 })
            },
            getClientPlugin: (id: string) =>
                id === MAIN_CLIENT_PLUGIN_ID
                    ? {
                          plugin: {
                              screenEffect,
                              viewportController: { resumeFollow: vi.fn() }
                          }
                      }
                    : null
        }) as unknown as IClientCore;

        const floorHooks = new ClientFloorChangeHooks(client);
        floorHooks.init();
        state.hero.addHook(floorHooks);
        state.hero.location.addHook(floorHooks);

        let done = false;
        const changePromise = state.hero
            .changeFloor({
                target: f1,
                x: 4,
                y: 3,
                face: FaceDirection.Up
            })
            .then(() => {
                done = true;
            });

        // 淡入中途（60ms / 120ms）：尚未全黑，楼层与勇士坐标不应变化且处于过渡锁定态
        excitation.tick(1000);
        excitation.tick(1060);
        expect(screenEffect.isFloorTransitioning()).toBe(true);
        expect(screenEffect.floorTransitionAlpha.value).toBeCloseTo(0.5, 2);
        expect(state.hero.location.floorId).toBe('F0');
        expect(state.hero.location.x).toBe(1);
        expect(done).toBe(false);

        // 到达全黑瞬间（120ms）：切换楼层与坐标，同时进入停留与淡出阶段，仍保持锁定
        excitation.tick(1120);
        for (let i = 0; i < 6; i++) {
            await Promise.resolve();
        }
        expect(screenEffect.floorTransitionAlpha.value).toBe(1);
        expect(state.hero.location.floorId).toBe('F1');
        expect(state.hero.location.x).toBe(4);
        expect(state.hero.location.y).toBe(3);
        expect(screenEffect.isFloorTransitioning()).toBe(true);
        expect(done).toBe(false);

        // 淡出中途（200ms / 380ms）：尚未结束，仍处于锁定态
        excitation.tick(1200);
        excitation.tick(1400);
        expect(screenEffect.isFloorTransitioning()).toBe(true);
        expect(done).toBe(false);

        // 淡出完成（380ms）：透明归零、解锁操作、changeFloor Promise 兑现
        excitation.tick(1580);
        await changePromise;
        expect(screenEffect.floorTransitionAlpha.value).toBe(0);
        expect(screenEffect.isFloorTransitioning()).toBe(false);
        expect(done).toBe(true);
    });

    // 验证前景层虚化（blurFg）同时支持事件层有效图块虚化(0.6)与勇士下方虚化(0.35)，移除/离开/关开关后自动还原并保留半透明图块 0.999 通道
    it('dims fg tiles for event-layer blocks (0.6) and hero overlap (0.35), restoring cleanly on removal/leave/flag toggle', () => {
        const state = createMinimalCoreState();
        state.tileStore.addTile({
            num: 37,
            id: 'whiteWall',
            type: TileType.Terrain,
            pass: { onlyEvents: true, inPass: 15, outPass: 15 },
            eventPass: true,
            events: {},
            translucence: false,
            faceIds: []
        });
        state.tileStore.addTile({
            num: 11,
            id: 'light',
            type: TileType.Terrain,
            pass: { onlyEvents: true, inPass: 15, outPass: 15 },
            eventPass: true,
            events: {},
            translucence: true,
            faceIds: []
        });
        state.tileStore.addTile({
            num: 71,
            id: 'redGem',
            type: TileType.Item,
            pass: { onlyEvents: true, inPass: 15, outPass: 15 },
            eventPass: true,
            events: {},
            translucence: false,
            faceIds: []
        });
        state.tileStore.addTile({
            num: 80,
            id: 'decoAutotile',
            type: TileType.Autotile,
            pass: { onlyEvents: true, inPass: 15, outPass: 15 },
            eventPass: true,
            events: {},
            translucence: false,
            faceIds: []
        });
        const map = state.maps.fromRaw({
            floorId: 'F_FG',
            title: '前景测试',
            width: 5,
            ratio: 1,
            defaultGround: 'ground',
            map: {
                0: [
                    0, 0, 0, 0, 0, 0, 0, 0, 71, 80, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                    0, 0, 0, 0, 0, 0
                ],
                1: [
                    0, 0, 0, 0, 0, 0, 0, 37, 37, 37, 0, 0, 11, 0, 0, 0, 0, 0, 0,
                    0, 0, 0, 0, 0, 0
                ]
            },
            layerAlias: { 0: 'event', 1: 'fg' },
            images: [],
            events: {},
            canFlyTo: true,
            canFlyFrom: true,
            canUseQuickShop: true,
            cannotViewMap: false,
            cannotMoveDirectly: false,
            underGround: false
        })!;

        const alphaMap = new Map<string, number>();
        const setStaticAlpha = vi.fn(
            (_layer: unknown, x: number, y: number, alpha: number) => {
                alphaMap.set(`${x},${y}`, alpha);
            }
        );
        const setStaticAlphaResolver = vi.fn();
        const client = Object.assign(state, {
            mainMapRenderer: {
                vertex: { setStaticAlpha, setStaticAlphaResolver }
            }
        }) as unknown as IClientCore;

        state.hero.location.setPos(0, 0);
        state.hero.location.setFloor(map, true);
        const hooks = new ClientFgBlurHooks(client);
        hooks.init();

        // 事件层 (3,1) 有红宝石 -> 前景自动虚化为 0.6；(4,1) 为无事件自动元件 -> 不虚化
        expect(setStaticAlphaResolver).toHaveBeenCalledTimes(1);
        expect(alphaMap.get('3,1')).toBeCloseTo(FG_EVENT_BLUR_ALPHA, 5);
        expect(alphaMap.has('4,1')).toBe(false);

        // 勇士走到 (3,2) 使上方 (3,1) 同时满足事件层与勇士下方虚化，取更低不透明度 0.35
        state.hero.location.setPos(3, 2);
        expect(alphaMap.get('3,1')).toBeCloseTo(FG_BLUR_ALPHA, 5);

        // 勇士离开到 (0,0)，红宝石仍在 (3,1)，前景回退到事件层虚化 0.6
        state.hero.location.setPos(0, 0);
        expect(alphaMap.get('3,1')).toBeCloseTo(FG_EVENT_BLUR_ALPHA, 5);

        // 拾取/移除 (3,1) 红宝石后，前景立刻恢复不透明 1
        map.eventLayer!.removeBlock(3, 1);
        expect(alphaMap.get('3,1')).toBe(1);

        // 移动到 (2,2) 后，(2,2) 的半透明 light 与 (2,1) 的不透明 whiteWall 均虚化为 FG_BLUR_ALPHA
        state.hero.location.setPos(2, 2);
        expect(alphaMap.get('2,2')).toBeCloseTo(FG_BLUR_ALPHA, 5);
        expect(alphaMap.get('2,1')).toBeCloseTo(FG_BLUR_ALPHA, 5);

        // 关闭 blurFg 标志位时立即还原：(2,1) 恢复 1，(2,2) 半透明图块恢复 0.999
        state.flags.setFieldValue('blurFg', false);
        expect(alphaMap.get('2,1')).toBe(1);
        expect(alphaMap.get('2,2')).toBeCloseTo(0.999, 5);

        // 重新开启 blurFg 立即重新虚化，离开到 (0,0) 后再次还原
        state.flags.setFieldValue('blurFg', true);
        expect(alphaMap.get('2,2')).toBeCloseTo(FG_BLUR_ALPHA, 5);
        state.hero.location.setPos(0, 0);
        expect(alphaMap.get('2,1')).toBe(1);
        expect(alphaMap.get('2,2')).toBeCloseTo(0.999, 5);

        hooks.destroy();
        expect(setStaticAlphaResolver).toHaveBeenLastCalledWith(null);
    });
});
