import { IRenderStyle } from './types';

/** 归一化后的 RGBA 四元组（r/g/b 为 0~255 整数，a 为 0~1） */
export type ColorRGBA = readonly [r: number, g: number, b: number, a: number];

const HEX_CACHE_LIMIT = 256;
const hexRgbaCache = new Map<string, string>();

function clampChannel(v: number): number {
    if (!Number.isFinite(v)) return 0;
    if (v <= 0) return 0;
    if (v >= 255) return 255;
    return Math.round(v);
}

function clampAlpha(v: number): number {
    if (!Number.isFinite(v)) return 1;
    if (v <= 0) return 0;
    if (v >= 1) return 1;
    return Math.round(v * 10000) / 10000;
}

function parseHexByte(hex: string): number {
    return parseInt(hex, 16);
}

function isValidHexDigits(str: string): boolean {
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        const isDigit = c >= 48 && c <= 57;
        const isUpper = c >= 65 && c <= 70;
        const isLower = c >= 97 && c <= 102;
        if (!isDigit && !isUpper && !isLower) return false;
    }
    return true;
}

function formatRgba(r: number, g: number, b: number, a: number): string {
    if (a >= 1) return `rgb(${r},${g},${b})`;
    return `rgba(${r},${g},${b},${a})`;
}

function parseAlphaToken(raw: string): number {
    const trimmed = raw.trim();
    if (trimmed.endsWith('%')) {
        return clampAlpha(parseFloat(trimmed.slice(0, -1)) / 100);
    }
    return clampAlpha(parseFloat(trimmed));
}

function parseChannelToken(raw: string): number {
    const trimmed = raw.trim();
    if (trimmed.endsWith('%')) {
        return clampChannel((parseFloat(trimmed.slice(0, -1)) / 100) * 255);
    }
    return clampChannel(parseFloat(trimmed));
}

function hueToRgb(p: number, q: number, t: number): number {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
}

/**
 * 将 `#RGBA` / `#RRGGBBAA` 十六进制透明色规范化为全浏览器兼容的 `rgba(...)` 字符串；
 * 其他颜色字符串原样透传（O(1) 快路径，零额外分配）
 */
export function normalizeColorString(value: string): string {
    const len = value.length;
    if ((len !== 5 && len !== 9) || value.charCodeAt(0) !== 35) {
        return value;
    }
    const cached = hexRgbaCache.get(value);
    if (cached !== undefined) return cached;

    const hex = value.slice(1);
    if (!isValidHexDigits(hex)) return value;

    let r: number;
    let g: number;
    let b: number;
    let a: number;
    if (len === 5) {
        r = parseHexByte(hex[0] + hex[0]);
        g = parseHexByte(hex[1] + hex[1]);
        b = parseHexByte(hex[2] + hex[2]);
        a = clampAlpha(parseHexByte(hex[3] + hex[3]) / 255);
    } else {
        r = parseHexByte(hex.slice(0, 2));
        g = parseHexByte(hex.slice(2, 4));
        b = parseHexByte(hex.slice(4, 6));
        a = clampAlpha(parseHexByte(hex.slice(6, 8)) / 255);
    }

    const result = formatRgba(r, g, b, a);
    if (hexRgbaCache.size >= HEX_CACHE_LIMIT) {
        hexRgbaCache.clear();
    }
    hexRgbaCache.set(value, result);
    return result;
}

/**
 * 不可变颜色样式对象，统一输出全浏览器兼容的 `rgb(...)` / `rgba(...)` 字符串
 */
