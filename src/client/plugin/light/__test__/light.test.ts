import { describe, expect, it, vi } from 'vitest';
import { IMapLayer, IMapLayerHooks } from '@user/data-base';
import { ITileRawData, ITileStore, TileType } from '@user/data-common';
import { IClientCore } from '@user/client-modules';
import { lerpRgba, parseLightColor, TRANSPARENT_RGBA } from '../color';
import {
    buildOccluderGrid,
    ClientLightController,
    isOccluderTile
} from '../controller';
import {
    EventAddLight,
    EventClearLights,
    EventModifyLight,
    EventRemoveLight,
    EventSetLightAmbient
} from '../events';
import { MapLightPostEffect } from '../postEffect';
import { IResolvedPointLight, LightRgba } from '../types';

function createTileRaw(
    num: number,
    id: string,
    type: TileType,
    eventPass: boolean,
    hasDoor: boolean = false
): ITileRawData {
    return {
        num,
        id,
        events: {},
        type,
        pass: { onlyEvents: true, inPass: 0, outPass: 0 },
        eventPass,
        translucence: false,
        faceIds: [],
        doorInfo: hasDoor ? { keys: { yellowKey: 1 } } : undefined
    };
}

function createMockTileStore(tiles: ITileRawData[]): ITileStore {
    const byNum = new Map<number, ITileRawData>();
    const byId = new Map<string, number>();
    for (const tile of tiles) {
        byNum.set(tile.num, tile);
        byId.set(tile.id, tile.num);
    }
    return {
        getData: num => byNum.get(num) ?? null,
        getEvent: () => new Map(),
        getType: num => byNum.get(num)?.type ?? TileType.None,
        addTile: tile => {
            byNum.set(tile.num, tile);
            byId.set(tile.id, tile.num);
        },
        setTile: tile => {
            byNum.set(tile.num, tile);
            byId.set(tile.id, tile.num);
        },
        deleteTile: num => {
            const prev = byNum.get(num);
            if (!prev) return;
            byNum.delete(num);
            byId.delete(prev.id);
        },
        idToNumber: id => byId.get(id),
        numberToId: num => byNum.get(num)?.id,
        num: token => (typeof token === 'number' ? token : byId.get(token)),
        id: token => (typeof token === 'string' ? token : byNum.get(token)?.id),
        identity: () => []
    };
}

function createMockLayer(width: number, height: number, grid: number[]) {
    const hooks = new Set<IMapLayerHooks>();
    const layer = {
        width,
        height,
        getBlock(x: number, y: number) {
            if (x < 0 || y < 0 || x >= width || y >= height) return -1;
            return grid[y * width + x] ?? 0;
        },
        addHook(hook: IMapLayerHooks) {
            hooks.add(hook);
            return {
                unload() {
                    hooks.delete(hook);
                }
            };
        },
        setCell(x: number, y: number, num: number) {
            grid[y * width + x] = num;
            for (const h of hooks) {
                h.onUpdateBlock?.(num, x, y);
            }
        }
    };
    return layer as unknown as IMapLayer & {
        setCell(x: number, y: number, num: number): void;
    };
}

