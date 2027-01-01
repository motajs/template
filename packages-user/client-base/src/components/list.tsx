import { DefaultProps, useBoxSize } from '@motajs/render-vue';
import {
    computed,
    defineComponent,
    ref,
    shallowRef,
    SlotsType,
    VNode,
    watch
} from 'vue';
import { Selection } from './misc';
import {
    CanvasStyle,
    Container,
    ElementLocator,
    Font,
    RectRCircleParams
} from '@motajs/render';
import { SetupComponentOptions } from '@motajs/system';
import { Scroll, ScrollExpose } from './scroll';

export interface ListProps extends DefaultProps {
    /** 列表内容，第一项表示 id，第二项表示显示的内容 */
    list: [string, string][];
    /** 定位（置于布局容器内时可省略） */
    loc?: ElementLocator;
    /** 当前选中的项 */
    selected?: string;
    /** 每行的高度，默认 24 */
    lineHeight?: number;
    /** 字体 */
    font?: Font;
    /** 使用 winskin 作为光标，会忽略 `color` `border` `circle` */
    winskin?: string;
    /** 使用指定样式作为光标背景 */
    color?: CanvasStyle;
    /** 使用指定样式作为光标边框 */
    border?: CanvasStyle;
    /** 光标的边框宽度，默认为 2 */
    borderSize?: number;
    /** 使用非 `winskin` 模式时，圆角矩形的圆角参数 */
    circle?: RectRCircleParams;
    /** 选择图标的不透明度范围 */
    alphaRange?: [number, number];
}

export type ListEmits = {
    /**
     * 当用户选中某一项时触发
     * @param key 选中的项的 id
     */
    update: (key: string) => void;

    'update:selected': (value: string) => void;
};

const listProps = {
    props: [
        'list',
        'selected',
        'loc',
        'size',
        'x',
        'y',
        'width',
        'height',
        'lineHeight',
        'font',
        'winskin',
        'color',
        'border',
        'borderSize',
        'circle',
        'alphaRange'
    ],
    emits: ['update', 'update:selected']
} satisfies SetupComponentOptions<ListProps, ListEmits, keyof ListEmits>;

export const List = defineComponent<ListProps, ListEmits, keyof ListEmits>(
    (props, { emit }) => {
        const outer = shallowRef<Container>();
        /** 当前选中项 */
        const selected = ref(props.selected ?? props.list[0][0]);
        /** 行高 */
        const lh = computed(() => props.lineHeight ?? 24);
        /** 当前选中项的索引 */
        const index = computed(() =>
            props.list.findIndex(([key]) => key === selected.value)
        );

        const { width, height, explicitLoc } = useBoxSize(outer, props);

        const select = (value: string) => {
            selected.value = value;
            emit('update', value);
            emit('update:selected', value);
        };

        watch(
            () => props.selected,
            value => {
                selected.value = value ?? props.list[0][0];
            }
        );

        return () => (
            <container ref={outer} loc={explicitLoc.value} nocache>
                <Scroll loc={[0, 0, width.value, height.value]}>
                    {props.list.map(([key, value], i) => {
                        return (
                            <container // 得加个 container 拓展点击区域
                                loc={[0, lh.value * i, width.value, lh.value]}
                                nocache
                                onClick={() => select(key)}
                                zIndex={10}
                            >
                                <text
                                    loc={[10, lh.value / 2]}
                                    anc={[0, 0.5]}
                                    text={value}
                                    font={props.font}
                                />
                            </container>
                        );
                    })}
                    <Selection
                        loc={[
                            0,
                            lh.value * index.value,
                            width.value - 10,
                            lh.value
                        ]}
                        color={props.color}
                        border={props.border}
                        winskin={props.winskin}
                        alphaRange={props.alphaRange}
                        circle={props.circle}
                        borderSize={props.borderSize}
                        zIndex={0}
                    />
                </Scroll>
            </container>
        );
    },
    listProps
);

/** ListPage 启用内置关闭按钮时在列表栏底部预留的高度 */
const LIST_PAGE_CLOSE_HEIGHT = 36;

/** ListPage 启用顶部横向滚动标签栏时的默认高度（含底部横向滚动条空间） */
const LIST_PAGE_TOP_BAR_HEIGHT = 48;
/** ListPage 顶部标签栏右侧关闭按钮宽度 */
const LIST_PAGE_TOP_CLOSE_WIDTH = 56;
/** ListPage 顶部标签栏单项横向间距 */
const LIST_PAGE_TOP_TAB_GAP = 8;
/** ListPage 顶部标签栏单项最小宽度 */
const LIST_PAGE_TOP_TAB_MIN_WIDTH = 72;

