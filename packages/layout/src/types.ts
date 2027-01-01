export type PercentageString = `${number}%`;
export type FrString = `${number}fr`;

/** 长度值：像素数值、'auto' 或百分比字符串（相对父容器内容区） */
export type Length = number | 'auto' | PercentageString;

/** 四边简写：统一值、[上下, 左右] 或 [上, 右, 下, 左] */
export type Edges =
    | number
    | readonly [vertical: number, horizontal: number]
    | readonly [top: number, right: number, bottom: number, left: number];

/** 展开后的四边数值 */
export interface IResolvedEdges {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
}

/** 间距简写：统一间距或 [行间距, 列间距] */
export type GapValue = number | readonly [rowGap: number, columnGap: number];

/** Grid 轨道尺寸定义 */
export type TrackSize =
    | number
    | 'auto'
    | PercentageString
    | FrString
    | { readonly min: Length; readonly max: TrackSize };

/** Grid 轨道列表：强类型数组或空格分隔简写字符串（如 `'1fr 1fr 80px'`） */
export type TrackList = readonly TrackSize[] | string;

export type FlexDirection = 'row' | 'row-reverse' | 'column' | 'column-reverse';
export type FlexWrap = 'nowrap' | 'wrap' | 'wrap-reverse';
export type JustifyContent =
    | 'start'
    | 'center'
    | 'end'
    | 'between'
    | 'around'
    | 'evenly';
export type AlignItems = 'start' | 'center' | 'end' | 'stretch';
export type AlignContent =
    | 'start'
    | 'center'
    | 'end'
    | 'stretch'
    | 'between'
    | 'around';
export type AlignSelf = 'auto' | AlignItems;
export type GridAutoFlow = 'row' | 'column';
export type LayoutDisplay = 'flex-item' | 'none';
export type UnboundedAxis = 'none' | 'width' | 'height' | 'both';

/** Flex 容器布局选项 */
export interface IFlexOptions {
    /** 主轴方向，默认 `'row'` */
    readonly direction?: FlexDirection;
    /** 换行策略，默认 `'nowrap'` */
    readonly wrap?: FlexWrap;
    /** 主轴对齐方式，默认 `'start'` */
    readonly justify?: JustifyContent;
    /** 交叉轴子项对齐方式，默认 `'stretch'` */
    readonly align?: AlignItems;
    /** 多行交叉轴行间对齐方式，默认 `'start'` */
    readonly alignContent?: AlignContent;
    /** 主/交叉轴间距（数字或 `[rowGap, columnGap]`） */
    readonly gap?: GapValue;
    /** 行间距（优先级高于 `gap`） */
    readonly rowGap?: number;
    /** 列间距（优先级高于 `gap`） */
    readonly columnGap?: number;
    /** 容器内边距 */
    readonly padding?: Edges;
    /** 是否对最终坐标与尺寸做边缘像素对齐，默认 `true` */
    readonly roundToPixel?: boolean;
    /** 标记无限延伸轴（例如用于 Scroll 滚动内容容器），默认 `'none'` */
    readonly unboundedAxis?: UnboundedAxis;
}

/** Grid 容器布局选项 */
export interface IGridOptions {
    /** 列轨道定义，默认 `['1fr']` */
    readonly columns?: TrackList;
    /** 行轨道定义（省略时由隐式行自动生成） */
    readonly rows?: TrackList;
    /** 隐式行默认轨道尺寸，默认 `'auto'` */
    readonly autoRows?: TrackSize;
    /** 隐式列默认轨道尺寸，默认 `'auto'` */
    readonly autoColumns?: TrackSize;
    /** 自动放置流向，默认 `'row'` */
    readonly autoFlow?: GridAutoFlow;
    /** 网格间距（数字或 `[rowGap, columnGap]`） */
    readonly gap?: GapValue;
    /** 行间距（优先级高于 `gap`） */
    readonly rowGap?: number;
    /** 列间距（优先级高于 `gap`） */
    readonly columnGap?: number;
    /** 容器内边距 */
    readonly padding?: Edges;
    /** 单元格内子项水平对齐方式，默认 `'stretch'` */
    readonly justifyItems?: AlignItems;
    /** 单元格内子项垂直对齐方式，默认 `'stretch'` */
    readonly alignItems?: AlignItems;
    /** 整体列轨道在容器内的水平对齐方式，默认 `'start'` */
    readonly justifyContent?: JustifyContent;
    /** 整体行轨道在容器内的垂直对齐方式，默认 `'start'` */
    readonly alignContent?: AlignContent;
    /** 是否对最终坐标与尺寸做边缘像素对齐，默认 `true` */
    readonly roundToPixel?: boolean;
    /** 标记无限延伸轴（例如用于 Scroll 滚动内容容器），默认 `'none'` */
    readonly unboundedAxis?: UnboundedAxis;
}

