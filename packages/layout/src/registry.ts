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
import { shallowEqualObject } from './engine';
import {
    Align,
    Edges,
    ILayoutChildProps,
    ILayoutComputeResult,
    ILayoutMeasuredSize,
    InsetEdges,
    LayoutMeasureFn
} from './types';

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

/** 子元素侧载的拍平布局属性 */
const childPropsMap = new WeakMap<IRenderItem, ILayoutChildProps>();
/** 元素通过 props 显式指定的宽高记录（区分默认 200x200） */
const explicitSizeMap = new WeakMap<IRenderItem, IExplicitSizeRecord>();
/** 自定义带约束测量回调 */
const measureFnMap = new WeakMap<IRenderItem, LayoutMeasureFn>();
/** 容器到其布局控制器的映射 */
const controllerMap = new WeakMap<IRenderItem, IManagedLayoutController>();
/** 根渲染器到布局调度器的映射 */
const rootSchedulerMap = new WeakMap<IRenderTreeRoot, RootLayoutScheduler>();

let applyingDepth = 0;
let propHandlersInstalled = false;

/** 判断当前是否处于布局结果写回阶段 */
export function isApplyingLayout(): boolean {
    return applyingDepth > 0;
}

/** 在写回守卫内执行回调，避免布局器改写 size/pos 触发重入标脏 */
export function runApplyingLayout<T>(fn: () => T): T {
    applyingDepth++;
    const result = fn();
    applyingDepth--;
    return result;
}

/** 判断元素是否允许由布局系统改写 size（文字与固有几何图元返回 false） */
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

/** 读取元素的固有尺寸 */
export function getIntrinsicSize(
    item: IRenderItem
): readonly [width: number, height: number] {
    if (item instanceof RenderText || !isResizableItem(item)) {
        return [item.width, item.height];
    }
    if (item instanceof RenderImage && item.image) {
        return [item.image.width, item.image.height];
    }
    return [0, 0];
}

/** 获取子元素侧载的布局属性 */
export function getLayoutChildProps(
    item: IRenderItem
): Readonly<ILayoutChildProps> {
    return childPropsMap.get(item) ?? {};
}

/** 批量设置子元素侧载布局属性 */
export function setLayoutChildProps(
    item: IRenderItem,
    props: Readonly<ILayoutChildProps> | undefined | null
): void {
    const prev = childPropsMap.get(item);
    const next = props ? { ...props } : undefined;
    if (shallowEqualObject(prev, next)) return;
    if (next && Object.keys(next).length > 0) {
        childPropsMap.set(item, next);
    } else {
        childPropsMap.delete(item);
    }
    markParentLayoutDirty(item);
}

/** 更新单个子项布局属性并在变更时标脏父布局 */
function updateChildProp<K extends keyof ILayoutChildProps>(
    item: IRenderItem,
    key: K,
    value: ILayoutChildProps[K]
): void {
    let rec = childPropsMap.get(item);
    const prev = rec?.[key];
    if (prev === value) return;
    if (
        Array.isArray(prev) &&
        Array.isArray(value) &&
        prev.length === value.length &&
        prev.every((v, i) => v === value[i])
    ) {
        return;
    }
    if (!rec) {
        if (value === undefined) return;
        rec = {};
        childPropsMap.set(item, rec);
    }
    if (value === undefined) {
        delete rec[key];
    } else {
        rec[key] = value;
    }
    markParentLayoutDirty(item);
}

/** 获取元素显式指定的宽高记录 */
export function getExplicitSize(
    item: IRenderItem
): Readonly<IExplicitSizeRecord> | undefined {
    return explicitSizeMap.get(item);
}

/** 记录元素显式指定的宽高 */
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

/** 清除元素显式宽高记录中的指定维度 */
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

/** 为自定义元素注册带约束测量函数 */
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

/** 读取元素注册的自定义测量函数 */
export function getItemMeasureFn(
    item: IRenderItem
): LayoutMeasureFn | undefined {
    return measureFnMap.get(item);
}

