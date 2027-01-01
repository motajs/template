import { CanvasStyle, ElementLocator } from '@motajs/render';

/** 边距值：遵循 CSS 简写规则，支持单值、1/2/3/4 元组 */
export type Edges =
    | number
    | readonly [all: number]
    | readonly [vertical: number, horizontal: number]
    | readonly [top: number, horizontal: number, bottom: number]
    | readonly [top: number, right: number, bottom: number, left: number];

/** 贴边覆盖定位值：遵循 CSS 1/2/3/4 元组规则，并支持用 undefined 表示该边不约束 */
export type InsetEdges =
    | number
    | readonly [all: number | undefined]
    | readonly [vertical: number | undefined, horizontal: number | undefined]
    | readonly [
          top: number | undefined,
          horizontal: number | undefined,
          bottom: number | undefined
      ]
    | readonly [
          top: number | undefined,
          right: number | undefined,
          bottom: number | undefined,
          left: number | undefined
      ];

/** 间距值：单值或 [行距, 列距] */
export type Gap = number | readonly [rowGap: number, colGap: number];

/** 交叉轴/单元格对齐方式 */
export type Align = 'start' | 'center' | 'end' | 'stretch';

/** 主轴分布方式 */
export type Justify =
    | 'start'
    | 'center'
    | 'end'
    | 'between'
    | 'around'
    | 'evenly';

/** 网格轨道定义：固定像素、按内容自适应，或弹性份数 */
export type TrackDef = number | 'auto' | `${number}fr`;

/** 网格轨道列表：数字 N 等价于 N 列/行 '1fr'，或显式轨道数组 */
export type TrackList = number | readonly TrackDef[];

/** 无界滚动轴（供 Scroll 虚拟滚动在滚动轴上由内容撑开总长） */
export type UnboundedAxis = 'none' | 'width' | 'height' | 'both';

/** 展开后的四边边距 */
export interface IResolvedEdges {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
}

/** 单个子元素的最终布局矩形（相对父容器左上角，未含锚点补偿） */
export interface ILayoutRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** 布局测量结果 */
export interface ILayoutMeasuredSize {
    readonly width: number;
    readonly height: number;
}

/** 自定义带约束测量回调（供多行换行文本等需要宽定高的元素接入） */
export type LayoutMeasureFn = (
    availWidth: number | undefined,
    availHeight: number | undefined
) => ILayoutMeasuredSize;

/** 单次布局计算输出 */
export interface ILayoutComputeResult {
    /** 内容区总宽度（含 padding） */
    readonly contentWidth: number;
    /** 内容区总高度（含 padding） */
    readonly contentHeight: number;
    /** 与输入子节点一一对应的最终布局矩形 */
    readonly rects: readonly ILayoutRect[];
}

/** 布局容器可选的轻量背景与圆角边框样式 */
export interface ILayoutBoxStyle {
    /** 背景填充色/渐变 */
    bg?: CanvasStyle;
    /** 边框描边色 */
    border?: CanvasStyle;
    /** 边框线宽，默认 1 */
    borderWidth?: number;
    /** 圆角半径，默认 0 */
    radius?: number;
}

/** 横排 / 竖排容器配置（极简模型：默认永不压缩子元素） */
export interface IStackOptions extends ILayoutBoxStyle {
    /** 子项间距（单值或 [行距, 列距]） */
    gap?: Gap;
    /** 容器内边距 */
    padding?: Edges;
    /** 交叉轴对齐，默认 'stretch' */
    align?: Align;
    /** 主轴分布，默认 'start' */
    justify?: Justify;
    /** 居中简写：等价于 justify='center' 且 align='center'（显式传值优先） */
    center?: boolean;
    /** 横排时是否自动换行，默认 false */
    wrap?: boolean;
    /** 是否按容器边界裁剪溢出内容，默认 false */
    clip?: boolean;
    /** 无界滚动轴，默认 'none' */
    unboundedAxis?: UnboundedAxis;
    /** 是否启用边缘像素取整，默认 true */
    roundToPixel?: boolean;
}

/** 网格容器配置 */
export interface IGridOptions extends ILayoutBoxStyle {
    /** 列定义：数字 N 表示 N 等分，或轨道数组如 [40, '1fr', '1fr'] */
    cols?: TrackList;
    /** 行定义：数字 N 表示 N 等分，或轨道数组；不传时按内容或 rowHeight 自动扩展 */
    rows?: TrackList;
    /** 未显式声明行的默认行高，默认 'auto' */
    rowHeight?: number | 'auto';
    /** 单元格间距（单值或 [行距, 列距]） */
    gap?: Gap;
    /** 容器内边距 */
    padding?: Edges;
    /** 单元格内水平与垂直对齐，默认 'stretch' */
    align?: Align;
    /** 单元格内水平对齐（覆盖 align） */
    justifyItems?: Align;
    /** 单元格内垂直对齐（覆盖 align） */
    alignItems?: Align;
    /** 是否按容器边界裁剪溢出内容，默认 false */
    clip?: boolean;
    /** 无界滚动轴，默认 'none' */
    unboundedAxis?: UnboundedAxis;
    /** 是否启用边缘像素取整，默认 true */
    roundToPixel?: boolean;
}

