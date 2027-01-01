import {
    BezierCurve,
    Circle,
    Ellipse,
    IRenderItem,
    IRenderItemBaseHooks,
    IRenderTreeRoot,
    Line,
    Path,
    QuadraticCurve,
    RenderImage,
    RenderItem,
    RenderText
} from '@motajs/render';
import {
    ILayoutComputeResult,
    ILayoutItemStyle,
    ILayoutMeasuredSize,
    LayoutMeasureFn
} from './types';
import { normalizeItemStyle, shallowEqualObject } from './engine/utils';

export interface IExplicitSizeRecord {
    width?: number;
    height?: number;
}

export interface IManagedLayoutController {
    readonly container: IRenderItem;
    readonly dirty: boolean;
    markDirty(): void;
    measure(
        availWidth: number | undefined,
        availHeight: number | undefined
    ): ILayoutMeasuredSize;
    applyLayout(
        forcedWidth?: number,
        forcedHeight?: number
    ): ILayoutComputeResult;
    flush(): ILayoutComputeResult;
    destroy(): void;
}

/** 子元素侧载的 `layout` 样式表 */
const itemStyleMap = new WeakMap<IRenderItem, Readonly<ILayoutItemStyle>>();
/** 元素通过 props 或外部 `size()` 显式指定的宽高记录（区分默认 200x200） */
const explicitSizeMap = new WeakMap<IRenderItem, IExplicitSizeRecord>();
/** 自定义带约束测量回调（供宽定高富文本等特殊元素接入） */
const measureFnMap = new WeakMap<IRenderItem, LayoutMeasureFn>();
/** 容器到其布局控制器的映射 */
const controllerMap = new WeakMap<IRenderItem, IManagedLayoutController>();
/** 根渲染器到布局调度器的映射 */
const rootSchedulerMap = new WeakMap<IRenderTreeRoot, RootLayoutScheduler>();

/** 写回阶段重入深度，> 0 时屏蔽由布局器自身 `size()`/`pos()` 引起的二次标脏 */
let applyingDepth = 0;
let propHandlersInstalled = false;

/**
 * 判断当前是否正处于布局结果写回阶段
 */
export function isApplyingLayout(): boolean {
    return applyingDepth > 0;
}

/**
 * 在写回守卫内执行回调，避免布局器写回 `size()` 时重入标脏
 */
export function runApplyingLayout<T>(fn: () => T): T {
    applyingDepth++;
    const result = fn();
    applyingDepth--;
    return result;
}

/**
 * 判断元素是否支持由布局系统改写 `size()`（固有尺寸叶节点返回 `false`）
 */
export function isResizableItem(item: IRenderItem): boolean {
    if (
        item instanceof RenderText ||
        item instanceof Circle ||
        item instanceof Ellipse ||
        item instanceof Line ||
        item instanceof BezierCurve ||
        item instanceof QuadraticCurve ||
        item instanceof Path
    ) {
        return false;
    }
    return true;
}

/**
 * 读取元素的固有尺寸（用于 `auto` 尺寸计算）
 */
export function getIntrinsicSize(
    item: IRenderItem
): readonly [width: number, height: number] {
    if (item instanceof RenderText) {
        return [item.width, item.height];
    }
    if (!isResizableItem(item)) {
        return [item.width, item.height];
    }
    if (item instanceof RenderImage && item.image) {
        return [item.image.width, item.image.height];
    }
    return [0, 0];
}

/**
 * 获取元素侧载的 `layout` 样式
 */
export function getItemLayoutStyle(
    item: IRenderItem
): Readonly<ILayoutItemStyle> {
    return itemStyleMap.get(item) ?? {};
}

/**
 * 以编程方式为任意元素设置侧载 `layout` 样式，并通知所属父布局标脏
 */
