import {
    Align,
    Edges,
    Gap,
    IGridOptions,
    ILayoutChildInput,
    ILayoutComputeResult,
    ILayoutRect,
    IResolvedEdges,
    IStackOptions,
    Justify,
    TrackDef,
    TrackList
} from './types';

const ZERO_EDGES: IResolvedEdges = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * 展开边距简写为四边数值（遵循 CSS 1/2/3/4 值规则）
 */
export function resolveEdges(edges?: Edges): IResolvedEdges {
    if (edges === undefined) return ZERO_EDGES;
    if (typeof edges === 'number') {
        return { top: edges, right: edges, bottom: edges, left: edges };
    }
    if (edges.length === 1) {
        const v = edges[0];
        return { top: v, right: v, bottom: v, left: v };
    }
    if (edges.length === 2) {
        return {
            top: edges[0],
            right: edges[1],
            bottom: edges[0],
            left: edges[1]
        };
    }
    if (edges.length === 3) {
        return {
            top: edges[0],
            right: edges[1],
            bottom: edges[2],
            left: edges[1]
        };
    }
    return {
        top: edges[0],
        right: edges[1],
        bottom: edges[2],
        left: edges[3]
    };
}

/**
 * 展开间距为 [行距, 列距]
 */
export function resolveGap(
    gap?: Gap
): readonly [rowGap: number, colGap: number] {
    if (gap === undefined) return [0, 0];
    if (typeof gap === 'number') return [gap, gap];
    return [gap[0], gap[1]];
}

/**
 * 浅比较两个配置对象是否键值完全一致
 */
export function shallowEqualObject(
    a: object | undefined,
    b: object | undefined
): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
        const va = (a as Record<string, unknown>)[key];
        const vb = (b as Record<string, unknown>)[key];
        if (va === vb) continue;
        if (Array.isArray(va) && Array.isArray(vb)) {
            if (va.length !== vb.length) return false;
            for (let i = 0; i < va.length; i++) {
                if (va[i] !== vb[i]) return false;
            }
            continue;
        }
        return false;
    }
    return true;
}

/**
 * 边缘取整：对齐相邻边缘，避免子像素缝隙与抖动
 */
export function roundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    enabled: boolean
): ILayoutRect {
    if (!enabled) {
        return {
            x,
            y,
            width: Math.max(0, width),
            height: Math.max(0, height)
        };
    }
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rRight = Math.round(x + width);
    const rBottom = Math.round(y + height);
    return {
        x: rx,
        y: ry,
        width: Math.max(0, rRight - rx),
        height: Math.max(0, rBottom - ry)
    };
}

/**
 * 计算 `inset` 贴边覆盖子项的矩形（相对父容器外框 [0..containerW, 0..containerH]）
 */
function resolveInsetRect(
    child: ILayoutChildInput,
    containerW: number,
    containerH: number,
    roundToPixel: boolean
): ILayoutRect {
    const raw = child.inset!;
    let top: number | undefined;
    let right: number | undefined;
    let bottom: number | undefined;
    let left: number | undefined;
    if (typeof raw === 'number') {
        top = right = bottom = left = raw;
    } else if (raw.length === 1) {
        top = right = bottom = left = raw[0];
    } else if (raw.length === 2) {
        top = bottom = raw[0];
        right = left = raw[1];
    } else if (raw.length === 3) {
        top = raw[0];
        right = left = raw[1];
        bottom = raw[2];
    } else {
        [top, right, bottom, left] = raw;
    }

    let w: number;
    if (child.explicitWidth !== undefined) {
        w = child.explicitWidth;
    } else if (left !== undefined && right !== undefined && child.resizable) {
        w = Math.max(0, containerW - left - right);
    } else {
        w = child.intrinsicWidth;
    }

    let h: number;
    if (child.explicitHeight !== undefined) {
        h = child.explicitHeight;
    } else if (top !== undefined && bottom !== undefined && child.resizable) {
        h = Math.max(0, containerH - top - bottom);
    } else {
        h = child.intrinsicHeight;
    }

    const x =
        left !== undefined
            ? left
            : right !== undefined
              ? containerW - right - w
              : 0;
    const y =
        top !== undefined
            ? top
            : bottom !== undefined
              ? containerH - bottom - h
              : 0;

    return roundRect(x, y, w, h, roundToPixel);
}

