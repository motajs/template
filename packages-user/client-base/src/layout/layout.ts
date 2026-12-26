import { ElementLocator } from '@motajs/render';

export interface IGridLayoutData {
    /** 有多少列 */
    readonly cols: number;
    /** 有多少行 */
    readonly rows: number;
    /** 去除余留部分后的宽度 */
    readonly width: number;
    /** 去除预留部分后的高度 */
    readonly height: number;
    /** 元素总数量 */
    readonly count: number;
    /** 每个元素的定位，按照从左到右，从左上下的顺序排列，包含所有六个元素 */
    readonly locs: readonly ElementLocator[];
}

/**
 * 网格布局，如果是指定元素的数量，那么用 `adjustGrid2`
 * @param width 总宽度
 * @param height 总高度
 * @param itemWidth 每个元素的宽度
 * @param itemHeight 每个元素的高度
 * @param intervalX 元素的横向间隔
 * @param intervalY 元素的纵向间隔，不填时等于横向间隔
 * @returns 网格布局信息
 */
export function adjustGrid(
    width: number,
    height: number,
    itemWidth: number,
    itemHeight: number,
    intervalX: number,
    intervalY: number = intervalX
): IGridLayoutData {
    const cols = Math.floor((width + intervalX) / (itemWidth + intervalX));
    const rows = Math.floor((height + intervalY) / (itemHeight + intervalY));
    const rawWidth = (itemWidth + intervalX) * cols - intervalX;
    const rawHeight = (itemHeight + intervalY) * rows - intervalY;

    const locs: ElementLocator[] = [];

    for (let y = 0; y < rows; y++) {
        const iy = (intervalY + itemHeight) * y;
        for (let x = 0; x < cols; x++) {
            const ix = (intervalX + itemWidth) * x;
            locs.push([ix, iy, itemWidth, itemHeight]);
        }
    }

    return {
        cols,
        rows,
        count: cols * rows,
        width: rawWidth,
        height: rawHeight,
        locs
    };
}

/**
 * 网格布局，如果是指定元素宽高，那么用 `adjustGrid`
 * @param width 总宽度
 * @param height 总高度
 * @param xCount 横向有多少个元素
 * @param yCount 纵向有多少个元素
 * @param intervalX 元素的横向间隔
 * @param intervalY 元素的纵向间隔，不填时等于横向间隔
 * @returns 网格布局信息
 */
export function adjustGrid2(
    width: number,
    height: number,
    xCount: number,
    yCount: number,
    intervalX: number,
    intervalY: number = intervalX
) {
    const itemWidth = (width - intervalX * (xCount - 1)) / xCount;
    const itemHeight = (height - intervalY * (yCount - 1)) / yCount;
    const rawWidth = (itemWidth + intervalX) * xCount - intervalX;
    const rawHeight = (itemHeight + intervalY) * yCount - intervalY;

    const locs: ElementLocator[] = [];

    for (let y = 0; y < yCount; y++) {
        const iy = (intervalY + itemHeight) * y;
        for (let x = 0; x < xCount; x++) {
            const ix = (intervalX + itemWidth) * x;
            locs.push([ix, iy, itemWidth, itemHeight]);
        }
    }

    return {
        cols: xCount,
        rows: yCount,
        count: xCount * yCount,
        width: rawWidth,
        height: rawHeight,
        locs
    };
}

/**
 * 适配为覆盖模式，类似于 `object-fit: cover`
 * @param itemWidth 元素宽度
 * @param itemHeight 元素高度
 * @param targetWidth 目标宽度
 * @param targetHeight 目标高度
 * @returns 适配为覆盖模式后元素的宽高
 */
export function adjustCover(
    itemWidth: number,
    itemHeight: number,
    targetWidth: number,
    targetHeight: number
): readonly [width: number, height: number] {
    const aspect = itemWidth / itemHeight;
    const canvasAspect = targetWidth / targetHeight;
    if (canvasAspect > aspect) {
        const width = targetWidth;
        const height = width / aspect;
        return [width, height];
    } else {
        const height = targetHeight;
        const width = height * aspect;
        return [width, height];
    }
}
