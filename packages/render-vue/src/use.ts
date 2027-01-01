import {
    ElementLocator,
    IRenderItem,
    IRenderItemBaseHooks,
    IRenderTreeRoot,
    MotaRenderer,
    RenderItem
} from '@motajs/render';
import {
    ComponentInternalInstance,
    computed,
    ComputedRef,
    getCurrentInstance,
    onMounted,
    onUnmounted,
    onUpdated,
    Ref,
    ref,
    shallowRef,
    watch
} from 'vue';
import {
    IExcitable,
    IAnimater,
    ITransition,
    Animater,
    IExcitation,
    Transition,
    excited,
    ExcitationCurve,
    IAnimatable
} from '@motajs/animate';
import {
    DefaultProps,
    ICycledTransitionController,
    ITransitionedController
} from './types';

//#region 函数功能接口

/**
 * 尝试从不同的路径获取当前挂载至的根元素
 * @param instance 组件实例对象
 */
function tryGetRoot(
    instance: ComponentInternalInstance
): IRenderTreeRoot | null {
    const root = instance.root.vnode.el;
    if (root instanceof RenderItem) {
        if (root.parent instanceof MotaRenderer) {
            return root.parent;
        } else if (root.root) {
            return root.root;
        }
    }
    const currEl = instance.proxy?.$el;
    if (currEl instanceof RenderItem) {
        return currEl.root;
    }
    const appEl = instance.appContext.app._container;
    if (appEl instanceof MotaRenderer) {
        return appEl;
    }

    return null;
}

/**
 * 尝试获取当前组件的根渲染元素，若无法找到可能存在的根元素，则返回 `null`。
 * 仅允许在组件的 `setup` 或其生命周期钩子中调用，否则一定返回 `null`。
 *
 * ```ts
 * const root = useRootRenderer()!;
 * const ex = root.excitation; // 例如从根元素获取激励源
 * ```
 */
export function useRendererRoot(): Readonly<Ref<IRenderTreeRoot | null>> {
    const ret = shallowRef<IRenderTreeRoot | null>(null);
    const instance = getCurrentInstance();
    if (!instance) {
        ret.value = null;
        return ret;
    }

    ret.value = tryGetRoot(instance);

    if (!instance.isUnmounted) {
        onUpdated(() => {
            ret.value = tryGetRoot(getCurrentInstance()!);
        });
        if (!instance.isMounted) {
            onMounted(() => {
                ret.value = tryGetRoot(getCurrentInstance()!);
            });
        }
    }

    return ret;
}

/**
 * 当根元素被激励时同时激励传入的被激励对象，仅可在组件的 `setup` 或其生命周期钩子（如 `onMounted`）中使用。
 * 在组件内需要每帧执行时务必使用此接口，否则可能会导致激励对象没有被正确删除，出现内存泄漏问题。在组件外调用此方法无效。
 *
 * ```ts
 * let curr = 0;
 * const excitable: IExcitable = {
 *   excited(time) { curr = time; }
 * }
 * onExcited(excitable);
 * ```
 * @param excitable 要执行的被激励对象
 */
export function onExcited(excitable: IExcitable<number>): void {
    const instance = getCurrentInstance();
    if (!instance) return;
    const renderer = useRendererRoot();
    let num: number = -1;
    watch(
        renderer,
        (value, old) => {
            old?.removeExcitable(num);
            if (value) {
                num = value.delegateExcitable(excitable);
            }
        },
        { immediate: true }
    );
    if (!instance.isUnmounted) {
        onUnmounted(() => {
            renderer.value?.removeExcitable(num);
        });
    }
}

/**
 * 当根元素被激励时同时执行传入的激励函数，仅可在组件的 `setup` 或其生命周期钩子（如 `onMounted`）中使用。
 * 在组件内需要每帧执行时务必使用此接口，否则可能会导致激励对象没有被正确删除，出现内存泄漏问题。在组件外调用此方法无效。
 *
 * ```ts
 * let curr = 0;
 * const func = (time: number) => void (curr += time);
 * onExcitedFunc(func);
 * ```
 * @param excitable 要执行的激励函数
 */