/**
 * 解析主轴分布的起始偏移与步进间距
 */
function resolveJustifySpacing(
    justify: Justify,
    freeSpace: number,
    count: number,
    gap: number
): readonly [offset: number, stepGap: number] {
    if (count === 0) return [0, gap];
    if (freeSpace <= 0) {
        if (justify === 'center') return [freeSpace / 2, gap];
        if (justify === 'end') return [freeSpace, gap];
        return [0, gap];
    }
    switch (justify) {
        case 'center':
            return [freeSpace / 2, gap];
        case 'end':
            return [freeSpace, gap];
        case 'between':
            return count <= 1 ? [0, gap] : [0, gap + freeSpace / (count - 1)];
        case 'around': {
            const per = freeSpace / count;
            return [per / 2, gap + per];
        }
        case 'evenly': {
            const per = freeSpace / (count + 1);
            return [per, gap + per];
        }
        case 'start':
        default:
            return [0, gap];
    }
}

interface IPreparedStackItem {
    readonly index: number;
    readonly child: ILayoutChildInput;
    readonly margin: IResolvedEdges;
    readonly mainMargin: number;
    readonly crossMargin: number;
    readonly baseMain: number;
    finalMain: number;
    finalCross: number;
    readonly hasExplicitCross: boolean;
}

interface IStackLine {
    readonly items: IPreparedStackItem[];
    mainSize: number;
    crossSize: number;
}

/**
 * 极简横排 / 竖排 / 自动换行求解器（默认永不压缩子项）
 */
