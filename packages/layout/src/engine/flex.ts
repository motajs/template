import {
    AlignContent,
    AlignItems,
    IFlexOptions,
    ILayoutChildInput,
    ILayoutComputeResult,
    ILayoutRect,
    IResolvedEdges,
    JustifyContent
} from '../types';
import {
    clampSize,
    computeAbsoluteRect,
    getOrderedFlowIndices,
    resolveChildExplicitSize,
    resolveEdges,
    resolveGap,
    resolveLength,
    roundRect
} from './utils';

interface IFlexPreparedItem {
    readonly index: number;
    readonly child: ILayoutChildInput;
    readonly margin: IResolvedEdges;
    readonly mainMargin: number;
    readonly crossMargin: number;
    readonly minMain: number | undefined;
    readonly maxMain: number | undefined;
    readonly minCross: number | undefined;
    readonly maxCross: number | undefined;
    readonly grow: number;
    readonly shrink: number;
    readonly baseMain: number;
    readonly hypotheticalMain: number;
    finalMain: number;
    finalCross: number;
    readonly hasExplicitCross: boolean;
}

interface IFlexLine {
    readonly items: IFlexPreparedItem[];
    mainSize: number;
    crossSize: number;
}

/**
 * 解析一条 Flex 轴线上的 `justify` 起始偏移与相邻间距
 */
function resolveJustifySpacing(
    justify: JustifyContent,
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
        default:
            return [0, gap];
    }
}

/**
 * 解析多行交叉轴 `alignContent` 的起始偏移与行间附加间距
 */
function resolveAlignContentSpacing(
    alignContent: AlignContent,
    freeCross: number,
    lineCount: number,
    crossGap: number
): readonly [offset: number, stepGap: number] {
    if (lineCount === 0) return [0, crossGap];
    if (freeCross <= 0) {
        if (alignContent === 'center') return [freeCross / 2, crossGap];
        if (alignContent === 'end') return [freeCross, crossGap];
        return [0, crossGap];
    }
    switch (alignContent) {
        case 'center':
            return [freeCross / 2, crossGap];
        case 'end':
            return [freeCross, crossGap];
        case 'between':
            if (lineCount <= 1) return [0, crossGap];
            return [0, crossGap + freeCross / (lineCount - 1)];
        case 'around': {
            const per = freeCross / lineCount;
            return [per / 2, crossGap + per];
        }
        case 'stretch':
        case 'start':
        default:
            return [0, crossGap];
    }
}

/**
 * 在单条 Flex 行内迭代执行 grow / shrink 冻结算法，保证 min/max 约束下剩余空间再分配精确
 */
function resolveFlexibleLengths(
    items: IFlexPreparedItem[],
    availMain: number,
    mainGap: number
): void {
    const count = items.length;
    if (count === 0) return;

    const totalGaps = count > 1 ? mainGap * (count - 1) : 0;
    let initialUsed = totalGaps;
    for (const item of items) {
        initialUsed += item.hypotheticalMain + item.mainMargin;
    }
    const growing = availMain >= initialUsed;

    const frozen = new Array<boolean>(count).fill(false);
    for (let i = 0; i < count; i++) {
        const item = items[i];
        item.finalMain = item.hypotheticalMain;
        if (growing) {
            if (item.grow <= 0 || item.baseMain > item.hypotheticalMain) {
                frozen[i] = true;
            }
        } else {
            if (item.shrink <= 0 || item.baseMain < item.hypotheticalMain) {
                frozen[i] = true;
            }
        }
    }

    for (let iter = 0; iter < count; iter++) {
        let unfrozenCount = 0;
        let used = totalGaps;
        let totalWeight = 0;

        for (let i = 0; i < count; i++) {
            const item = items[i];
            if (frozen[i]) {
                used += item.finalMain + item.mainMargin;
            } else {
                used += item.baseMain + item.mainMargin;
                unfrozenCount++;
                totalWeight += growing
                    ? item.grow
                    : item.shrink * Math.max(1, item.baseMain);
            }
        }

        if (unfrozenCount === 0 || totalWeight <= 0) break;

        const remaining = availMain - used;
        let anyClamped = false;

        for (let i = 0; i < count; i++) {
            if (frozen[i]) continue;
            const item = items[i];
            const weight = growing
                ? item.grow
                : item.shrink * Math.max(1, item.baseMain);
            const rawTarget =
                item.baseMain + (remaining * weight) / totalWeight;
            const clamped = clampSize(rawTarget, item.minMain, item.maxMain);
            item.finalMain = clamped;
            if (Math.abs(clamped - rawTarget) > 1e-6) {
                frozen[i] = true;
                anyClamped = true;
            }
        }

        if (!anyClamped) break;
    }
}