export function onExcitedFunc(func: (time: number) => void): void {
    onExcited(excited(func));
}

/**
 * 创建一个受指定激励源激励（一般为根渲染器的激励源）的动画执行器，仅可在组件的 `setup` 或其声明周期钩子中使用。
 * 如果不传入动画对象，那么当当前组件被卸载时，会一并把内部创建的动画对象销毁，此后不能再使用此动画对象。
 * 在组件中建议使用此方法来获取动画器，否则可能会导致动画器没有被正确销毁，出现内存泄漏问题。
 *
 * ```ts
 * const obj = ref(0);
 * const anim = useAnimater()!;
 * anim.animate(obj).to(100, 1000);
 * ```
 * @param anim 手动指定动画对象，不传时会自动创建
 * @param excitation 手动指定激励源，不传时会使用根渲染器的激励源
 */
export function useAnimater(
    anim?: IAnimater,
    excitation?: IExcitation<number>
): IAnimater | null {
    const instance = getCurrentInstance();
    if (!instance) return null;
    const renderer = useRendererRoot();
    const animater = anim ?? new Animater();
    watch(
        renderer,
        value => {
            const ex = excitation ?? value?.excitation;
            if (ex) animater.bindExcitation(ex);
            else animater.unbindExcitation();
        },
        { immediate: true }
    );
    if (!instance.isUnmounted) {
        onUnmounted(() => {
            animater.unbindExcitation();
            if (!anim) animater.destroy();
        });
    }
    return animater;
}

/**
 * 创建一个受指定激励源激励（一般为根渲染器的激励源）的渐变执行器，仅可在组件的 `setup` 或其声明周期钩子中使用。
 * 如果不传入渐变对象，那么当当前组件被卸载时，会一并把内部创建的渐变对象销毁，此后不能再使用此渐变对象。
 * 在组件中建议使用此方法来获取渐变对象，否则可能会导致渐变对象没有被正确销毁，出现内存泄漏问题。
 *
 * ```ts
 * const obj = ref(0);
 * const anim = useAnimater()!;
 * anim.transition(obj).to(100, 1000);
 * ```
 * @param anim 手动指定动画对象，不传时会自动创建
 * @param excitation 手动指定激励源，不传时会使用根渲染器的激励源
 */
export function useTransition(
    tran?: ITransition,
    excitation?: IExcitation<number>
): ITransition | null {
    const instance = getCurrentInstance();
    if (!instance) return null;
    const renderer = useRendererRoot();
    const transition = tran ?? new Transition();
    watch(
        renderer,
        value => {
            const ex = excitation ?? value?.excitation;
            if (ex) transition.bindExcitation(ex);
            else transition.unbindExcitation();
        },
        { immediate: true }
    );
    if (!instance.isUnmounted) {
        onUnmounted(() => {
            transition.unbindExcitation();
            if (!tran) transition.destroy();
        });
    }
    return transition;
}

const transitionMap: Map<IRenderTreeRoot, ITransition> = new Map();

/**
 * 获取专供 `transitioned` 和 `transitionedColor` 使用的渐变对象
 */
function getGlobalTransition(): ComputedRef<ITransition | null> {
    const renderer = useRendererRoot();
    const tran = computed(() => {
        if (renderer.value) {
            const transition = transitionMap.getOrInsertComputed(
                renderer.value,
                () => {
                    // 在这里添加副作用以在根元素被销毁时一并删除渐变对象
                    const pin = renderer.value!;
                    const hook: IRenderItemBaseHooks = {
                        onDestroyed() {
                            transitionMap.delete(pin);
                        }
                    };
                    pin.addHook(hook);
                    return new Transition();
                }
            );
            transition.bindExcitation(renderer.value.excitation);
            return transition;
        } else {
            return null;
        }
    });
    return tran;
}

/**
 * 创建一个渐变数值，当数值发生变化时会缓慢变化值目标值而非突变，只可以用于组件内，不可用于组件外
 * ```tsx
 * const value = transitioned(10, 300, linear()); // 创建渐变，初始值为 10，渐变时长 300ms，线性变化
 * value.set(100); // 渐变至 100
 *
 * // 直接在元素上使用
 * <text text={value.ref.value} />
 * ```
 * @param value 初始值
 * @param time 渐变时长
 * @param curve 渐变的速率曲线
 */