export class Color implements IRenderStyle {
    /** 全透明 */
    static readonly transparent: Color = new Color(0, 0, 0, 0);
    /** 黑色 (#000000) */
    static readonly black: Color = new Color(0, 0, 0);
    /** 白色 (#ffffff) */
    static readonly white: Color = new Color(255, 255, 255);
    /** 灰色 (#808080) */
    static readonly gray: Color = new Color(128, 128, 128);
    /** 银色 (#c0c0c0) */
    static readonly silver: Color = new Color(192, 192, 192);
    /** 红色 (#ff0000) */
    static readonly red: Color = new Color(255, 0, 0);
    /** 绿色 (#008000) */
    static readonly green: Color = new Color(0, 128, 0);
    /** 亮绿 (#00ff00) */
    static readonly lime: Color = new Color(0, 255, 0);
    /** 蓝色 (#0000ff) */
    static readonly blue: Color = new Color(0, 0, 255);
    /** 黄色 (#ffff00) */
    static readonly yellow: Color = new Color(255, 255, 0);
    /** 青色 (#00ffff) */
    static readonly cyan: Color = new Color(0, 255, 255);
    /** 品红 (#ff00ff) */
    static readonly magenta: Color = new Color(255, 0, 255);
    /** 橙色 (#ffa500) */
    static readonly orange: Color = new Color(255, 165, 0);
    /** 金色 (#ffd700) */
    static readonly gold: Color = new Color(255, 215, 0);
    /** 紫色 (#800080) */
    static readonly purple: Color = new Color(128, 0, 128);
    /** 粉色 (#ffc0cb) */
    static readonly pink: Color = new Color(255, 192, 203);

    private static readonly namedMap: Readonly<Record<string, Color>> = {
        transparent: Color.transparent,
        black: Color.black,
        white: Color.white,
        gray: Color.gray,
        grey: Color.gray,
        silver: Color.silver,
        red: Color.red,
        green: Color.green,
        lime: Color.lime,
        blue: Color.blue,
        yellow: Color.yellow,
        cyan: Color.cyan,
        aqua: Color.cyan,
        magenta: Color.magenta,
        fuchsia: Color.magenta,
        orange: Color.orange,
        gold: Color.gold,
        purple: Color.purple,
        pink: Color.pink
    };

    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly a: number;

    private readonly cssString: string;

    constructor(r: number, g: number, b: number, a: number = 1) {
        this.r = clampChannel(r);
        this.g = clampChannel(g);
        this.b = clampChannel(b);
        this.a = clampAlpha(a);
        this.cssString = formatRgba(this.r, this.g, this.b, this.a);
    }

    /**
     * 通过 RGB(A) 分量构造颜色（r/g/b 为 0~255，a 为 0~1）
     */
    static rgb(r: number, g: number, b: number, a: number = 1): Color {
        return new Color(r, g, b, a);
    }

    /**
     * 通过 HSL(A) 分量构造颜色（h 为色相角度 0~360，s/l 为百分比 0~100，a 为 0~1）
     */
    static hsl(h: number, s: number, l: number, a: number = 1): Color {
        const hn = (((h % 360) + 360) % 360) / 360;
        const sn = Math.max(0, Math.min(100, s)) / 100;
        const ln = Math.max(0, Math.min(100, l)) / 100;
        if (sn === 0) {
            const gray = ln * 255;
            return new Color(gray, gray, gray, a);
        }
        const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
        const p = 2 * ln - q;
        const r = hueToRgb(p, q, hn + 1 / 3) * 255;
        const g = hueToRgb(p, q, hn) * 255;
        const b = hueToRgb(p, q, hn - 1 / 3) * 255;
        return new Color(r, g, b, a);
    }

    /**
     * 从十六进制字符串解析颜色（支持 `#RGB`、`#RGBA`、`#RRGGBB`、`#RRGGBBAA`，可省略 `#`）
     */
    static hex(value: string): Color | null {
        const clean = value.trim();
        const hex = clean.startsWith('#') ? clean.slice(1) : clean;
        const len = hex.length;
        if (len !== 3 && len !== 4 && len !== 6 && len !== 8) return null;
        if (!isValidHexDigits(hex)) return null;

        if (len === 3 || len === 4) {
            const r = parseHexByte(hex[0] + hex[0]);
            const g = parseHexByte(hex[1] + hex[1]);
            const b = parseHexByte(hex[2] + hex[2]);
            const a = len === 4 ? parseHexByte(hex[3] + hex[3]) / 255 : 1;
            return new Color(r, g, b, a);
        }

        const r = parseHexByte(hex.slice(0, 2));
        const g = parseHexByte(hex.slice(2, 4));
        const b = parseHexByte(hex.slice(4, 6));
        const a = len === 8 ? parseHexByte(hex.slice(6, 8)) / 255 : 1;
        return new Color(r, g, b, a);
    }

