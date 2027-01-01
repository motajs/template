import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
    const createCtxStub = () => ({
        save: () => {},
        restore: () => {},
        scale: () => {},
        translate: () => {},
        rotate: () => {},
        transform: () => {},
        setTransform: () => {},
        clearRect: () => {},
        fillRect: () => {},
        strokeRect: () => {},
        beginPath: () => {},
        closePath: () => {},
        rect: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        arcTo: () => {},
        ellipse: () => {},
        clip: () => {},
        fill: () => {},
        stroke: () => {},
        fillText: () => {},
        strokeText: () => {},
        setLineDash: () => {},
        measureText: (text: string) => ({
            width: text.length * 8,
            actualBoundingBoxAscent: 12,
            actualBoundingBoxDescent: 3
        }),
        isPointInPath: () => false,
        isPointInStroke: () => false,
        font: '14px sans-serif',
        fillStyle: '#fff',
        strokeStyle: '#fff',
        lineWidth: 1,
        lineJoin: 'miter',
        lineCap: 'butt',
        miterLimit: 10,
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        filter: 'none',
        imageSmoothingEnabled: true,
        textBaseline: 'bottom',
        textAlign: 'left'
    });
    const g = globalThis as unknown as Record<string, unknown>;
    if (!g.devicePixelRatio) {
        g.devicePixelRatio = 1;
    }
    if (!g.document) {
        g.document = {
            createElement: () => ({
                width: 1,
                height: 1,
                style: {},
                getContext: () => createCtxStub()
            })
        };
    }
    if (!g.Path2D) {
        g.Path2D = class Path2D {
            rect() {}
            arc() {}
            ellipse() {}
            moveTo() {}
            lineTo() {}
            closePath() {}
        };
    }
});

import {
    Circle,
    Comment,
    Container,
    IRenderItem,
    IRenderTreeRoot,
    Rect,
    RenderItemConstructor
} from '@motajs/render';
import {
    attachCol,
    ColumnContainer,
    GridContainer,
    registerLayoutElements,
    RowContainer
} from '../index';

class FakeRenderRoot extends Container {
    readonly isRoot: boolean = true;
    private readonly registry = new Map<
        string,
        RenderItemConstructor<IRenderItem>
    >();

    constructor() {
        super();
        this.root = this as unknown as IRenderTreeRoot;
        this.setCacheEnabled(false);
    }

    asRoot(): IRenderTreeRoot {
        return this as unknown as IRenderTreeRoot;
    }

    connect(): void {}
    disconnect(): void {}
    getElementById(): IRenderItem | null {
        return null;
    }

    registerElement<T extends IRenderItem>(
        tag: string,
        ctor: RenderItemConstructor<T>
    ): void {
        this.registry.set(tag, ctor);
    }

    createElement(tag: string): IRenderItem {
        const factory = this.registry.get(tag);
        if (!factory) throw new Error(`Unknown tag: ${tag}`);
        return factory();
    }

    triggerBeforeRefresh(): void {
        this.forEachHook(hook => hook.onBeforeRefresh?.());
    }
}

