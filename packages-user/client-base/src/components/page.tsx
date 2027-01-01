import {
    computed,
    defineComponent,
    nextTick,
    onMounted,
    onUnmounted,
    ref,
    shallowRef,
    SlotsType,
    VNode,
    watch
} from 'vue';
import { clamp, isNil } from 'lodash-es';
import { Container, ElementLocator, Font } from '@motajs/render';
import { SetupComponentOptions } from '@motajs/system';
import { DefaultProps, useBoxSize } from '@motajs/render-vue';

/** 按住翻页按钮后开始连发的初始延迟（毫秒） */
const HOLD_INITIAL_DELAY = 350;
/** 按住翻页按钮连发期间的步进间隔（毫秒） */
const HOLD_REPEAT_INTERVAL = 90;
/** 快翻按钮默认步进页数 */
const DEFAULT_FAST_STEP = 10;

export interface PageProps extends DefaultProps {
    /** 共有多少页 */
    pages: number;
    /** 页码组件的定位 */
    loc?: ElementLocator;
    /** 当前页码 */
    page?: number;
    /** 页码的字体 */
    font?: Font;
    /** 只有一页的时候，是否隐藏页码 */
    hideIfSingle?: boolean;
    /** 左右快翻按钮每次跳跃页数，默认 10 */
    fastStep?: number;
}

export type PageEmits = {
    pageChange: (page: number) => void;

    'update:page': (page: number) => void;
};

export interface PageExpose {
    /**
     * 切换页码
     * @param page 要切换至的页码数，0 表示第一页
     */
    changePage(page: number): void;

    /**
     * 切换到传入的页码数加上当前页码数的页码
     * @param delta 页码数增量
     */
    movePage(delta: number): void;

    /**
     * 获取当前在第几页
     */
    now(): number;
}

type PageSlots = SlotsType<{
    default: (page: number) => VNode | VNode[];
}>;

const pageProps = {
    props: [
        'pages',
        'loc',
        'size',
        'x',
        'y',
        'width',
        'height',
        'page',
        'font',
        'hideIfSingle',
        'fastStep'
    ],
    emits: ['pageChange', 'update:page']
} satisfies SetupComponentOptions<
    PageProps,
    PageEmits,
    keyof PageEmits,
    PageSlots
>;

/**
 * 分页组件，用于多页切换，例如存档界面等。参数参考 {@link PageProps}，函数接口参考 {@link PageExpose}
 *
 * ---
 *
 * 用例如下，是一个在每页显示文字的用例，其中 page 表示页码索引，第一页就是 0，第二页就是 1，以此类推：
 * ```tsx
 * <Page maxPage={5}>
 *   {
 *     (page: number) => {
 *       return items[page].map(v => <text text={v.text} />)
 *     }
 *   }
 * </Page>
 * ```
 */
export const Page = defineComponent<
    PageProps,
    PageEmits,
    keyof PageEmits,
    PageSlots
