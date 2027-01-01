import {
    IRenderItem,
    IRenderItemBaseHooks,
    IRenderTreeRoot
} from '@motajs/render';
import { shallowEqualObject, solveGrid, solveStack } from './engine';
import {
    findTopmostLayoutController,
    getExplicitSize,
    getIntrinsicSize,
    getItemMeasureFn,
    getLayoutChildProps,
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
    IGridOptions,
    ILayoutChildInput,
    ILayoutComputeResult,
    ILayoutMeasuredSize,
    IStackOptions,
    UnboundedAxis
} from './types';

export type LayoutCallback = (result: Readonly<ILayoutComputeResult>) => void;

export interface ILayoutControllerBase<
    TOptions extends object
> extends IManagedLayoutController {
    setOptions(options: Readonly<TOptions>): void;
    getOptions(): Readonly<TOptions>;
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
    /** 记录由 collapse=true 隐藏的元素，避免与 Scroll 的视觉 hide() 混淆 */
    private readonly hiddenByLayout: WeakSet<IRenderItem> = new WeakSet();
    private destroyed: boolean = false;
    private lastResult: ILayoutComputeResult = {
        contentWidth: 0,
        contentHeight: 0,
        rects: []
    };
    private lastAppliedW: number | undefined = undefined;
    private lastAppliedH: number | undefined = undefined;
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
                child.addHook(hook);
                this.childHooks.set(child, hook);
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

            const props = getLayoutChildProps(child);
            const explicit = getExplicitSize(child);
            const [intrinsicWidth, intrinsicHeight] = getIntrinsicSize(child);
            const resizable = isResizableItem(child);
            const nestedCtrl = getLayoutController(child);
            const customMeasure = getItemMeasureFn(child);

            const grow =
                props.grow === true
                    ? 1
                    : typeof props.grow === 'number'
                      ? Math.max(0, props.grow)
                      : 0;

            const measure = nestedCtrl
                ? (aw: number | undefined, ah: number | undefined) =>
                      nestedCtrl.measure(aw, ah)
                : customMeasure;

            inputs.push({
                grow,
                alignSelf: props.alignSelf,
                colSpan: props.colSpan ?? 1,
                rowSpan: props.rowSpan ?? 1,
                col: props.gridCol,
                row: props.gridRow,
                margin: props.margin,
                inset: props.inset,
                collapse: !!props.collapse,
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

        let targetW: number | undefined = forcedWidth ?? explicit?.width;
        let targetH: number | undefined = forcedHeight ?? explicit?.height;
        if (unbounded === 'width' || unbounded === 'both') targetW = undefined;
        if (unbounded === 'height' || unbounded === 'both') targetH = undefined;

        const result = this.compute(inputs, targetW, targetH);
        this.dirty = false;
        this.lastAppliedW = forcedWidth;
        this.lastAppliedH = forcedHeight;
        this.lastResult = result;

        runApplyingLayout(() => {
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

                if (input.collapse) {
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

/** 横排布局控制器 */
export class RowLayout extends BaseLayoutController<IStackOptions> {
    protected getUnboundedAxis(): UnboundedAxis {
        return this.options.unboundedAxis ?? 'none';
    }

    protected compute(
        children: readonly ILayoutChildInput[],
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutComputeResult {
        return solveStack(
            children,
            availWidth,
            availHeight,
            'row',
            this.options
        );
    }
}

/** 竖排布局控制器 */
export class ColumnLayout extends BaseLayoutController<IStackOptions> {
    protected getUnboundedAxis(): UnboundedAxis {
        return this.options.unboundedAxis ?? 'none';
    }

    protected compute(
        children: readonly ILayoutChildInput[],
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutComputeResult {
        return solveStack(
            children,
            availWidth,
            availHeight,
            'col',
            this.options
        );
    }
}

/** 网格布局控制器 */
export class GridLayout extends BaseLayoutController<IGridOptions> {
    protected getUnboundedAxis(): UnboundedAxis {
        return this.options.unboundedAxis ?? 'none';
    }

    protected compute(
        children: readonly ILayoutChildInput[],
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutComputeResult {
        return solveGrid(children, availWidth, availHeight, this.options);
    }
}

/** 为任意渲染容器外挂横排布局控制器 */
export function attachRow(
    container: IRenderItem,
    options: Readonly<IStackOptions> = {},
    onLayout?: LayoutCallback
): RowLayout {
    const existing = getLayoutController(container);
    if (existing instanceof RowLayout) {
        existing.setOptions(options);
        if (onLayout !== undefined) existing.setOnLayout(onLayout);
        return existing;
    }
    if (existing) existing.destroy();
    return new RowLayout(container, options, onLayout);
}

/** 为任意渲染容器外挂竖排布局控制器 */
export function attachCol(
    container: IRenderItem,
    options: Readonly<IStackOptions> = {},
    onLayout?: LayoutCallback
): ColumnLayout {
    const existing = getLayoutController(container);
    if (existing instanceof ColumnLayout) {
        existing.setOptions(options);
        if (onLayout !== undefined) existing.setOnLayout(onLayout);
        return existing;
    }
    if (existing) existing.destroy();
    return new ColumnLayout(container, options, onLayout);
}

/** 为任意渲染容器外挂网格布局控制器 */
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
    if (existing) existing.destroy();
    return new GridLayout(container, options, onLayout);
}