export function transitioned(
    value: number,
    time: number,
    curve: ExcitationCurve
): ITransitionedController<number> | null {
    const instance = getCurrentInstance();
    if (!instance) return null;
    return new RenderTransition(value, getGlobalTransition(), time, curve);
}

/**
 * 创建一个渐变颜色，当颜色发生变化时会缓慢变化值目标值而非突变，自动判断颜色字符串类型，只可用于组件内，不可用于组件外。
 * 目前支持 `rgba` `rgb` 颜色字符串和十六进制颜色字符串
 * ```tsx
 * // 创建渐变，初始值为 '#fff'（白色），渐变时长 300ms，线性变化
 * const color = transitionedColor('#fff', 300, linear());
 * color.set('rgba(129, 30, 40, 0.7)'); // 渐变至这个颜色
 *
 * // 直接在元素上使用
 * <text text='文本' fillStyle={color.ref.value} />
 * ```
 * @param color 颜色的初始值
 * @param time 渐变时长
 * @param curve 渐变的速率曲线
 */
export function transitionedColor(
    color: string,
    time: number,
    curve: ExcitationCurve
): ITransitionedController<string> | null {
    const instance = getCurrentInstance();
    if (!instance) return null;
    return new RenderColorTransition(color, getGlobalTransition(), time, curve);
}

/**
 * 创建一个渐变循环，渐变值会在最大值和最小值之间反复变换，常用于播放循环动画，只可用于组件内，不可用于组件外
 *
 * ```tsx
 * // 创建渐变循环，alpha 会在 [0.2, 0.8] 的区间内来回变化
 * const alpha = cycledTransition(0.2, 0.8, 1000, linear());
 *
 * // 直接在元素上使用
 * <text text='文本' alpha={alpha.ref.value} />
 * ```
 * @param min 渐变循环的最小值
 * @param max 渐变循环的最大值
 * @param time 渐变循环的单程耗时
 * @param curve 渐变循环使用的速率曲线
 * @param maxStart 是否从 `max` 开始渐变循环，默认会从 `min` 开始渐变循环
 */
export function cycledTransition(
    min: number,
    max: number,
    time: number,
    curve: ExcitationCurve,
    maxStart: boolean = false
): ICycledTransitionController | null {
    const instance = getCurrentInstance();
    if (!instance) return null;
    return new CycledTransition(
        min,
        max,
        getGlobalTransition(),
        time,
        curve,
        maxStart
    );
}

/**
 * 根据传入组件的参数获取组件的横纵坐标
 * @param props 传递给组件的原始 `props`，要求必须声明了 `x` `y` `loc` 三个参数
 */
export function xy(
    props: DefaultProps
): [x: ComputedRef<number>, y: ComputedRef<number>] {
    return [
        computed(() => props.loc?.[0] ?? props.x ?? 0),
        computed(() => props.loc?.[1] ?? props.y ?? 0)
    ];
}

/**
 * 根据传入组件的参数获取组件的宽度和高度
 * @param props 传递给组件的原始 `props`，要求必须声明了 `width` `height` `loc` 三个参数
 */
export function wh(
    props: DefaultProps
): [w: ComputedRef<number>, h: ComputedRef<number>] {
    return [
        computed(() => props.loc?.[2] ?? props.width ?? 200),
        computed(() => props.loc?.[3] ?? props.height ?? 200)
    ];
}

/**
 * 根据传入组件的参数获取组件的横纵坐标、宽度和高度
 * @param props 传递给组件的原始 `props`，要求必须声明了 `x` `y` `width` `height` `loc` 五个参数
 */
export function xywh(
    props: DefaultProps
): [
    x: ComputedRef<number>,
    y: ComputedRef<number>,
    w: ComputedRef<number>,
    h: ComputedRef<number>
] {
    return [
        computed(() => props.loc?.[0] ?? props.x ?? 0),
        computed(() => props.loc?.[1] ?? props.y ?? 0),
        computed(() => props.loc?.[2] ?? props.width ?? 200),
        computed(() => props.loc?.[3] ?? props.height ?? 200)
    ];
}

