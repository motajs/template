import { layoutLogger } from '../logger';
import {
    Edges,
    GapValue,
    ILayoutChildInput,
    ILayoutItemStyle,
    ILayoutRect,
    IResolvedEdges,
    Length,
    TrackList,
    TrackSize
} from '../types';

export const ZERO_EDGES: IResolvedEdges = {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
};

/**
 * 生成重复的 Grid 轨道定义数组，例如 `repeat(3, '1fr')` -> `['1fr', '1fr', '1fr']`
 * @param count 重复次数（正整数）
 * @param tracks 重复的轨道模式
 */
export function repeat(count: number, ...tracks: TrackSize[]): TrackSize[] {
    const n = Math.floor(count);
    if (!Number.isFinite(n) || n <= 0) {
        layoutLogger.warn(2, String(count));
        return [];
    }
    const result: TrackSize[] = [];
    for (let i = 0; i < n; i++) {
        for (const track of tracks) {
            result.push(track);
        }
    }
    return result;
}

/**
 * 将四边简写展开为 `{ top, right, bottom, left }`
 */
export function resolveEdges(edges?: Edges): IResolvedEdges {
    if (edges === undefined) return ZERO_EDGES;
    if (typeof edges === 'number') {
        return { top: edges, right: edges, bottom: edges, left: edges };
    }
    if (edges.length === 2) {
        return {
            top: edges[0],
            right: edges[1],
            bottom: edges[0],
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
 * 解析行/列间距，显式 `rowGap` / `columnGap` 优先级高于 `gap`
 */
export function resolveGap(
    gap?: GapValue,
    rowGap?: number,
    columnGap?: number
): readonly [rowGap: number, columnGap: number] {
    let baseRow = 0;
    let baseCol = 0;
    if (typeof gap === 'number') {
        baseRow = gap;
        baseCol = gap;
    } else if (gap !== undefined) {
        baseRow = gap[0];
        baseCol = gap[1];
    }
    return [Math.max(0, rowGap ?? baseRow), Math.max(0, columnGap ?? baseCol)];
}

/**
 * 将 `Length` 解析为像素数值；若为 `'auto'` 或相对未定基数的百分比，返回 `undefined`
 */
export function resolveLength(
    length: Length | undefined,
    reference: number | undefined
): number | undefined {
    if (length === undefined || length === 'auto') return undefined;
    if (typeof length === 'number') {
        return Number.isFinite(length) ? length : undefined;
    }
    if (length.endsWith('%')) {
        if (reference === undefined || !Number.isFinite(reference)) {
            return undefined;
        }
        const pct = Number(length.slice(0, -1));
        if (!Number.isFinite(pct)) return undefined;
        return (reference * pct) / 100;
    }
    return undefined;
}

/**
 * 按可选 `min` / `max` 边界夹紧尺寸（保证非负）
 */
export function clampSize(
    value: number,
    min: number | undefined,
    max: number | undefined
): number {
    let result = value;
    if (max !== undefined && result > max) {
        result = max;
    }
    if (min !== undefined && result < min) {
        result = min;
    }
    return result < 0 ? 0 : result;
}

/**
 * 解析子项在给定父内容区下的显式宽/高（综合 `style.width/height` 与元素自身 `explicitWidth/Height`）
 */
export function resolveChildExplicitSize(
    child: ILayoutChildInput,
    availWidth: number | undefined,
    availHeight: number | undefined
): readonly [width: number | undefined, height: number | undefined] {
    let w =
        child.style.width !== undefined
            ? resolveLength(child.style.width, availWidth)
            : child.explicitWidth;
    let h =
        child.style.height !== undefined
            ? resolveLength(child.style.height, availHeight)
            : child.explicitHeight;

    const ratio = child.style.aspectRatio;
    if (ratio !== undefined && ratio > 0) {
        if (w !== undefined && h === undefined) {
            h = w / ratio;
        } else if (h !== undefined && w === undefined) {
            w = h * ratio;
        }
    }

    return [w, h];
}

/**
 * 测量子项在约束下的自然尺寸，并应用 `min/max` 约束
 */
export function measureChildBox(
    child: ILayoutChildInput,
    availWidth: number | undefined,
    availHeight: number | undefined
): readonly [width: number, height: number] {
    const [explicitW, explicitH] = resolveChildExplicitSize(
        child,
        availWidth,
        availHeight
    );
    const minW = resolveLength(child.style.minWidth, availWidth);
    const maxW = resolveLength(child.style.maxWidth, availWidth);
    const minH = resolveLength(child.style.minHeight, availHeight);
    const maxH = resolveLength(child.style.maxHeight, availHeight);

    let w = explicitW;
    let h = explicitH;

    if (w === undefined || h === undefined) {
        if (child.measure) {
            const constraintW =
                w !== undefined
                    ? clampSize(w, minW, maxW)
                    : maxW !== undefined && availWidth !== undefined
                      ? Math.min(availWidth, maxW)
                      : (availWidth ?? maxW);
            const constraintH =
                h !== undefined
                    ? clampSize(h, minH, maxH)
                    : maxH !== undefined && availHeight !== undefined
                      ? Math.min(availHeight, maxH)
                      : (availHeight ?? maxH);
            const measured = child.measure(constraintW, constraintH);
            if (w === undefined) w = measured.width;
            if (h === undefined) h = measured.height;
        } else {
            if (w === undefined) w = child.intrinsicWidth;
            if (h === undefined) h = child.intrinsicHeight;
        }
    }

    const ratio = child.style.aspectRatio;
    if (ratio !== undefined && ratio > 0) {
        if (explicitW === undefined && explicitH !== undefined) {
            w = h * ratio;
        } else if (explicitH === undefined && explicitW !== undefined) {
            h = w / ratio;
        }
    }

    return [clampSize(w, minW, maxW), clampSize(h, minH, maxH)];
}

/**
 * 边缘取整：对齐左右与上下边缘，保证相邻元素零缝隙且零重叠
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
 * 计算 `absolute: true` 脱离文档流子项的矩形（相对父容器整盒 `[0..containerW, 0..containerH]`）
 */
export function computeAbsoluteRect(
    child: ILayoutChildInput,
    containerW: number,
    containerH: number,
    roundToPixel: boolean
): ILayoutRect {
    const style = child.style;
    const inset = style.inset !== undefined ? resolveEdges(style.inset) : null;
    const top =
        style.top !== undefined
            ? resolveLength(style.top, containerH)
            : inset?.top;
    const right =
        style.right !== undefined
            ? resolveLength(style.right, containerW)
            : inset?.right;
    const bottom =
        style.bottom !== undefined
            ? resolveLength(style.bottom, containerH)
            : inset?.bottom;
    const left =
        style.left !== undefined
            ? resolveLength(style.left, containerW)
            : inset?.left;

    const margin = resolveEdges(style.margin);
    const minW = resolveLength(style.minWidth, containerW);
    const maxW = resolveLength(style.maxWidth, containerW);
    const minH = resolveLength(style.minHeight, containerH);
    const maxH = resolveLength(style.maxHeight, containerH);

    const [explicitW, explicitH] = resolveChildExplicitSize(
        child,
        containerW,
        containerH
    );

    let width: number;
    if (explicitW !== undefined) {
        width = clampSize(explicitW, minW, maxW);
    } else if (left !== undefined && right !== undefined && child.resizable) {
        width = clampSize(
            containerW - left - right - margin.left - margin.right,
            minW,
            maxW
        );
    } else {
        const [mw] = measureChildBox(child, containerW, containerH);
        width = mw;
    }

    let height: number;
    if (explicitH !== undefined) {
        height = clampSize(explicitH, minH, maxH);
    } else if (top !== undefined && bottom !== undefined && child.resizable) {
        height = clampSize(
            containerH - top - bottom - margin.top - margin.bottom,
            minH,
            maxH
        );
    } else {
        const [, mh] = measureChildBox(child, width, containerH);
        height = mh;
    }

    let x: number;
    if (left !== undefined) {
        x = left + margin.left;
    } else if (right !== undefined) {
        x = containerW - right - margin.right - width;
    } else {
        x = margin.left;
    }

    let y: number;
    if (top !== undefined) {
        y = top + margin.top;
    } else if (bottom !== undefined) {
        y = containerH - bottom - margin.bottom - height;
    } else {
        y = margin.top;
    }

    return roundRect(x, y, width, height, roundToPixel);
}

/** 解析单个字符串轨道片段 */
function parseTrackToken(token: string): TrackSize {
    const trimmed = token.trim();
    if (trimmed === 'auto') return 'auto';
    if (trimmed.endsWith('fr')) {
        const num = Number(trimmed.slice(0, -2));
        if (Number.isFinite(num) && num >= 0) {
            return `${num}fr`;
        }
    }
    if (trimmed.endsWith('%')) {
        const num = Number(trimmed.slice(0, -1));
        if (Number.isFinite(num) && num >= 0) {
            return `${num}%`;
        }
    }
    const pxStr = trimmed.endsWith('px') ? trimmed.slice(0, -2) : trimmed;
    const px = Number(pxStr);
    if (Number.isFinite(px) && px >= 0) {
        return px;
    }
    layoutLogger.warn(1, token);
    return 'auto';
}

/**
 * 将 `TrackList`（数组或空格分隔字符串，支持 `repeat(n, track)` 字符串）归一化为 `TrackSize[]`
 */
export function parseTrackList(list: TrackList | undefined): TrackSize[] {
    if (!list) return [];
    if (typeof list !== 'string') {
        return [...list];
    }
    const trimmed = list.trim();
    if (!trimmed) return [];

    // 展开简写 repeat(n, inner)
    const expanded = trimmed.replace(
        /repeat\(\s*(\d+)\s*,\s*([^)]+)\)/g,
        (_match, countStr: string, inner: string) => {
            const count = Number(countStr);
            if (!Number.isFinite(count) || count <= 0) {
                layoutLogger.warn(2, countStr);
                return '';
            }
            const parts: string[] = [];
            for (let i = 0; i < count; i++) {
                parts.push(inner.trim());
            }
            return parts.join(' ');
        }
    );

    const tokens = expanded.split(/\s+/).filter(Boolean);
    return tokens.map(parseTrackToken);
}

/**
 * 浅比较两个布局样式或配置对象（用于跳过 JSX 内联字面量带来的无意义重排）
 */
export function shallowEqualObject(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
        return false;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b)) return false;
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (!shallowEqualObject(a[i], b[i])) return false;
        }
        return true;
    }
    const recA = a as Record<string, unknown>;
    const recB = b as Record<string, unknown>;
    const keysA = Object.keys(recA);
    const keysB = Object.keys(recB);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
        if (!(key in recB)) return false;
        const valA = recA[key];
        const valB = recB[key];
        if (valA === valB) continue;
        if (
            valA &&
            valB &&
            typeof valA === 'object' &&
            typeof valB === 'object'
        ) {
            if (!shallowEqualObject(valA, valB)) return false;
        } else {
            return false;
        }
    }
    return true;
}

/**
 * 按 `style.order` 稳定排序参与布局流的子项索引
 */
export function getOrderedFlowIndices(
    children: readonly ILayoutChildInput[]
): number[] {
    const indices: number[] = [];
    for (let i = 0; i < children.length; i++) {
        const style = children[i].style;
        if (style.display === 'none' || style.absolute) continue;
        indices.push(i);
    }
    indices.sort((a, b) => {
        const orderA = children[a].style.order ?? 0;
        const orderB = children[b].style.order ?? 0;
        return orderA !== orderB ? orderA - orderB : a - b;
    });
    return indices;
}

/**
 * 检查子项样式中是否设置了会影响布局的字段
 */
export function normalizeItemStyle(raw: unknown): Readonly<ILayoutItemStyle> {
    if (!raw || typeof raw !== 'object') return {};
    return raw as Readonly<ILayoutItemStyle>;
}