/** 子元素侧载的布局样式（通过 `layout={...}` prop 传递） */
export interface ILayoutItemStyle {
    /** 显式宽度（覆盖元素自身 width） */
    readonly width?: Length;
    /** 显式高度（覆盖元素自身 height） */
    readonly height?: Length;
    /** 最小宽度 */
    readonly minWidth?: Length;
    /** 最大宽度 */
    readonly maxWidth?: Length;
    /** 最小高度 */
    readonly minHeight?: Length;
    /** 最大高度 */
    readonly maxHeight?: Length;
    /** 外边距 */
    readonly margin?: Edges;
    /** 宽高比（`width / height`），当仅一侧确定时推导另一侧 */
    readonly aspectRatio?: number;
    /** 是否参与布局流，`'none'` 表示不占位且不参与计算 */
    readonly display?: LayoutDisplay;
    /** 排版顺序（数值越小越靠前，同值保持原始顺序），默认 `0` */
    readonly order?: number;

    /** 是否脱离文档流（相对父容器内容盒/内边距盒定位，不占用流式空间） */
    readonly absolute?: boolean;
    /** 脱离文档流时的四边偏移简写（如 `inset: 0` 铺满父容器） */
    readonly inset?: Edges;
    /** 脱离文档流时的顶部偏移 */
    readonly top?: Length;
    /** 脱离文档流时的右侧偏移 */
    readonly right?: Length;
    /** 脱离文档流时的底部偏移 */
    readonly bottom?: Length;
    /** 脱离文档流时的左侧偏移 */
    readonly left?: Length;

    /** Flex 主轴放大权重，默认 `0` */
    readonly grow?: number;
    /** Flex 主轴收缩权重，默认 `1` */
    readonly shrink?: number;
    /** Flex 主轴初始基准尺寸，默认 `'auto'` */
    readonly basis?: Length;
    /** 覆盖父容器的交叉轴对齐方式，默认 `'auto'` */
    readonly alignSelf?: AlignSelf;

    /** Grid 显式起始列（1-based，第 1 列为 `1`） */
    readonly col?: number;
    /** Grid 显式起始行（1-based，第 1 行为 `1`） */
    readonly row?: number;
    /** Grid 跨越列数，默认 `1` */
    readonly colSpan?: number;
    /** Grid 跨越行数，默认 `1` */
    readonly rowSpan?: number;
    /** Grid 覆盖父容器的单元格水平对齐方式，默认 `'auto'` */
    readonly justifySelf?: AlignSelf;
}

/** 布局计算输出的矩形区域（相对父容器左上角） */
export interface ILayoutRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** 子节点按给定约束测量的返回值 */
export interface ILayoutMeasuredSize {
    readonly width: number;
    readonly height: number;
}

/** 节点带约束测量回调 */
export type LayoutMeasureFn = (
    availableWidth: number | undefined,
    availableHeight: number | undefined
) => ILayoutMeasuredSize;

/** 纯算法层的子节点输入描述 */
export interface ILayoutChildInput {
    /** 子项布局样式 */
    readonly style: Readonly<ILayoutItemStyle>;
    /** 元素是否显式通过自身 props 指定了固定宽度 */
    readonly explicitWidth?: number;
    /** 元素是否显式通过自身 props 指定了固定高度 */
    readonly explicitHeight?: number;
    /** 元素固有宽度（如文本测量宽度、图片原始宽度） */
    readonly intrinsicWidth: number;
    /** 元素固有高度（如文本测量高度、图片原始高度） */
    readonly intrinsicHeight: number;
    /** 元素是否支持被布局器拉伸改写 `size()`（`RenderText`/`Circle` 等为 `false`） */
    readonly resizable: boolean;
    /** 可选动态测量函数（用于嵌套布局容器或宽定高富文本组件） */
    readonly measure?: LayoutMeasureFn;
}

/** 纯算法层的容器布局结果 */
export interface ILayoutComputeResult {
    /** 容器最终内容所需宽度（含 padding） */
    readonly contentWidth: number;
    /** 容器最终内容所需高度（含 padding） */
    readonly contentHeight: number;
    /** 与输入子项数组一一对应的计算矩形 */
    readonly rects: readonly ILayoutRect[];
}
