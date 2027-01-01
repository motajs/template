import {
    IRenderItem,
    IRenderItemBaseHooks,
    IRenderTreeRoot
} from '@motajs/render';
import { computeFlexLayout } from './engine/flex';
import { computeGridLayout } from './engine/grid';
import { shallowEqualObject } from './engine/utils';
import {
    findTopmostLayoutController,
    getExplicitSize,
    getIntrinsicSize,
    getItemLayoutStyle,
    getItemMeasureFn,
    getLayoutController,
    IManagedLayoutController,
    installLayoutPropHandlers,
    isApplyingLayout,
    isResizableItem,
    markParentLayoutDirty,
    registerLayoutController,
    runApplyingLayout,
    scheduleLayoutOnRoot,
    unregisterLayoutController,
    unscheduleLayoutOnRoot
} from './registry';
import {
    IFlexOptions,
    IGridOptions,
    ILayoutChildInput,
    ILayoutComputeResult,
    ILayoutMeasuredSize,
    UnboundedAxis
} from './types';

export type LayoutCallback = (result: Readonly<ILayoutComputeResult>) => void;

export interface ILayoutControllerBase<
    TOptions extends object
> extends IManagedLayoutController {
    /** 更新布局配置并按需标脏 */
    setOptions(options: Readonly<TOptions>): void;
    /** 获取当前布局配置只读引用 */
    getOptions(): Readonly<TOptions>;
    /** 设置每次布局写回完成后的回调（例如供 Scroll 同步内容总长） */
    setOnLayout(callback?: LayoutCallback): void;
}

abstract class BaseLayoutController<
    TOptions extends object