/**
 * 纯函数 Flex 布局求解器
 * @param children 子节点输入列表
 * @param containerWidth 容器可用外宽（`undefined` 表示由内容撑开）
 * @param containerHeight 容器可用外高（`undefined` 表示由内容撑开）
 * @param options Flex 容器配置
 */
export function computeFlexLayout(
    children: readonly ILayoutChildInput[],
    containerWidth: number | undefined,
    containerHeight: number | undefined,
    options: Readonly<IFlexOptions> = {}
): ILayoutComputeResult {
    const direction = options.direction ?? 'row';
    const wrap = options.wrap ?? 'nowrap';
    const justify = options.justify ?? 'start';
    const align = options.align ?? 'stretch';
    const alignContent = options.alignContent ?? 'start';
    const roundToPixel = options.roundToPixel ?? true;
    const unbounded = options.unboundedAxis ?? 'none';

    const isRow = direction === 'row' || direction === 'row-reverse';
    const isReverse =
        direction === 'row-reverse' || direction === 'column-reverse';
    const isWrapReverse = wrap === 'wrap-reverse';

    const padding = resolveEdges(options.padding);
    const [rowGap, colGap] = resolveGap(
        options.gap,
        options.rowGap,
        options.columnGap
    );
    const mainGap = isRow ? colGap : rowGap;
    const crossGap = isRow ? rowGap : colGap;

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

    const availMain = isRow ? availW : availH;
    const availCross = isRow ? availH : availW;

    const flowIndices = getOrderedFlowIndices(children);
    const prepared: IFlexPreparedItem[] = [];

    for (const index of flowIndices) {
        const child = children[index];
        const style = child.style;
        const margin = resolveEdges(style.margin);
        const mainMargin = isRow
            ? margin.left + margin.right
            : margin.top + margin.bottom;
        const crossMargin = isRow
            ? margin.top + margin.bottom
            : margin.left + margin.right;

        const minW = resolveLength(style.minWidth, availW);
        const maxW = resolveLength(style.maxWidth, availW);
        const minH = resolveLength(style.minHeight, availH);
        const maxH = resolveLength(style.maxHeight, availH);
        const minMain = isRow ? minW : minH;
        const maxMain = isRow ? maxW : maxH;
        const minCross = isRow ? minH : minW;
        const maxCross = isRow ? maxH : maxW;

        const [explicitW, explicitH] = resolveChildExplicitSize(
            child,
            availW,
            availH
        );
        const explicitMain = isRow ? explicitW : explicitH;
        const explicitCross = isRow ? explicitH : explicitW;

        const resolvedBasis = resolveLength(style.basis, availMain);
        let measuredW: number;
        let measuredH: number;
        if (explicitW !== undefined && explicitH !== undefined) {
            measuredW = clampSize(explicitW, minW, maxW);
            measuredH = clampSize(explicitH, minH, maxH);
        } else if (child.measure) {
            const innerAvailW =
                availW !== undefined
                    ? Math.max(0, availW - margin.left - margin.right)
                    : undefined;
            const constraintW =
                explicitW !== undefined
                    ? clampSize(explicitW, minW, maxW)
                    : isRow
                      ? maxW
                      : maxW !== undefined && innerAvailW !== undefined
                        ? Math.min(innerAvailW, maxW)
                        : (innerAvailW ?? maxW);
            const constraintH =
                explicitH !== undefined
                    ? clampSize(explicitH, minH, maxH)
                    : maxH;
            const measured = child.measure(constraintW, constraintH);
            measuredW = clampSize(explicitW ?? measured.width, minW, maxW);
            measuredH = clampSize(explicitH ?? measured.height, minH, maxH);
        } else {
            measuredW = clampSize(
                explicitW ?? child.intrinsicWidth,
                minW,
                maxW
            );
            measuredH = clampSize(
                explicitH ?? child.intrinsicHeight,
                minH,
                maxH
            );
        }
        const measuredMain = isRow ? measuredW : measuredH;
        const measuredCross = isRow ? measuredH : measuredW;

        const baseMain = resolvedBasis ?? explicitMain ?? measuredMain;
        const hypotheticalMain = clampSize(baseMain, minMain, maxMain);

        prepared.push({
            index,
            child,
            margin,
            mainMargin,
            crossMargin,
            minMain,
            maxMain,
            minCross,
            maxCross,
            grow: Math.max(0, style.grow ?? 0),
            shrink: Math.max(0, style.shrink ?? 1),
            baseMain,
            hypotheticalMain,
            finalMain: hypotheticalMain,
            finalCross: clampSize(
                explicitCross ?? measuredCross,
                minCross,
                maxCross
            ),
            hasExplicitCross: explicitCross !== undefined
        });
    }

    // 分行
    const lines: IFlexLine[] = [];
    if (prepared.length > 0) {
        if (wrap === 'nowrap' || availMain === undefined) {
            lines.push({ items: prepared, mainSize: 0, crossSize: 0 });
        } else {
            let current: IFlexPreparedItem[] = [];
            let currentMain = 0;
            for (const item of prepared) {
                const outerMain = item.hypotheticalMain + item.mainMargin;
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

    // 每行弹性伸缩 + 交叉轴二次测量
    let maxLineMain = 0;
    let totalLinesCross = 0;

    for (const line of lines) {
        if (availMain !== undefined) {
            resolveFlexibleLengths(line.items, availMain, mainGap);
        }

        let lineMain =
            line.items.length > 1 ? mainGap * (line.items.length - 1) : 0;
        let lineCross = 0;

        for (const item of line.items) {
            lineMain += item.finalMain + item.mainMargin;

            // 当主轴尺寸确定且交叉轴为 auto 时，允许嵌套布局/富文本按最终主轴尺寸重新测量交叉轴高度
            if (!item.hasExplicitCross && item.child.measure) {
                const remeasured = isRow
                    ? item.child.measure(item.finalMain, undefined)
                    : item.child.measure(availW, item.finalMain);
                const nextCross = isRow ? remeasured.height : remeasured.width;
                item.finalCross = clampSize(
                    nextCross,
                    item.minCross,
                    item.maxCross
                );
            }

            const outerCross = item.finalCross + item.crossMargin;
            if (outerCross > lineCross) {
                lineCross = outerCross;
            }
        }

        line.mainSize = lineMain;
        line.crossSize = lineCross;
        if (lineMain > maxLineMain) maxLineMain = lineMain;
        totalLinesCross += lineCross;
    }

    if (lines.length > 1) {
        totalLinesCross += crossGap * (lines.length - 1);
    }

    // 单行且容器交叉轴定长时，行高/行宽直接铺满容器交叉轴
    if (lines.length === 1 && availCross !== undefined) {
        lines[0].crossSize = availCross;
    } else if (
        lines.length > 1 &&
        availCross !== undefined &&
        alignContent === 'stretch' &&
        availCross > totalLinesCross
    ) {
        const extraPerLine = (availCross - totalLinesCross) / lines.length;
        for (const line of lines) {
            line.crossSize += extraPerLine;
        }
        totalLinesCross = availCross;
    }

    const finalMainContent = availMain ?? maxLineMain;
    const finalCrossContent = availCross ?? totalLinesCross;

    const contentWidth =
        (isRow ? maxLineMain : totalLinesCross) + padding.left + padding.right;
    const contentHeight =
        (isRow ? totalLinesCross : maxLineMain) + padding.top + padding.bottom;
    const finalContainerW = effContainerW ?? contentWidth;
    const finalContainerH = effContainerH ?? contentHeight;

    const rects: ILayoutRect[] = new Array(children.length).fill({
        x: 0,
        y: 0,
        width: 0,
        height: 0
    });

    const freeCross = finalCrossContent - totalLinesCross;
    const [crossStartOffset, lineStepGap] =
        lines.length > 1
            ? resolveAlignContentSpacing(
                  alignContent,
                  freeCross,
                  lines.length,
                  crossGap
              )
            : [0, crossGap];

    const orderedLines = isWrapReverse ? [...lines].reverse() : lines;
    let crossCursor = crossStartOffset;

    for (const line of orderedLines) {
        const freeMain = finalMainContent - line.mainSize;
        const [mainStartOffset, itemStepGap] = resolveJustifySpacing(
            justify,
            freeMain,
            line.items.length,
            mainGap
        );

        const orderedItems = isReverse ? [...line.items].reverse() : line.items;
        let mainCursor = mainStartOffset;

        for (const item of orderedItems) {
            const selfAlign: AlignItems =
                item.child.style.alignSelf &&
                item.child.style.alignSelf !== 'auto'
                    ? item.child.style.alignSelf
                    : align;

            let itemCross = item.finalCross;
            if (
                selfAlign === 'stretch' &&
                !item.hasExplicitCross &&
                item.child.resizable
            ) {
                itemCross = clampSize(
                    line.crossSize - item.crossMargin,
                    item.minCross,
                    item.maxCross
                );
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

        crossCursor += line.crossSize + lineStepGap;
    }

    // 计算脱离文档流的绝对定位子项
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