/** 侧载到任意子元素上的拍平布局属性 */
export interface ILayoutChildProps {
    /** 占据父容器剩余空间的权重（true 等价于 1） */
    grow?: boolean | number;
    /** 覆盖父容器交叉轴对齐 */
    alignSelf?: Align;
    /** 网格跨列数，默认 1 */
    colSpan?: number;
    /** 网格跨行数，默认 1 */
    rowSpan?: number;
    /** 网格显式起始列（1-based） */
    gridCol?: number;
    /** 网格显式起始行（1-based） */
    gridRow?: number;
    /** 外边距 */
    margin?: Edges;
    /** 贴边覆盖定位：设置后脱离流并相对父容器外框定位/铺满（如 inset={0} 或贴底 [undefined, 12, 0, 12]） */
    inset?: InsetEdges;
    /** 折叠占位并自动隐藏（区别于仅视觉隐藏的 hidden，不干扰 Scroll 虚拟滚动） */
    collapse?: boolean;
}

/** 纯求解器使用的子项输入结构 */
export interface ILayoutChildInput {
    readonly grow: number;
    readonly alignSelf?: Align;
    readonly colSpan: number;
    readonly rowSpan: number;
    readonly col?: number;
    readonly row?: number;
    readonly margin?: Edges;
    readonly inset?: InsetEdges;
    readonly collapse: boolean;
    readonly explicitWidth?: number;
    readonly explicitHeight?: number;
    readonly intrinsicWidth: number;
    readonly intrinsicHeight: number;
    readonly resizable: boolean;
    readonly measure?: LayoutMeasureFn;
}

/** 纯函数布局接口的容器边界输入（支持 [x, y, w, h] 或 { x?, y?, width, height }） */
export type LayoutBoxInput =
    | ElementLocator
    | {
          readonly x?: number;
          readonly y?: number;
          readonly width: number;
          readonly height: number;
      };

/** 纯函数横排/竖排单项规格 */
export type StackItemSpec =
    | number
    | `${number}fr`
    | {
          /** 主轴尺寸：固定像素或 'Nfr' 弹性份数 */
          readonly size?: number | `${number}fr`;
          /** 交叉轴固定尺寸（不填则按 align 自动对齐或拉伸） */
          readonly cross?: number;
          /** 外边距 */
          readonly margin?: Edges;
          /** 单项交叉轴对齐覆盖 */
          readonly align?: Align;
      };

/** 纯函数自动换行单项规格 */
export type WrapItemSpec =
    | number
    | {
          readonly width: number;
          readonly height?: number;
          readonly margin?: Edges;
      };

/** 纯函数网格单项跨格规格 */
export interface IGridItemSpec {
    readonly colSpan?: number;
    readonly rowSpan?: number;
    readonly col?: number;
    readonly row?: number;
    readonly margin?: Edges;
}

/** 纯函数数组布局返回值 */
export interface IPureLayoutResult {
    /** 每个子项对应的 ElementLocator（[x, y, w, h]） */
    readonly locs: readonly ElementLocator[];
    /** 每个子项对应的矩形 */
    readonly rects: readonly ILayoutRect[];
    /** 内容总宽 */
    readonly width: number;
    /** 内容总高 */
    readonly height: number;
}

/** 纯函数具名槽位布局返回值 */
export interface IPureNamedLayoutResult<
    K extends string
> extends IPureLayoutResult {
    /** 按输入键名映射的 ElementLocator */
    readonly slots: Readonly<Record<K, ElementLocator>>;
}

/** 纯函数网格布局返回值 */
export interface IPureGridLayoutResult extends IPureLayoutResult {
    /** 实际列数 */
    readonly cols: number;
    /** 实际行数 */
    readonly rows: number;
}

/** 纯函数自动换行布局返回值 */
export interface IPureWrapLayoutResult extends IPureLayoutResult {
    /** 折行后的总行数 */
    readonly lineCount: number;
}

/** 纯函数具名槽位布局返回值 */
export interface IPureNamedLayoutResult<
    K extends string
> extends IPureLayoutResult {
    /** 按输入键名映射的 ElementLocator */
    readonly slots: Readonly<Record<K, ElementLocator>>;
}

/** 纯函数网格布局返回值 */
export interface IPureGridLayoutResult extends IPureLayoutResult {
    /** 实际列数 */
    readonly cols: number;
    /** 实际行数 */
    readonly rows: number;
}

/** 纯函数自动换行布局返回值 */
export interface IPureWrapLayoutResult extends IPureLayoutResult {
    /** 折行后的总行数 */
    readonly lineCount: number;
}
