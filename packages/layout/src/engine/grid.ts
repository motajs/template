import {
    AlignItems,
    IGridOptions,
    ILayoutChildInput,
    ILayoutComputeResult,
    ILayoutRect,
    IResolvedEdges,
    JustifyContent,
    PercentageString,
    TrackSize
} from '../types';
import {
    clampSize,
    computeAbsoluteRect,
    getOrderedFlowIndices,
    measureChildBox,
    parseTrackList,
    resolveChildExplicitSize,
    resolveEdges,
    resolveGap,
    resolveLength,
    roundRect
} from './utils';

interface IParsedTrack {
    readonly kind: 'fixed' | 'auto' | 'fr';
    readonly fixedPx: number;
    readonly fr: number;
    readonly minPx: number;
    readonly maxPx: number | undefined;
    size: number;
}

interface IPlacedGridItem {
    readonly index: number;
    readonly child: ILayoutChildInput;
    readonly margin: IResolvedEdges;
    readonly colStart: number;
    readonly rowStart: number;
    readonly colSpan: number;
    readonly rowSpan: number;
}

/**
 * 解析单条轨道定义
 */
function parseTrackDef(
    def: TrackSize,
    availSize: number | undefined
): IParsedTrack {
    if (typeof def === 'number') {
        const px = Math.max(0, def);
        return {
            kind: 'fixed',
            fixedPx: px,
            fr: 0,
            minPx: px,
            maxPx: px,
            size: px
        };
    }
    if (def === 'auto') {
        return {
            kind: 'auto',
            fixedPx: 0,
            fr: 0,
            minPx: 0,
            maxPx: undefined,
            size: 0
        };
    }
    if (typeof def === 'string') {
        if (def.endsWith('fr')) {
            const fr = Math.max(0, Number(def.slice(0, -2)) || 0);
            return {
                kind: 'fr',
                fixedPx: 0,
                fr,
                minPx: 0,
                maxPx: undefined,
                size: 0
            };
        }
        if (def.endsWith('%')) {
            const px = resolveLength(def as PercentageString, availSize);
            if (px !== undefined) {
                return {
                    kind: 'fixed',
                    fixedPx: px,
                    fr: 0,
                    minPx: px,
                    maxPx: px,
                    size: px
                };
            }
            return {
                kind: 'auto',
                fixedPx: 0,
                fr: 0,
                minPx: 0,
                maxPx: undefined,
                size: 0
            };
        }
        return {
            kind: 'auto',
            fixedPx: 0,
            fr: 0,
            minPx: 0,
            maxPx: undefined,
            size: 0
        };
    }

    // { min, max } 形式
    const minPx = resolveLength(def.min, availSize) ?? 0;
    const maxTrack = parseTrackDef(def.max, availSize);
    if (maxTrack.kind === 'fr') {
        return {
            kind: 'fr',
            fixedPx: 0,
            fr: maxTrack.fr,
            minPx,
            maxPx: undefined,
            size: minPx
        };
    }
    if (maxTrack.kind === 'fixed') {
        const clampedMax = Math.max(minPx, maxTrack.fixedPx);
        return {
            kind: 'auto',
            fixedPx: 0,
            fr: 0,
            minPx,
            maxPx: clampedMax,
            size: minPx
        };
    }
    return {
        kind: 'auto',
        fixedPx: 0,
        fr: 0,
        minPx,
        maxPx: undefined,
        size: minPx
    };
}

/**
 * 占用网格查询矩阵
 */
class OccupancyGrid {
    private readonly cells: Set<string> = new Set();

    isFree(
        row: number,
        col: number,
        rowSpan: number,
        colSpan: number
    ): boolean {
        for (let r = row; r < row + rowSpan; r++) {
            for (let c = col; c < col + colSpan; c++) {
                if (this.cells.has(`${r},${c}`)) return false;
            }
        }
        return true;
    }

    occupy(row: number, col: number, rowSpan: number, colSpan: number): void {
        for (let r = row; r < row + rowSpan; r++) {
            for (let c = col; c < col + colSpan; c++) {
                this.cells.add(`${r},${c}`);
            }
        }
    }
}

/**
 * 计算整组轨道在容器内容区内的起始偏移与步进间距
 */
