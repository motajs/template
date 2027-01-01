import {
    computed,
    defineComponent,
    nextTick,
    onMounted,
    onUnmounted,
    onUpdated,
    ref,
    shallowRef,
    SlotsType,
    VNode,
    watch
} from 'vue';
import {
    Color,
    Container,
    ElementLocator,
    CustomRenderItem,
    MotaOffscreenCanvas2D,
    IActionEvent,
    IWheelEvent,
    MouseType,
    EventProgress,
    ActionEventMap,
    ActionType,
    CustomContainerPropagateOrigin,
    IRenderItem,
    ICustomContainer,
    IRenderItemBaseHooks
} from '@motajs/render';
import { cosh, CurveMode, linear } from '@motajs/animate';
import { clamp } from 'lodash-es';
import { SetupComponentOptions } from '@motajs/system';
import {
    DefaultProps,
    transitioned,
    useBoxSize,
    useRendererRoot
} from '@motajs/render-vue';
import {
    attachCol,
    attachGrid,
    attachRow,
    ColumnLayout,
    GridLayout,
    IGridOptions,
    isApplyingLayout,
    IStackOptions,
    recordExplicitSize,
    RowLayout
} from '@motajs/layout';

export const enum ScrollDirection {
    Horizontal,
    Vertical
}

export interface ScrollExpose {
    /**
     * 控制滚动条滚动至目标位置
     * @param y 滚动至的目标位置
     * @param time 滚动的动画时长，默认为无动画
     */
    scrollTo(y: number, time?: number): void;

    /**
     * 获取这个滚动条组件最多可以滚动多长
     */
    getScrollLength(): number;

    /**
     * 获取当前滚动条的目标位置
     */
    getScrollPos(): number;
}

export interface ScrollProps extends DefaultProps {
    loc?: ElementLocator;
    hor?: boolean;
    /** 是否不允许滚动 */
    noscroll?: boolean;
    /**
     * 滚动到最下方（最右方）时的填充大小，如果默认的高度计算方式有误，
     * 那么可以调整此参数来修复错误
     */
    padEnd?: number;
    /** 直接为内部滚动内容区启用横排/自动换行排版，同时保持直接子元素的虚拟滚动裁剪 */
    row?: boolean | IStackOptions;
    /** 直接为内部滚动内容区启用竖排排版，同时保持直接子元素的虚拟滚动裁剪 */
    col?: boolean | IStackOptions;
    /** 直接为内部滚动内容区启用 Grid 排版，同时保持直接子元素的虚拟滚动裁剪 */
    grid?: IGridOptions;
}

export type ScrollSlots = SlotsType<{
    default: () => VNode | VNode[];
}>;

const scrollProps = {
    props: [
        'hor',
        'noscroll',
        'loc',
        'size',
        'x',
        'y',
        'width',
        'height',
        'padEnd',
        'row',
        'col',
        'grid'
    ]
} satisfies SetupComponentOptions<ScrollProps, {}, string, ScrollSlots>;

/** 滚动条图示的最短长度 */
const SCROLL_MIN_LENGTH = 20;
/** 滚动条图示的宽度 */
const SCROLL_WIDTH = 10;
/** 判定为拖动内容而非点击的最小位移阈值（像素） */
const DRAG_CLICK_THRESHOLD = 4;
/** 触发滑动惯性的最小松手速度（px/ms） */
const INERTIA_MIN_VELOCITY = 0.12;
/** 滑动惯性计算的速度上限，防止单帧跳变导致过度滑行（px/ms） */
const INERTIA_MAX_VELOCITY = 4;
/** 拖动末帧停顿超过该时长后视为停止拖动，不触发惯性（ms） */
const INERTIA_STALE_MS = 80;
/** 惯性减速度系数，用于由松手速度换算滑行时长（px/ms^2） */
const INERTIA_DECELERATION = 0.003;
/** 惯性滑行基础时长范围（ms） */
const INERTIA_MIN_DURATION = 240;
const INERTIA_MAX_DURATION = 850;
/** cosh(2, EaseOut) 在 t=0 处的初始斜率，用于衔接松手瞬时速度 */
const INERTIA_CURVE_SLOPE = 2.626;