    /**
     * 解析常见 CSS 颜色字符串（hex、`rgb()`、`rgba()`、`hsl()`、`hsla()`、`transparent`），无法识别时返回 `null`
     */
    static parse(value: string | Color): Color | null {
        if (value instanceof Color) return value;
        const trimmed = value.trim();
        if (!trimmed) return null;
        const lower = trimmed.toLowerCase();
        const named = Color.namedMap[lower];
        if (named) return named;
        if (lower.startsWith('#')) {
            return Color.hex(lower);
        }
        const match = /^(rgba?|hsla?)\(([^)]+)\)$/.exec(lower);
        if (!match) return null;

        const fn = match[1];
        const body = match[2].trim();
        const slashIdx = body.indexOf('/');
        let mainPart = body;
        let alphaPart: string | undefined;
        if (slashIdx >= 0) {
            mainPart = body.slice(0, slashIdx).trim();
            alphaPart = body.slice(slashIdx + 1).trim();
        }
        const parts = mainPart.includes(',')
            ? mainPart.split(',').map(v => v.trim())
            : mainPart.split(/\s+/);
        if (parts.length < 3) return null;
        if (parts.length >= 4 && alphaPart === undefined) {
            alphaPart = parts[3];
        }
        const a = alphaPart !== undefined ? parseAlphaToken(alphaPart) : 1;

        if (fn === 'rgb' || fn === 'rgba') {
            return new Color(
                parseChannelToken(parts[0]),
                parseChannelToken(parts[1]),
                parseChannelToken(parts[2]),
                a
            );
        }
        const h = parseFloat(parts[0]);
        const s = parseFloat(parts[1]);
        const l = parseFloat(parts[2]);
        if (isNaN(h) || isNaN(s) || isNaN(l)) return null;
        return Color.hsl(h, s, l, a);
    }

    /** 返回全浏览器兼容的 `rgb(...)` / `rgba(...)` 字符串 */
    string(): string {
        return this.cssString;
    }

    /** 导出 `[r, g, b, a]` 数值四元组 */
    toRGBA(): ColorRGBA {
        return [this.r, this.g, this.b, this.a];
    }

    /** 导出十六进制字符串（默认 6 位 `#rrggbb`，`includeAlpha = true` 时导出 8 位） */
    toHex(includeAlpha: boolean = false): string {
        const to2 = (n: number) => n.toString(16).padStart(2, '0');
        const base = `#${to2(this.r)}${to2(this.g)}${to2(this.b)}`;
        if (!includeAlpha) return base;
        return `${base}${to2(Math.round(this.a * 255))}`;
    }

    /** 返回修改不透明度后的新 `Color` 实例 */
    alpha(a: number): Color {
        return new Color(this.r, this.g, this.b, a);
    }

    /** 返回按比例缩放当前不透明度后的新 `Color` 实例 */
    scaleAlpha(factor: number): Color {
        return new Color(this.r, this.g, this.b, this.a * factor);
    }

    /** 与目标颜色按线性比例插值（`ratio = 0` 为自身，`1` 为目标色） */
    mix(target: Color | string, ratio: number): Color {
        const other = Color.parse(target);
        if (!other) return this;
        const t = Math.max(0, Math.min(1, ratio));
        const inv = 1 - t;
        return new Color(
            this.r * inv + other.r * t,
            this.g * inv + other.g * t,
            this.b * inv + other.b * t,
            this.a * inv + other.a * t
        );
    }

    /** 实现 `IRenderStyle`：O(1) 返回缓存的 CSS 字符串 */
    resolve(): string {
        return this.cssString;
    }
}