function resolveTrackDistribution(
    mode: JustifyContent | 'stretch',
    freeSpace: number,
    count: number,
    gap: number
): readonly [offset: number, stepGap: number] {
    if (count === 0) return [0, gap];
    if (freeSpace <= 0) {
        if (mode === 'center') return [freeSpace / 2, gap];
        if (mode === 'end') return [freeSpace, gap];
        return [0, gap];
    }
    switch (mode) {
        case 'center':
            return [freeSpace / 2, gap];
        case 'end':
            return [freeSpace, gap];
        case 'between':
            if (count <= 1) return [0, gap];
            return [0, gap + freeSpace / (count - 1)];
        case 'around': {
            const per = freeSpace / count;
            return [per / 2, gap + per];
        }
        case 'evenly': {
            const per = freeSpace / (count + 1);
            return [per, gap + per];
        }
        case 'start':
        case 'stretch':
        default:
            return [0, gap];
    }
}

/**
 * 求解单轴轨道尺寸（固定 -> auto 单跨 -> auto 多跨 -> fr 分配）
 */
function solveTracks(
    tracks: IParsedTrack[],
    availSize: number | undefined,
    gap: number,
    itemNeeds: readonly {
        readonly start: number;
        readonly span: number;
        readonly needed: number;
    }[]
): void {
    const count = tracks.length;
    if (count === 0) return;

    // 1. 初始化固定与最小尺寸
    for (const track of tracks) {
        track.size = track.kind === 'fixed' ? track.fixedPx : track.minPx;
    }

    // 2. 单跨子项撑开 auto 轨道（若容器未定尺寸，fr 轨道也需按子项固有尺寸保底）
    for (const item of itemNeeds) {
        if (item.span !== 1) continue;
        const track = tracks[item.start];
        if (!track) continue;
        if (
            track.kind === 'auto' ||
            (track.kind === 'fr' && availSize === undefined)
        ) {
            const clamped = clampSize(item.needed, track.minPx, track.maxPx);
            if (clamped > track.size) {
                track.size = clamped;
            }
        }
    }

    // 3. 多跨子项若总跨度不足，将差额均摊到所跨的 auto（或无界 fr）轨道上
    for (const item of itemNeeds) {
        if (item.span <= 1) continue;
        let current = gap * (item.span - 1);
        const flexible: IParsedTrack[] = [];
        for (let i = item.start; i < item.start + item.span; i++) {
            const track = tracks[i];
            if (!track) continue;
            current += track.size;
            if (
                track.kind === 'auto' ||
                (track.kind === 'fr' && availSize === undefined)
            ) {
                flexible.push(track);
            }
        }
        if (item.needed > current && flexible.length > 0) {
            const extra = (item.needed - current) / flexible.length;
            for (const track of flexible) {
                track.size = clampSize(
                    track.size + extra,
                    track.minPx,
                    track.maxPx
                );
            }
        }
    }

    // 4. 分配 fr 轨道
    let totalFr = 0;
    for (const track of tracks) {
        if (track.kind === 'fr') totalFr += track.fr;
    }
    if (totalFr <= 0) return;

    if (availSize === undefined) {
        // 容器该轴未定尺寸时，按 CSS Grid 规范取各 fr 轨道所需的单位最大基数
        let unit = 0;
        for (const track of tracks) {
            if (track.kind === 'fr' && track.fr > 0) {
                const candidate = track.size / track.fr;
                if (candidate > unit) unit = candidate;
            }
        }
        for (const track of tracks) {
            if (track.kind === 'fr') {
                track.size = Math.max(track.minPx, unit * track.fr);
            }
        }
        return;
    }

    const totalGaps = count > 1 ? gap * (count - 1) : 0;
    const frozen = new Array<boolean>(count).fill(false);
    for (let i = 0; i < count; i++) {
        if (tracks[i].kind !== 'fr') {
            frozen[i] = true;
        }
    }

    for (let iter = 0; iter < count; iter++) {
        let used = totalGaps;
        let activeFr = 0;
        for (let i = 0; i < count; i++) {
            if (frozen[i]) {
                used += tracks[i].size;
            } else {
                activeFr += tracks[i].fr;
            }
        }
        if (activeFr <= 0) break;

        const free = Math.max(0, availSize - used);
        let anyClamped = false;

        for (let i = 0; i < count; i++) {
            if (frozen[i]) continue;
            const track = tracks[i];
            const share = (free * track.fr) / activeFr;
            if (share < track.minPx) {
                track.size = track.minPx;
                frozen[i] = true;
                anyClamped = true;
            } else {
                track.size = share;
            }
        }

        if (!anyClamped) break;
    }
}

