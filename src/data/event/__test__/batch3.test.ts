// 测试第三批数据端内建事件及持久化：图块透明度、图层/贴图可见性、楼层属性、状态栏与禁存档
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Statement, StatementType } from '@motajs/anon-tokyo';
import {
    EventTrigger,
    FaceDirection,
    FaceGroup,
    IMapRawData,
    SaveCompression,
    TileType
} from '@user/data-common';
import { CoreState } from '@user/data-state';
import { WebLoadStarter } from '@motajs/loader';
import { BlockEventType, IBlockEventEnv } from '@user/data-system';
import {
    createEventRegistrations,
    registerCoreDataEvents
} from '../registrations';
import { MainDataPlugin } from '../../initialize';
import {
    attachMapData,
    getMapAttachedData,
    setMapAttachedField
} from '../../map';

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
        title: `Title-${floorId}`,
        width: 4,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        ratio: 1,
        bgm: 'bgm1.mp3',
        images: [
            { name: 'banner.png', x: 1, y: 2, canvas: 'bg' },
            { name: 'sign.png', x: 3, y: 1, canvas: 'fg', disabled: true }
        ],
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
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [new MainDataPlugin(FaceGroup.Dir4)],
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
        num: 2,
        id: 'lava',
        events: {},
        type: TileType.Terrain,
        pass: { onlyEvents: false, outPass: 0, inPass: 0 },
        eventPass: false,
        translucence: false,
        faceIds: []
    });

    const rawF1 = createRawMap('F1');
    const f1 = state.maps.fromRaw(rawF1)!;
    attachMapData(f1, rawF1);
    f1.setActiveStatus(true);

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
        { x: 1, y: 1, direction: FaceDirection.Down },
        dir4
    );
    state.hero.location.setFloor(f1);

    return { state, f1 };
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