/**
 * 根据传入组件的参数获取组件的可透传坐标、宽度、高度，相当于:
 *
 * ```ts
 * const [loc, _x, _y, w, h] = lxywh(props);
 * ```
 * @param props 传递给组件的原始 `props`，要求必须声明了 `x` `y` `width` `height` `loc` 五个参数
 */
export function lwh(
    props: DefaultProps
): [
    loc: ComputedRef<ElementLocator>,
    w: ComputedRef<number>,
    h: ComputedRef<number>
] {
    const x = computed(() => props.loc?.[0] ?? props.x ?? 0);
    const y = computed(() => props.loc?.[1] ?? props.y ?? 0);
    const w = computed(() => props.loc?.[2] ?? props.width ?? 200);
    const h = computed(() => props.loc?.[3] ?? props.height ?? 200);
    const loc = computed<ElementLocator>(() => [
        x.value,
        y.value,
        w.value,
        h.value
    ]);
    return [loc, w, h];
}

/**
 * 根据传入组件的参数获取组件的可透传坐标、横纵坐标、宽度、高度
 * @param props 传递给组件的原始 `props`，要求必须声明了 `x` `y` `width` `height` `loc` 五个参数
 */
export function lxywh(
    props: DefaultProps
): [
    loc: ComputedRef<ElementLocator>,
    x: ComputedRef<number>,
    y: ComputedRef<number>,
    w: ComputedRef<number>,
    h: ComputedRef<number>
] {
    const x = computed(() => props.loc?.[0] ?? props.x ?? 0);
    const y = computed(() => props.loc?.[1] ?? props.y ?? 0);
    const w = computed(() => props.loc?.[2] ?? props.width ?? 200);
    const h = computed(() => props.loc?.[3] ?? props.height ?? 200);
    const loc = computed<ElementLocator>(() => [
        x.value,
        y.value,
        w.value,
        h.value
    ]);
    return [loc, x, y, w, h];
}

/**
 * 挤压传入的定位数组指定像素值，相当于将容器上下左右各减少 `pad` 像素
 * @param loc 原始定位数组
 * @param pad 要挤压的区域
 */
export function squeeze(loc: ElementLocator, pad: number): ElementLocator {
    const [x = 0, y = 0, w = 200, h = 200] = loc;
    return [x + pad, y + pad, w - 2 * pad, h - 2 * pad];
}

/**
 * 响应式读取组件根元素的真实渲染尺寸：
 * - 若调用方显式传入了 `loc` / `width` / `height`，优先采用 props；
 * - 若由外部布局容器（如 `<flex>` / `<grid>`）动态分配尺寸，则通过监听根元素的 `onResize` 自动同步宽高，
 *   且 `explicitLoc` 仅透传调用方显式给定的定位字段，避免回写默认 `200x200` 覆盖布局结果。
 * @param elRef 指向组件根渲染元素的 ref
 * @param props 组件接收的定位 props
 */
export function useBoxSize(
    elRef: Ref<IRenderItem | undefined | null>,
    props: DefaultProps
): {
    readonly width: ComputedRef<number>;
    readonly height: ComputedRef<number>;
    readonly explicitLoc: ComputedRef<ElementLocator | undefined>;
} {
    const measuredW = ref<number>(200);
    const measuredH = ref<number>(200);

    const resizeHook: IRenderItemBaseHooks = {
        onResize(_item, w, h) {
            measuredW.value = w;
            measuredH.value = h;
        }
    };

    watch(
        elRef,
        (next, prev) => {
            prev?.removeHook(resizeHook);
            if (next) {
                measuredW.value = next.width;
                measuredH.value = next.height;
                next.addHook(resizeHook);
            }
        },
        { immediate: true }
    );

    const instance = getCurrentInstance();
    if (instance && !instance.isUnmounted) {
        onUnmounted(() => {
            elRef.value?.removeHook(resizeHook);
        });
    }

    const sizeW = computed(() => {
        const s = props.size;
        if (typeof s === 'number') return s;
        return Array.isArray(s) ? s[0] : undefined;
    });
    const sizeH = computed(() => {
        const s = props.size;
        if (typeof s === 'number') return s;
        return Array.isArray(s) ? s[1] : undefined;
    });

    const width = computed(
        () => props.loc?.[2] ?? sizeW.value ?? props.width ?? measuredW.value
    );
    const height = computed(
        () => props.loc?.[3] ?? sizeH.value ?? props.height ?? measuredH.value
    );
    const explicitLoc = computed<ElementLocator | undefined>(() => {
        const x = props.loc?.[0] ?? props.x;
        const y = props.loc?.[1] ?? props.y;
        const w = props.loc?.[2] ?? sizeW.value ?? props.width;
        const h = props.loc?.[3] ?? sizeH.value ?? props.height;
        if (
            x === undefined &&
            y === undefined &&
            w === undefined &&
            h === undefined
        ) {
            return undefined;
        }
        return [x, y, w, h];
    });

    return { width, height, explicitLoc };
}

