import { renderLogger } from '../logger';

export interface IFontConfig {
    /** 字体类型 */
    readonly family: string;
    /** 字体大小的值 */
    readonly size: number;
    /** 字体大小单位，推荐使用 px */
    readonly sizeUnit: string;
    /** 字体粗细，范围 0-1000 */
    readonly weight: number;
    /** 是否斜体 */
    readonly italic: boolean;
}

export const enum FontWeight {
    Light = 300,
    Normal = 400,
    Bold = 700
}

type _FontStretch =
    | 'ultra-condensed'
    | 'extra-condensed'
    | 'condensed'
    | 'semi-condensed'
    | 'normal'
    | 'semi-expanded'
    | 'expanded'
    | 'extra-expanded'
    | 'ultra-expanded';

type _FontVariant = 'normal' | 'small-caps';

/** 标识 Font 实例中哪些属性动态继承自全局默认字体 */
const enum FontInheritBit {
    None = 0,
    Family = 1 << 0,
    Size = 1 << 1,
    SizeUnit = 1 << 2,
    Weight = 1 << 3,
    Italic = 1 << 4,
    All = (1 << 5) - 1
}

export class Font implements IFontConfig {
    static defaultFamily: string = 'Verdana';
    static defaultSize: number = 16;
    static defaultSizeUnit: string = 'px';
    static defaultWeight: number = 400;
    static defaultItalic: boolean = false;
    private static defaultVersion: number = 0;

    private readonly fallbacks: Font[] = [];

    private fontString: string = '';
    private cachedVersion: number = Font.defaultVersion;
    private inheritMask: number = FontInheritBit.None;

    private readonly ownFamily: string;
    private readonly ownSize: number;
    private readonly ownSizeUnit: string;
    private readonly ownWeight: number;
    private readonly ownItalic: boolean;

    constructor(
        family: string = Font.defaultFamily,
        size: number = Font.defaultSize,
        sizeUnit: string = Font.defaultSizeUnit,
        weight: number = Font.defaultWeight,
        italic: boolean = Font.defaultItalic
    ) {
        this.ownFamily = family;
        this.ownSize = size;
        this.ownSizeUnit = sizeUnit;
        this.ownWeight = weight;
        this.ownItalic = italic;
        this.fontString = this.getFont();
    }

    get family(): string {
        return this.inheritMask & FontInheritBit.Family
            ? Font.defaultFamily
            : this.ownFamily;
    }

    get size(): number {
        return this.inheritMask & FontInheritBit.Size
            ? Font.defaultSize
            : this.ownSize;
    }

    get sizeUnit(): string {
        return this.inheritMask & FontInheritBit.SizeUnit
            ? Font.defaultSizeUnit
            : this.ownSizeUnit;
    }

    get weight(): number {
        return this.inheritMask & FontInheritBit.Weight
            ? Font.defaultWeight
            : this.ownWeight;
    }

    get italic(): boolean {
        return this.inheritMask & FontInheritBit.Italic
            ? Font.defaultItalic
            : this.ownItalic;
    }

    /**
     * 添加后备字体，若当前字体不可用，那么会使用后备字体，后备字体也可以添加后备字体，但是请避免递归添加
     * @param fallback 后备字体
     */
    addFallback(...fallback: Font[]) {
        this.fallbacks.push(...fallback);
        this.fontString = this.getFont();
    }

    private build() {
        return `${this.italic ? 'italic ' : ''} ${this.weight} ${this.size}${
            this.sizeUnit
        } ${this.family}`;
    }

    private getFallbackFont(used: Set<Font>) {
        let font = this.build();
        this.fallbacks.forEach(v => {
            if (used.has(v)) {
                renderLogger.warn(10, this.build());
                return;
            }
            used.add(v);
            font += `, ${v.getFallbackFont(used)}`;
        });
        return font;
    }

    private getFont() {
        if (this.fallbacks.length === 0) {
            return this.build();
        } else {
            const usedFont = new Set<Font>();
            return this.getFallbackFont(usedFont);
        }
    }

