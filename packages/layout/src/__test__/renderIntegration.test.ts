// 测试 @motajs/layout 与 @motajs/render 渲染树集成：锚点补偿、缓存关闭、Comment/zIndex/hidden/display、调度与性能基准
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
    const createMockCtx = () => ({
        save() {},
        restore() {},
        clearRect() {},
        setTransform() {},
        scale() {},
        setLineDash() {},
        translate() {},
        beginPath() {},
        rect() {},
        clip() {},
        fill() {},
        stroke() {},
        drawImage() {},
        isPointInPath: () => false,
        isPointInStroke: () => false,
        measureText: (text: string) => ({
            width: text.length * 8,
            actualBoundingBoxAscent: 12,
            actualBoundingBoxDescent: 4
        })
    });
    const createMockCanvas = () => ({
        width: 1,
        height: 1,
        style: { width: '1px', height: '1px' },
        getContext: (type: string) => (type === '2d' ? createMockCtx() : null)
    });
    if (typeof document === 'undefined') {
        vi.stubGlobal('document', {
            createElement: () => createMockCanvas()
        });
    }
    if (typeof devicePixelRatio === 'undefined') {
        vi.stubGlobal('devicePixelRatio', 1);
    }
    if (typeof Path2D === 'undefined') {
        class MockPath2D {
            rect() {}
            arc() {}
            ellipse() {}
            moveTo() {}
            lineTo() {}
        }
        vi.stubGlobal('Path2D', MockPath2D);
    }
});

import {
    Circle,
    Comment,
    Container,
    IRenderItem,
    IRenderTreeRoot,
    Rect
} from '@motajs/render';
import {
    attachFlex,
    FlexContainer,
    GridContainer,
    registerLayoutElements,
    repeat,
    setItemLayoutStyle
} from '../index';

/** 构造无需真实 Canvas 的轻量根渲染器桩，用于验证 onBeforeRefresh / onBeforeDispatchAction 调度 */
class FakeRenderRoot extends Container {
    override readonly isRoot = true;
    private readonly tags = new Map<string, () => IRenderItem>();

    constructor() {
        super();
        this.root = this as unknown as IRenderTreeRoot;
        this.connected = true;
    }

    protected override getDefaultCache(): boolean {
        return false;
    }

    asRoot(): IRenderTreeRoot {
        return this as unknown as IRenderTreeRoot;
    }

    triggerBeforeRefresh(): void {
        this.forEachHook(hook => hook.onBeforeRefresh?.());
    }

    triggerBeforeDispatchAction(): void {
        this.forEachHook(hook => hook.onBeforeDispatchAction?.(0 as never));
    }

    registerElement(tag: string, cons: () => IRenderItem): void {
        this.tags.set(tag, cons);
    }

    hasTag(tag: string): boolean {
        return this.tags.has(tag);
    }

    createElement(tag: string): IRenderItem {
        return this.tags.get(tag)!();
    }

    connect(): void {}
    disconnect(): void {}
    modifyId(): void {}
}