export function setItemLayoutStyle(
    item: IRenderItem,
    style: Readonly<ILayoutItemStyle> | undefined | null
): void {
    const prev = itemStyleMap.get(item);
    const next = style ? normalizeItemStyle(style) : undefined;
    if (shallowEqualObject(prev, next)) return;
    if (next && Object.keys(next).length > 0) {
        itemStyleMap.set(item, next);
    } else {
        itemStyleMap.delete(item);
    }
    markParentLayoutDirty(item);
}

/**
 * 获取元素显式指定的宽高记录
 */
export function getExplicitSize(
    item: IRenderItem
): Readonly<IExplicitSizeRecord> | undefined {
    return explicitSizeMap.get(item);
}

/**
 * 记录元素被外部显式设定的宽高（内部使用）
 */
export function recordExplicitSize(
    item: IRenderItem,
    width?: number,
    height?: number
): void {
    let rec = explicitSizeMap.get(item);
    if (!rec) {
        rec = {};
        explicitSizeMap.set(item, rec);
    }
    if (width !== undefined) rec.width = width;
    if (height !== undefined) rec.height = height;
}

/**
 * 清除元素显式宽高记录中的指定维度
 */
export function clearExplicitSize(
    item: IRenderItem,
    clearW: boolean,
    clearH: boolean
): void {
    const rec = explicitSizeMap.get(item);
    if (!rec) return;
    if (clearW) rec.width = undefined;
    if (clearH) rec.height = undefined;
}

/**
 * 为自定义元素注册带约束测量函数（如多行换行富文本），返回取消注册函数
 */
export function setItemMeasureFn(
    item: IRenderItem,
    fn: LayoutMeasureFn | null
): void {
    if (fn) {
        measureFnMap.set(item, fn);
    } else {
        measureFnMap.delete(item);
    }
    markParentLayoutDirty(item);
}

/**
 * 读取元素注册的自定义测量函数
 */
export function getItemMeasureFn(
    item: IRenderItem
): LayoutMeasureFn | undefined {
    return measureFnMap.get(item);
}

/**
 * 绑定容器与其布局控制器
 */
export function registerLayoutController(
    container: IRenderItem,
    controller: IManagedLayoutController
): void {
    controllerMap.set(container, controller);
}

/**
 * 解除容器与其布局控制器的绑定
 */
export function unregisterLayoutController(
    container: IRenderItem,
    controller: IManagedLayoutController
): void {
    if (controllerMap.get(container) === controller) {
        controllerMap.delete(container);
    }
}

/**
 * 获取指定容器上挂载的布局控制器
 */
export function getLayoutController(
    container: IRenderItem
): IManagedLayoutController | undefined {
    return controllerMap.get(container);
}

/**
 * 若某元素的父容器挂载了布局控制器，则将父布局标记为脏
 */
export function markParentLayoutDirty(item: IRenderItem): void {
    const parent = item.parent;
    if (!parent) return;
    const ctrl = controllerMap.get(parent);
    if (ctrl) {
        ctrl.markDirty();
    }
}

/**
 * 向上查找给定布局控制器所在连续布局子树的最顶层祖先控制器
 */
export function findTopmostLayoutController(
    controller: IManagedLayoutController
): IManagedLayoutController {
    let top = controller;
    let parent = top.container.parent;
    while (parent) {
        const parentCtrl = controllerMap.get(parent);
        if (!parentCtrl) break;
        top = parentCtrl;
        parent = parent.parent;
    }
    return top;
}

/**
 * 根渲染器级别的帧前/事件前统一布局调度器
 */
class RootLayoutScheduler {
    private readonly dirtyControllers: Set<IManagedLayoutController> =
        new Set();
    private readonly hook: IRenderItemBaseHooks;

    constructor(private readonly root: IRenderTreeRoot) {
        this.hook = {
            onBeforeRefresh: () => {
                this.flushAll();
            },
            onBeforeDispatchAction: () => {
                this.flushAll();
            },
            onDestroyed: () => {
                this.dirtyControllers.clear();
                rootSchedulerMap.delete(this.root);
            }
        };
        this.root.addHook(this.hook);
    }