    /**
     * 获取字体的 CSS 字符串
     */
    string() {
        if (this.cachedVersion !== Font.defaultVersion) {
            this.fontString = this.getFont();
            this.cachedVersion = Font.defaultVersion;
        }
        return this.fontString;
    }

    private static parseOne(str: string) {
        if (!str) return new Font();
        let italic = this.defaultItalic;
        let weight = this.defaultWeight;
        let size = this.defaultSize;
        let unit = this.defaultSizeUnit;
        let family = this.defaultFamily;
        const tokens = str.split(/\s+/);
        let lastIndex = 0;
        tokens.forEach((v, i) => {
            // font-italic
            if (v === 'italic') {
                italic = true;
                lastIndex = i;
                return;
            }

            // font-weight
            const num = Number(v);
            if (!isNaN(num)) {
                weight = num;
                lastIndex = i;
                return;
            }

            // font-size
            const parse = parseFloat(v);
            if (!isNaN(parse)) {
                size = parse;
                unit = v.slice(parse.toString().length);
                lastIndex = i;
                return;
            }
        });
        family = tokens.slice(lastIndex + 1).join(' ') ?? 'Verdana';
        return new Font(family, size, unit, weight, italic);
    }

    /**
     * 从 CSS 字体字符串解析出 Font 实例，不支持的属性将被忽略
     */
    static parse(str: string) {
        const fonts = str.split(',');
        const main = this.parseOne(fonts[0]);
        for (let i = 1; i < fonts.length; i++) {
            main.addFallback(this.parseOne(fonts[i]));
        }
    }

    /**
     * 设置默认字体
     */
    static setDefaults(font: Font) {
        // 先求值快照，避免传入继承默认值的 Font 实例时产生自引用
        const family = font.family;
        const italic = font.italic;
        const size = font.size;
        const sizeUnit = font.sizeUnit;
        const weight = font.weight;
        this.defaultFamily = family;
        this.defaultItalic = italic;
        this.defaultSize = size;
        this.defaultSizeUnit = sizeUnit;
        this.defaultWeight = weight;
        this.defaultVersion++;
    }

    /**
     * 获取默认字体
     */
    static defaults(config?: Partial<IFontConfig>) {
        if (!config) {
            const font = new Font();
            font.inheritMask = FontInheritBit.All;
            return font;
        }
        const font = new Font(
            config.family,
            config.size,
            config.sizeUnit,
            config.weight,
            config.italic
        );
        let mask = FontInheritBit.None;
        if (config.family === undefined) mask |= FontInheritBit.Family;
        if (config.size === undefined) mask |= FontInheritBit.Size;
        if (config.sizeUnit === undefined) mask |= FontInheritBit.SizeUnit;
        if (config.weight === undefined) mask |= FontInheritBit.Weight;
        if (config.italic === undefined) mask |= FontInheritBit.Italic;
        font.inheritMask = mask;
        return font;
    }

    /**
     * 复制一个字体，同时修改字体的一部分属性
     * @param font 要复制的字体
     */
    static clone(font: Font, overrides: Partial<IFontConfig>) {
        const cloned = new Font(
            overrides.family ?? font.family,
            overrides.size ?? font.size,
            overrides.sizeUnit ?? font.sizeUnit,
            overrides.weight ?? font.weight,
            overrides.italic ?? font.italic
        );
        let mask = font.inheritMask;
        if (overrides.family !== undefined) mask &= ~FontInheritBit.Family;
        if (overrides.size !== undefined) mask &= ~FontInheritBit.Size;
        if (overrides.sizeUnit !== undefined) mask &= ~FontInheritBit.SizeUnit;
        if (overrides.weight !== undefined) mask &= ~FontInheritBit.Weight;
        if (overrides.italic !== undefined) mask &= ~FontInheritBit.Italic;
        cloned.inheritMask = mask;
        return cloned;
    }
}