//#endregion

//#region 渐变类

class RenderTransition implements ITransitionedController<number> {
    readonly ref: Ref<number>;

    /** 在未绑定渐变器的时候，将要移动至的目标值 */
    private pendingValue: number = 0;
    /** 在未绑定渐变器的时候，移动目标值将花费的时间 */
    private pendingTime: number = 0;

    set value(v: number) {
        this.set(v);
    }
    get value() {
        return this.ref.value;
    }

    constructor(
        value: number,
        readonly transition: ComputedRef<ITransition | null>,
        public time: number,
        public curve: ExcitationCurve
    ) {
        this.ref = ref(value);
        this.pendingValue = value;

        watch(transition, (value, old) => {
            if (value && !old) {
                this.set(this.pendingValue, this.pendingTime);
            }
        });
    }

    set(value: number, time: number = this.time): void {
        if (this.transition.value) {
            this.transition.value
                .curve(this.curve)
                .transition(this.ref)
                .to(value, time);
        } else {
            this.pendingValue = value;
            this.pendingTime = time;
        }
    }

    mode(timing: ExcitationCurve): void {
        this.curve = timing;
    }

    setTime(time: number): void {
        this.time = time;
    }
}

type ColorRGBA = [number, number, number, number];

class RenderColorTransition implements ITransitionedController<string> {
    /** R 通道可动画对象 */
    private readonly rValue: IAnimatable;
    /** G 通道可动画对象 */
    private readonly gValue: IAnimatable;
    /** B 通道可动画对象 */
    private readonly bValue: IAnimatable;
    /** A 通道可动画对象 */
    private readonly aValue: IAnimatable;

    readonly ref: ComputedRef<string>;

    /** 在未绑定渐变器的时候，将要移动至的目标值 */
    private pendingValue: ColorRGBA = [0, 0, 0, 0];
    /** 在未绑定渐变器的时候，移动目标值将花费的时间 */
    private pendingTime: number = 0;

    set value(v: string) {
        this.set(v);
    }
    get value() {
        return this.encodeColor();
    }

    constructor(
        value: string,
        readonly transition: ComputedRef<ITransition | null>,
        public time: number,
        public curve: ExcitationCurve
    ) {
        const [r, g, b, a] = this.decodeColor(value);
        this.rValue = ref(r);
        this.gValue = ref(g);
        this.bValue = ref(b);
        this.aValue = ref(a);
        this.ref = computed(() => this.encodeColor());
        this.pendingValue = [r, g, b, a];

        watch(transition, (value, old) => {
            if (value && !old) {
                this.transitionColor(this.pendingValue, this.pendingTime);
            }
        });
    }

    set(value: string, time: number = this.time): void {
        this.transitionColor(this.decodeColor(value), time);
    }

    mode(timing: ExcitationCurve): void {
        this.curve = timing;
    }

    setTime(time: number): void {
        this.time = time;
    }

    /**
     * 渐变至目标颜色
     * @param param0 目标颜色数组
     * @param time 渐变时长
     */
    private transitionColor([r, g, b, a]: ColorRGBA, time: number) {
        if (this.transition.value) {
            this.transition.value
                .curve(this.curve)
                .transition(this.rValue)
                .to(r, time)
                .transition(this.gValue)
                .to(g, time)
                .transition(this.bValue)
                .to(b, time)
                .transition(this.aValue)
                .to(a, time);
        } else {
            this.pendingValue = [r, g, b, a];
            this.pendingTime = time;
        }
    }

