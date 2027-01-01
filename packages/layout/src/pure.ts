import { ElementLocator } from '@motajs/render';
import {
    resolveEdges,
    resolveGap,
    roundRect,
    solveGrid,
    solveStack
} from './engine';
import {
    Align,
    Edges,
    Gap,
    IGridItemSpec,
    ILayoutChildInput,
    ILayoutRect,
    IPureGridLayoutResult,
    IPureLayoutResult,
    IPureNamedLayoutResult,
    IPureWrapLayoutResult,
    Justify,
    LayoutBoxInput,
    StackItemSpec,
    TrackList,
    WrapItemSpec
} from './types';

function resolveBox(
    box: LayoutBoxInput
): readonly [x: number, y: number, w: number, h: number] {
    if (Array.isArray(box)) {
        return [box[0] ?? 0, box[1] ?? 0, box[2] ?? 0, box[3] ?? 0];
    }
    const obj = box as {
        x?: number;
        y?: number;
        width: number;
        height: number;
    };
    return [obj.x ?? 0, obj.y ?? 0, obj.width, obj.height];
}

function offsetRects(
    rects: readonly ILayoutRect[],
    ox: number,
    oy: number
): { readonly rects: ILayoutRect[]; readonly locs: ElementLocator[] } {
    const outRects: ILayoutRect[] = [];
    const outLocs: ElementLocator[] = [];
    for (const r of rects) {
        const x = r.x + ox;
        const y = r.y + oy;
        outRects.push({ x, y, width: r.width, height: r.height });
        outLocs.push([x, y, r.width, r.height]);
    }
    return { rects: outRects, locs: outLocs };
}

function parseStackItem(
    spec: StackItemSpec,
    isRow: boolean
): ILayoutChildInput {
    let sizeVal: number | `${number}fr` | undefined;
    let cross: number | undefined;
    let margin: Edges | undefined;
    let align: Align | undefined;

    if (typeof spec === 'number' || typeof spec === 'string') {
        sizeVal = spec;
    } else {
        sizeVal = spec.size;
        cross = spec.cross;
        margin = spec.margin;
        align = spec.align;
    }

    let fixedMain: number | undefined;
    let grow = 0;
    if (typeof sizeVal === 'number') {
        fixedMain = Math.max(0, sizeVal);
    } else if (typeof sizeVal === 'string' && sizeVal.endsWith('fr')) {
        grow = Math.max(0, Number(sizeVal.slice(0, -2)) || 1);
    }

    return {
        grow,
        alignSelf: align,
        colSpan: 1,
        rowSpan: 1,
        margin,
        collapse: false,
        explicitWidth: isRow ? fixedMain : cross,
        explicitHeight: isRow ? cross : fixedMain,
        intrinsicWidth: 0,
        intrinsicHeight: 0,
        resizable: true
    };
}

export interface IPureStackOptions {
    readonly gap?: number;
    readonly padding?: Edges;
    readonly align?: Align;
    readonly justify?: Justify;
    readonly roundToPixel?: boolean;
}

/**
 * 纯函数横排布局：传入容器区域与子项规格（数组或具名对象），直接产出 `ElementLocator`
 */
export function layoutRow(
    box: LayoutBoxInput,
    items: readonly StackItemSpec[],
    options?: IPureStackOptions
): IPureLayoutResult;
export function layoutRow<K extends string>(
    box: LayoutBoxInput,
    items: Readonly<Record<K, StackItemSpec>>,
    options?: IPureStackOptions
): IPureNamedLayoutResult<K>;
export function layoutRow(
    box: LayoutBoxInput,
    items: readonly StackItemSpec[] | Readonly<Record<string, StackItemSpec>>,
    options: IPureStackOptions = {}
): IPureLayoutResult | IPureNamedLayoutResult<string> {
    const [ox, oy, w, h] = resolveBox(box);
    const isArr = Array.isArray(items);
    const keys = isArr ? null : Object.keys(items);
    const specs: readonly StackItemSpec[] = isArr
        ? items
        : keys!.map(k => (items as Record<string, StackItemSpec>)[k]);

    const inputs = specs.map(s => parseStackItem(s, true));
    const solved = solveStack(inputs, w, h, 'row', {
        gap: options.gap,
        padding: options.padding,
        align: options.align ?? 'stretch',
        justify: options.justify ?? 'start',
        roundToPixel: options.roundToPixel ?? true
    });
    const { rects, locs } = offsetRects(solved.rects, ox, oy);
    if (!keys) {
        return {
            locs,
            rects,
            width: solved.contentWidth,
            height: solved.contentHeight
        };
    }
    const slots: Record<string, ElementLocator> = {};
    for (let i = 0; i < keys.length; i++) {
        slots[keys[i]] = locs[i];
    }
    return {
        locs,
        rects,
        slots,
        width: solved.contentWidth,
        height: solved.contentHeight
    };
}