    schedule(controller: IManagedLayoutController): void {
        this.dirtyControllers.add(controller);
    }

    unschedule(controller: IManagedLayoutController): void {
        this.dirtyControllers.delete(controller);
    }

    flushAll(): void {
        if (this.dirtyControllers.size === 0) return;

        // 收集去重后的最顶层脏布局根，自顶向下一次完成整棵布局子树
        const roots = new Set<IManagedLayoutController>();
        for (const ctrl of this.dirtyControllers) {
            roots.add(findTopmostLayoutController(ctrl));
        }
        this.dirtyControllers.clear();

        for (const top of roots) {
            if (top.dirty) {
                top.applyLayout();
            }
        }
    }
}

/**
 * 将脏布局控制器登记到其根渲染器的统一调度器中
 */
export function scheduleLayoutOnRoot(
    root: IRenderTreeRoot,
    controller: IManagedLayoutController
): void {
    let scheduler = rootSchedulerMap.get(root);
    if (!scheduler) {
        scheduler = new RootLayoutScheduler(root);
        rootSchedulerMap.set(root, scheduler);
    }
    scheduler.schedule(controller);
}

/**
 * 从根渲染器调度器中注销指定布局控制器
 */
export function unscheduleLayoutOnRoot(
    root: IRenderTreeRoot | null,
    controller: IManagedLayoutController
): void {
    if (!root) return;
    rootSchedulerMap.get(root)?.unschedule(controller);
}

/**
 * 立刻同步结算指定根渲染器上全部待排版的脏布局
 */
export function flushRootLayouts(root: IRenderTreeRoot): void {
    rootSchedulerMap.get(root)?.flushAll();
}

/**
 * 立刻同步结算指定元素所属的布局子树（方便单测或需立即读取坐标的场景）
 */
export function flushLayout(item: IRenderItem): ILayoutComputeResult | null {
    const ctrl = controllerMap.get(item);
    if (!ctrl) return null;
    return findTopmostLayoutController(ctrl).flush();
}

/**
 * 向 `RenderItem` 侧载注册 `'layout'` / `'width'` / `'height'` / `'loc'` 属性处理器（幂等）
 */
export function installLayoutPropHandlers(): void {
    if (propHandlersInstalled) return;
    propHandlersInstalled = true;

    RenderItem.registerPropHandler('layout', (item, _prev, next) => {
        setItemLayoutStyle(
            item,
            next as Readonly<ILayoutItemStyle> | undefined | null
        );
    });

    RenderItem.registerPropHandler('width', (item, _prev, next) => {
        if (typeof next === 'number' && Number.isFinite(next)) {
            recordExplicitSize(item, next, undefined);
        } else {
            clearExplicitSize(item, true, false);
        }
        controllerMap.get(item)?.markDirty();
        markParentLayoutDirty(item);
    });

    RenderItem.registerPropHandler('height', (item, _prev, next) => {
        if (typeof next === 'number' && Number.isFinite(next)) {
            recordExplicitSize(item, undefined, next);
        } else {
            clearExplicitSize(item, false, true);
        }
        controllerMap.get(item)?.markDirty();
        markParentLayoutDirty(item);
    });

    RenderItem.registerPropHandler('loc', (item, _prev, next) => {
        if (Array.isArray(next)) {
            const w = typeof next[2] === 'number' ? next[2] : undefined;
            const h = typeof next[3] === 'number' ? next[3] : undefined;
            if (w !== undefined || h !== undefined) {
                recordExplicitSize(item, w, h);
            }
            if (w === undefined || h === undefined) {
                clearExplicitSize(item, w === undefined, h === undefined);
            }
        } else {
            clearExplicitSize(item, true, true);
        }
        controllerMap.get(item)?.markDirty();
        markParentLayoutDirty(item);
    });
}