export function solveStack(
    children: readonly ILayoutChildInput[],
    containerWidth: number | undefined,
    containerHeight: number | undefined,
    direction: 'row' | 'col',
    options: Readonly<IStackOptions> = {}
): ILayoutComputeResult {
    const isRow = direction === 'row';
    const wrap = isRow && !!options.wrap;
    const align: Align =
        options.align ?? (options.center ? 'center' : 'stretch');
    const justify: Justify =
        options.justify ?? (options.center ? 'center' : 'start');
    const roundToPixel = options.roundToPixel ?? true;
    const unbounded = options.unboundedAxis ?? 'none';

    const padding = resolveEdges(options.padding);
    const [rowGap, colGap] = resolveGap(options.gap);
    const mainGap = isRow ? colGap : rowGap;
    const crossGap = isRow ? rowGap : colGap;

    const effW =
        unbounded === 'width' || unbounded === 'both'
            ? undefined
            : containerWidth;
    const effH =
        unbounded === 'height' || unbounded === 'both'
            ? undefined
            : containerHeight;

    const availW =
        effW !== undefined
            ? Math.max(0, effW - padding.left - padding.right)
            : undefined;
    const availH =
        effH !== undefined
            ? Math.max(0, effH - padding.top - padding.bottom)
            : undefined;

    const availMain = isRow ? availW : availH;
    const availCross = isRow ? availH : availW;

    const prepared: IPreparedStackItem[] = [];

    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.collapse || child.inset !== undefined) continue;

        const margin = resolveEdges(child.margin);
        const mainMargin = isRow
            ? margin.left + margin.right
            : margin.top + margin.bottom;
        const crossMargin = isRow
            ? margin.top + margin.bottom
            : margin.left + margin.right;

        const explicitW = child.explicitWidth;
        const explicitH = child.explicitHeight;

        let measuredW: number;
        let measuredH: number;
        if (explicitW !== undefined && explicitH !== undefined) {
            measuredW = explicitW;
            measuredH = explicitH;
        } else if (child.measure) {
            const innerAvailW =
                availW !== undefined
                    ? Math.max(0, availW - margin.left - margin.right)
                    : undefined;
            const constraintW =
                explicitW !== undefined
                    ? explicitW
                    : isRow
                      ? undefined
                      : innerAvailW;
            const constraintH = explicitH;
            const measured = child.measure(constraintW, constraintH);
            measuredW = explicitW ?? measured.width;
            measuredH = explicitH ?? measured.height;
        } else {
            measuredW = explicitW ?? child.intrinsicWidth;
            measuredH = explicitH ?? child.intrinsicHeight;
        }

        const baseMain = isRow ? measuredW : measuredH;
        const baseCross = isRow ? measuredH : measuredW;
        const hasExplicitCross = isRow
            ? explicitH !== undefined
            : explicitW !== undefined;

        prepared.push({
            index: i,
            child,
            margin,
            mainMargin,
            crossMargin,
            baseMain,
            finalMain: baseMain,
            finalCross: baseCross,
            hasExplicitCross
        });
    }

    // 分行（仅横排且 wrap=true 时按 availMain 折行）
    const lines: IStackLine[] = [];
    if (prepared.length > 0) {
        if (!wrap || availMain === undefined) {
            lines.push({ items: prepared, mainSize: 0, crossSize: 0 });
        } else {
            let current: IPreparedStackItem[] = [];
            let currentMain = 0;
            for (const item of prepared) {
                const outerMain = item.baseMain + item.mainMargin;
                const nextMain =
                    current.length === 0
                        ? outerMain
                        : currentMain + mainGap + outerMain;
                if (current.length > 0 && nextMain > availMain + 1e-6) {
                    lines.push({ items: current, mainSize: 0, crossSize: 0 });
                    current = [item];
                    currentMain = outerMain;
                } else {
                    current.push(item);
                    currentMain = nextMain;
                }
            }
            if (current.length > 0) {
                lines.push({ items: current, mainSize: 0, crossSize: 0 });
            }
        }
    }

    // 每行 grow 剩余空间分配（永不压缩）+ 交叉轴统计
    let maxLineMain = 0;
    let totalLinesCross = 0;

    for (const line of lines) {
        const count = line.items.length;
        const totalGaps = count > 1 ? mainGap * (count - 1) : 0;
        let usedMain = totalGaps;
        let totalGrow = 0;

        for (const item of line.items) {
            usedMain += item.baseMain + item.mainMargin;
            if (item.child.grow > 0) {
                totalGrow += item.child.grow;
            }
        }

        if (availMain !== undefined && totalGrow > 0 && availMain > usedMain) {
            const extra = availMain - usedMain;
            for (const item of line.items) {
                if (item.child.grow > 0) {
                    item.finalMain =
                        item.baseMain + (extra * item.child.grow) / totalGrow;
                }
            }
        }

        let lineMain = totalGaps;
        let lineCross = 0;
        for (const item of line.items) {
            lineMain += item.finalMain + item.mainMargin;
            if (
                !item.hasExplicitCross &&
                item.child.measure &&
                item.finalMain !== item.baseMain
            ) {
                const remeasured = isRow
                    ? item.child.measure(item.finalMain, undefined)
                    : item.child.measure(availW, item.finalMain);
                item.finalCross = isRow ? remeasured.height : remeasured.width;
            }
            const outerCross = item.finalCross + item.crossMargin;
            if (outerCross > lineCross) lineCross = outerCross;
        }

        line.mainSize = lineMain;
        line.crossSize = lineCross;
        if (lineMain > maxLineMain) maxLineMain = lineMain;
        totalLinesCross += lineCross;
    }

    if (lines.length > 1) {
        totalLinesCross += crossGap * (lines.length - 1);
    }

    // 单行且交叉轴定长时，行高/行宽铺满容器交叉轴
    if (lines.length === 1 && availCross !== undefined) {
        lines[0].crossSize = availCross;
    }

    const finalMainContent = availMain ?? maxLineMain;
    const contentWidth =
        (isRow ? maxLineMain : totalLinesCross) + padding.left + padding.right;
    const contentHeight =
        (isRow ? totalLinesCross : maxLineMain) + padding.top + padding.bottom;
    const finalContainerW = effW ?? contentWidth;
    const finalContainerH = effH ?? contentHeight;

    const rects: ILayoutRect[] = new Array(children.length).fill({
        x: 0,
        y: 0,
        width: 0,
        height: 0
    });

    let crossCursor = 0;
    for (const line of lines) {
        const freeMain = finalMainContent - line.mainSize;
        const [mainStart, itemStepGap] = resolveJustifySpacing(
            justify,
            freeMain,
            line.items.length,
            mainGap
        );
        let mainCursor = mainStart;

        for (const item of line.items) {
            const selfAlign = item.child.alignSelf ?? align;
            let itemCross = item.finalCross;
            if (
                selfAlign === 'stretch' &&
                !item.hasExplicitCross &&
                item.child.resizable
            ) {
                itemCross = Math.max(0, line.crossSize - item.crossMargin);
            }

            const mainMarginStart = isRow ? item.margin.left : item.margin.top;
            const crossMarginStart = isRow ? item.margin.top : item.margin.left;
            const crossMarginEnd = isRow
                ? item.margin.bottom
                : item.margin.right;

            let crossOffset = crossMarginStart;
            const freeItemCross =
                line.crossSize - itemCross - crossMarginStart - crossMarginEnd;
            if (selfAlign === 'center') {
                crossOffset = crossMarginStart + freeItemCross / 2;
            } else if (selfAlign === 'end') {
                crossOffset = line.crossSize - crossMarginEnd - itemCross;
            }

            const mainPos = mainCursor + mainMarginStart;
            const crossPos = crossCursor + crossOffset;
            const x = isRow ? padding.left + mainPos : padding.left + crossPos;
            const y = isRow ? padding.top + crossPos : padding.top + mainPos;
            const w = isRow ? item.finalMain : itemCross;
            const h = isRow ? itemCross : item.finalMain;

            rects[item.index] = roundRect(x, y, w, h, roundToPixel);
            mainCursor += item.finalMain + item.mainMargin + itemStepGap;
        }

        crossCursor += line.crossSize + crossGap;
    }

    // 贴边覆盖子项（inset）
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.collapse || child.inset === undefined) continue;
        rects[i] = resolveInsetRect(
            child,
            finalContainerW,
            finalContainerH,
            roundToPixel
        );
    }

    return { contentWidth, contentHeight, rects };
}