>((props, { slots, expose, emit }) => {
    const nowPage = ref(props.page ?? 0);

    // 七个元素的位置（快退、上一页、前页码、当前页、后页码、下一页、快进）
    const fastLeftLoc = ref<ElementLocator>([]);
    const leftLoc = ref<ElementLocator>([]);
    const leftPageLoc = ref<ElementLocator>([]);
    const nowPageLoc = ref<ElementLocator>([]);
    const rightPageLoc = ref<ElementLocator>([]);
    const rightLoc = ref<ElementLocator>([]);
    const fastRightLoc = ref<ElementLocator>([]);
    /** 内容的位置 */
    const contentLoc = ref<ElementLocator>([]);
    /** 页码容器的位置 */
    const pageLoc = ref<ElementLocator>([]);
    /** 页码的矩形框的位置（箭头按钮为正方形，页码数字框随位数自动加宽） */
    const arrowRectLoc = ref<ElementLocator>([0, 0, 0, 0]);
    const pageRectLoc = ref<ElementLocator>([0, 0, 0, 0]);
    /** 页面文字的位置 */
    const textLoc = ref<ElementLocator>([0, 0, 0, 0]);

    // 箭头路径
    const fastLeftArrow = ref<Path2D>();
    const leftArrow = ref<Path2D>();
    const rightArrow = ref<Path2D>();
    const fastRightArrow = ref<Path2D>();

    const hide = computed(() => props.hideIfSingle && props.pages === 1);
    const font = computed(() => props.font ?? new Font());
    const fastStep = computed(() =>
        Math.max(1, props.fastStep ?? DEFAULT_FAST_STEP)
    );
    const outer = shallowRef<Container>();
    const isFirst = computed(() => nowPage.value === 0);
    const isLast = computed(() => nowPage.value === props.pages - 1);
    const { width, height, explicitLoc: loc } = useBoxSize(outer, props);
    const round = computed(() => font.value.size / 4);
    const nowPageFont = computed(() => Font.clone(font.value, { weight: 700 }));
    /** 当前可见的最大页码字符位数（至少按 2 位预留） */
    const maxDigits = computed(() => {
        const maxVisible = Math.min(props.pages, nowPage.value + 2);
        return Math.max(2, String(Math.max(1, maxVisible)).length);
    });
    /** 单个箭头按钮的正方形边长 */
    const btnSize = computed(() => Math.round(font.value.size * 1.5));
    /** 页码数字框宽度（超过 2 位数时按字宽自动扩展避免溢出） */
    const numBoxWidth = computed(() => {
        const base = btnSize.value;
        const digits = maxDigits.value;
        if (digits <= 2) return base;
        return Math.max(
            base,
            Math.ceil(font.value.size * (digits * 0.68 + 0.55))
        );
    });
    /** 页码按钮之间的横向间距 */
    const interval = computed(() => {
        const totalBoxes = btnSize.value * 4 + numBoxWidth.value * 3;
        const preferred = Math.max(4, Math.round(btnSize.value * 0.25));
        const maxGap = (width.value - totalBoxes) / 6;
        return Math.max(2, Math.min(preferred, maxGap));
    });

    // 左右箭头的颜色
    const leftColor = computed(() => (isFirst.value ? '#666' : '#ddd'));
    const rightColor = computed(() => (isLast.value ? '#666' : '#ddd'));

    let updating = false;
    /** 更新页码矩形的位置 */
    const updatePagePos = () => {
        if (updating) return;
        updating = true;
        nextTick(() => {
            updating = false;
        });
        const pageH = hide.value ? 0 : font.value.size + 8;
        contentLoc.value = [0, 0, width.value, height.value - pageH];
        pageLoc.value = [0, height.value - pageH, width.value, pageH];
        const center = width.value / 2;
        const h = btnSize.value;
        const numW = numBoxWidth.value;
        const gap = interval.value;
        const numStep = numW + gap;
        const arrowOffset = numStep + numW / 2 + gap + h / 2;
        const fastOffset = arrowOffset + h + gap;

        nowPageLoc.value = [center, 0, numW, h];
        leftPageLoc.value = [center - numStep, 0, numW, h];
        rightPageLoc.value = [center + numStep, 0, numW, h];
        leftLoc.value = [center - arrowOffset, 0, h, h];
        fastLeftLoc.value = [center - fastOffset, 0, h, h];
        rightLoc.value = [center + arrowOffset, 0, h, h];
        fastRightLoc.value = [center + fastOffset, 0, h, h];
        arrowRectLoc.value = [0, 0, h, h];
        pageRectLoc.value = [0, 0, numW, h];
        textLoc.value = [numW / 2, h / 2];
    };

    /** 更新单箭头与双箭头的路径尺寸（双箭头保留清晰间距避免粘连） */
    const updateArrowPath = () => {
        const s = btnSize.value;
        const halfY = s * 0.5;
        const topY = s * 0.27;
        const botY = s * 0.73;

        const left = new Path2D();
        left.moveTo(s * 0.62, topY);
        left.lineTo(s * 0.36, halfY);
        left.lineTo(s * 0.62, botY);

        const right = new Path2D();
        right.moveTo(s * 0.38, topY);
        right.lineTo(s * 0.64, halfY);
        right.lineTo(s * 0.38, botY);

        const fLeft = new Path2D();
        fLeft.moveTo(s * 0.45, topY);
        fLeft.lineTo(s * 0.22, halfY);
        fLeft.lineTo(s * 0.45, botY);
        fLeft.moveTo(s * 0.76, topY);
        fLeft.lineTo(s * 0.53, halfY);
        fLeft.lineTo(s * 0.76, botY);

        const fRight = new Path2D();
        fRight.moveTo(s * 0.24, topY);
        fRight.lineTo(s * 0.47, halfY);
        fRight.lineTo(s * 0.24, botY);
        fRight.moveTo(s * 0.55, topY);
        fRight.lineTo(s * 0.78, halfY);
        fRight.lineTo(s * 0.55, botY);

        leftArrow.value = left;
        rightArrow.value = right;
        fastLeftArrow.value = fLeft;
        fastRightArrow.value = fRight;
    };

    watch([font, numBoxWidth, width, height], () => {
        updatePagePos();
        updateArrowPath();
    });
    watch(
        () => props.loc,
        () => {
            updatePagePos();
        }
    );
    watch(
        () => props.page,
        page => {
            if (!isNil(page)) {
                const target = clamp(page, 0, props.pages - 1);
                if (nowPage.value !== target) {
                    nowPage.value = target;
                    emit('pageChange', target);
                }
            }
        }
    );

    /**
     * 切换页码
     */
    const changePage = (page: number) => {
        const target = clamp(page, 0, props.pages - 1);
        if (nowPage.value !== target) {
            nowPage.value = target;
            emit('update:page', target);
            emit('pageChange', target);
        }
    };

    const movePage = (delta: number) => {
        changePage(nowPage.value + delta);
    };

    const now = () => nowPage.value;

    const lastPage = () => {
        changePage(nowPage.value - 1);
    };

    const nextPage = () => {
        changePage(nowPage.value + 1);
    };

    /** 长按快翻定时器，松开、移出或卸载时统一清理 */
    let holdDelayTimer: ReturnType<typeof setTimeout> | null = null;
    let holdRepeatTimer: ReturnType<typeof setInterval> | null = null;

    const stopHoldFlip = () => {
        if (holdDelayTimer !== null) {
            clearTimeout(holdDelayTimer);
            holdDelayTimer = null;
        }
        if (holdRepeatTimer !== null) {
            clearInterval(holdRepeatTimer);
            holdRepeatTimer = null;
        }
    };

    /** 按下即翻一次，持续按住时自动连发（兼容鼠标与触屏） */
    const startHoldFlip = (delta: number) => {
        stopHoldFlip();
        movePage(delta);
        holdDelayTimer = setTimeout(() => {
            holdDelayTimer = null;
            holdRepeatTimer = setInterval(() => {
                movePage(delta);
            }, HOLD_REPEAT_INTERVAL);
        }, HOLD_INITIAL_DELAY);
    };

    onMounted(() => {
        updatePagePos();
        updateArrowPath();
    });

    onUnmounted(stopHoldFlip);

    expose<PageExpose>({ changePage, movePage, now });

    return () => (
        <container ref={outer} loc={loc.value}>
            <container loc={contentLoc.value}>
                {slots.default?.(nowPage.value)}
            </container>
            <container loc={pageLoc.value} hidden={hide.value} nocache>
                <container
                    loc={fastLeftLoc.value}
                    anc={[0.5, 0]}
                    onDown={() => startHoldFlip(-fastStep.value)}
                    onUp={stopHoldFlip}
                    onLeave={stopHoldFlip}
                    cursor="pointer"
                    nocache
                >
                    <g-rectr
                        loc={arrowRectLoc.value}
                        circle={[round.value]}
                        strokeStyle={leftColor.value}
                        lineWidth={1}
                        stroke
                        noevent
                    ></g-rectr>
                    <g-path
                        path={fastLeftArrow.value}
                        stroke
                        lineJoin="round"
                        lineCap="round"
                        strokeStyle={leftColor.value}
                        lineWidth={1.5}
                        noevent
                    ></g-path>
                </container>
                <container
                    loc={leftLoc.value}
                    anc={[0.5, 0]}
                    onDown={() => startHoldFlip(-1)}
                    onUp={stopHoldFlip}
                    onLeave={stopHoldFlip}
                    cursor="pointer"
                    nocache
                >
                    <g-rectr
                        loc={arrowRectLoc.value}
                        circle={[round.value]}
                        strokeStyle={leftColor.value}
                        lineWidth={1}
                        stroke
                        noevent
                    ></g-rectr>
                    <g-path
                        path={leftArrow.value}
                        stroke
                        lineJoin="round"
                        lineCap="round"
                        strokeStyle={leftColor.value}
                        lineWidth={1.6}
                        noevent
                    ></g-path>
                </container>
                <container
                    loc={leftPageLoc.value}
                    anc={[0.5, 0]}
                    onClick={lastPage}
                    cursor="pointer"
                    hidden={isFirst.value}
                    nocache
                >
                    <g-rectr
                        loc={pageRectLoc.value}
                        circle={[round.value]}
                        strokeStyle="#ddd"
                        lineWidth={1}
                        stroke
                    ></g-rectr>
                    <text
                        loc={textLoc.value}
                        anc={[0.5, 0.5]}
                        text={nowPage.value.toString()}
                        font={font.value}
                    ></text>
                </container>
                <container
                    loc={nowPageLoc.value}
                    anc={[0.5, 0]}
                    key={3}
                    nocache
                >
                    <g-rectr
                        loc={pageRectLoc.value}
                        circle={[round.value]}
                        strokeStyle="#ddd"
                        fillStyle="#ddd"
                        lineWidth={1}
                        fill
                        stroke
                    ></g-rectr>
                    <text
                        loc={textLoc.value}
                        anc={[0.5, 0.5]}
                        text={(nowPage.value + 1).toString()}
                        fillStyle="#222"
                        font={nowPageFont.value}
                    ></text>
                </container>
                <container
                    loc={rightPageLoc.value}
                    anc={[0.5, 0]}
                    onClick={nextPage}
                    cursor="pointer"
                    hidden={isLast.value}
                    nocache
                >
                    <g-rectr
                        loc={pageRectLoc.value}
                        circle={[round.value]}
                        strokeStyle="#ddd"
                        lineWidth={1}
                        stroke
                    ></g-rectr>
                    <text
                        loc={textLoc.value}
                        anc={[0.5, 0.5]}
                        text={(nowPage.value + 2).toString()}
                        font={font.value}
                    ></text>
                </container>
                <container
                    loc={rightLoc.value}
                    anc={[0.5, 0]}
                    onDown={() => startHoldFlip(1)}
                    onUp={stopHoldFlip}
                    onLeave={stopHoldFlip}
                    cursor="pointer"
                    nocache
                >
                    <g-rectr
                        loc={arrowRectLoc.value}
                        circle={[round.value]}
                        strokeStyle={rightColor.value}
                        lineWidth={1}
                        stroke
                        noevent
                    ></g-rectr>
                    <g-path
                        path={rightArrow.value}
                        stroke
                        strokeStyle={rightColor.value}
                        lineJoin="round"
                        lineCap="round"
                        lineWidth={1.6}
                        noevent
                    ></g-path>
                </container>
                <container
                    loc={fastRightLoc.value}
                    anc={[0.5, 0]}
                    onDown={() => startHoldFlip(fastStep.value)}
                    onUp={stopHoldFlip}
                    onLeave={stopHoldFlip}
                    cursor="pointer"
                    nocache
                >
                    <g-rectr
                        loc={arrowRectLoc.value}
                        circle={[round.value]}
                        strokeStyle={rightColor.value}
                        lineWidth={1}
                        stroke
                        noevent
                    ></g-rectr>
                    <g-path
                        path={fastRightArrow.value}
                        stroke
                        strokeStyle={rightColor.value}
                        lineJoin="round"
                        lineCap="round"
                        lineWidth={1.5}
                        noevent
                    ></g-path>
                </container>
            </container>
        </container>
    );
}, pageProps);