/**
 * 纯函数竖排布局：传入容器区域与子项规格（数组或具名对象），直接产出 `ElementLocator`
 */
export function layoutCol(
    box: LayoutBoxInput,
    items: readonly StackItemSpec[],
    options?: IPureStackOptions
): IPureLayoutResult;
export function layoutCol<K extends string>(
    box: LayoutBoxInput,
    items: Readonly<Record<K, StackItemSpec>>,
    options?: IPureStackOptions
): IPureNamedLayoutResult<K>;
export function layoutCol(
    box: LayoutBoxInput,
    items: readonly StackItemSpec[] | Readonly<Record<string, StackItemSpec>>,
    options: IPureStackOptions = {}
): IPureLayoutResult | IPureNamedLayoutResult<string> {
    const [ox, oy, w, h] = resolveBox(box);
    const isArr = Array.isArray(items);
    const keys = isArr ? null : Object.keys(items);
    const specs: readonly StackItemSpec[] = isArr
        ? items
        : keys!.map(k => (items as Record<string, StackItemSpec>)[k]);

    const inputs = specs.map(s => parseStackItem(s, false));
    const solved = solveStack(inputs, w, h, 'col', {
        gap: options.gap,
        padding: options.padding,
        align: options.align ?? 'stretch',
        justify: options.justify ?? 'start',
        roundToPixel: options.roundToPixel ?? true
    });
    const { rects, locs } = offsetRects(solved.rects, ox, oy);
    if (!keys) {
        return {
            locs,
            rects,
            width: solved.contentWidth,
            height: solved.contentHeight
        };
    }
    const slots: Record<string, ElementLocator> = {};
    for (let i = 0; i < keys.length; i++) {
        slots[keys[i]] = locs[i];
    }
    return {
        locs,
        rects,
        slots,
        width: solved.contentWidth,
        height: solved.contentHeight
    };
}

export interface IPureWrapOptions {
    /** 未指定单项高度时的默认行高，默认 24 */
    readonly rowHeight?: number;
    readonly gap?: Gap;
    readonly padding?: Edges;
    readonly align?: Align;
    readonly justify?: Justify;
    readonly offsetX?: number;
    readonly offsetY?: number;
    readonly roundToPixel?: boolean;
}

/**
 * 纯函数自动换行流布局：按 `maxWidth` 自动折行，返回每个子项的 `ElementLocator` 与折行后总高
 */
export function layoutWrap(
    maxWidth: number,
    items: readonly WrapItemSpec[],
    options: IPureWrapOptions = {}
): IPureWrapLayoutResult {
    const defaultH = options.rowHeight ?? 24;
    const ox = options.offsetX ?? 0;
    const oy = options.offsetY ?? 0;
    const pad = resolveEdges(options.padding);
    const [, colGap] = resolveGap(options.gap);
    const innerMaxW = Math.max(0, maxWidth - pad.left - pad.right);

    const inputs: ILayoutChildInput[] = items.map(spec => {
        if (typeof spec === 'number') {
            return {
                grow: 0,
                colSpan: 1,
                rowSpan: 1,
                collapse: false,
                explicitWidth: Math.max(0, spec),
                explicitHeight: defaultH,
                intrinsicWidth: Math.max(0, spec),
                intrinsicHeight: defaultH,
                resizable: true
            };
        }
        const iw = Math.max(0, spec.width);
        const ih = Math.max(0, spec.height ?? defaultH);
        return {
            grow: 0,
            colSpan: 1,
            rowSpan: 1,
            margin: spec.margin,
            collapse: false,
            explicitWidth: iw,
            explicitHeight: ih,
            intrinsicWidth: iw,
            intrinsicHeight: ih,
            resizable: true
        };
    });

    const solved = solveStack(inputs, maxWidth, undefined, 'row', {
        wrap: true,
        gap: options.gap,
        padding: options.padding,
        align: options.align ?? 'center',
        justify: options.justify ?? 'start',
        roundToPixel: options.roundToPixel ?? true
    });

    // 统计实际折行数
    let lineCount = items.length > 0 ? 1 : 0;
    let curW = 0;
    for (let i = 0; i < inputs.length; i++) {
        const m = resolveEdges(inputs[i].margin);
        const itemW = (inputs[i].explicitWidth ?? 0) + m.left + m.right;
        if (curW > 0 && curW + colGap + itemW > innerMaxW + 1e-6) {
            lineCount++;
            curW = itemW;
        } else {
            curW = curW === 0 ? itemW : curW + colGap + itemW;
        }
    }

    const { rects, locs } = offsetRects(solved.rects, ox, oy);
    return {
        locs,
        rects,
        width: solved.contentWidth,
        height: solved.contentHeight,
        lineCount
    };
}