interface IParsedTrack {
    readonly kind: 'fixed' | 'auto' | 'fr';
    readonly fixedPx: number;
    readonly fr: number;
    size: number;
}

function expandTrackList(list: TrackList | undefined): TrackDef[] {
    if (list === undefined) return [];
    if (typeof list === 'number') {
        const count = Math.max(1, Math.floor(list));
        return new Array<TrackDef>(count).fill('1fr');
    }
    return [...list];
}

function parseTrack(def: TrackDef): IParsedTrack {
    if (typeof def === 'number') {
        const px = Math.max(0, def);
        return { kind: 'fixed', fixedPx: px, fr: 0, size: px };
    }
    if (def === 'auto') {
        return { kind: 'auto', fixedPx: 0, fr: 0, size: 0 };
    }
    const fr = Math.max(0, Number(def.slice(0, -2)) || 1);
    return { kind: 'fr', fixedPx: 0, fr, size: 0 };
}

function solveAxisTracks(
    tracks: IParsedTrack[],
    availSize: number | undefined,
    gap: number,
    needs: readonly {
        readonly start: number;
        readonly span: number;
        readonly size: number;
    }[]
): void {
    const count = tracks.length;
    if (count === 0) return;

    for (const track of tracks) {
        track.size = track.kind === 'fixed' ? track.fixedPx : 0;
    }

    for (const item of needs) {
        if (item.span !== 1) continue;
        const track = tracks[item.start];
        if (!track) continue;
        if (
            track.kind === 'auto' ||
            (track.kind === 'fr' && availSize === undefined)
        ) {
            if (item.size > track.size) track.size = item.size;
        }
    }

    for (const item of needs) {
        if (item.span <= 1) continue;
        let current = gap * (item.span - 1);
        const flex: IParsedTrack[] = [];
        for (let i = item.start; i < item.start + item.span; i++) {
            const track = tracks[i];
            if (!track) continue;
            current += track.size;
            if (
                track.kind === 'auto' ||
                (track.kind === 'fr' && availSize === undefined)
            ) {
                flex.push(track);
            }
        }
        if (item.size > current && flex.length > 0) {
            const extra = (item.size - current) / flex.length;
            for (const track of flex) track.size += extra;
        }
    }

    let totalFr = 0;
    for (const track of tracks) {
        if (track.kind === 'fr') totalFr += track.fr;
    }
    if (totalFr <= 0) return;

    if (availSize === undefined) {
        let unit = 0;
        for (const track of tracks) {
            if (track.kind === 'fr' && track.fr > 0) {
                const candidate = track.size / track.fr;
                if (candidate > unit) unit = candidate;
            }
        }
        for (const track of tracks) {
            if (track.kind === 'fr') track.size = unit * track.fr;
        }
        return;
    }

    let fixedUsed = count > 1 ? gap * (count - 1) : 0;
    for (const track of tracks) {
        if (track.kind !== 'fr') fixedUsed += track.size;
    }
    const free = Math.max(0, availSize - fixedUsed);
    for (const track of tracks) {
        if (track.kind === 'fr') {
            track.size = (free * track.fr) / totalFr;
        }
    }
}