describe('batch 3 data-side event built-ins', () => {
    // 验证 setBlockOpacity、hide、show 与图层 blockAlphas 的钩子及存读档持久化
    it('handles block opacity, show/hide, and persists blockAlphas', async () => {
        const { state, f1 } = createTestCore();
        const eventLayer = f1.eventLayer!;
        eventLayer.setBlock(1, 1, 1);
        eventLayer.setBlock(1, 2, 1);

        const alphaEvents: [number, number, number][] = [];
        const hook = eventLayer.addHook({
            onUpdateBlockAlpha: (x, y, alpha) => {
                alphaEvents.push([x, y, alpha]);
            }
        });

        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);
        const script: Statement[] = [
            {
                type: StatementType.Call,
                functionName: 'setBlockOpacity',
                builtIn: true,
                async: true,
                parameters: { x: 1, y: 1, opacity: 0.4 }
            },
            {
                type: StatementType.Call,
                functionName: 'hide',
                builtIn: true,
                async: true,
                parameters: { x: 2, y: 1 }
            }
        ];

        await interpreter.exec(script, {}, env);

        expect(eventLayer.getBlockAlpha(1, 1)).toBeCloseTo(0.4);
        expect(eventLayer.getBlockAlpha(2, 1)).toBe(0);
        expect(eventLayer.getBlock(2, 1)).toBe(1);
        expect(alphaEvents).toHaveLength(2);

        const saved = eventLayer.saveState(SaveCompression.NoCompression);
        eventLayer.setBlockAlpha(1, 1, 1);
        eventLayer.setBlockAlpha(2, 1, 1);
        eventLayer.loadState(saved, SaveCompression.NoCompression);

        expect(eventLayer.getBlockAlpha(1, 1)).toBeCloseTo(0.4);
        expect(eventLayer.getBlockAlpha(2, 1)).toBe(0);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'show',
                    builtIn: true,
                    async: true,
                    parameters: { x: 2, y: 1 }
                },
                {
                    type: StatementType.Call,
                    functionName: 'hide',
                    builtIn: true,
                    async: true,
                    parameters: { x: 1, y: 1, remove: true }
                }
            ],
            {},
            env
        );

        expect(eventLayer.getBlockAlpha(2, 1)).toBe(1);
        expect(eventLayer.getBlock(1, 1)).toBe(0);
        hook.unload();
    });

    // 验证 showBgFgMap/hideBgFgMap 图层可见性、showFloorImg/hideFloorImg 楼层贴图及持久化
    it('handles layer visibility and floor image visibility with save/load', async () => {
        const { state, f1 } = createTestCore();
        const fgLayer = [...f1.layerList].find(l => l.alias === 'fg')!;

        const visibleHistory: boolean[] = [];
        const layerHook = fgLayer.addHook({
            onUpdateVisible: v => {
                visibleHistory.push(v);
            }
        });

        let imageUpdateCount = 0;
        const mapHook = f1.addHook({
            onUpdateImages: () => {
                imageUpdateCount++;
            }
        });

        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);
        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'hideBgFgMap',
                    builtIn: true,
                    async: true,
                    parameters: { layer: 'fg' }
                },
                {
                    type: StatementType.Call,
                    functionName: 'hideFloorImg',
                    builtIn: true,
                    async: true,
                    parameters: { x: 1, y: 2 }
                },
                {
                    type: StatementType.Call,
                    functionName: 'showFloorImg',
                    builtIn: true,
                    async: true,
                    parameters: { name: 'sign.png' }
                }
            ],
            {},
            env
        );

        expect(fgLayer.visible).toBe(false);
        expect(visibleHistory).toEqual([false]);
        expect(imageUpdateCount).toBe(2);
        expect(f1.images[0].disabled).toBe(true);
        expect(f1.images[1].disabled).toBe(false);

        const saved = f1.saveState(SaveCompression.NoCompression);
        fgLayer.setVisible(true);
        f1.setImages([
            { name: 'banner.png', x: 1, y: 2, canvas: 'bg', disabled: false },
            { name: 'sign.png', x: 3, y: 1, canvas: 'fg', disabled: true }
        ]);
        f1.loadState(saved, SaveCompression.NoCompression);

        expect(fgLayer.visible).toBe(false);
        expect(f1.images[0].disabled).toBe(true);
        expect(f1.images[1].disabled).toBe(false);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'showBgFgMap',
                    builtIn: true,
                    async: true,
                    parameters: { layer: 'fg' }
                }
            ],
            {},
            env
        );
        expect(fgLayer.visible).toBe(true);

        layerHook.unload();
        mapHook.unload();
    });

    // 验证 setFloor 能修改地图内建属性与可存档附加属性，且能通过 GameMap.saveState/loadState 持久化
    it('handles setFloor for map properties and saveable attached data', async () => {
        const { state, f1 } = createTestCore();
        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'setFloor',
                    builtIn: true,
                    async: true,
                    parameters: { name: 'title', value: 'Secret Room' }
                },
                {
                    type: StatementType.Call,
                    functionName: 'setFloor',
                    builtIn: true,
                    async: true,
                    parameters: { name: 'ratio', value: 3 }
                },
                {
                    type: StatementType.Call,
                    functionName: 'setFloor',
                    builtIn: true,
                    async: true,
                    parameters: { name: 'background', value: 'lava' }
                },
                {
                    type: StatementType.Call,
                    functionName: 'setFloor',
                    builtIn: true,
                    async: true,
                    parameters: { name: 'bgm', value: 'boss.mp3' }
                },
                {
                    type: StatementType.Call,
                    functionName: 'setFloor',
                    builtIn: true,
                    async: true,
                    parameters: { name: 'canFlyTo', value: false }
                }
            ],
            {},
            env
        );

        expect(f1.title).toBe('Secret Room');
        expect(f1.ratio).toBe(3);
        expect(f1.getBackground()).toBe(2);
        expect(getMapAttachedData(f1)?.bgm).toBe('boss.mp3');
        expect(getMapAttachedData(f1)?.canFlyTo).toBe(false);

        const saved = f1.saveState(SaveCompression.NoCompression);
        f1.setTitle('Reset');
        f1.setRatio(1);
        f1.setBackground(0);
        setMapAttachedField(f1, 'bgm', 'bgm1.mp3');
        setMapAttachedField(f1, 'canFlyTo', true);

        f1.loadState(saved, SaveCompression.NoCompression);
        expect(f1.title).toBe('Secret Room');
        expect(f1.ratio).toBe(3);
        expect(f1.getBackground()).toBe(2);
        expect(getMapAttachedData(f1)?.bgm).toBe('boss.mp3');
        expect(getMapAttachedData(f1)?.canFlyTo).toBe(false);
    });

    // 验证 showStatusBar、hideStatusBar 与 forbidSave 正确写入全局标志位
    it('handles showStatusBar, hideStatusBar, and forbidSave flags', async () => {
        const { state } = createTestCore();
        const interpreter = state.eventSystem.executor.interpreter;
        const env = createEnv(state);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'hideStatusBar',
                    builtIn: true,
                    async: true,
                    parameters: {}
                },
                {
                    type: StatementType.Call,
                    functionName: 'forbidSave',
                    builtIn: true,
                    async: true,
                    parameters: { forbid: true }
                }
            ],
            {},
            env
        );

        expect(state.flags.getFieldValue('hideStatusBar')).toBe(true);
        expect(state.flags.getFieldValue('forbidSave')).toBe(true);

        await interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'showStatusBar',
                    builtIn: true,
                    async: true,
                    parameters: {}
                },
                {
                    type: StatementType.Call,
                    functionName: 'forbidSave',
                    builtIn: true,
                    async: true,
                    parameters: { forbid: false }
                }
            ],
            {},
            env
        );

        expect(state.flags.getFieldValue('hideStatusBar')).toBe(false);
        expect(state.flags.getFieldValue('forbidSave')).toBe(false);
    });
});