function createMockEnvironment(verifyMode: boolean = false) {
    const tileStore = createMockTileStore([
        createTileRaw(1, 'yellowWall', TileType.Terrain, false),
        createTileRaw(2, 'ground', TileType.Terrain, true),
        createTileRaw(3, 'yellowDoor', TileType.Terrain, false, true),
        createTileRaw(4, 'slime', TileType.Enemy, false),
        createTileRaw(5, 'npc', TileType.Npc, false),
        createTileRaw(6, 'torch', TileType.Terrain, false)
    ]);

    const layerA = createMockLayer(
        5,
        5,
        [
            1, 1, 1, 1, 1, 1, 0, 0, 6, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1,
            1, 1
        ]
    );
    const layerB = createMockLayer(3, 3, [1, 1, 1, 1, 0, 1, 1, 1, 1]);

    const floorHooks = new Set<{ onSetFloor?(): void }>();
    let currentFloorId = 'MT0';
    let currentLayer = layerA;
    let heroX = 1;
    let heroY = 1;
    let visualX = 1;
    let visualY = 1;

    const requestUpdate = vi.fn();
    const removePostEffect = vi.fn();

    let lastScene: {
        ambient: LightRgba;
        immerse: number;
        blur: number;
        lights: readonly IResolvedPointLight[];
    } | null = null;
    let lastOccluder: {
        width: number;
        height: number;
        data: Uint8Array;
    } | null = null;

    const mockPostEffect = {
        enabled: false,
        enable() {
            this.enabled = true;
        },
        disable() {
            this.enabled = false;
        },
        setSceneData(
            ambient: LightRgba,
            immerse: number,
            blur: number,
            lights: readonly IResolvedPointLight[]
        ) {
            lastScene = { ambient, immerse, blur, lights: [...lights] };
        },
        setOccluderData(width: number, height: number, data: Uint8Array) {
            lastOccluder = { width, height, data: new Uint8Array(data) };
        },
        destroy: vi.fn()
    };

    const state = {
        verifyMode,
        tileStore,
        gameExcitation: {
            add: () => ({ revoke: vi.fn() })
        },
        hero: {
            location: {
                get floorId() {
                    return currentFloorId;
                },
                get x() {
                    return heroX;
                },
                get y() {
                    return heroY;
                },
                get map() {
                    return { eventLayer: currentLayer };
                },
                addHook(h: { onSetFloor?(): void }) {
                    floorHooks.add(h);
                    return {
                        unload() {
                            floorHooks.delete(h);
                        }
                    };
                }
            }
        },
        heroRenderer: {
            getHeroVisualPos: () => ({ x: visualX, y: visualY })
        },
        mainMapRenderer: {
            requestUpdate,
            removePostEffect,
            gl: null
        }
    } as unknown as IClientCore;

    const controller = new ClientLightController(
        state,
        mockPostEffect as unknown as MapLightPostEffect
    );
    controller.init();

    return {
        state,
        controller,
        tileStore,
        layerA,
        layerB,
        mockPostEffect,
        requestUpdate,
        getLastScene: () => lastScene,
        getLastOccluder: () => lastOccluder,
        setFloor(id: string) {
            currentFloorId = id;
            currentLayer = id === 'MT0' ? layerA : layerB;
            for (const h of floorHooks) {
                h.onSetFloor?.();
            }
        },
        setHeroPos(x: number, y: number) {
            heroX = x;
            heroY = y;
            visualX = x;
            visualY = y;
        }
    };
}

describe('WebGL2 光照插件颜色工具', () => {
    // 校验十六进制、rgba 字符串、透明色与归一化数组的颜色解析
    it('解析各类 CSS 颜色与 RGBA 数组并钳位到 0..1', () => {
        expect(parseLightColor('#ff8000')).toEqual([1, 128 / 255, 0, 1]);
        expect(parseLightColor('#0f08')).toEqual([0, 1, 0, 0x88 / 255]);
        expect(parseLightColor('rgba(10, 20, 30, 0.5)')).toEqual([
            10 / 255,
            20 / 255,
            30 / 255,
            0.5
        ]);
        expect(parseLightColor('transparent')).toEqual(TRANSPARENT_RGBA);
        expect(parseLightColor([1.5, -0.2, 0.5, 2])).toEqual([1, 0, 0.5, 1]);
    });

    // 校验归一化 RGBA 线性插值边界与中点值
    it('按因子 t 线性插值归一化 RGBA 颜色', () => {
        const mid = lerpRgba([0, 0.2, 0.4, 0], [1, 0.6, 0.8, 1], 0.5);
        expect(mid[0]).toBeCloseTo(0.5);
        expect(mid[1]).toBeCloseTo(0.4);
        expect(mid[2]).toBeCloseTo(0.6);
        expect(mid[3]).toBeCloseTo(0.5);
    });
});

