import { describe, expect, it, vi } from 'vitest';
import { IExcitable, IExcitation } from '@motajs/animate';
import { WebLoadStarter } from '@motajs/loader';
import { CoreState } from '@user/data-state';
import { Dir4FaceHandler, FaceGroup, TileType } from '@user/data-common';
import { TextboxManager } from '../../../../packages-user/client-base/src/components/textboxManager';
import { BlockTransitionController } from '../blockTransition';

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
    TextureRowSplitter: class {},
    compileProgramWith: vi.fn()
}));
vi.mock('@motajs/system', () => ({
    UIController: class {
        setPropsBaseCreator = vi.fn();
        showAll = vi.fn();
        open = vi.fn((_ui: unknown, props: Record<string, unknown>) => ({
            vBind: { ...props },
            hide: vi.fn(),
            show: vi.fn()
        }));
        close = vi.fn();
        closeAll = vi.fn();
    }
}));
vi.mock('../../../../packages-user/client-base/src/components/textbox', () => ({
    TextboxUI: { id: 'textbox' }
}));

function createFakeExcitation() {
    const items = new Set<IExcitable<number>>();
    return {
        add(item: IExcitable<number>) {
            items.add(item);
            return {
                revoke: () => {
                    items.delete(item);
                }
            };
        },
        remove(item: IExcitable<number>) {
            items.delete(item);
        },
        tick(time: number) {
            for (const item of [...items]) {
                item.excited(time);
            }
        },
        size() {
            return items.size;
        }
    };
}

describe('BlockTransitionController & TextboxManager transitions', () => {
    // 验证图块渐变控制器支持淡入、交叉切换、淡出与中止落位
    it('animates block fade-in, cross-fade, fade-out, and stopBlock snapping', async () => {
        const excitation = createFakeExcitation();
        const controller = new BlockTransitionController(
            excitation as unknown as IExcitation<number>
        );
        const state = new CoreState({
            loadStarter: new WebLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [],
            events: []
        });
        state.faceManager.register(FaceGroup.Dir4, new Dir4FaceHandler());
        state.tileStore.addTile({
            num: 10,
            id: 'wallA',
            type: TileType.Terrain,
            pass: { inPass: 0, outPass: 0, onlyEvents: false },
            eventPass: false,
            events: {},
            translucence: false,
            faceIds: []
        });
        state.tileStore.addTile({
            num: 11,
            id: 'wallB',
            type: TileType.Terrain,
            pass: { inPass: 0, outPass: 0, onlyEvents: false },
            eventPass: false,
            events: {},
            translucence: false,
            faceIds: []
        });
        const map = state.maps.createMap('f1', 4, 4);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);

        // 空白格淡入
        const fadeIn = controller.animateSetBlock(layer, 1, 1, 10, 200);
        expect(layer.getBlock(1, 1)).toBe(10);
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(0, 5);
        excitation.tick(1000);
        excitation.tick(1100);
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(0.5, 5);
        excitation.tick(1200);
        await fadeIn;
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(1, 5);
        expect(excitation.size()).toBe(0);

        // 交叉切换：前半程淡出旧图块，后半程切新图块淡入
        const crossFade = controller.animateSetBlock(layer, 1, 1, 11, 200);
        excitation.tick(2000);
        excitation.tick(2050);
        expect(layer.getBlock(1, 1)).toBe(10);
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(0.5, 5);
        excitation.tick(2150);
        expect(layer.getBlock(1, 1)).toBe(11);
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(0.5, 5);
        excitation.tick(2200);
        await crossFade;
        expect(layer.getBlock(1, 1)).toBe(11);
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(1, 5);

        // 淡出并在中途被 stopBlock 中止落位
        const fadeOut = controller.animateSetBlock(layer, 1, 1, 0, 200);
        excitation.tick(3000);
        excitation.tick(3100);
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(0.5, 5);
        controller.stopBlock(layer, 1, 1, true);
        await fadeOut;
        expect(layer.getBlock(1, 1)).toBe(0);
        expect(layer.getBlockAlpha(1, 1)).toBeCloseTo(1, 5);
        expect(excitation.size()).toBe(0);

        controller.destroy();
    });

    // 验证 TextboxManager 原生支持默认样式管理与基于激励源的文本框平滑位移
    it('manages defaultStyle and tweens textbox location in TextboxManager', async () => {
        const excitation = createFakeExcitation();
        const manager = new TextboxManager(
            {} as never,
            excitation as unknown as IExcitation<number>
        );

        manager.setDefaultStyle({ padding: 18, titleFill: '#ffd700' });
        expect(manager.getDefaultStyle().padding).toBe(18);
        expect(manager.getDefaultStyle().titleFill).toBe('#ffd700');
        manager.setDefaultStyle({ interval: 30 }, true);
        expect(manager.getDefaultStyle().padding).toBeUndefined();
        expect(manager.getDefaultStyle().interval).toBe(30);
        manager.resetDefaultStyle();
        expect(manager.getDefaultStyle().interval).toBeUndefined();

        const info = manager.createTextbox(5, {
            loc: [10, 20, 200, 100],
            anc: [0, 0],
            typer: { addHook: vi.fn() } as never
        });
        const moveTask = manager.moveTextbox(
            5,
            [110, 220, 300, 140],
            [0.5, 0.5],
            200
        );
        expect(info.instance.vBind.anc).toEqual([0.5, 0.5]);

        excitation.tick(500);
        excitation.tick(600);
        expect(info.instance.vBind.loc).toEqual([60, 120, 250, 120]);

        excitation.tick(700);
        await moveTask;
        expect(info.instance.vBind.loc).toEqual([110, 220, 300, 140]);
        expect(excitation.size()).toBe(0);

        manager.deleteAllTextbox();
    });
});
