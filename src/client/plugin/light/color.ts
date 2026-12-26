import { clamp } from 'lodash-es';
import { LightColorInput, LightRgba } from './types';

/** 默认完全透明黑 */
export const TRANSPARENT_RGBA: LightRgba = [0, 0, 0, 0];

/**
 * 解析光照颜色输入（CSS 颜色字符串或 0..1 归一化 RGBA 四元组）为 `[r, g, b, a]`（各分量 0..1）
 */
export function parseLightColor(
    input: LightColorInput | undefined,
    fallback: LightRgba = TRANSPARENT_RGBA
): LightRgba {
    if (input === undefined) return fallback;
    if (typeof input !== 'string') {
        return [
            clamp(Number(input[0]) || 0, 0, 1),
            clamp(Number(input[1]) || 0, 0, 1),
            clamp(Number(input[2]) || 0, 0, 1),
            clamp(Number(input[3]) || 0, 0, 1)
        ];
    }
    const trimmed = input.trim().toLowerCase();
    if (!trimmed || trimmed === 'transparent') {
        return [0, 0, 0, 0];
    }
    if (trimmed.startsWith('#')) {
        const hex = trimmed.slice(1);
        if (hex.length === 3 || hex.length === 4) {
            const r = parseInt(hex[0] + hex[0], 16) / 255;
            const g = parseInt(hex[1] + hex[1], 16) / 255;
            const b = parseInt(hex[2] + hex[2], 16) / 255;
            const a =
                hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
            return [r, g, b, a];
        }
        if (hex.length === 6 || hex.length === 8) {
            const r = parseInt(hex.slice(0, 2), 16) / 255;
            const g = parseInt(hex.slice(2, 4), 16) / 255;
            const b = parseInt(hex.slice(4, 6), 16) / 255;
            const a =
                hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
            return [r, g, b, a];
        }
        return fallback;
    }
    const rgbMatch =
        /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(
            trimmed
        );
    if (rgbMatch) {
        const r = clamp(Number(rgbMatch[1]) / 255, 0, 1);
        const g = clamp(Number(rgbMatch[2]) / 255, 0, 1);
        const b = clamp(Number(rgbMatch[3]) / 255, 0, 1);
        const a =
            rgbMatch[4] !== undefined ? clamp(Number(rgbMatch[4]), 0, 1) : 1;
        return [r, g, b, a];
    }
    return fallback;
}

/**
 * 在两个归一化 RGBA 颜色之间线性插值
 */
export function lerpRgba(a: LightRgba, b: LightRgba, t: number): LightRgba {
    const k = clamp(t, 0, 1);
    return [
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k,
        a[2] + (b[2] - a[2]) * k,
        a[3] + (b[3] - a[3]) * k
    ];
}