describe('遮挡图构建 buildOccluderGrid', () => {
    // 校验墙体与门阻挡光线而怪物、NPC、可通行地板与通行动画不阻挡光线
    it('按原光照插件口径筛选遮挡图块类型', () => {
        const store = createMockTileStore([
            createTileRaw(1, 'wall', TileType.Terrain, false),
            createTileRaw(2, 'ground', TileType.Terrain, true),
            createTileRaw(3, 'door', TileType.Terrain, false, true),
            createTileRaw(4, 'slime', TileType.Enemy, false),
            createTileRaw(5, 'npc', TileType.Npc, false),
            createTileRaw(6, 'item', TileType.Item, true),
            createTileRaw(7, 'yellowWall', TileType.Terrain, false),
            createTileRaw(8, 'lavaNet', TileType.Terrain, true)
        ]);
        expect(isOccluderTile(0, store)).toBe(false);
        expect(isOccluderTile(1, store)).toBe(true);
        expect(isOccluderTile(2, store)).toBe(false);
        expect(isOccluderTile(3, store)).toBe(true);
        expect(isOccluderTile(4, store)).toBe(false);
        expect(isOccluderTile(5, store)).toBe(false);
        expect(isOccluderTile(6, store)).toBe(false);
        expect(isOccluderTile(7, store)).toBe(true);
        expect(isOccluderTile(8, store)).toBe(false);
    });

    // 校验 RG8 遮挡图正确写入墙高通道与四向邻接位掩码
    it('正确生成孤立柱子与相连墙体的四向邻接掩码', () => {
        const store = createMockTileStore([
            createTileRaw(1, 'wall', TileType.Terrain, false)
        ]);
        // 3x3 地图：中行左中两格连墙 (0,1)+(1,1)，右下角孤立柱 (2,2)
        const layer = createMockLayer(3, 3, [0, 0, 0, 1, 1, 0, 0, 0, 1]);
        const grid = buildOccluderGrid(layer, store);
        expect(grid.width).toBe(3);
        expect(grid.height).toBe(3);

        // (0,0) 空地：R=0, G=0
        expect(grid.data[0]).toBe(0);
        expect(grid.data[1]).toBe(0);

        // (0,1) 靠左边界且右侧为墙：左(边界=1) | 右(2) = 3
        const idx01 = (1 * 3 + 0) * 2;
        expect(grid.data[idx01]).toBe(255);
        expect(grid.data[idx01 + 1]).toBe(1 | 2);

        // (1,1) 仅左侧为墙：mask = 1
        const idx11 = (1 * 3 + 1) * 2;
        expect(grid.data[idx11]).toBe(255);
        expect(grid.data[idx11 + 1]).toBe(1);

        // (2,2) 贴右边界与下边界：右(2) | 下(8) = 10
        const idx22 = (2 * 3 + 2) * 2;
        expect(grid.data[idx22]).toBe(255);
        expect(grid.data[idx22 + 1]).toBe(2 | 8);
    });
});