describe('@motajs/layout render tree integration', () => {
    // 验证 FlexContainer 与 GridContainer 默认关闭离屏画布缓存，避免多层嵌套显存暴涨
    it('disables offscreen canvas cache by default on FlexContainer and GridContainer', () => {
        const flex = new FlexContainer();
        const grid = new GridContainer();
        expect(flex.enableCache).toBe(false);
        expect(grid.enableCache).toBe(false);
    });

    // 验证 registerLayoutElements 注册 flex/grid 标签，patchProp 侧载 layout 并做锚点补偿、跳过 Comment 与忽略 zIndex 排序
    it('handles anchor compensation, skips comments, preserves insertion order over zIndex, and respects intrinsic Circle', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        const flex = root.createElement('flex') as FlexContainer;
        flex.patchProp('loc', undefined, [0, 0, 200, 80]);
        flex.patchProp('direction', undefined, 'row');
        flex.patchProp('gap', undefined, 10);
        flex.patchProp('align', undefined, 'center');

        const first = new Rect();
        first.patchProp('zIndex', undefined, 99);
        first.patchProp('width', undefined, 40);
        first.patchProp('height', undefined, 20);
        first.setAnchor(0.5, 0.5);

        const comment = new Comment();

        const circle = new Circle();
        circle.setRadius(12); // 固有 24x24，默认锚点 0.5,0.5，不可拉伸

        const third = new Rect();
        third.patchProp('zIndex', undefined, 1);
        third.patchProp('height', undefined, 30);
        third.patchProp('layout', undefined, { grow: 1 });

        flex.appendChild(first);
        flex.appendChild(comment);
        flex.appendChild(circle);
        flex.appendChild(third);
        root.appendChild(flex);

        // 模拟帧前统一 flush
        root.triggerBeforeRefresh();

        // first: box (0, 30, 40, 20) + anchor (0.5, 0.5) -> pos (20, 40)
        expect(first.width).toBe(40);
        expect(first.height).toBe(20);
        expect(first.x).toBe(20);
        expect(first.y).toBe(40);

        // circle: box (50, 28, 24, 24) + anchor (0.5, 0.5) -> pos (62, 40)，保持 radius*2 不被拉伸
        expect(circle.width).toBe(24);
        expect(circle.height).toBe(24);
        expect(circle.x).toBe(62);
        expect(circle.y).toBe(40);

        // third: box (84, 25, 116, 30) + anchor (0, 0) -> pos (84, 25)
        expect(third.x).toBe(84);
        expect(third.y).toBe(25);
        expect(third.width).toBe(116);
        expect(third.height).toBe(30);
    });

    // 验证 hidden 仅作视觉裁剪不导致布局塌缩（兼容 Scroll 虚拟滚动），而 layout.display='none' 退出布局并自动隐藏
    it('keeps layout slot on hidden() for virtual scrolling while display:none collapses and restores cleanly', () => {
        const container = new Container();
        container.setCacheEnabled(false);
        container.patchProp('loc', undefined, [0, 0, 100, 200]);

        const a = new Rect();
        a.patchProp('height', undefined, 30);
        const b = new Rect();
        b.patchProp('height', undefined, 30);

        container.appendChild(a);
        container.appendChild(b);
        const ctrl = attachFlex(container, { direction: 'column', gap: 10 });
        ctrl.flush();
        expect(b.y).toBe(40);

        // 模拟 Scroll 虚拟滚动调用 a.hide() -> 不应触发塌缩
        a.hide();
        ctrl.flush();
        expect(b.y).toBe(40);
        a.show();

        // 显式 display: 'none' -> 退出布局并自动隐藏，b 上移到 y=0
        setItemLayoutStyle(a, { display: 'none' });
        ctrl.flush();
        expect(a.hidden).toBe(true);
        expect(b.y).toBe(0);

        // 恢复后重新显示并还原占位
        setItemLayoutStyle(a, {});
        ctrl.flush();
        expect(a.hidden).toBe(false);
        expect(b.y).toBe(40);
    });

    // 验证嵌套 Flex/Grid 子树在事件派发前（onBeforeDispatchAction）同步单趟收敛且浅相等属性不重复标脏
    it('flushes nested Flex/Grid trees synchronously in one pass before action dispatch and skips identical layout props', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        const outer = new FlexContainer({
            direction: 'column',
            gap: 8,
            padding: 10
        });
        outer.patchProp('loc', undefined, [0, 0, 220, 180]);

        const innerGrid = new GridContainer({
            columns: repeat(2, '1fr'),
            gap: 10
        });
        innerGrid.patchProp('layout', undefined, { grow: 1 });

        const c1 = new Rect();
        const c2 = new Rect();
        innerGrid.appendChild(c1);
        innerGrid.appendChild(c2);
        outer.appendChild(innerGrid);
        root.appendChild(outer);

        // 尚未到下一帧，但提前触发点击事件派发 -> 应立刻 flush，命中坐标准确
        root.triggerBeforeDispatchAction();
        expect(innerGrid.x).toBe(10);
        expect(innerGrid.y).toBe(10);
        expect(innerGrid.width).toBe(200);
        expect(innerGrid.height).toBe(160);
        expect(c1.width).toBe(95);
        expect(c2.x).toBe(105);
        expect(c2.width).toBe(95);

        // 传入内容完全相同的新对象字面量，不应重新标脏
        const spy = vi.spyOn(outer.layoutController, 'markDirty');
        innerGrid.patchProp('layout', { grow: 1 }, { grow: 1 });
        expect(spy).not.toHaveBeenCalled();

        // destroy 清理所有子元素钩子，不再响应后续修改
        const resizeHooksBefore = c1.width;
        expect(resizeHooksBefore).toBe(95);
        outer.destroy();
        expect(outer.layoutController.dirty).toBe(false);
    });

    // 验证中大规模 UI（50 卡片嵌套、200 项列表、500 格背包）单次布局计算与写回性能处于毫秒级
    it('completes 50 nested cards, 200 scroll rows, and 500 grid slots well within frame budget', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        // 1. 200 项列表（模拟 Scroll flex）
        const listBox = new FlexContainer({
            direction: 'column',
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

        const tList0 = performance.now();
        const listRes = listBox.flushLayout();
        const listMs = performance.now() - tList0;
        expect(listRes.contentHeight).toBe(8 + 200 * 40 + 199 * 6 + 8);
        expect(listMs).toBeLessThan(50);

        // 2. 500 格 5 列背包网格
        const bagGrid = new GridContainer({
            columns: repeat(5, '1fr'),
            autoRows: 48,
            gap: 6,
            padding: 10,
            unboundedAxis: 'height'
        });
        bagGrid.patchProp('loc', undefined, [0, 0, 320, 400]);
        for (let i = 0; i < 500; i++) {
            bagGrid.appendChild(new Rect());
        }
        root.appendChild(bagGrid);

        const tGrid0 = performance.now();
        const gridRes = bagGrid.flushLayout();
        const gridMs = performance.now() - tGrid0;
        expect(gridRes.contentHeight).toBe(10 + 100 * 48 + 99 * 6 + 10);
        expect(gridMs).toBeLessThan(80);

        // 3. 50 张双层嵌套 Flex 卡片
        const cards = new FlexContainer({
            direction: 'column',
            gap: 6,
            unboundedAxis: 'height'
        });
        cards.patchProp('loc', undefined, [0, 0, 360, 400]);
        for (let i = 0; i < 50; i++) {
            const card = new FlexContainer({
                direction: 'row',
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
            body.patchProp('layout', undefined, { grow: 1 });
            card.appendChild(icon);
            card.appendChild(body);
            cards.appendChild(card);
        }
        root.appendChild(cards);

        const tNested0 = performance.now();
        cards.flushLayout();
        const nestedMs = performance.now() - tNested0;
        expect(nestedMs).toBeLessThan(50);

        // eslint-disable-next-line no-console
        console.log(
            `[layout-perf] list200=${listMs.toFixed(2)}ms grid500=${gridMs.toFixed(2)}ms nested50=${nestedMs.toFixed(2)}ms`
        );
    });

    // 验证未指定尺寸的嵌套 Flex 与仅设单轴 width 的容器不会因 appendChild/size 默认 200x200 被误锁死宽高
    it('does not leak RenderItem default 200x200 into auto-sized nested flex containers or single-axis width props', () => {
        const root = new FakeRenderRoot();
        registerLayoutElements(root.asRoot());

        const page = new FlexContainer({ direction: 'column', gap: 0 });
        page.patchProp('loc', undefined, [0, 0, 720, 540]);

        const topBar = new FlexContainer({
            direction: 'row',
            justify: 'between',
            align: 'center',
            padding: [10, 14]
        });

        const btn = new FlexContainer({
            direction: 'row',
            justify: 'center',
            align: 'center',
            padding: [6, 12]
        });
        const label = new Rect();
        label.patchProp('width', undefined, 80);
        label.patchProp('height', undefined, 18);
        btn.appendChild(label);
        topBar.appendChild(btn);

        const panel = new FlexContainer({
            direction: 'column',
            padding: 12
        });
        panel.patchProp('width', undefined, 460);
        const content = new Rect();
        content.patchProp('height', undefined, 30);
        panel.appendChild(content);

        page.appendChild(topBar);
        page.appendChild(panel);
        root.appendChild(page);
        root.triggerBeforeRefresh();

        // topBar 未设宽高，在 column 父容器中应拉伸满 720 宽，高度紧贴按钮（18 + 12 + 20 = 50）
        expect(topBar.width).toBe(720);
        expect(topBar.height).toBe(50);

        // btn 紧贴子内容 + padding，不应被锁死为 200x200
        expect(btn.width).toBe(104);
        expect(btn.height).toBe(30);

        // panel 仅设置了 width=460，高度应保持 auto（30 + 24 = 54），不应被默认为 200
        expect(panel.width).toBe(460);
        expect(panel.height).toBe(54);
    });
});
