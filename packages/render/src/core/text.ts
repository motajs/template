import { Font, resolveCanvasStyle } from '../style';
import { CanvasStyle } from '../types';
import { MotaOffscreenCanvas2D } from './canvas2d';
import { RenderItem, RenderItemDefaultHooks } from './item';
import { IRenderText, IRenderTextHooks } from './types';

/** 文字的安全填充，会填充在文字的上侧和下侧，防止削顶和削底 */
const SAFE_PAD = 1;
/** 整串文本度量缓存容量上限 */
const MAX_TEXT_MEASURE_CACHE = 2048;
/** 单字体度量缓存容量上限 */
const MAX_FONT_METRIC_CACHE = 64;
/** 纵高探测样例，覆盖常规中文、大写、降部与数字 */
const FONT_VERTICAL_PROBE = '国Hg0';

interface ITextBoxMetrics {
    readonly width: number;
    readonly ascent: number;
    readonly descent: number;
}

interface IFontMetricEntry {
    readonly ascent: number;
    readonly descent: number;
    readonly charWidths: Map<string, number>;
}

/** 文本测量画布（按需懒创建，允许无头 Node 环境下安全导入 @motajs/render 纯样式模块） */
let measureCanvas: MotaOffscreenCanvas2D | null = null;
/** 整串度量缓存，key 为 `${fontStr}\0${text}` */
const textMeasureCache: Map<string, ITextBoxMetrics> = new Map();
/** 单字体纵高与常见字符宽度缓存 */
const fontMetricCache: Map<string, IFontMetricEntry> = new Map();
/** 是否已向 document.fonts 挂载字体加载完成清理监听 */
let fontListenerAttached = false;

/**
 * 清空文本度量缓存（字体异步加载完成或测试重置时调用）
 */
export function clearTextMeasureCache(): void {
    textMeasureCache.clear();
    fontMetricCache.clear();
}

function attachFontLoadedListener(): void {
    if (fontListenerAttached) return;
    if (typeof document === 'undefined' || !document.fonts) return;
    fontListenerAttached = true;
    document.fonts.addEventListener?.('loadingdone', clearTextMeasureCache);
}

function canWriteMeasureCache(): boolean {
    if (typeof document === 'undefined' || !document.fonts) return true;
    attachFontLoadedListener();
    return document.fonts.status === 'loaded';
}

function isSimpleFastPathChar(code: number): boolean {
    return (
        (code >= 0x20 && code <= 0x7e) ||
        (code >= 0x4e00 && code <= 0x9fff) ||
        (code >= 0x3000 && code <= 0x303f) ||
        (code >= 0xff01 && code <= 0xff60)
    );
}

function isSimpleFastPathText(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        if (!isSimpleFastPathChar(text.charCodeAt(i))) {
            return false;
        }
    }
    return true;
}

function getMeasureCanvas(): MotaOffscreenCanvas2D {
    if (!measureCanvas) {
        measureCanvas = new MotaOffscreenCanvas2D();
        measureCanvas.setHD(false);
        measureCanvas.setScale(1);
        measureCanvas.size(1, 1);
    }
    return measureCanvas;
}

function getOrCreateFontEntry(
    ctx: CanvasRenderingContext2D,
    fontStr: string
): IFontMetricEntry {
    const existing = fontMetricCache.get(fontStr);
    if (existing) return existing;
    if (fontMetricCache.size >= MAX_FONT_METRIC_CACHE) {
        fontMetricCache.clear();
    }
    const probe = ctx.measureText(FONT_VERTICAL_PROBE);
    const entry: IFontMetricEntry = {
        ascent: probe.actualBoundingBoxAscent,
        descent: probe.actualBoundingBoxDescent,
        charWidths: new Map()
    };
    fontMetricCache.set(fontStr, entry);
    return entry;
}

function measureBoxMetrics(fontStr: string, text: string): ITextBoxMetrics {
    if (text.length === 0) {
        return { width: 0, ascent: 0, descent: 0 };
    }

    const cacheKey = `${fontStr}\0${text}`;
    const cached = textMeasureCache.get(cacheKey);
    if (cached) return cached;

    const ctx = getMeasureCanvas().ctx;
    ctx.textBaseline = 'bottom';
    ctx.font = fontStr;

    const cacheable = canWriteMeasureCache();
    let result: ITextBoxMetrics;

    if (cacheable && isSimpleFastPathText(text)) {
        const entry = getOrCreateFontEntry(ctx, fontStr);
        let totalWidth = 0;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            let cw = entry.charWidths.get(ch);
            if (cw === undefined) {
                cw = ctx.measureText(ch).width;
                entry.charWidths.set(ch, cw);
            }
            totalWidth += cw;
        }
        result = {
            width: totalWidth,
            ascent: entry.ascent,
            descent: entry.descent
        };
    } else {
        const metrics = ctx.measureText(text);
        result = {
            width: metrics.width,
            ascent: metrics.actualBoundingBoxAscent,
            descent: metrics.actualBoundingBoxDescent
        };
    }

    if (cacheable) {
        if (textMeasureCache.size >= MAX_TEXT_MEASURE_CACHE) {
            textMeasureCache.clear();
        }
        textMeasureCache.set(cacheKey, result);
    }

    return result;
}