describe('ClientLightController 与事件指令', () => {
    // 校验按楼层隔离光照、跨层切换自动启停后处理与勇士跟随坐标同步
    it('按楼层隔离灯光配置并跟随勇士视觉中心更新位置', async () => {
        const env = createMockEnvironment();
        expect(env.mockPostEffect.enabled).toBe(false);

        await env.controller.setAmbient('rgba(0, 0, 0, 0.8)', {
            immerse: 5,
            blur: 2
        });
        env.controller.addLight({
            id: 'hero',
            followHero: true,
            radius: 5,
            height: 0.5,
            tyndall: 0.6
        });

        expect(env.mockPostEffect.enabled).toBe(true);
        const scene = env.getLastScene()!;
        expect(scene.ambient[3]).toBeCloseTo(0.8);
        expect(scene.immerse).toBe(5);
        expect(scene.blur).toBe(2);
        expect(scene.lights).toHaveLength(1);
        expect(scene.lights[0].x).toBeCloseTo(1.5);
        expect(scene.lights[0].y).toBeCloseTo(1.5);

        // 勇士移动后触发激励，坐标自动更新
        env.setHeroPos(2.25, 3.0);
        env.controller.excited(16);
        expect(env.getLastScene()!.lights[0].x).toBeCloseTo(2.75);
        expect(env.getLastScene()!.lights[0].y).toBeCloseTo(3.5);

        // 切到未配置光照的楼层 MT1 自动停用后处理，切回 MT0 自动恢复
        env.setFloor('MT1');
        expect(env.mockPostEffect.enabled).toBe(false);
        env.setFloor('MT0');
        expect(env.mockPostEffect.enabled).toBe(true);
    });

    // 校验环境暗幕与点光源修改的平滑过渡动画按时间戳完成插值
    it('支持 setAmbient 与 modifyLight 的平滑时间过渡', async () => {
        const env = createMockEnvironment();
        await env.controller.setAmbient('rgba(0, 0, 0, 0.2)');
        env.controller.addLight({
            id: 'lamp',
            x: 2.5,
            y: 2.5,
            radius: 3,
            height: 0.5
        });

        let ambientDone = false;
        const ambientPromise = env.controller
            .setAmbient('rgba(0, 0, 0, 0.8)', { time: 100 })
            .then(() => {
                ambientDone = true;
            });

        let lightDone = false;
        const lightPromise = env.controller
            .modifyLight('lamp', { radius: 7, height: 2.5 }, { time: 100 })
            .then(() => {
                lightDone = true;
            });

        // 起始帧 t=0
        env.controller.excited(1000);
        expect(ambientDone).toBe(false);
        expect(lightDone).toBe(false);

        // 中点帧 t=0.5
        env.controller.excited(1050);
        expect(env.getLastScene()!.ambient[3]).toBeCloseTo(0.5);
        expect(env.getLastScene()!.lights[0].radius).toBeCloseTo(5);
        expect(env.getLastScene()!.lights[0].height).toBeCloseTo(1.5);

        // 结束帧 t=1.0
        env.controller.excited(1100);
        await Promise.all([ambientPromise, lightPromise]);
        expect(ambientDone).toBe(true);
        expect(lightDone).toBe(true);
        expect(env.getLastScene()!.ambient[3]).toBeCloseTo(0.8);
        expect(env.getLastScene()!.lights[0].radius).toBeCloseTo(7);
        expect(env.getLastScene()!.lights[0].height).toBeCloseTo(2.5);
    });

    // 校验图块自动绑定光源及动态修改地图图块时自动重建遮挡图与光源列表
    it('支持图块自动绑定光源并在地图变更时实时同步遮挡与光源', async () => {
        const env = createMockEnvironment();
        await env.controller.setAmbient('rgba(0, 0, 0, 0.85)');
        env.controller.bindTileLight('torch', {
            radius: 4,
            color: 'rgba(255, 180, 60, 0.5)',
            tyndall: 0.4
        });

        // (3,1) 初始为 torch 图块 6，自动生成中心点 (3.5, 1.5) 光源
        expect(env.getLastScene()!.lights).toHaveLength(1);
        expect(env.getLastScene()!.lights[0].x).toBeCloseTo(3.5);
        expect(env.getLastScene()!.lights[0].y).toBeCloseTo(1.5);

        // 敲掉 (2,2) 墙体与 (3,1) 火把后遮挡图与自动光源同步更新
        env.layerA.setCell(2, 2, 0);
        env.layerA.setCell(3, 1, 0);
        expect(env.getLastScene()!.lights).toHaveLength(0);
        const occ = env.getLastOccluder()!;
        expect(occ.data[(2 * 5 + 2) * 2]).toBe(0);
    });

    // 校验 saveState / loadState 往返一致与 reset 彻底清理状态
    it('支持存档往返还原与 reset 清空全部楼层和全局光源', async () => {
        const env = createMockEnvironment();
        await env.controller.setAmbient('rgba(10, 20, 30, 0.75)', {
            immerse: 6,
            blur: 4
        });
        env.controller.addLight({
            id: 'globalLamp',
            followHero: true,
            radius: 6,
            global: true,
            height: 2.2
        });
        env.controller.addLight({
            id: 'localLamp',
            x: 3.5,
            y: 3.5,
            radius: 4,
            occluded: false
        });

        const saved = env.controller.saveState();
        env.controller.reset();
        expect(env.mockPostEffect.enabled).toBe(false);
        expect(env.controller.getFloorConfig('MT0')).toBeNull();

        env.controller.loadState(saved);
        expect(env.mockPostEffect.enabled).toBe(true);
        const cfg = env.controller.getFloorConfig('MT0')!;
        expect(cfg.immerse).toBe(6);
        expect(cfg.blur).toBe(4);
        expect(env.getLastScene()!.lights).toHaveLength(2);
    });

    // 校验 5 条动态事件内建函数正常驱动光照控制器
    it('动态事件指令完整驱动 setLightAmbient/add/modify/remove/clear', async () => {
        const env = createMockEnvironment();
        const dummyEventEnv = {
            system: { asyncManager: { track: vi.fn() } }
        } as never;

        const setAmb = new EventSetLightAmbient(env.controller);
        const add = new EventAddLight(env.controller);
        const modify = new EventModifyLight(env.controller);
        const remove = new EventRemoveLight(env.controller);
        const clear = new EventClearLights(env.controller);

        await setAmb.func({ color: 'rgba(0, 0, 0, 0.9)' }, dummyEventEnv);
        add.func({ id: 'spot', x: 2.5, y: 2.5, radius: 3.5 });
        await modify.func(
            { id: 'spot', radius: 6, height: 2.0 },
            dummyEventEnv
        );

        expect(env.getLastScene()!.lights).toHaveLength(1);
        expect(env.getLastScene()!.lights[0].radius).toBe(6);
        expect(env.getLastScene()!.lights[0].height).toBe(2.0);

        expect(remove.func({ id: 'spot' })).toBe(true);
        expect(env.getLastScene()!.lights).toHaveLength(0);

        clear.func({ disable: true });
        expect(env.mockPostEffect.enabled).toBe(false);
    });
});