/** 估算标签文案显示宽度，保证中英文标签在横向滚动条内保持宽松间距不重叠 */
function estimateTabLabelWidth(label: string, fontSize: number): number {
    let units = 0;
    for (const ch of label) {
        units += ch.charCodeAt(0) > 127 ? 1 : 0.6;
    }
    return Math.ceil(units * fontSize);
}

export interface ListPageProps extends ListProps {
    /** 组件定位（置于布局容器内时可省略） */
    loc?: ElementLocator;
    /** 列表所占比例 */
    basis?: number;
    /** 列表是否排列在右侧 */
    right?: boolean;
    /** 是否以顶部横向标签栏渲染分组（适配移动端竖屏） */
    topBar?: boolean;
    /** 顶部标签栏总高度，不填时按分组数自动决定单行或双行高度 */
    topBarHeight?: number;
    /** 是否在列表栏底部显示关闭按钮（启用时自动缩减列表高度避免重叠） */
    close?: boolean;
    /** 自定义关闭按钮文案，默认为「关闭」 */
    closeText?: string;
}

export type ListPageEmits = {
    close: () => void;
} & ListEmits;

export type ListPageSlots = SlotsType<{
    default: (key: string) => VNode | VNode[];

    [x: string]: (key: string) => VNode | VNode[];
}>;

const listPageProps = {
    props: [
        'basis',
        'right',
        'topBar',
        'topBarHeight',
        'list',
        'selected',
        'loc',
        'size',
        'x',
        'y',
        'width',
        'height',
        'lineHeight',
        'font',
        'winskin',
        'color',
        'border',
        'borderSize',
        'circle',
        'alphaRange',
        'close',
        'closeText'
    ],
    emits: ['update', 'update:selected', 'close']
} satisfies SetupComponentOptions<
    ListPageProps,
    ListPageEmits,
    keyof ListPageEmits,
    ListPageSlots
>;

export const ListPage = defineComponent<
    ListPageProps,
    ListPageEmits,
    keyof ListPageEmits,
    ListPageSlots
