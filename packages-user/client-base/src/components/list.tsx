import { DefaultProps, lwh } from '@motajs/render-vue';
import { computed, defineComponent, ref, SlotsType, VNode, watch } from 'vue';
import { Selection } from './misc';
import {
    CanvasStyle,
    ElementLocator,
    Font,
    RectRCircleParams
} from '@motajs/render';
import { SetupComponentOptions } from '@motajs/system';
import { Scroll } from './scroll';

export interface ListProps extends DefaultProps {
    /** 列表内容，第一项表示 id，第二项表示显示的内容 */
    list: [string, string][];
    /** 定位 */
    loc: ElementLocator;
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
        'x',
        'y',
        'width',
        'height',
        'lineHeight',
        'font',
        'winskin',
        'color',
        'border',
        'circle',
        'alphaRange'
    ],
    emits: ['update', 'update:selected']
} satisfies SetupComponentOptions<ListProps, ListEmits, keyof ListEmits>;

export const List = defineComponent<ListProps, ListEmits, keyof ListEmits>(
    (props, { emit }) => {
        /** 当前选中项 */
        const selected = ref(props.selected ?? props.list[0][0]);
        /** 行高 */
        const lh = computed(() => props.lineHeight ?? 24);
        /** 当前选中项的索引 */
        const index = computed(() =>
            props.list.findIndex(([key]) => key === selected.value)
        );

        const [loc, w] = lwh(props);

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
            <Scroll loc={loc.value}>
                {props.list.map(([key, value], i) => {
                    return (
                        <container // 得加个 container 拓展点击区域
                            loc={[0, lh.value * i, w.value, lh.value]}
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
                    loc={[0, lh.value * index.value, w.value - 10, lh.value]}
                    color={props.color}
                    border={props.border}
                    winskin={props.winskin}
                    alphaRange={props.alphaRange}
                    circle={props.circle}
                    borderSize={props.borderSize}
                    zIndex={0}
                />
            </Scroll>
        );
    },
    listProps
);

/** ListPage 启用内置关闭按钮时在列表栏底部预留的高度 */
const LIST_PAGE_CLOSE_HEIGHT = 36;

export interface ListPageProps extends ListProps {
    /** 组件定位 */
    loc: ElementLocator;
    /** 列表所占比例 */
    basis?: number;
    /** 列表是否排列在右侧 */
    right?: boolean;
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
        'list',
        'selected',
        'loc',
        'lineHeight',
        'font',
        'winskin',
        'color',
        'border',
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
    const selected = ref(props.selected ?? props.list[0][0]);

    const basis = computed(() => props.basis ?? 0.3);
    const width = computed(() => props.loc[2] ?? 200);
    const height = computed(() => props.loc[3] ?? 200);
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

    return () => (
        <container loc={props.loc}>
            <List
                {...props}
                loc={listLoc.value}
                list={props.list}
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
}, listPageProps);