> implements ILayoutControllerBase<TOptions> {
    dirty: boolean = true;

    protected options: Readonly<TOptions>;
    protected onLayoutCallback?: LayoutCallback;

    private readonly containerHook: IRenderItemBaseHooks;
    private readonly childHooks: Map<IRenderItem, IRenderItemBaseHooks> =
        new Map();
    /** 记录由 `display: 'none'` 触发隐藏的元素，避免与外部 `Scroll` 的 `hide()` 混淆 */
    private readonly hiddenByLayout: WeakSet<IRenderItem> = new WeakSet();
    private destroyed: boolean = false;
    private lastResult: ILayoutComputeResult = {
        contentWidth: 0,
        contentHeight: 0,
        rects: []
    };
    /** 最近一次父布局强制传入并已写回的尺寸，用于在未标脏时 O(1) 跳过重复排版 */
    private lastAppliedW: number | undefined = undefined;
    private lastAppliedH: number | undefined = undefined;
    /** 2 槽无分配测量缓存（同帧内父级多次探测同约束时直接命中，标脏即清空） */
    private m1Valid: boolean = false;
    private m1W: number | undefined = undefined;
    private m1H: number | undefined = undefined;
    private m1Res: ILayoutMeasuredSize = { width: 0, height: 0 };
    private m2Valid: boolean = false;
    private m2W: number | undefined = undefined;
    private m2H: number | undefined = undefined;
    private m2Res: ILayoutMeasuredSize = { width: 0, height: 0 };

    constructor(
        readonly container: IRenderItem,
        options: Readonly<TOptions>,
        onLayout?: LayoutCallback
    ) {
        installLayoutPropHandlers();
        this.options = { ...options };
        this.onLayoutCallback = onLayout;

        registerLayoutController(container, this);

        this.containerHook = {
            onUpdateChildren: () => {
                this.syncChildHooks();
                this.markDirty();
            },
            onResize: () => {
                if (isApplyingLayout()) return;
                this.markDirty();
            },
            onConnected: (root: IRenderTreeRoot) => {
                if (this.dirty) {
                    scheduleLayoutOnRoot(root, this);
                }
            },
            onDisconnected: (prevRoot: IRenderTreeRoot) => {
                unscheduleLayoutOnRoot(prevRoot, this);
            },
            onDestroyed: () => {
                this.destroy();
            }
        };

        this.container.addHook(this.containerHook);
        this.syncChildHooks();
        this.markDirty();
    }

    protected abstract getUnboundedAxis(): UnboundedAxis;

    protected abstract compute(
        children: readonly ILayoutChildInput[],
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutComputeResult;

    setOptions(options: Readonly<TOptions>): void {
        if (shallowEqualObject(this.options, options)) return;
        this.options = { ...options };
        this.markDirty();
    }

    getOptions(): Readonly<TOptions> {
        return this.options;
    }

    setOnLayout(callback?: LayoutCallback): void {
        this.onLayoutCallback = callback;
    }

    markDirty(): void {
        if (this.destroyed) return;
        this.dirty = true;
        this.lastAppliedW = undefined;
        this.lastAppliedH = undefined;
        this.m1Valid = false;
        this.m2Valid = false;
        // 向上冒泡标脏，使嵌套布局子树由最顶层统一重排
        markParentLayoutDirty(this.container);
        const root = this.container.root;
        if (root) {
            scheduleLayoutOnRoot(root, this);
        }
    }

    private syncChildHooks(): void {
        const currentSet = new Set<IRenderItem>();
        for (const child of this.container.children) {
            if (child.isComment) continue;
            currentSet.add(child);
            if (!this.childHooks.has(child)) {
                const target = child;
                const hook: IRenderItemBaseHooks = {
                    onResize: () => {
                        if (isApplyingLayout()) return;
                        this.markDirty();
                    },
                    onAnchorChange: () => {
                        if (isApplyingLayout()) return;
                        this.markDirty();
                    }
                };
                target.addHook(hook);
                this.childHooks.set(target, hook);
            }
        }
        for (const [oldChild, hook] of this.childHooks) {
            if (!currentSet.has(oldChild)) {
                oldChild.removeHook(hook);
                this.childHooks.delete(oldChild);
            }
        }
    }

    private collectChildren(): {
        readonly items: IRenderItem[];
        readonly inputs: ILayoutChildInput[];
    } {
        const items: IRenderItem[] = [];
        const inputs: ILayoutChildInput[] = [];

        for (const child of this.container.children) {
            if (child.isComment) continue;
            items.push(child);

            const style = getItemLayoutStyle(child);
            const explicit = getExplicitSize(child);
            const [intrinsicWidth, intrinsicHeight] = getIntrinsicSize(child);
            const resizable = isResizableItem(child);
            const nestedCtrl = getLayoutController(child);
            const customMeasure = getItemMeasureFn(child);

            const measure = nestedCtrl
                ? (aw: number | undefined, ah: number | undefined) =>
                      nestedCtrl.measure(aw, ah)
                : customMeasure;

            inputs.push({
                style,
                explicitWidth: explicit?.width,
                explicitHeight: explicit?.height,
                intrinsicWidth,
                intrinsicHeight,
                resizable,
                measure
            });
        }

        return { items, inputs };
    }

    measure(
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutMeasuredSize {
        if (
            this.m1Valid &&
            this.m1W === availWidth &&
            this.m1H === availHeight
        ) {
            return this.m1Res;
        }
        if (
            this.m2Valid &&
            this.m2W === availWidth &&
            this.m2H === availHeight
        ) {
            return this.m2Res;
        }
        const { inputs } = this.collectChildren();
        const result = this.compute(inputs, availWidth, availHeight);
        const measured: ILayoutMeasuredSize = {
            width: result.contentWidth,
            height: result.contentHeight
        };
        if (!this.m1Valid) {
            this.m1Valid = true;
            this.m1W = availWidth;
            this.m1H = availHeight;
            this.m1Res = measured;
        } else {
            this.m2Valid = true;
            this.m2W = availWidth;
            this.m2H = availHeight;
            this.m2Res = measured;
        }
        return measured;
    }

    applyLayout(
        forcedWidth?: number,
        forcedHeight?: number
    ): ILayoutComputeResult {
        if (this.destroyed) return this.lastResult;
        if (
            !this.dirty &&
            forcedWidth !== undefined &&
            forcedHeight !== undefined &&
            forcedWidth === this.lastAppliedW &&
            forcedHeight === this.lastAppliedH
        ) {
            return this.lastResult;
        }

        this.syncChildHooks();
        const { items, inputs } = this.collectChildren();

        const explicit = getExplicitSize(this.container);
        const unbounded = this.getUnboundedAxis();

        // 若未由父布局强制指定尺寸，则有显式宽高用显式宽高，否则若非 auto 轴则按当前尺寸/undefined 计算
        let targetW: number | undefined = forcedWidth ?? explicit?.width;
        let targetH: number | undefined = forcedHeight ?? explicit?.height;
        if (unbounded === 'width' || unbounded === 'both') {
            targetW = undefined;
        }
        if (unbounded === 'height' || unbounded === 'both') {
            targetH = undefined;
        }

        const result = this.compute(inputs, targetW, targetH);
        this.dirty = false;
        this.lastAppliedW = forcedWidth;
        this.lastAppliedH = forcedHeight;
        this.lastResult = result;

        runApplyingLayout(() => {
            // 若容器自身未显式指定尺寸且未处于父布局强制/滚动无界轴，自动贴合内容宽高
            if (forcedWidth === undefined && forcedHeight === undefined) {
                const nextW =
                    unbounded === 'width' || unbounded === 'both'
                        ? this.container.width
                        : (explicit?.width ?? result.contentWidth);
                const nextH =
                    unbounded === 'height' || unbounded === 'both'
                        ? this.container.height
                        : (explicit?.height ?? result.contentHeight);
                if (
                    nextW !== this.container.width ||
                    nextH !== this.container.height
                ) {
                    this.container.size(nextW, nextH);
                }
            }

            for (let i = 0; i < items.length; i++) {
                const child = items[i];
                const input = inputs[i];
                const rect = result.rects[i];

                if (input.style.display === 'none') {
                    if (!child.hidden) {
                        child.hide();
                        this.hiddenByLayout.add(child);
                    }
                    continue;
                }

                if (this.hiddenByLayout.has(child)) {
                    this.hiddenByLayout.delete(child);
                    child.show();
                }

                const resizable = input.resizable;
                if (resizable) {
                    if (
                        child.width !== rect.width ||
                        child.height !== rect.height
                    ) {
                        child.size(rect.width, rect.height);
                    }
                }

                const effW = resizable ? rect.width : child.width;
                const effH = resizable ? rect.height : child.height;
                const posX = rect.x + child.anchorX * effW;
                const posY = rect.y + child.anchorY * effH;
                if (child.x !== posX || child.y !== posY) {
                    child.pos(posX, posY);
                }

                const nestedCtrl = getLayoutController(child);
                if (nestedCtrl) {
                    nestedCtrl.applyLayout(rect.width, rect.height);
                }
            }
        });

        this.onLayoutCallback?.(result);
        return result;
    }

    flush(): ILayoutComputeResult {
        const top = findTopmostLayoutController(this);
        if (top !== this) {
            top.applyLayout();
            return this.lastResult;
        }
        return this.applyLayout();
    }

    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        this.container.removeHook(this.containerHook);
        for (const [child, hook] of this.childHooks) {
            child.removeHook(hook);
        }
        this.childHooks.clear();
        unscheduleLayoutOnRoot(this.container.root, this);
        unregisterLayoutController(this.container, this);
    }
}

/**
 * 可挂载到任意 `Container` / `CustomContainer` 上的 Flex 布局控制器
 */
export class FlexLayout extends BaseLayoutController<IFlexOptions> {
    protected getUnboundedAxis(): UnboundedAxis {
        return this.options.unboundedAxis ?? 'none';
    }

    protected compute(
        children: readonly ILayoutChildInput[],
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutComputeResult {
        return computeFlexLayout(
            children,
            availWidth,
            availHeight,
            this.options
        );
    }
}

/**
 * 可挂载到任意 `Container` / `CustomContainer` 上的 Grid 布局控制器
 */
export class GridLayout extends BaseLayoutController<IGridOptions> {
    protected getUnboundedAxis(): UnboundedAxis {
        return this.options.unboundedAxis ?? 'none';
    }

    protected compute(
        children: readonly ILayoutChildInput[],
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutComputeResult {
        return computeGridLayout(
            children,
            availWidth,
            availHeight,
            this.options
        );
    }
}

/**
 * 为任意渲染容器外挂 Flex 布局控制器（常用于 `CustomContainer` / `Scroll` 或命令式代码）
 */
export function attachFlex(
    container: IRenderItem,
    options: Readonly<IFlexOptions> = {},
    onLayout?: LayoutCallback
): FlexLayout {
    const existing = getLayoutController(container);
    if (existing instanceof FlexLayout) {
        existing.setOptions(options);
        if (onLayout !== undefined) existing.setOnLayout(onLayout);
        return existing;
    }
    if (existing) {
        existing.destroy();
    }
    return new FlexLayout(container, options, onLayout);
}

/**
 * 为任意渲染容器外挂 Grid 布局控制器（常用于 `CustomContainer` / `Scroll` 或命令式代码）
 */
export function attachGrid(
    container: IRenderItem,
    options: Readonly<IGridOptions> = {},
    onLayout?: LayoutCallback
): GridLayout {
    const existing = getLayoutController(container);
    if (existing instanceof GridLayout) {
        existing.setOptions(options);
        if (onLayout !== undefined) existing.setOnLayout(onLayout);
        return existing;
    }
    if (existing) {
        existing.destroy();
    }
    return new GridLayout(container, options, onLayout);
}