export class RenderText
    extends RenderItem<IRenderTextHooks>
    implements IRenderText
{
    text: string = '';

    fillStyle?: CanvasStyle = '#fff';
    strokeStyle?: CanvasStyle;
    font: Font = new Font();
    strokeWidth: number = 1;

    /** 文本的下边缘位置 */
    private descent: number = 0;
    /** 是否已经测量过文本尺寸 */
    private measured: boolean = false;
    /** 上一次完成测量时对应的字体 CSS 字符串 */
    private measuredFontStr: string = '';

    constructor() {
        super();
        this.eventNames.add('onSetText').add('onUpdateSize');
    }

    protected getDefaultCache(): boolean {
        return false;
    }

    protected getDefaultHook(): IRenderTextHooks {
        return new RenderTextDefaultHooks(this.events);
    }

    protected render(canvas: MotaOffscreenCanvas2D): void {
        const ctx = canvas.ctx;
        const stroke = this.strokeWidth;
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = resolveCanvasStyle(
            ctx,
            this.fillStyle,
            this.width,
            this.height
        );
        ctx.strokeStyle = resolveCanvasStyle(
            ctx,
            this.strokeStyle,
            this.width,
            this.height
        );
        ctx.font = this.font.string();
        ctx.lineWidth = this.strokeWidth;
        ctx.lineJoin = 'round';

        if (this.strokeStyle) {
            ctx.strokeText(this.text, stroke, this.descent + stroke + SAFE_PAD);
        }
        if (this.fillStyle) {
            ctx.fillText(this.text, stroke, this.descent + stroke + SAFE_PAD);
        }
    }

    /**
     * 获取文字的长度
     */
    measure() {
        const ctx = getMeasureCanvas().ctx;
        ctx.textBaseline = 'bottom';
        ctx.font = this.font.string();
        const res = ctx.measureText(this.text);
        return res;
    }

    /**
     * 设置显示文字
     * @param text 显示的文字
     */
    setText(text: string) {
        if (
            this.measured &&
            this.text === text &&
            this.measuredFontStr === this.font.string()
        ) {
            return;
        }
        this.text = text;
        this.calBox();
        this.forEachHook(hook => hook.onSetText?.(text));
        this.update();
    }

    /**
     * 设置使用的字体
     * @param font 字体
     */
    setFont(font: Font) {
        const nextFontStr = font.string();
        if (this.measured && this.measuredFontStr === nextFontStr) {
            this.font = font;
            return;
        }
        this.font = font;
        this.calBox();
        this.update(this);
    }

    /**
     * 设置字体样式
     * @param fill 填充样式
     * @param stroke 描边样式
     */
    setStyle(fill?: CanvasStyle, stroke?: CanvasStyle) {
        this.fillStyle = fill;
        this.strokeStyle = stroke;
        this.update();
    }

    /**
     * 设置描边宽度
     * @param width 宽度
     */
    setStrokeWidth(width: number) {
        const before = this.strokeWidth;
        this.strokeWidth = width;
        if (this.measured) {
            const dw = width - before;
            const tw = this.width + dw * 2;
            const th = this.height + dw * 2;
            this.size(tw, th);
            this.forEachHook(hook => hook.onUpdateSize?.(tw, th));
        }
        this.update();
    }

    /**
     * 计算字体所占空间，从而确定这个元素的大小
     */
    calBox() {
        const fontStr = this.font.string();
        const { width, ascent, descent } = measureBoxMetrics(
            fontStr,
            this.text
        );
        this.descent = ascent;
        const height = ascent + descent;
        const stroke = this.strokeWidth * 2;
        const tw = width + stroke;
        const th = height + stroke + SAFE_PAD * 2;
        this.measured = true;
        this.measuredFontStr = fontStr;
        this.size(tw, th);
        this.forEachHook(hook => hook.onUpdateSize?.(tw, th));
    }

    protected handleProps(
        key: string,
        prevValue: any,
        nextValue: any
    ): boolean {
        switch (key) {
            case 'text':
                if (!this.assertType(nextValue, 'string', key)) return false;
                this.setText(nextValue);
                return true;
            case 'fillStyle':
                this.setStyle(nextValue, this.strokeStyle);
                return true;
            case 'strokeStyle':
                this.setStyle(this.fillStyle, nextValue);
                return true;
            case 'font':
                if (!this.assertType(nextValue, Font, key)) return false;
                this.setFont(nextValue);
                return true;
            case 'strokeWidth':
                this.setStrokeWidth(nextValue);
                return true;
            case 'onUpdateSize': {
                if (!nextValue) {
                    this.events.delete(key);
                    return true;
                }
                if (!this.assertType(nextValue, Function, key)) return true;
                this.events.set(key, nextValue);
                // 首次绑定回调时若已完成测量，则立即同步一次当前尺寸，避免依赖属性顺序
                if (!prevValue && this.measured) {
                    nextValue(this.width, this.height);
                }
                return true;
            }
        }
        return false;
    }
}

export class RenderTextDefaultHooks
    extends RenderItemDefaultHooks
    implements IRenderTextHooks
{
    onSetText(text: string): void {
        this.list.get('onSetText')?.(text);
    }

    onUpdateSize(width: number, height: number): void {
        this.list.get('onUpdateSize')?.(width, height);
    }
}