export interface IPureGridOptions {
    /** 列数或列宽轨道数组 */
    readonly cols: TrackList;
    /** 行数或行高轨道数组（可选；省略时按 count/items 与 rowHeight 自动展开） */
    readonly rows?: TrackList;
    /** 省略 rows 时的固定行高 */
    readonly rowHeight?: number;
    /** 要生成的格子总数（与 items 二选一，均不传时按 cols * rows 生成） */
    readonly count?: number;
    /** 含跨格或显式定位的子项列表 */
    readonly items?: readonly IGridItemSpec[];
    readonly gap?: Gap;
    readonly padding?: Edges;
    readonly roundToPixel?: boolean;
}

/**
 * 纯函数网格布局：支持等分列、混合列宽（如 [40, '1fr']）与跨格，直接产出 `ElementLocator`
 */
export function layoutGrid(
    box: LayoutBoxInput,
    options: IPureGridOptions
): IPureGridLayoutResult {
    const [ox, oy, w, h] = resolveBox(box);
    const colCountHint =
        typeof options.cols === 'number'
            ? Math.max(1, Math.floor(options.cols))
            : Math.max(1, options.cols.length);
    const rowCountHint =
        options.rows === undefined
            ? 0
            : typeof options.rows === 'number'
              ? Math.max(1, Math.floor(options.rows))
              : options.rows.length;

    const specs: readonly IGridItemSpec[] = options.items
        ? options.items
        : Array.from(
              {
                  length:
                      options.count ??
                      (rowCountHint > 0
                          ? colCountHint * rowCountHint
                          : colCountHint)
              },
              () => ({})
          );

    const inputs: ILayoutChildInput[] = specs.map(spec => ({
        grow: 0,
        colSpan: spec.colSpan ?? 1,
        rowSpan: spec.rowSpan ?? 1,
        col: spec.col,
        row: spec.row,
        margin: spec.margin,
        collapse: false,
        intrinsicWidth: 0,
        intrinsicHeight: options.rowHeight ?? 0,
        resizable: true
    }));

    const solved = solveGrid(
        inputs,
        w,
        options.rows !== undefined ? h : undefined,
        {
            cols: options.cols,
            rows: options.rows,
            rowHeight: options.rowHeight ?? 'auto',
            gap: options.gap,
            padding: options.padding,
            align: 'stretch',
            roundToPixel: options.roundToPixel ?? true
        }
    );

    const { rects, locs } = offsetRects(solved.rects, ox, oy);
    return {
        locs,
        rects,
        width: solved.contentWidth,
        height: solved.contentHeight,
        cols: solved.colCount,
        rows: solved.rowCount
    };
}

/**
 * 便捷工具：将 [x, y, w, h] 矩形裁出内缩后的新矩形（常用于把外框分出内容区）
 */
export function insetBox(box: LayoutBoxInput, padding: Edges): ElementLocator {
    const [x, y, w, h] = resolveBox(box);
    const p = resolveEdges(padding);
    const r = roundRect(
        x + p.left,
        y + p.top,
        Math.max(0, w - p.left - p.right),
        Math.max(0, h - p.top - p.bottom),
        true
    );
    return [r.x, r.y, r.width, r.height];
}
