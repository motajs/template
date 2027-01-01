import { CanvasStyle } from '../types';
import { normalizeColorString } from './color';
import { IRenderStyle, NativeCanvasStyle } from './types';

/**
 * 判断对象是否为实现了 `IRenderStyle` 的样式描述对象（`Color` / `LinearGradient` / `RadialGradient` / `Pattern` 等）
 */
export function isRenderStyle(style: unknown): style is IRenderStyle {
    return (
        typeof style === 'object' &&
        style !== null &&
        'resolve' in style &&
        typeof (style as IRenderStyle).resolve === 'function'
    );
}

/**
 * 将任意 `CanvasStyle` 统一解析为当前 `ctx` 可直接赋值的原生样式：
 * - 普通字符串零开销透传，`#RGBA` / `#RRGGBBAA` 自动规范化为 `rgba(...)`
 * - `Color` / `LinearGradient` / `RadialGradient` / `Pattern` 按 `ctx` 与元素尺寸自动解析并缓存
 * - 原生 `CanvasGradient` / `CanvasPattern` 原样透传
 */
export function resolveCanvasStyle(
    ctx: CanvasRenderingContext2D,
    style: CanvasStyle | undefined,
    width: number = 0,
    height: number = 0,
    fallback: string = 'transparent'
): NativeCanvasStyle {
    if (style === undefined) return fallback;
    if (typeof style === 'string') return normalizeColorString(style);
    if (isRenderStyle(style)) return style.resolve(ctx, width, height);
    return style;
}