    /**
     * 解析十六进制、rgba、rgb 颜色字符串
     * @param color 颜色字符串
     */
    private decodeColor(color: string): ColorRGBA {
        if (color.startsWith('#')) {
            return this.decodeHash(color);
        } else if (color.startsWith('rgba(')) {
            return this.decodeRGBA(color);
        } else if (color.startsWith('rgb(')) {
            return this.decodeRGB(color);
        }
        return [0, 0, 0, 1];
    }

    /**
     * 解析十六进制颜色字符串
     * @param color 十六进制字符串
     */
    private decodeHash(color: string): ColorRGBA {
        switch (color.length) {
            case 4:
                return [
                    Number(`0x${color.slice(1, 2).repeat(2)}`),
                    Number(`0x${color.slice(2, 3).repeat(2)}`),
                    Number(`0x${color.slice(3, 4).repeat(2)}`),
                    1
                ];
            case 5:
                return [
                    Number(`0x${color.slice(1, 2).repeat(2)}`),
                    Number(`0x${color.slice(2, 3).repeat(2)}`),
                    Number(`0x${color.slice(3, 4).repeat(2)}`),
                    Number(`0x${color.slice(4, 5).repeat(2)}`) / 255
                ];
            case 7:
                return [
                    Number(`0x${color.slice(1, 3)}`),
                    Number(`0x${color.slice(3, 5)}`),
                    Number(`0x${color.slice(5, 7)}`),
                    1
                ];
            case 9:
                return [
                    Number(`0x${color.slice(1, 3)}`),
                    Number(`0x${color.slice(3, 5)}`),
                    Number(`0x${color.slice(5, 7)}`),
                    Number(`0x${color.slice(7, 9)}`) / 255
                ];
        }
        return [0, 0, 0, 0];
    }

    /**
     * 解析 RGBA 颜色字符串
     * @param color 颜色字符串
     */
    private decodeRGBA(color: string): ColorRGBA {
        const data = color.slice(color.indexOf('(') + 1, color.indexOf(')'));
        const [r, g, b, a] = data.split(',');
        return [Number(r), Number(g), Number(b), Number(a)];
    }

    /**
     * 解析 RGB 颜色字符串
     * @param color 颜色字符串
     */
    private decodeRGB(color: string): ColorRGBA {
        const data = color.slice(color.indexOf('(') + 1, color.indexOf(')'));
        const [r, g, b] = data.split(',');
        return [Number(r), Number(g), Number(b), 1];
    }

    /**
     * 编码颜色为 RGBA 字符串
     */
    private encodeColor() {
        const r = this.rValue.value;
        const g = this.gValue.value;
        const b = this.bValue.value;
        const a = this.aValue.value;
        return `rgba(${r},${g},${b},${a})`;
    }
}

class CycledTransition
    extends RenderTransition
    implements ICycledTransitionController
{
    private stop: boolean = false;

    constructor(
        private min: number,
        private max: number,
        transition: ComputedRef<ITransition | null>,
        time: number,
        curve: ExcitationCurve,
        maxStart: boolean
    ) {
        super(maxStart ? max : min, transition, time, curve);

        watch(transition, value => {
            if (value) {
                this.startCycle();
                this.check();
            }
        });

        onMounted(() => {
            this.startCycle();
            this.check();
        });
        onUnmounted(() => {
            this.stop = true;
        });
    }

    /**
     * 检查当前状态
     */
    private check() {
        if (this.ref.value <= this.min) {
            this.set(this.max);
        } else if (this.ref.value >= this.max) {
            this.set(this.min);
        } else {
            this.set(this.min);
        }
    }

    setRange(min: number, max: number): void {
        this.min = min;
        this.max = max;
        this.check();
    }

    /**
     * 开始动画循环
     */
    private async startCycle() {
        while (true) {
            if (this.stop || !this.transition.value) break;
            const tran = this.transition.value;
            await tran.wait(this.ref);
            this.check();
        }
    }
}

//#endregion
