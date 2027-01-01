import { Color, normalizeColorString } from './color';
import { IRenderStyle } from './types';

/** 渐变色标：[位置 0~1, 颜色字符串或 Color 实例] */
export type GradientStop = readonly [offset: number, color: string | Color];

/** 渐变坐标单位：`'ratio'` 按目标元素宽高归一化（0~1），`'px'` 使用绝对像素 */
export type GradientUnits = 'ratio' | 'px';

interface IGradientCacheEntry {
    readonly w: number;
    readonly h: number;
    readonly value: CanvasGradient;
}

function resolveStopColor(color: string | Color): string {
    return color instanceof Color
        ? color.string()
        : normalizeColorString(color);
}

function normalizeStops(
    stops: readonly GradientStop[]
): readonly (readonly [number, string])[] {
    return stops.map(([offset, color]) => [
        Math.max(0, Math.min(1, offset)),
        resolveStopColor(color)
    ]);
}

/**
 * 线性渐变描述对象：不绑定具体画布，按目标 `ctx` 与元素尺寸自动缓存 `CanvasGradient`
 */
export class LinearGradient implements IRenderStyle {
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
    readonly units: GradientUnits;
    readonly stops: readonly (readonly [number, string])[];

    private readonly cache = new WeakMap<
        CanvasRenderingContext2D,
        IGradientCacheEntry
    >();

    constructor(
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        stops: readonly GradientStop[],
        units: GradientUnits = 'ratio'
    ) {
        this.x0 = x0;
        this.y0 = y0;
        this.x1 = x1;
        this.y1 = y1;
        this.units = units;
        this.stops = normalizeStops(stops);
    }

    /** 创建从左到右（0 -> 1）的水平双色线性渐变 */
    static horizontal(
        from: string | Color,
        to: string | Color
    ): LinearGradient {
        return new LinearGradient(0, 0, 1, 0, [
            [0, from],
            [1, to]
        ]);
    }

    /** 创建从上到下（0 -> 1）的垂直双色线性渐变 */
    static vertical(from: string | Color, to: string | Color): LinearGradient {
        return new LinearGradient(0, 0, 0, 1, [
            [0, from],
            [1, to]
        ]);
    }

    /**
     * 按 CSS 角度创建相对比例线性渐变（`0` 为自下向上，`90` 为自左向右，`180` 为自上向下）
     */
    static angle(deg: number, stops: readonly GradientStop[]): LinearGradient {
        const rad = (deg * Math.PI) / 180;
        const dx = Math.sin(rad);
        const dy = -Math.cos(rad);
        const half = Math.abs(dx) + Math.abs(dy);
        const scale = half > 0 ? 0.5 / Math.max(Math.abs(dx), Math.abs(dy)) : 0;
        const x0 = 0.5 - dx * scale;
        const y0 = 0.5 - dy * scale;
        const x1 = 0.5 + dx * scale;
        const y1 = 0.5 + dy * scale;
        return new LinearGradient(x0, y0, x1, y1, stops, 'ratio');
    }

    /** 返回追加色标后的新 `LinearGradient` 实例（保持不可变，避免缓存脏数据） */
    withStop(offset: number, color: string | Color): LinearGradient {
        const nextStops: GradientStop[] = [...this.stops, [offset, color]];
        return new LinearGradient(
            this.x0,
            this.y0,
            this.x1,
            this.y1,
            nextStops,
            this.units
        );
    }

    /** 在目标画布上下文上解析或命中缓存的原生 `CanvasGradient` */
    resolve(
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number
    ): CanvasGradient {
        const isRatio = this.units === 'ratio';
        const cw = isRatio ? width : 0;
        const ch = isRatio ? height : 0;
        const cached = this.cache.get(ctx);
        if (cached && cached.w === cw && cached.h === ch) {
            return cached.value;
        }

        const x0 = isRatio ? this.x0 * width : this.x0;
        const y0 = isRatio ? this.y0 * height : this.y0;
        const x1 = isRatio ? this.x1 * width : this.x1;
        const y1 = isRatio ? this.y1 * height : this.y1;
        const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
        for (const [offset, color] of this.stops) {
            gradient.addColorStop(offset, color);
        }
        this.cache.set(ctx, { w: cw, h: ch, value: gradient });
        return gradient;
    }
}

/**
 * 径向渐变描述对象：不绑定具体画布，按目标 `ctx` 与元素尺寸自动缓存 `CanvasGradient`
 */
export class RadialGradient implements IRenderStyle {
    readonly x0: number;
    readonly y0: number;
    readonly r0: number;
    readonly x1: number;
    readonly y1: number;
    readonly r1: number;
    readonly units: GradientUnits;
    readonly stops: readonly (readonly [number, string])[];

    private readonly cache = new WeakMap<
        CanvasRenderingContext2D,
        IGradientCacheEntry
    >();

    constructor(
        x0: number,
        y0: number,
        r0: number,
        x1: number,
        y1: number,
        r1: number,
        stops: readonly GradientStop[],
        units: GradientUnits = 'ratio'
    ) {
        this.x0 = x0;
        this.y0 = y0;
        this.r0 = Math.max(0, r0);
        this.x1 = x1;
        this.y1 = y1;
        this.r1 = Math.max(0, r1);
        this.units = units;
        this.stops = normalizeStops(stops);
    }

    /** 创建以元素中心为圆心向外扩散的双色径向渐变（`radius` 默认 `0.5`，按较长边比例换算） */
    static center(
        inner: string | Color,
        outer: string | Color,
        radius: number = 0.5
    ): RadialGradient {
        return new RadialGradient(0.5, 0.5, 0, 0.5, 0.5, radius, [
            [0, inner],
            [1, outer]
        ]);
    }

    /** 返回追加色标后的新 `RadialGradient` 实例 */
    withStop(offset: number, color: string | Color): RadialGradient {
        const nextStops: GradientStop[] = [...this.stops, [offset, color]];
        return new RadialGradient(
            this.x0,
            this.y0,
            this.r0,
            this.x1,
            this.y1,
            this.r1,
            nextStops,
            this.units
        );
    }

    /** 在目标画布上下文上解析或命中缓存的原生 `CanvasGradient` */
    resolve(
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number
    ): CanvasGradient {
        const isRatio = this.units === 'ratio';
        const cw = isRatio ? width : 0;
        const ch = isRatio ? height : 0;
        const cached = this.cache.get(ctx);
        if (cached && cached.w === cw && cached.h === ch) {
            return cached.value;
        }

        const scaleR = isRatio ? Math.max(width, height) : 1;
        const x0 = isRatio ? this.x0 * width : this.x0;
        const y0 = isRatio ? this.y0 * height : this.y0;
        const r0 = this.r0 * scaleR;
        const x1 = isRatio ? this.x1 * width : this.x1;
        const y1 = isRatio ? this.y1 * height : this.y1;
        const r1 = this.r1 * scaleR;
        const gradient = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
        for (const [offset, color] of this.stops) {
            gradient.addColorStop(offset, color);
        }
        this.cache.set(ctx, { w: cw, h: ch, value: gradient });
        return gradient;
    }
}