/**
 * 滚动条组件，具有虚拟滚动功能，即在画面外的不渲染。参数参考 {@link ScrollProps}，暴露接口参考 {@link ScrollExpose}
 *
 * ---
 *
 * 使用时，建议使用平铺式布局，即包含很多子元素，而不要用一个 container 将所有内容包裹，
 * 每个子元素的高度（宽度）不建议过大，以更好地通过虚拟滚动优化
 *
 * **推荐写法**：
 * ```tsx
 * <Scroll>
 *   <item />
 *   <item />
 *   ...其他元素
 *   <item />
 *   <item />
 * </Scroll>
 * ```
 * **不推荐**使用这种写法：
 * ```tsx
 * <Scroll>
 *   <container>
 *     <item />
 *   </container>
 * <Scroll>
 * ```
 */
export const Scroll = defineComponent<ScrollProps, {}, string, ScrollSlots>(
    (props, { slots, expose }) => {
        /** 根元素 */
        const root = useRendererRoot()!;

        /** 滚动条的定位 */
        const sp = ref<ElementLocator>([0, 0, 1, 1]);

        const listenedChild: Set<IRenderItem> = new Set();
        const areaMap: Map<IRenderItem, [number, number]> = new Map();
        const outer = shallowRef<Container>();
        const content = shallowRef<Container>();
        const scroll = shallowRef<CustomRenderItem>();
        let layoutController: RowLayout | ColumnLayout | GridLayout | null =
            null;
        let layoutContentLength = 0;

        const scrollAlpha = transitioned(0.5, 100, linear())!;

        const { width, height, explicitLoc } = useBoxSize(outer, props);
        const direction = computed(() =>
            props.hor ? ScrollDirection.Horizontal : ScrollDirection.Vertical
        );
        const scrollColor = computed(() =>
            Color.white.alpha(scrollAlpha.ref.value ?? 0.5).string()
        );
        const padEnd = computed(() => props.padEnd ?? 0);

        watch(scrollColor, () => {
            scroll.value?.update();
        });

        /** 滚动内容的目标位置 */
        let contentTarget = 0;
        /** 滚动条的目标位置 */
        let scrollTarget = 0;
        /** 滚动内容的长度 */
        let maxLength = 0;
        /** 滚动条的长度 */
        let scrollLength = SCROLL_MIN_LENGTH;

        /** 滚动条的当前位置 */
        const scrollPos = transitioned(0, 300, cosh(2, CurveMode.EaseOut))!;
        /** 滚动内容的当前位置 */
        const contentPos = transitioned(0, 300, cosh(2, CurveMode.EaseOut))!;

        //#region 滚动操作

        /** 获取滚动主轴方向的可视区长度 */
        const getViewLength = () =>
            direction.value === ScrollDirection.Horizontal
                ? width.value
                : height.value;

        /**
         * 滚动到目标值
         * @param time 动画时长
         */
        const scrollTo = (y: number, time: number = 0) => {
            const viewLength = getViewLength();
            if (maxLength <= viewLength) {
                contentTarget = 0;
                scrollTarget = 0;
                scrollPos.set(0, time);
                contentPos.set(0, time);
                return;
            }
            const max = maxLength - viewLength;
            const target = clamp(y, 0, max);
            contentTarget = target;
            scrollTarget = (viewLength - scrollLength) * (contentTarget / max);
            if (isNaN(scrollTarget)) scrollTarget = 0;
            scrollPos.set(scrollTarget, time);
            contentPos.set(target, time);
        };

        watch(contentPos.ref, () => {
            checkAllItem();
            content.value?.update();
        });

        watch(scrollPos.ref, () => {
            scroll.value?.update();
        });

        /**
         * 计算一个元素会在画面上显示的区域
         */
        const getArea = (item: IRenderItem, rect: DOMRectReadOnly) => {
            if (direction.value === ScrollDirection.Horizontal) {
                areaMap.set(item, [rect.left - width.value, rect.right]);
            } else {
                areaMap.set(item, [rect.top - height.value, rect.bottom]);
            }
        };

        /**
         * 检查一个元素是否需要显示，不需要则隐藏
         */
        const checkItem = (item: IRenderItem) => {
            if (item.isComment) return;
            const area = areaMap.get(item);
            if (!area) {
                item.show();
                return;
            }
            const [min, max] = area;
            if (contentPos.value > min - 10 && contentPos.value < max + 10) {
                item.show();
            } else {
                item.hide();
            }
        };

        /**
         * 对所有元素执行显示检查
         */
        const checkAllItem = () => {
            content.value?.children.forEach(v => checkItem(v));
        };

        /**
         * 更新容器中的渲染元素状态
         * @param item 渲染元素
         */
        const updateElementStatus = (item: IRenderItem) => {
            const rect = item.getBoundingRect();
            const pad = props.padEnd ?? 0;
            if (item.parent === content.value) {
                if (direction.value === ScrollDirection.Horizontal) {
                    if (rect.right > maxLength - pad) {
                        maxLength = rect.right + pad;
                        updatePosition();
                    }
                } else {
                    if (rect.bottom > maxLength - pad) {
                        maxLength = rect.bottom + pad;
                        updatePosition();
                    }
                }
            } else {
                item.removeHook(transformHook);
                listenedChild.delete(item);
            }
            getArea(item, rect);
            checkItem(item);
            scroll.value?.update();
            content.value?.update();
        };

        /**
         * 当一个元素的矩阵发生变换时执行，检查其显示区域
         */
        const transformHook: IRenderItemBaseHooks = {
            onTransform(item: IRenderItem) {
                if (layoutController && isApplyingLayout()) return;
                updateElementStatus(item);
            },
            onResize(item: IRenderItem) {
                if (layoutController && isApplyingLayout()) return;
                updateElementStatus(item);
            }
        };

        /**
         * 更新滚动条位置
         */
        const updatePosition = (
            viewW: number = width.value,
            viewH: number = height.value
        ) => {
            if (direction.value === ScrollDirection.Horizontal) {
                scrollLength = clamp(
                    (viewW / maxLength) * viewW,
                    SCROLL_MIN_LENGTH,
                    viewW
                );
                const h = props.noscroll ? viewH : viewH - SCROLL_WIDTH;
                sp.value = [0, h, viewW, SCROLL_WIDTH];
                scroll.value?.pos(0, h);
                scroll.value?.size(viewW, SCROLL_WIDTH);
            } else {
                scrollLength = clamp(
                    (viewH / maxLength) * viewH,
                    SCROLL_MIN_LENGTH,
                    viewH
                );
                const w = props.noscroll ? viewW : viewW - SCROLL_WIDTH;
                sp.value = [w, 0, SCROLL_WIDTH, viewH];
                scroll.value?.pos(w, 0);
                scroll.value?.size(SCROLL_WIDTH, viewH);
            }
        };

        /**
         * 当父级布局同步改写 outer 尺寸时，不等 Vue 异步重渲染，立刻把新尺寸传递到 content 与布局控制器，消除首帧闪烁
         */
        const syncOuterSize = (w: number, h: number) => {
            const target = content.value;
            if (target) {
                recordExplicitSize(target, w, h);
                if (target.width !== w || target.height !== h) {
                    target.size(w, h);
                }
                layoutController?.markDirty();
            }
            updatePosition(w, h);
        };

        const outerResizeHook: IRenderItemBaseHooks = {
            onResize(_item, w, h) {
                syncOuterSize(w, h);
            }
        };

        watch(
            outer,
            (next, prev) => {
                prev?.removeHook(outerResizeHook);
                next?.addHook(outerResizeHook);
            },
            { immediate: true }
        );

        let updating = false;

        /**
         * 更新滚动条内容
         */
        const updateScroll = () => {
            if (!content.value || updating) return;
            updating = true;
            nextTick(() => {
                updating = false;
            });
            let max = 0;
            listenedChild.forEach(v => v.removeHook(transformHook));
            listenedChild.clear();
            areaMap.clear();
            content.value.children.forEach(v => {
                if (v.isComment) return;
                const rect = v.getBoundingRect();
                if (direction.value === ScrollDirection.Horizontal) {
                    if (rect.right > max) {
                        max = rect.right;
                    }
                } else {
                    if (rect.bottom > max) {
                        max = rect.bottom;
                    }
                }
                getArea(v, rect);
                if (!listenedChild.has(v)) {
                    v.addHook(transformHook);
                    listenedChild.add(v);
                }
                checkItem(v);
            });
            maxLength = Math.max(
                max + padEnd.value,
                layoutContentLength + padEnd.value,
                10
            );
            updatePosition();
            // 内容高度变化（如切换分组）后立即钳位当前滚动位置，防止滚动条越界或停在空白区
            const viewLength = getViewLength();
            if (maxLength <= viewLength) {
                if (contentTarget !== 0 || scrollTarget !== 0) {
                    scrollTo(0, 0);
                }
            } else {
                const maxScroll = maxLength - viewLength;
                if (contentTarget > maxScroll) {
                    scrollTo(maxScroll, 0);
                } else {
                    scrollTarget =
                        (viewLength - scrollLength) *
                        (contentTarget / maxScroll);
                    if (isNaN(scrollTarget)) scrollTarget = 0;
                    scrollPos.set(scrollTarget, 0);
                }
            }
            scroll.value?.update();
        };

        const syncLayoutController = () => {
            const target = content.value;
            const hasRow = !!props.row;
            const hasCol = !!props.col;
            const hasGrid = !!props.grid;
            if (!target || (!hasRow && !hasCol && !hasGrid)) {
                layoutController?.destroy();
                layoutController = null;
                layoutContentLength = 0;
                return;
            }
            const unboundedAxis =
                direction.value === ScrollDirection.Horizontal
                    ? 'width'
                    : 'height';
            const onLayout = (res: {
                readonly contentWidth: number;
                readonly contentHeight: number;
            }) => {
                layoutContentLength =
                    direction.value === ScrollDirection.Horizontal
                        ? res.contentWidth
                        : res.contentHeight;
                updating = false;
                updateScroll();
            };
            if (hasCol) {
                const opt = typeof props.col === 'object' ? props.col : {};
                layoutController = attachCol(
                    target,
                    {
                        ...opt,
                        unboundedAxis
                    },
                    onLayout
                );
            } else if (hasRow) {
                const opt = typeof props.row === 'object' ? props.row : {};
                layoutController = attachRow(
                    target,
                    {
                        ...opt,
                        unboundedAxis
                    },
                    onLayout
                );
            } else if (props.grid) {
                layoutController = attachGrid(
                    target,
                    {
                        ...props.grid,
                        unboundedAxis
                    },
                    onLayout
                );
            }
            layoutController?.flush();
        };

        watch(
            [
                content,
                () => props.row,
                () => props.col,
                () => props.grid,
                direction,
                width,
                height
            ],
            () => {
                syncLayoutController();
                updateScroll();
            },
            { flush: 'post' }
        );
        watch(() => props.loc, updateScroll);
        onUpdated(() => {
            if (layoutController) {
                if (layoutController.dirty) {
                    layoutController.flush();
                }
            } else {
                updateScroll();
            }
        });
        onMounted(() => {
            syncLayoutController();
            updateScroll();
        });
        onUnmounted(() => {
            outer.value?.removeHook(outerResizeHook);
            layoutController?.destroy();
            layoutController = null;
            listenedChild.forEach(v => v.removeHook(transformHook));
        });

        //#endregion

        //#region 渲染滚动

        const drawScroll = (canvas: MotaOffscreenCanvas2D) => {
            if (props.noscroll) return;
            const ctx = canvas.ctx;
            ctx.lineCap = 'round';
            ctx.lineWidth = 3;
            ctx.strokeStyle = scrollColor.value;
            ctx.beginPath();
            const scroll = scrollPos.value;
            if (direction.value === ScrollDirection.Horizontal) {
                ctx.moveTo(scroll + 5, 5);
                ctx.lineTo(scroll + scrollLength - 5, 5);
            } else {
                ctx.moveTo(5, scroll + 5);
                ctx.lineTo(5, scroll + scrollLength - 5);
            }
            ctx.stroke();
        };

        const renderContent = (
            canvas: MotaOffscreenCanvas2D,
            children: IRenderItem[]
        ) => {
            const ctx = canvas.ctx;
            ctx.save();
            if (direction.value === ScrollDirection.Horizontal) {
                ctx.translate(-contentPos.value, 0);
            } else {
                ctx.translate(0, -contentPos.value);
            }
            children.forEach(v => {
                if (v.hidden) return;
                v.renderContent(canvas);
            });
            ctx.restore();
        };

        //#endregion

        //#region 事件监听

        let identifier = -2;
        let downPos = 0;
        /** 拖动内容时，内容原本所在的位置 */
        let contentBefore = 0;
        /** 本次按下后是否实际拖动了内容，用于松手时抑制误触子元素点击 */
        let dragged = false;
        /** 上一次拖动采样点位置与时间戳，用于估算松手瞬时速度 */
        let lastMovePos = 0;
        let lastMoveTime = 0;
        /** 经过指数平滑的拖动速度（px/ms） */
        let dragVelocity = 0;

        /** 松手后根据拖动速度施加平滑减速惯性，复用现有 cosh EaseOut 过渡曲线 */
        const applyDragInertia = () => {
            if (!dragged) return;
            const elapsed = performance.now() - lastMoveTime;
            if (elapsed > INERTIA_STALE_MS) {
                dragVelocity = 0;
                return;
            }
            const speed = Math.min(
                Math.abs(dragVelocity),
                INERTIA_MAX_VELOCITY
            );
            if (speed < INERTIA_MIN_VELOCITY) {
                dragVelocity = 0;
                return;
            }
            const signedVelocity = Math.sign(dragVelocity) * speed;
            const baseDuration = clamp(
                speed / INERTIA_DECELERATION,
                INERTIA_MIN_DURATION,
                INERTIA_MAX_DURATION
            );
            const delta = (signedVelocity * baseDuration) / INERTIA_CURVE_SLOPE;
            const maxScroll = Math.max(0, maxLength - getViewLength());
            const target = clamp(contentTarget - delta, 0, maxScroll);
            const actualDist = Math.abs(target - contentTarget);
            dragVelocity = 0;
            if (actualDist < 1) return;
            const ratio = actualDist / Math.abs(delta);
            const duration = clamp(baseDuration * ratio, 60, baseDuration);
            scrollTo(target, duration);
        };

        const customPropagate = <T extends ActionType>(
            type: T,
            progress: EventProgress,
            event: ActionEventMap[T],
            _: ICustomContainer,
            origin: CustomContainerPropagateOrigin
        ) => {
            if (type === ActionType.Click && dragged) {
                if (progress === EventProgress.Capture) {
                    dragged = false;
                }
                return;
            }
            if (progress === EventProgress.Capture) {
                if (direction.value === ScrollDirection.Horizontal) {
                    event.offsetX += contentPos.value;
                } else {
                    event.offsetY += contentPos.value;
                }
            }
            origin(type, progress, event);
        };

        const wheelScroll = (delta: number, max: number) => {
            const sign = Math.sign(delta);
            const dx = Math.abs(delta);
            const movement = Math.min(max, dx) * sign;
            scrollTo(contentTarget + movement, dx > 10 ? 300 : 0);
        };

        const wheel = (ev: IWheelEvent) => {
            if (direction.value === ScrollDirection.Horizontal) {
                if (ev.wheelX !== 0) {
                    wheelScroll(ev.wheelX, width.value / 5);
                } else if (ev.wheelY !== 0) {
                    wheelScroll(ev.wheelY, width.value / 5);
                }
            } else {
                wheelScroll(ev.wheelY, height.value / 5);
            }
        };

        const getPos = (ev: IActionEvent, absolute: boolean = false) => {
            if (absolute) {
                if (direction.value === ScrollDirection.Horizontal) {
                    return ev.absoluteX;
                } else {
                    return ev.absoluteY;
                }
            } else {
                if (direction.value === ScrollDirection.Horizontal) {
                    return ev.offsetX;
                } else {
                    return ev.offsetY;
                }
            }
        };

        const down = (ev: IActionEvent) => {
            if (!ev.touch && !(ev.buttons & MouseType.Left)) return;
            // 若列表正处于惯性或滚轮动画中，按下时立即停在当前可见位置，避免跟手跳变
            const currentPos = contentPos.value;
            if (Math.abs(contentTarget - currentPos) > 0.5) {
                scrollTo(currentPos, 0);
            }
            identifier = ev.identifier;
            downPos = getPos(ev, true);
            contentBefore = contentTarget;
            dragged = false;
            lastMovePos = downPos;
            lastMoveTime = performance.now();
            dragVelocity = 0;
        };

        const move = (ev: IActionEvent) => {
            if (ev.identifier !== identifier) return;
            if (!ev.touch && !(ev.buttons & MouseType.Left)) {
                identifier = -2;
                dragVelocity = 0;
                return;
            }
            const pos = getPos(ev, true);
            const now = performance.now();
            const dt = now - lastMoveTime;
            if (dt > 0) {
                const instantVelocity = (pos - lastMovePos) / dt;
                if (dt > INERTIA_STALE_MS) {
                    dragVelocity = instantVelocity;
                } else {
                    dragVelocity = dragVelocity * 0.4 + instantVelocity * 0.6;
                }
                lastMovePos = pos;
                lastMoveTime = now;
            }
            const movement = pos - downPos;
            if (Math.abs(movement) > DRAG_CLICK_THRESHOLD) {
                dragged = true;
            }
            scrollTo(contentBefore - movement, 0);
        };

        const up = (ev: IActionEvent) => {
            if (ev.identifier === identifier) {
                identifier = -2;
                applyDragInertia();
            }
            if (ev.identifier === scrollIdentifier) {
                scrollIdentifier = -2;
                scrollAlpha.set(0.5);
            }
        };

        /** 最初滚动条在哪 */
        let scrollBefore = 0;
        /** 本次拖动滚动条的操作标识符 */
        let scrollIdentifier = -2;
        /** 点击滚动条时，点击位置在平行于滚动条方向的位置 */
        let scrollDownPos = 0;
        /** 是否是点击了滚动条区域中滚动条之外的地方，这样视为类滚轮操作 */
        let scrollMutate = false;
        /** 点击滚动条时，点击位置垂直于滚动条方向的位置 */
        let scrollPin = 0;

        /**
         * 获取点击滚动条时，垂直于滚动条方向的位置
         */
        const getScrollPin = (ev: IActionEvent) => {
            if (direction.value === ScrollDirection.Horizontal) {
                return ev.absoluteY;
            } else {
                return ev.absoluteX;
            }
        };

        const downScroll = (ev: IActionEvent) => {
            scrollBefore = contentTarget;
            scrollIdentifier = ev.identifier;
            const pos = getPos(ev, true);
            // 计算点击在了滚动条的哪个位置
            const offsetPos = getPos(ev);
            const sEnd = scrollPos.value + scrollLength;
            if (offsetPos >= scrollPos.value && offsetPos <= sEnd) {
                scrollDownPos = pos - scrollPos.value;
                scrollMutate = false;
                scrollPin = getScrollPin(ev);
            } else {
                scrollMutate = true;
            }
            scrollAlpha.set(0.9);
        };

        const moveScroll = (ev: IActionEvent) => {
            if (ev.identifier !== scrollIdentifier || scrollMutate) return;
            if (!ev.touch && !(ev.buttons & MouseType.Left)) {
                scrollIdentifier = -2;
                return;
            }
            const pos = getPos(ev, true);
            const scrollPos = pos - scrollDownPos;
            let deltaPin = 0;
            let threshold = 0;
            if (ev.touch) {
                const pin = getScrollPin(ev);
                deltaPin = Math.abs(pin - scrollPin);
                threshold = 200;
            } else {
                const pin = getScrollPin(ev);
                deltaPin = Math.abs(pin - scrollPin);
                threshold = 100;
            }
            if (deltaPin > threshold) {
                scrollTo(scrollBefore, 0);
            } else {
                const pos = (scrollPos / getViewLength()) * maxLength;
                scrollTo(pos, 0);
            }
        };

        const upScroll = (ev: IActionEvent) => {
            scrollAlpha.set(0.7);
            if (!scrollMutate) return;
            const pos = getPos(ev);
            if (pos < scrollPos.value) {
                scrollTo(contentTarget - 50, 300);
            } else {
                scrollTo(contentTarget + 50, 300);
            }
        };

        const enter = () => {
            scrollAlpha.set(0.7);
        };

        const leave = () => {
            scrollAlpha.set(0.5);
        };

        //#endregion

        const hook: IRenderItemBaseHooks = {
            onMoveCapture(ev) {
                move(ev);
                moveScroll(ev);
            },
            onUpCapture(ev) {
                up(ev);
            }
        };

        watch(
            root,
            (value, old) => {
                old?.removeHook(hook);
                value?.addHook(hook);
            },
            { immediate: true }
        );

        onMounted(() => {
            checkAllItem();
        });

        onUnmounted(() => {
            root.value?.removeHook(hook);
        });

        //#region expose 函数

        const getScrollLength = () => {
            return Math.max(0, maxLength - getViewLength());
        };

        const getScrollPos = () => {
            return contentTarget;
        };

        expose<ScrollExpose>({
            scrollTo,
            getScrollLength,
            getScrollPos
        });

        //#endregion

        return () => (
            <container
                ref={outer}
                loc={explicitLoc.value}
                onWheel={wheel}
                nocache
            >
                <container-custom
                    loc={[0, 0, width.value, height.value]}
                    ref={content}
                    onDown={down}
                    render={renderContent}
                    propagate={customPropagate}
                    zIndex={0}
                    onUpdateChildren={updateScroll}
                >
                    {slots.default?.()}
                </container-custom>
                <custom
                    nocache
                    hidden={props.noscroll}
                    loc={sp.value}
                    ref={scroll}
                    render={drawScroll}
                    onDown={downScroll}
                    onUp={upScroll}
                    zIndex={10}
                    onEnter={enter}
                    onLeave={leave}
                ></custom>
            </container>
        );
    },
    scrollProps
);
