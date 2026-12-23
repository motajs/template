import { describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import { IClientCore } from '@user/client-modules';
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
        Font: MockFont
    };
});
vi.mock('../../misc', async () => {
    const func = await import('../../misc/func');
    return {
        ...func,
        SETTING_DISPLAY_CRITICAL: 'display.critical',
        SETTING_DISPLAY_ENEMY_DAMAGE: 'display.enemyDamage',
        SETTING_DISPLAY_EXTRA_DAMAGE: 'display.extraDamage',
        SETTING_DISPLAY_ITEM_DETAIL: 'display.itemDetail',
        SETTING_FLOOR_CHANGE_TIME: 'display.floorChangeTime'
    };
});

import {
    DEFAULT_MAP_DAMAGE_COLOR_CONFIG,
    ExtraDamageDisplayMode,
    renderFloorDamageToTextManager
} from '../damage';
import { EventSetHeroOpacity } from '../../event/hero';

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

    // 验证 EventSetHeroOpacity 支持平滑过渡时长并在完成时精准落到目标不透明度
    it('tweens heroRenderer alpha smoothly when EventSetHeroOpacity receives time > 0', async () => {
        const excitation = createFakeExcitation();
        let currentAlpha = 1;
        const setAlpha = vi.fn((a: number) => {
            currentAlpha = a;
        });

        const state = createMinimalCoreState();
        const client = Object.assign(state, {
            gameExcitation: excitation,
            heroRenderer: {
                getAlpha: () => currentAlpha,
                setAlpha
            }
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
        expect(currentAlpha).toBeCloseTo(0.6, 5);

        excitation.tick(1200);
        await promise;
        expect(currentAlpha).toBeCloseTo(0.2, 5);

        // time <= 0 时立即同步生效
        ev.func({ opacity: 0.9 }, env);
        expect(currentAlpha).toBeCloseTo(0.9, 5);
    });
});