/**
 * 纯函数 Grid 布局求解器
 * @param children 子节点输入列表
 * @param containerWidth 容器可用外宽（`undefined` 表示由内容撑开）
 * @param containerHeight 容器可用外高（`undefined` 表示由内容撑开）
 * @param options Grid 容器配置
 */
export function computeGridLayout(
    children: readonly ILayoutChildInput[],
    containerWidth: number | undefined,
    containerHeight: number | undefined,
    options: Readonly<IGridOptions> = {}
): ILayoutComputeResult {
    const autoFlow = options.autoFlow ?? 'row';
    const autoRowsDef = options.autoRows ?? 'auto';
    const autoColsDef = options.autoColumns ?? 'auto';
    const justifyItems = options.justifyItems ?? 'stretch';
    const alignItems = options.alignItems ?? 'stretch';
    const justifyContent = options.justifyContent ?? 'start';
    const alignContent = options.alignContent ?? 'start';
    const roundToPixel = options.roundToPixel ?? true;
    const unbounded = options.unboundedAxis ?? 'none';

    const padding = resolveEdges(options.padding);
    const [rowGap, colGap] = resolveGap(
        options.gap,
        options.rowGap,
        options.columnGap
    );

    const effContainerW =
        unbounded === 'width' || unbounded === 'both'
            ? undefined
            : containerWidth;
    const effContainerH =
        unbounded === 'height' || unbounded === 'both'
            ? undefined
            : containerHeight;

    const availW =
        effContainerW !== undefined
            ? Math.max(0, effContainerW - padding.left - padding.right)
            : undefined;
    const availH =
        effContainerH !== undefined
            ? Math.max(0, effContainerH - padding.top - padding.bottom)
            : undefined;

    const colDefs = parseTrackList(options.columns);
    if (colDefs.length === 0) {
        colDefs.push('1fr');
    }
    const rowDefs = parseTrackList(options.rows);

    const flowIndices = getOrderedFlowIndices(children);
    const occupancy = new OccupancyGrid();
    const placed: IPlacedGridItem[] = [];

    let colCount = colDefs.length;
    let rowCount = rowDefs.length;

    const explicitBoth: number[] = [];
    const explicitOne: number[] = [];
    const autoItems: number[] = [];

    for (const index of flowIndices) {
        const style = children[index].style;
        const hasCol = style.col !== undefined;
        const hasRow = style.row !== undefined;
        if (hasCol && hasRow) {
            explicitBoth.push(index);
        } else if (hasCol || hasRow) {
            explicitOne.push(index);
        } else {
            autoItems.push(index);
        }
    }

    const addPlaced = (
        index: number,
        rowStart: number,
        colStart: number,
        rowSpan: number,
        colSpan: number
    ) => {
        occupancy.occupy(rowStart, colStart, rowSpan, colSpan);
        if (colStart + colSpan > colCount) colCount = colStart + colSpan;
        if (rowStart + rowSpan > rowCount) rowCount = rowStart + rowSpan;
        placed.push({
            index,
            child: children[index],
            margin: resolveEdges(children[index].style.margin),
            colStart,
            rowStart,
            colSpan,
            rowSpan
        });
    };

    // 1. 放置同时指定了 col 与 row 的子项
    for (const index of explicitBoth) {
        const style = children[index].style;
        const colStart = Math.max(0, Math.floor(style.col!) - 1);
        const rowStart = Math.max(0, Math.floor(style.row!) - 1);
        const colSpan = Math.max(1, Math.floor(style.colSpan ?? 1));
        const rowSpan = Math.max(1, Math.floor(style.rowSpan ?? 1));
        addPlaced(index, rowStart, colStart, rowSpan, colSpan);
    }

    // 2. 放置仅指定了单轴位置（col 或 row）的子项
    for (const index of explicitOne) {
        const style = children[index].style;
        const colSpan = Math.max(1, Math.floor(style.colSpan ?? 1));
        const rowSpan = Math.max(1, Math.floor(style.rowSpan ?? 1));
        if (style.row !== undefined) {
            const rowStart = Math.max(0, Math.floor(style.row) - 1);
            let colStart = 0;
            while (!occupancy.isFree(rowStart, colStart, rowSpan, colSpan)) {
                colStart++;
            }
            addPlaced(index, rowStart, colStart, rowSpan, colSpan);
        } else {
            const colStart = Math.max(0, Math.floor(style.col!) - 1);
            let rowStart = 0;
            while (!occupancy.isFree(rowStart, colStart, rowSpan, colSpan)) {
                rowStart++;
            }
            addPlaced(index, rowStart, colStart, rowSpan, colSpan);
        }
    }

    // 3. 自动流式放置其余子项
    const fixedCols = Math.max(1, colCount);
    const fixedRows = Math.max(1, rowCount);
    let cursorRow = 0;
    let cursorCol = 0;

    for (const index of autoItems) {
        const style = children[index].style;
        const colSpan = Math.max(1, Math.floor(style.colSpan ?? 1));
        const rowSpan = Math.max(1, Math.floor(style.rowSpan ?? 1));

        if (autoFlow === 'row') {
            const maxColLimit = Math.max(fixedCols, colSpan);
            while (true) {
                if (cursorCol + colSpan > maxColLimit) {
                    cursorCol = 0;
                    cursorRow++;
                    continue;
                }
                if (occupancy.isFree(cursorRow, cursorCol, rowSpan, colSpan)) {
                    break;
                }
                cursorCol++;
            }
            addPlaced(index, cursorRow, cursorCol, rowSpan, colSpan);
            cursorCol += colSpan;
        } else {
            const maxRowLimit = Math.max(fixedRows, rowSpan);
            while (true) {
                if (cursorRow + rowSpan > maxRowLimit) {
                    cursorRow = 0;
                    cursorCol++;
                    continue;
                }
                if (occupancy.isFree(cursorRow, cursorCol, rowSpan, colSpan)) {
                    break;
                }
                cursorRow++;
            }
            addPlaced(index, cursorRow, cursorCol, rowSpan, colSpan);
            cursorRow += rowSpan;
        }
    }

    // 构造完整列/行轨道表
    const colTracks: IParsedTrack[] = [];
    for (let c = 0; c < colCount; c++) {
        const def = c < colDefs.length ? colDefs[c] : autoColsDef;
        colTracks.push(parseTrackDef(def, availW));
    }

    const rowTracks: IParsedTrack[] = [];
    for (let r = 0; r < rowCount; r++) {
        const def = r < rowDefs.length ? rowDefs[r] : autoRowsDef;
        rowTracks.push(parseTrackDef(def, availH));
    }

    // 先求列宽（为行高测量提供精确的单元格宽度约束）
    const colNeeds = placed.map(item => {
        const [mw] = measureChildBox(item.child, availW, availH);
        return {
            start: item.colStart,
            span: item.colSpan,
            needed: mw + item.margin.left + item.margin.right
        };
    });
    solveTracks(colTracks, availW, colGap, colNeeds);

    const getSpanWidth = (start: number, span: number): number => {
        let sum = span > 1 ? colGap * (span - 1) : 0;
        for (let c = start; c < start + span; c++) {
            sum += colTracks[c]?.size ?? 0;
        }
        return sum;
    };

    // 再按已求出的单元格宽度求行高（天然支持单趟宽定高）
    const rowNeeds = placed.map(item => {
        const cellW = Math.max(
            0,
            getSpanWidth(item.colStart, item.colSpan) -
                item.margin.left -
                item.margin.right
        );
        const [, mh] = measureChildBox(item.child, cellW, availH);
        return {
            start: item.rowStart,
            span: item.rowSpan,
            needed: mh + item.margin.top + item.margin.bottom
        };
    });
    solveTracks(rowTracks, availH, rowGap, rowNeeds);

    let totalColsWidth = colCount > 1 ? colGap * (colCount - 1) : 0;
    for (const track of colTracks) totalColsWidth += track.size;

    let totalRowsHeight = rowCount > 1 ? rowGap * (rowCount - 1) : 0;
    for (const track of rowTracks) totalRowsHeight += track.size;

    const contentWidth = totalColsWidth + padding.left + padding.right;
    const contentHeight = totalRowsHeight + padding.top + padding.bottom;
    const finalContainerW = effContainerW ?? contentWidth;
    const finalContainerH = effContainerH ?? contentHeight;

    const freeW = (availW ?? totalColsWidth) - totalColsWidth;
    const freeH = (availH ?? totalRowsHeight) - totalRowsHeight;

    const [colOffset, colStepGap] = resolveTrackDistribution(
        justifyContent,
        freeW,
        colCount,
        colGap
    );
    const [rowOffset, rowStepGap] = resolveTrackDistribution(
        alignContent,
        freeH,
        rowCount,
        rowGap
    );

    const colStarts: number[] = [];
    let cx = padding.left + colOffset;
    for (let c = 0; c < colCount; c++) {
        colStarts.push(cx);
        cx += colTracks[c].size + colStepGap;
    }

    const rowStarts: number[] = [];
    let cy = padding.top + rowOffset;
    for (let r = 0; r < rowCount; r++) {
        rowStarts.push(cy);
        cy += rowTracks[r].size + rowStepGap;
    }

    const rects: ILayoutRect[] = new Array(children.length).fill({
        x: 0,
        y: 0,
        width: 0,
        height: 0
    });

    for (const item of placed) {
        const cellX = colStarts[item.colStart] ?? padding.left;
        const cellY = rowStarts[item.rowStart] ?? padding.top;
        const lastCol = item.colStart + item.colSpan - 1;
        const lastRow = item.rowStart + item.rowSpan - 1;
        const cellW =
            (colStarts[lastCol] ?? cellX) +
            (colTracks[lastCol]?.size ?? 0) -
            cellX;
        const cellH =
            (rowStarts[lastRow] ?? cellY) +
            (rowTracks[lastRow]?.size ?? 0) -
            cellY;

        const style = item.child.style;
        const jSelf: AlignItems =
            style.justifySelf && style.justifySelf !== 'auto'
                ? style.justifySelf
                : justifyItems;
        const aSelf: AlignItems =
            style.alignSelf && style.alignSelf !== 'auto'
                ? style.alignSelf
                : alignItems;

        const innerW = Math.max(
            0,
            cellW - item.margin.left - item.margin.right
        );
        const innerH = Math.max(
            0,
            cellH - item.margin.top - item.margin.bottom
        );

        const [explicitW, explicitH] = resolveChildExplicitSize(
            item.child,
            innerW,
            innerH
        );
        const minW = resolveLength(style.minWidth, innerW);
        const maxW = resolveLength(style.maxWidth, innerW);
        const minH = resolveLength(style.minHeight, innerH);
        const maxH = resolveLength(style.maxHeight, innerH);

        const [measuredW, measuredH] = measureChildBox(
            item.child,
            innerW,
            innerH
        );

        let w: number;
        if (explicitW !== undefined) {
            w = clampSize(explicitW, minW, maxW);
        } else if (jSelf === 'stretch' && item.child.resizable) {
            w = clampSize(innerW, minW, maxW);
        } else {
            w = measuredW;
        }

        let h: number;
        if (explicitH !== undefined) {
            h = clampSize(explicitH, minH, maxH);
        } else if (aSelf === 'stretch' && item.child.resizable) {
            h = clampSize(innerH, minH, maxH);
        } else if (item.child.measure && w !== measuredW) {
            const remeasured = item.child.measure(w, innerH);
            h = clampSize(remeasured.height, minH, maxH);
        } else {
            h = measuredH;
        }

        let x = cellX + item.margin.left;
        if (jSelf === 'center') {
            x = cellX + item.margin.left + (innerW - w) / 2;
        } else if (jSelf === 'end') {
            x = cellX + cellW - item.margin.right - w;
        }

        let y = cellY + item.margin.top;
        if (aSelf === 'center') {
            y = cellY + item.margin.top + (innerH - h) / 2;
        } else if (aSelf === 'end') {
            y = cellY + cellH - item.margin.bottom - h;
        }

        rects[item.index] = roundRect(x, y, w, h, roundToPixel);
    }

    // 脱离文档流的绝对定位子项
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.style.display === 'none' || !child.style.absolute) continue;
        rects[i] = computeAbsoluteRect(
            child,
            finalContainerW,
            finalContainerH,
            roundToPixel
        );
    }

    return {
        contentWidth,
        contentHeight,
        rects
    };
}