>((props, { emit, slots }) => {
    const outer = shallowRef<Container>();
    const selected = ref(props.selected ?? props.list[0][0]);

    const basis = computed(() => props.basis ?? 0.3);
    const { width, height, explicitLoc } = useBoxSize(outer, props);
    const listWidth = computed(() => width.value * basis.value);
    const listX = computed(() =>
        props.right ? width.value - listWidth.value : 0
    );
    const listHeight = computed(() =>
        props.close
            ? Math.max(0, height.value - LIST_PAGE_CLOSE_HEIGHT)
            : height.value
    );
    const listLoc = computed<ElementLocator>(() => [
        listX.value,
        0,
        listWidth.value,
        listHeight.value
    ]);
    const closeAreaLoc = computed<ElementLocator>(() => [
        listX.value,
        listHeight.value,
        listWidth.value,
        LIST_PAGE_CLOSE_HEIGHT
    ]);
    const contentLoc = computed<ElementLocator>(() => {
        const contentWidth = width.value * (1 - basis.value);
        if (props.right) {
            return [0, 0, contentWidth, height.value];
        } else {
            return [width.value - contentWidth, 0, contentWidth, height.value];
        }
    });

    const update = (key: string) => {
        selected.value = key;
        emit('update', key);
        emit('update:selected', key);
    };

    watch(
        () => props.selected,
        value => {
            selected.value = value ?? props.list[0][0];
        }
    );

    const close = () => emit('close');

    const topScrollRef = ref<ScrollExpose>();
    const resolvedTopBarHeight = computed(
        () => props.topBarHeight ?? LIST_PAGE_TOP_BAR_HEIGHT
    );
    const topBarTabs = computed(() => {
        const fontSize = props.font?.size ?? 14;
        let x = 2;
        return props.list.map(([key, label]) => {
            const tabW = Math.max(
                LIST_PAGE_TOP_TAB_MIN_WIDTH,
                estimateTabLabelWidth(label, fontSize) + 24
            );
            const item = { key, label, x, w: tabW };
            x += tabW + LIST_PAGE_TOP_TAB_GAP;
            return item;
        });
    });

    const scrollActiveTabIntoView = (key: string) => {
        const scroller = topScrollRef.value;
        if (!scroller) return;
        const tab = topBarTabs.value.find(item => item.key === key);
        if (!tab) return;
        const closeW = props.close ? LIST_PAGE_TOP_CLOSE_WIDTH : 0;
        const viewW = Math.max(1, width.value - closeW - 8);
        const viewLeft = scroller.getScrollPos();
        const viewRight = viewLeft + viewW;
        if (tab.x < viewLeft) {
            scroller.scrollTo(tab.x, 120);
        } else if (tab.x + tab.w > viewRight) {
            scroller.scrollTo(tab.x + tab.w - viewW + 4, 120);
        }
    };

    const selectTopTab = (key: string) => {
        update(key);
        scrollActiveTabIntoView(key);
    };

    const renderTopBarLayout = () => {
        const barH = resolvedTopBarHeight.value;
        const closeW = props.close ? LIST_PAGE_TOP_CLOSE_WIDTH : 0;
        const tabAreaW = Math.max(1, width.value - closeW);
        const tabH = Math.max(24, barH - 18);
        const tabY = 4;
        const topContentLoc: ElementLocator = [
            0,
            barH,
            width.value,
            Math.max(0, height.value - barH)
        ];

        return (
            <container ref={outer} loc={explicitLoc.value}>
                <container loc={[0, 0, width.value, barH]} nocache>
                    <Scroll
                        ref={topScrollRef}
                        hor
                        loc={[4, 0, Math.max(1, tabAreaW - 8), barH - 2]}
                        padEnd={6}
                    >
                        {topBarTabs.value.flatMap(tab => {
                            const active = selected.value === tab.key;
                            return [
                                <g-rectr
                                    loc={[tab.x, tabY, tab.w, tabH]}
                                    circle={[6]}
                                    fill
                                    stroke
                                    fillStyle={
                                        active
                                            ? 'rgba(255, 215, 0, 0.18)'
                                            : 'rgba(255, 255, 255, 0.06)'
                                    }
                                    strokeStyle={
                                        active
                                            ? 'gold'
                                            : 'rgba(255, 255, 255, 0.16)'
                                    }
                                    lineWidth={1}
                                    cursor="pointer"
                                    onClick={() => selectTopTab(tab.key)}
                                />,
                                <text
                                    loc={[tab.x + tab.w / 2, tabY + tabH / 2]}
                                    anc={[0.5, 0.5]}
                                    text={tab.label}
                                    font={props.font}
                                    fillStyle={active ? 'gold' : '#e0e0e0'}
                                    noevent
                                />
                            ];
                        })}
                    </Scroll>
                    {props.close && (
                        <container
                            loc={[width.value - closeW, 0, closeW, barH]}
                            nocache
                            cursor="pointer"
                            onClick={close}
                        >
                            <g-line
                                line={[0, 6, 0, barH - 6]}
                                strokeStyle="rgba(255, 255, 255, 0.16)"
                                lineWidth={1}
                                noevent
                            />
                            <text
                                loc={[closeW / 2, tabY + tabH / 2]}
                                anc={[0.5, 0.5]}
                                text={props.closeText ?? '关闭'}
                                font={props.font}
                                fillStyle="#ffbbbb"
                                noevent
                            />
                        </container>
                    )}
                    <g-line
                        line={[0, barH - 1, width.value, barH - 1]}
                        strokeStyle="rgba(255, 255, 255, 0.2)"
                        lineWidth={1}
                        noevent
                    />
                </container>
                <container loc={topContentLoc}>
                    {slots[selected.value]?.(selected.value) ??
                        slots.default?.(selected.value)}
                </container>
            </container>
        );
    };

    return () => {
        if (props.topBar) {
            return renderTopBarLayout();
        }
        return (
            <container ref={outer} loc={explicitLoc.value}>
                <List
                    loc={listLoc.value}
                    list={props.list}
                    lineHeight={props.lineHeight}
                    font={props.font}
                    winskin={props.winskin}
                    color={props.color}
                    border={props.border}
                    borderSize={props.borderSize}
                    circle={props.circle}
                    alphaRange={props.alphaRange}
                    v-model:selected={selected.value}
                    onUpdate={update}
                ></List>
                <container loc={contentLoc.value}>
                    {slots[selected.value]?.(selected.value) ??
                        slots.default?.(selected.value)}
                </container>
                {props.close && (
                    <container
                        loc={closeAreaLoc.value}
                        nocache
                        cursor="pointer"
                        onClick={close}
                    >
                        <g-line
                            line={[8, 0, listWidth.value - 8, 0]}
                            strokeStyle="rgba(255, 255, 255, 0.16)"
                            lineWidth={1}
                            noevent
                        />
                        <text
                            loc={[12, LIST_PAGE_CLOSE_HEIGHT / 2]}
                            anc={[0, 0.5]}
                            text={props.closeText ?? '关闭'}
                            font={props.font}
                            noevent
                        ></text>
                    </container>
                )}
            </container>
        );
    };
}, listPageProps);