describe('@motajs/layout render tree integration (v2)', () => {
    // 验证 RowContainer / ColumnContainer / GridContainer 默认关闭离屏缓存并支持 bg/border/radius 盒样式
    it('disables offscreen cache by default and accepts box style props on layout containers', () => {
        const row = new RowContainer({ bg: '#111', border: '#fff', radius: 6 });
        const col = new ColumnContainer();
        const grid = new GridContainer({ cols: 3 });
        expect(row.enableCache).toBe(false);
        expect(col.enableCache).toBe(false);
        expect(grid.enableCache).toBe(false);
        expect(row.bg).toBe('#111');
        expect(row.border).toBe('#fff');
        expect(row.radius).toBe(6);
    });

    // 验证 registerLayoutElements 注册 row/column/grid，拍平属性 grow 生效，且做锚点补偿、跳过 Comment 与保护固有 Circle
    it('registers row/column/grid, applies flat grow prop, compensates anchor, and preserves intrinsic Circle', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        const row = root.createElement('row') as RowContainer;
        row.patchProp('loc', undefined, [0, 0, 200, 80]);
        row.patchProp('gap', undefined, 10);
        row.patchProp('align', undefined, 'center');

        const first = new Rect();
        first.patchProp('width', undefined, 40);
        first.patchProp('height', undefined, 20);
        first.setAnchor(0.5, 0.5);

        const comment = new Comment();

        const circle = new Circle();
        circle.setRadius(12);

        const third = new Rect();
        third.patchProp('height', undefined, 30);
        third.patchProp('grow', undefined, true);

        row.appendChild(first);
        row.appendChild(comment);
        row.appendChild(circle);
        row.appendChild(third);
        root.appendChild(row);

        root.triggerBeforeRefresh();

        expect(first.x).toBe(20);
        expect(first.y).toBe(40);
        expect(circle.width).toBe(24);
        expect(circle.x).toBe(62);
        expect(circle.y).toBe(40);
        expect(third.x).toBe(84);
        expect(third.y).toBe(25);
        expect(third.width).toBe(116);
        expect(third.height).toBe(30);
    });

    // 验证 hidden 仅作视觉裁剪不破坏 Scroll 虚拟滚动，而 collapse=true 折叠占位并自动隐藏
    it('preserves slot on hidden() for virtual scrolling while collapse collapses and restores cleanly', () => {
        const container = new Container();
        container.setCacheEnabled(false);
        container.patchProp('loc', undefined, [0, 0, 100, 200]);

        const a = new Rect();
        a.patchProp('height', undefined, 30);
        const b = new Rect();
        b.patchProp('height', undefined, 30);

        container.appendChild(a);
        container.appendChild(b);
        const ctrl = attachCol(container, { gap: 10 });
        ctrl.flush();
        expect(b.y).toBe(40);

        a.hide();
        ctrl.flush();
        expect(b.y).toBe(40);
        a.show();

        a.patchProp('collapse', undefined, true);
        ctrl.flush();
        expect(a.hidden).toBe(true);
        expect(b.y).toBe(0);

        a.patchProp('collapse', true, false);
        ctrl.flush();
        expect(a.hidden).toBe(false);
        expect(b.y).toBe(40);
    });

    // 验证未指定尺寸的嵌套容器与仅设单轴 width 的容器不会泄漏 RenderItem 默认 200x200
    it('does not leak default 200x200 into auto-sized nested containers or single-axis width props', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        const page = new ColumnContainer();
        page.patchProp('loc', undefined, [0, 0, 720, 540]);

        const topBar = new RowContainer({
            justify: 'between',
            align: 'center',
            padding: [10, 14]
        });
        const btn = new RowContainer({ center: true, padding: [6, 12] });
        const label = new Rect();
        label.patchProp('size', undefined, [80, 18]);
        btn.appendChild(label);
        topBar.appendChild(btn);

        const icon = new Rect();
        icon.patchProp('size', undefined, 24);
        topBar.appendChild(icon);

        const panel = new ColumnContainer({ padding: 12 });
        panel.patchProp('size', undefined, [460]);
        const content = new Rect();
        content.patchProp('height', undefined, 30);
        panel.appendChild(content);

        page.appendChild(topBar);
        page.appendChild(panel);
        root.appendChild(page);
        root.triggerBeforeRefresh();

        expect(topBar.width).toBe(720);
        expect(topBar.height).toBe(50);
        expect(btn.width).toBe(104);
        expect(btn.height).toBe(30);
        expect(icon.width).toBe(24);
        expect(icon.height).toBe(24);
        expect(panel.width).toBe(460);
        expect(panel.height).toBe(54);
    });

    // 验证单次帧前刷新跨非布局中间包装层（如 Scroll）多趟收敛，消除首帧闪烁
    it('converges nested layout roots across a non-layout wrapper in a single onBeforeRefresh', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        const page = new ColumnContainer();
        page.patchProp('loc', undefined, [0, 0, 640, 480]);

        const wrapper = new Container();
        wrapper.setCacheEnabled(false);
        wrapper.patchProp('grow', undefined, true);

        const innerContent = new Container();
        innerContent.setCacheEnabled(false);
        innerContent.patchProp('loc', undefined, [0, 0, 200, 200]);

        const row = new RowContainer({ padding: 8 });
        row.patchProp('height', undefined, 80);
        const fillBox = new Rect();
        fillBox.patchProp('grow', undefined, true);
        row.appendChild(fillBox);
        innerContent.appendChild(row);
        wrapper.appendChild(innerContent);

        const innerCtrl = attachCol(innerContent, { unboundedAxis: 'height' });
        wrapper.addHook({
            onResize(_item, w, h) {
                innerContent.patchProp('loc', undefined, [0, 0, w, h]);
                innerCtrl.markDirty();
            }
        });

        const footer = new Rect();
        footer.patchProp('height', undefined, 40);

        page.appendChild(wrapper);
        page.appendChild(footer);
        root.appendChild(page);
        root.triggerBeforeRefresh();

        expect(wrapper.width).toBe(640);
        expect(wrapper.height).toBe(440);
        expect(row.width).toBe(640);
        expect(row.height).toBe(80);
        expect(fillBox.width).toBe(624);
        expect(fillBox.height).toBe(64);
    });

    // 验证 200 项列表、500 格背包与 50 张嵌套卡片的排版性能处于毫秒级
    it('keeps 200 rows, 500 grid slots, and 50 nested cards well within frame budget', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        const listBox = new ColumnContainer({
            gap: 6,
            padding: 8,
            unboundedAxis: 'height'
        });
        listBox.patchProp('loc', undefined, [0, 0, 360, 400]);
        for (let i = 0; i < 200; i++) {
            const row = new Rect();
            row.patchProp('height', undefined, 40);
            listBox.appendChild(row);
        }
        root.appendChild(listBox);
        const t0 = performance.now();
        const listRes = listBox.flushLayout();
        const listMs = performance.now() - t0;
        expect(listRes.contentHeight).toBe(8 + 200 * 40 + 199 * 6 + 8);
        expect(listMs).toBeLessThan(50);

        const bagGrid = new GridContainer({
            cols: 5,
            rowHeight: 48,
            gap: 6,
            padding: 10,
            unboundedAxis: 'height'
        });
        bagGrid.patchProp('loc', undefined, [0, 0, 320, 400]);
        for (let i = 0; i < 500; i++) {
            bagGrid.appendChild(new Rect());
        }
        root.appendChild(bagGrid);
        const t1 = performance.now();
        const gridRes = bagGrid.flushLayout();
        const gridMs = performance.now() - t1;
        expect(gridRes.contentHeight).toBe(10 + 100 * 48 + 99 * 6 + 10);
        expect(gridMs).toBeLessThan(80);

        const cards = new ColumnContainer({ gap: 6, unboundedAxis: 'height' });
        cards.patchProp('loc', undefined, [0, 0, 360, 400]);
        for (let i = 0; i < 50; i++) {
            const card = new RowContainer({
                gap: 8,
                padding: 6,
                align: 'center'
            });
            card.patchProp('height', undefined, 44);
            const icon = new Rect();
            icon.patchProp('width', undefined, 32);
            icon.patchProp('height', undefined, 32);
            const body = new Rect();
            body.patchProp('height', undefined, 24);
            body.patchProp('grow', undefined, true);
            card.appendChild(icon);
            card.appendChild(body);
            cards.appendChild(card);
        }
        root.appendChild(cards);
        const t2 = performance.now();
        cards.flushLayout();
        const nestedMs = performance.now() - t2;
        expect(nestedMs).toBeLessThan(50);

        // eslint-disable-next-line no-console
        console.log(
            `[layout-v2-perf] list200=${listMs.toFixed(2)}ms grid500=${gridMs.toFixed(2)}ms nested50=${nestedMs.toFixed(2)}ms`
        );
    });
});