/** 绑定容器与其布局控制器 */
export function registerLayoutController(
    container: IRenderItem,
    controller: IManagedLayoutController
): void {
    controllerMap.set(container, controller);
}

/** 解除容器与其布局控制器的绑定 */
export function unregisterLayoutController(
    container: IRenderItem,
    controller: IManagedLayoutController
): void {
    if (controllerMap.get(container) === controller) {
        controllerMap.delete(container);
    }
}

/** 获取容器上挂载的布局控制器 */
export function getLayoutController(
    container: IRenderItem
): IManagedLayoutController | undefined {
    return controllerMap.get(container);
}

/** 将所属父布局标记为脏 */
export function markParentLayoutDirty(item: IRenderItem): void {
    const parent = item.parent;
    if (!parent) return;
    controllerMap.get(parent)?.markDirty();
}

/** 查找连续布局子树的最顶层祖先控制器 */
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

/** 根渲染器级别的帧前 / 事件前统一布局调度器 */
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
        let passes = 0;
        while (this.dirtyControllers.size > 0 && passes < 8) {
            passes++;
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
}

/** 将脏布局控制器登记到根渲染器调度器 */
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

/** 从根渲染器调度器中注销控制器 */
export function unscheduleLayoutOnRoot(
    root: IRenderTreeRoot | null,
    controller: IManagedLayoutController
): void {
    if (!root) return;
    rootSchedulerMap.get(root)?.unschedule(controller);
}

/** 同步结算指定根渲染器上所有待排版脏布局 */
export function flushRootLayouts(root: IRenderTreeRoot): void {
    rootSchedulerMap.get(root)?.flushAll();
}

/** 同步结算指定容器所属的布局子树 */
export function flushLayout(item: IRenderItem): ILayoutComputeResult | null {
    const ctrl = controllerMap.get(item);
    if (!ctrl) return null;
    return findTopmostLayoutController(ctrl).flush();
}

/** 向 RenderItem 侧载注册拍平布局属性与尺寸追踪处理器（幂等） */
export function installLayoutPropHandlers(): void {
    if (propHandlersInstalled) return;
    propHandlersInstalled = true;

    RenderItem.registerPropHandler('grow', (item, _prev, next) => {
        updateChildProp(
            item,
            'grow',
            next === undefined || next === null
                ? undefined
                : (next as boolean | number)
        );
    });
    RenderItem.registerPropHandler('alignSelf', (item, _prev, next) => {
        updateChildProp(item, 'alignSelf', next as Align | undefined);
    });
    RenderItem.registerPropHandler('colSpan', (item, _prev, next) => {
        updateChildProp(
            item,
            'colSpan',
            typeof next === 'number' ? next : undefined
        );
    });
    RenderItem.registerPropHandler('rowSpan', (item, _prev, next) => {
        updateChildProp(
            item,
            'rowSpan',
            typeof next === 'number' ? next : undefined
        );
    });
    RenderItem.registerPropHandler('gridCol', (item, _prev, next) => {
        updateChildProp(
            item,
            'gridCol',
            typeof next === 'number' ? next : undefined
        );
    });
    RenderItem.registerPropHandler('gridRow', (item, _prev, next) => {
        updateChildProp(
            item,
            'gridRow',
            typeof next === 'number' ? next : undefined
        );
    });
    RenderItem.registerPropHandler('margin', (item, _prev, next) => {
        updateChildProp(item, 'margin', next as Edges | undefined);
    });
    RenderItem.registerPropHandler('inset', (item, _prev, next) => {
        updateChildProp(item, 'inset', next as InsetEdges | undefined);
    });
    RenderItem.registerPropHandler('collapse', (item, _prev, next) => {
        updateChildProp(
            item,
            'collapse',
            typeof next === 'boolean' ? next : undefined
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

    RenderItem.registerPropHandler('size', (item, _prev, next) => {
        if (typeof next === 'number' && Number.isFinite(next)) {
            recordExplicitSize(item, next, next);
        } else if (Array.isArray(next)) {
            const w = typeof next[0] === 'number' ? next[0] : undefined;
            const h = typeof next[1] === 'number' ? next[1] : undefined;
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
