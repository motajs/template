import { describe, expect, it, vi } from 'vitest';
import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import {
    Dir8FaceHandler,
    FaceDirection,
    FaceGroup,
    FaceManager,
    RoleFaceBinder,
    TileStore,
    TileType
} from '@user/data-common';
import { MapState } from '@user/data-base';
import { MapDynamicTileRenderer } from '../extension/dynamic';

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

/** 测试用可控手动激励源，便于逐帧推进覆盖层移动动画 */
class ManualExcitation implements IExcitation<number> {
    private current = 0;
    private readonly targets = new Set<IExcitable<number>>();

    add(target: IExcitable<number>): IExcitableController<number> {
        this.targets.add(target);
        return {
            excitable: target,
            excite: (payload: number) => {
                target.excited(payload);
            },
            revoke: () => {
                this.targets.delete(target);
            }
        };
    }

    remove(target: IExcitable<number>): boolean {
        return this.targets.delete(target);
    }

    excite(): void {
        for (const t of this.targets) {
            t.excited(this.current);
        }
    }

    payload(): number {
        return this.current;
    }

    tick(time: number): void {
        this.current = time;
        this.excite();
    }

    destroy(): void {
        this.targets.clear();
    }
}

/** 等待当前异步微任务队列推进完毕（用于推进多步 mover 至动画等待点） */
const flushMicrotasks = () =>
    new Promise<void>(resolve => setTimeout(resolve, 0));

/** 构造动态图块渲染器测试环境 */
function createFixture() {
    const faceManager = new FaceManager();
    const dir8 = new Dir8FaceHandler();
    faceManager.register(FaceGroup.Dir8, dir8);
    const tileStore = new TileStore();
    tileStore.addTile({
        num: 104,
        id: 'knight',
        type: TileType.Enemy,
        eventPass: false,
        translucence: false,
        faceIds: [],
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        events: {}
    });
    const roleFace = new RoleFaceBinder();
    const commonState = {
        tileStore,
        faceManager,
        roleFace,
        itemStore: {},
        mapStore: {},
        eventStore: {},
        saveSystem: {}
    } as never;
    const maps = new MapState(commonState);
    const map = maps.fromRaw({
        floorId: 'F1',
        title: '测试层',
        width: 5,
        ratio: 1,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        layerAlias: { '0': 'event' },
        map: {
            '0': [
                0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 104, 0, 0, 0, 0, 0, 0, 0, 0,
                0, 0, 0, 0
            ]
        },
        events: {}
    })!;

    const overlays: {
        x: number;
        y: number;
        destroyed: boolean;
        positions: [number, number][];
    }[] = [];
    const renderer = {
        manager: {
            getTile: (num: number) =>
                num === 104 ? { frames: 2, offset: 0 } : null
        },
        addOverlayBlock: (
            _layer: unknown,
            _tex: unknown,
            x: number,
            y: number
        ) => {
            const record = {
                x,
                y,
                destroyed: false,
                positions: [[x, y]] as [number, number][],
                setPos(nx: number, ny: number) {
                    this.x = nx;
                    this.y = ny;
                    this.positions.push([nx, ny]);
                },
                setTexture: vi.fn(),
                destroy() {
                    this.destroyed = true;
                }
            };
            overlays.push(record);
            return record;
        }
    };

    const excitation = new ManualExcitation();
    const dynamicRenderer = new MapDynamicTileRenderer(
        renderer as never,
        excitation,
        roleFace
    );
    dynamicRenderer.bindLayer(map.eventLayer);

    return {
        map,
        layer: map.eventLayer!,
        excitation,
        overlays,
        dynamicRenderer
    };
}

describe('MapDynamicTileRenderer', () => {
    // 验证 moveBlock 会创建覆盖层图块、在移动期间报告 isMoving 并平滑插值位置，结束后自动销毁并落定静态图块
    it('animates moveBlock smoothly, reports isMoving during slide, and cleans up on completion', async () => {
        const { layer, excitation, overlays, dynamicRenderer } =
            createFixture();

        expect(dynamicRenderer.isMoving()).toBe(false);
        excitation.tick(100);

        const movePromise = layer.moveBlock(
            2,
            2,
            FaceDirection.Down,
            1,
            200,
            true
        );
        // 等待 microtask 推进过 Speed 步并进入 Dir 步的 lineTo 等待
        await flushMicrotasks();

        expect(overlays.length).toBe(1);
        expect(dynamicRenderer.isMoving()).toBe(true);
        expect(layer.getBlock(2, 2)).toBe(0);

        // 推进到一半时长（100ms），覆盖层应插值到 (2, 2.5)
        excitation.tick(200);
        expect(overlays[0].x).toBeCloseTo(2);
        expect(overlays[0].y).toBeCloseTo(2.5);
        expect(dynamicRenderer.isMoving()).toBe(true);

        // 推进至结束时长（200ms），moveBlock 兑现并清理覆盖层、落定到 (2, 3)
        excitation.tick(300);
        await movePromise;

        expect(overlays[0].x).toBe(2);
        expect(overlays[0].y).toBe(3);
        expect(overlays[0].destroyed).toBe(true);
        expect(dynamicRenderer.isMoving()).toBe(false);
        expect(layer.getBlock(2, 3)).toBe(104);
    });

    // 验证解绑图层或销毁渲染器时安全终止进行中的动画并释放覆盖层资源
    it('cleans up active dynamic overlays on bindLayer(null) and destroy', async () => {
        const { layer, excitation, overlays, dynamicRenderer } =
            createFixture();
        excitation.tick(0);

        const movePromise = layer.moveBlock(
            2,
            2,
            FaceDirection.Right,
            1,
            200,
            true
        );
        await flushMicrotasks();

        expect(dynamicRenderer.isMoving()).toBe(true);
        dynamicRenderer.bindLayer(null);
        await movePromise;

        expect(overlays[0].destroyed).toBe(true);
        expect(dynamicRenderer.isMoving()).toBe(false);
        dynamicRenderer.destroy();
    });
});