/**
 * 极简二维网格求解器（列数/列宽数组 + 行高 + 自动流式放置 + 跨格）
 */
export function solveGrid(
    children: readonly ILayoutChildInput[],
    containerWidth: number | undefined,
    containerHeight: number | undefined,
    options: Readonly<IGridOptions> = {}
): ILayoutComputeResult & {
    readonly colCount: number;
    readonly rowCount: number;
} {
    const padding = resolveEdges(options.padding);
    const [rowGap, colGap] = resolveGap(options.gap);
    const defaultAlign: Align = options.align ?? 'stretch';
    const justifyItems: Align = options.justifyItems ?? defaultAlign;
    const alignItems: Align = options.alignItems ?? defaultAlign;
    const roundToPixel = options.roundToPixel ?? true;
    const unbounded = options.unboundedAxis ?? 'none';

    const effW =
        unbounded === 'width' || unbounded === 'both'
            ? undefined
            : containerWidth;
    const effH =
        unbounded === 'height' || unbounded === 'both'
            ? undefined
            : containerHeight;

    const availW =
        effW !== undefined
            ? Math.max(0, effW - padding.left - padding.right)
            : undefined;
    const availH =
        effH !== undefined
            ? Math.max(0, effH - padding.top - padding.bottom)
            : undefined;
    const rowHeightDef: TrackDef =
        options.rowHeight ?? (availH !== undefined ? '1fr' : 'auto');

    const colDefs = expandTrackList(options.cols);
    if (colDefs.length === 0) colDefs.push('1fr');
    const rowDefs = expandTrackList(options.rows);

    let colCount = colDefs.length;
    let rowCount = rowDefs.length;
    const occupied = new Set<string>();

    const isFree = (r: number, c: number, rs: number, cs: number): boolean => {
        for (let rr = r; rr < r + rs; rr++) {
            for (let cc = c; cc < c + cs; cc++) {
                if (occupied.has(`${rr},${cc}`)) return false;
            }
        }
        return true;
    };

    const occupy = (r: number, c: number, rs: number, cs: number): void => {
        for (let rr = r; rr < r + rs; rr++) {
            for (let cc = c; cc < c + cs; cc++) {
                occupied.add(`${rr},${cc}`);
            }
        }
    };

    interface IPlaced {
        readonly index: number;
        readonly child: ILayoutChildInput;
        readonly margin: IResolvedEdges;
        readonly row: number;
        readonly col: number;
        readonly rowSpan: number;
        readonly colSpan: number;
    }

    const placed: IPlaced[] = [];
    const fixedCols = Math.max(1, colCount);
    let cursorRow = 0;
    let cursorCol = 0;

    // 先放显式指定 col/row 的子项，再按行流式放其余子项
    const explicitList: number[] = [];
    const autoList: number[] = [];
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.collapse || child.inset !== undefined) continue;
        if (child.col !== undefined || child.row !== undefined) {
            explicitList.push(i);
        } else {
            autoList.push(i);
        }
    }

    const pushPlaced = (
        index: number,
        r: number,
        c: number,
        rs: number,
        cs: number
    ) => {
        occupy(r, c, rs, cs);
        if (c + cs > colCount) colCount = c + cs;
        if (r + rs > rowCount) rowCount = r + rs;
        placed.push({
            index,
            child: children[index],
            margin: resolveEdges(children[index].margin),
            row: r,
            col: c,
            rowSpan: rs,
            colSpan: cs
        });
    };

    for (const i of explicitList) {
        const child = children[i];
        const cs = Math.max(1, Math.floor(child.colSpan));
        const rs = Math.max(1, Math.floor(child.rowSpan));
        let r =
            child.row !== undefined
                ? Math.max(0, Math.floor(child.row) - 1)
                : 0;
        let c =
            child.col !== undefined
                ? Math.max(0, Math.floor(child.col) - 1)
                : 0;
        if (child.row === undefined) {
            while (!isFree(r, c, rs, cs)) r++;
        } else if (child.col === undefined) {
            while (!isFree(r, c, rs, cs)) c++;
        }
        pushPlaced(i, r, c, rs, cs);
    }

    for (const i of autoList) {
        const child = children[i];
        const cs = Math.max(1, Math.floor(child.colSpan));
        const rs = Math.max(1, Math.floor(child.rowSpan));
        const limit = Math.max(fixedCols, cs);
        while (true) {
            if (cursorCol + cs > limit) {
                cursorCol = 0;
                cursorRow++;
                continue;
            }
            if (isFree(cursorRow, cursorCol, rs, cs)) break;
            cursorCol++;
        }
        pushPlaced(i, cursorRow, cursorCol, rs, cs);
        cursorCol += cs;
    }

    const colTracks: IParsedTrack[] = [];
    for (let c = 0; c < colCount; c++) {
        colTracks.push(parseTrack(c < colDefs.length ? colDefs[c] : '1fr'));
    }

    const rowTracks: IParsedTrack[] = [];
    for (let r = 0; r < rowCount; r++) {
        rowTracks.push(
            parseTrack(r < rowDefs.length ? rowDefs[r] : rowHeightDef)
        );
    }

    // 1. 先求列宽
    const colNeeds = placed.map(item => {
        const ch = item.child;
        const w =
            ch.explicitWidth ??
            (ch.measure
                ? ch.measure(undefined, undefined).width
                : ch.intrinsicWidth);
        return {
            start: item.col,
            span: item.colSpan,
            size: w + item.margin.left + item.margin.right
        };
    });
    solveAxisTracks(colTracks, availW, colGap, colNeeds);

    const getColSpanWidth = (start: number, span: number): number => {
        let sum = span > 1 ? colGap * (span - 1) : 0;
        for (let c = start; c < start + span; c++)
            sum += colTracks[c]?.size ?? 0;
        return sum;
    };

    // 2. 按求出的单元格宽度求行高
    const rowNeeds = placed.map(item => {
        const ch = item.child;
        const cellW = Math.max(
            0,
            getColSpanWidth(item.col, item.colSpan) -
                item.margin.left -
                item.margin.right
        );
        const h =
            ch.explicitHeight ??
            (ch.measure
                ? ch.measure(cellW, undefined).height
                : ch.intrinsicHeight);
        return {
            start: item.row,
            span: item.rowSpan,
            size: h + item.margin.top + item.margin.bottom
        };
    });
    solveAxisTracks(rowTracks, availH, rowGap, rowNeeds);

    let totalColsW = colCount > 1 ? colGap * (colCount - 1) : 0;
    for (const t of colTracks) totalColsW += t.size;
    let totalRowsH = rowCount > 1 ? rowGap * (rowCount - 1) : 0;
    for (const t of rowTracks) totalRowsH += t.size;

    const contentWidth = totalColsW + padding.left + padding.right;
    const contentHeight = totalRowsH + padding.top + padding.bottom;
    const finalContainerW = effW ?? contentWidth;
    const finalContainerH = effH ?? contentHeight;

    const colStarts: number[] = [];
    let cx = padding.left;
    for (let c = 0; c < colCount; c++) {
        colStarts.push(cx);
        cx += colTracks[c].size + colGap;
    }

    const rowStarts: number[] = [];
    let cy = padding.top;
    for (let r = 0; r < rowCount; r++) {
        rowStarts.push(cy);
        cy += rowTracks[r].size + rowGap;
    }

    const rects: ILayoutRect[] = new Array(children.length).fill({
        x: 0,
        y: 0,
        width: 0,
        height: 0
    });

    for (const item of placed) {
        const ch = item.child;
        const cellX = colStarts[item.col] ?? padding.left;
        const cellY = rowStarts[item.row] ?? padding.top;
        const lastCol = item.col + item.colSpan - 1;
        const lastRow = item.row + item.rowSpan - 1;
        const cellW =
            (colStarts[lastCol] ?? cellX) +
            (colTracks[lastCol]?.size ?? 0) -
            cellX;
        const cellH =
            (rowStarts[lastRow] ?? cellY) +
            (rowTracks[lastRow]?.size ?? 0) -
            cellY;

        const innerW = Math.max(
            0,
            cellW - item.margin.left - item.margin.right
        );
        const innerH = Math.max(
            0,
            cellH - item.margin.top - item.margin.bottom
        );

        const jAlign = ch.alignSelf ?? justifyItems;
        const aAlign = ch.alignSelf ?? alignItems;

        const measured =
            ch.measure &&
            (ch.explicitWidth === undefined || ch.explicitHeight === undefined)
                ? ch.measure(innerW, innerH)
                : null;

        const w =
            ch.explicitWidth !== undefined
                ? ch.explicitWidth
                : jAlign === 'stretch' && ch.resizable
                  ? innerW
                  : (measured?.width ?? ch.intrinsicWidth);
        const h =
            ch.explicitHeight !== undefined
                ? ch.explicitHeight
                : aAlign === 'stretch' && ch.resizable
                  ? innerH
                  : (measured?.height ?? ch.intrinsicHeight);

        let x = cellX + item.margin.left;
        if (jAlign === 'center')
            x = cellX + item.margin.left + (innerW - w) / 2;
        else if (jAlign === 'end') x = cellX + cellW - item.margin.right - w;

        let y = cellY + item.margin.top;
        if (aAlign === 'center') y = cellY + item.margin.top + (innerH - h) / 2;
        else if (aAlign === 'end') y = cellY + cellH - item.margin.bottom - h;

        rects[item.index] = roundRect(x, y, w, h, roundToPixel);
    }

    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.collapse || child.inset === undefined) continue;
        rects[i] = resolveInsetRect(
            child,
            finalContainerW,
            finalContainerH,
            roundToPixel
        );
    }

    return { contentWidth, contentHeight, rects, colCount, rowCount };
}
