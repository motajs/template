import {
    CanvasStyle,
    Container,
    IRenderTreeRoot,
    MotaOffscreenCanvas2D,
    resolveCanvasStyle
} from '@motajs/render';
import {
    ColumnLayout,
    GridLayout,
    LayoutCallback,
    RowLayout
} from './controller';
import { installLayoutPropHandlers } from './registry';
import {
    Align,
    Edges,
    Gap,
    IGridOptions,
    ILayoutComputeResult,
    IStackOptions,
    Justify,
    TrackList,
    UnboundedAxis
} from './types';

function traceBoxPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number
): void {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    ctx.beginPath();
    if (r <= 0) {
        ctx.rect(x, y, w, h);
        return;
    }
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
}

/**
 * 极简布局容器基类：默认关闭离屏缓存，支持轻量 clip 与可选背景/圆角边框绘制
 */
abstract class LayoutContainerBase extends Container {
    clip: boolean = false;
    bg?: CanvasStyle;
    border?: CanvasStyle;
    borderWidth: number = 1;
    radius: number = 0;

    protected getDefaultCache(): boolean {
        return false;
    }

    protected render(canvas: MotaOffscreenCanvas2D): void {
        const ctx = canvas.ctx;
        const w = this.width;
        const h = this.height;
        const hasBg = this.bg !== undefined;
        const hasBorder = this.border !== undefined;

        if ((hasBg || hasBorder) && w > 0 && h > 0) {
            ctx.save();
            if (hasBg) {
                traceBoxPath(ctx, 0, 0, w, h, this.radius);
                ctx.fillStyle = resolveCanvasStyle(ctx, this.bg, w, h);
                ctx.fill();
            }
            if (hasBorder) {
                const lw = this.borderWidth > 0 ? this.borderWidth : 1;
                const pad = lw / 2;
                const bw = Math.max(0, w - lw);
                const bh = Math.max(0, h - lw);
                traceBoxPath(
                    ctx,
                    pad,
                    pad,
                    bw,
                    bh,
                    Math.max(0, this.radius - pad)
                );
                ctx.strokeStyle = resolveCanvasStyle(ctx, this.border, w, h);
                ctx.lineWidth = lw;
                ctx.stroke();
            }
            ctx.restore();
        }

        if (this.clip) {
            ctx.save();
            traceBoxPath(ctx, 0, 0, w, h, this.radius);
            ctx.clip();
            super.render(canvas);
            ctx.restore();
        } else {
            super.render(canvas);
        }
    }

    protected handleBoxProp(key: string, nextValue: unknown): boolean {
        switch (key) {
            case 'clip':
                this.clip = Boolean(nextValue);
                this.update();
                return true;
            case 'bg':
                this.bg = (nextValue ?? undefined) as CanvasStyle | undefined;
                this.update();
                return true;
            case 'border':
                this.border = (nextValue ?? undefined) as
                    | CanvasStyle
                    | undefined;
                this.update();
                return true;
            case 'borderWidth':
                this.borderWidth =
                    typeof nextValue === 'number' ? nextValue : 1;
                this.update();
                return true;
            case 'radius':
                this.radius = typeof nextValue === 'number' ? nextValue : 0;
                this.update();
                return true;
            default:
                return false;
        }
    }
}

/** 堆叠容器公共基类（供 `<row>` 与 `<column>` 共享属性处理） */
abstract class StackContainerBase extends LayoutContainerBase {
    abstract readonly layoutController: RowLayout | ColumnLayout;
    protected readonly stackOptions: IStackOptions;

    constructor(options: Readonly<IStackOptions> = {}) {
        super();
        this.stackOptions = { ...options };
        this.clip = Boolean(options.clip);
        this.bg = options.bg;
        this.border = options.border;
        this.borderWidth = options.borderWidth ?? 1;
        this.radius = options.radius ?? 0;
    }

    flushLayout(): ILayoutComputeResult {
        return this.layoutController.flush();
    }

    protected syncOptions(): void {
        this.layoutController.setOptions({ ...this.stackOptions });
    }

    protected handleProps(
        key: string,
        prevValue: unknown,
        nextValue: unknown
    ): boolean {
        if (this.handleBoxProp(key, nextValue)) return true;
        switch (key) {
            case 'gap':
                this.stackOptions.gap = nextValue as Gap | undefined;
                this.syncOptions();
                return true;
            case 'padding':
                this.stackOptions.padding = nextValue as Edges | undefined;
                this.syncOptions();
                return true;
            case 'align':
                this.stackOptions.align = nextValue as Align | undefined;
                this.syncOptions();
                return true;
            case 'justify':
                this.stackOptions.justify = nextValue as Justify | undefined;
                this.syncOptions();
                return true;
            case 'center':
                this.stackOptions.center = Boolean(nextValue);
                this.syncOptions();
                return true;
            case 'wrap':
                this.stackOptions.wrap = Boolean(nextValue);
                this.syncOptions();
                return true;
            case 'unboundedAxis':
                this.stackOptions.unboundedAxis = nextValue as
                    | UnboundedAxis
                    | undefined;
                this.syncOptions();
                return true;
            case 'roundToPixel':
                this.stackOptions.roundToPixel = nextValue as
                    | boolean
                    | undefined;
                this.syncOptions();
                return true;
            case 'onLayout':
                this.layoutController.setOnLayout(
                    typeof nextValue === 'function'
                        ? (nextValue as LayoutCallback)
                        : undefined
                );
                return true;
            default:
                return super.handleProps(key, prevValue, nextValue);
        }
    }
}

/** 原生横排容器（对应 `<row>` 标签，支持 `wrap` 自动换行） */
export class RowContainer extends StackContainerBase {
    readonly layoutController: RowLayout;

    constructor(options: Readonly<IStackOptions> = {}) {
        super(options);
        this.layoutController = new RowLayout(this, this.stackOptions);
    }
}

/** 原生竖排容器（对应 `<column>` 标签） */
export class ColumnContainer extends StackContainerBase {
    readonly layoutController: ColumnLayout;

    constructor(options: Readonly<IStackOptions> = {}) {
        super(options);
        this.layoutController = new ColumnLayout(this, this.stackOptions);
    }
}

/** 原生网格容器（对应 `<grid>` 标签） */
export class GridContainer extends LayoutContainerBase {
    readonly layoutController: GridLayout;
    private readonly gridOptions: IGridOptions;

    constructor(options: Readonly<IGridOptions> = {}) {
        super();
        this.gridOptions = { ...options };
        this.clip = Boolean(options.clip);
        this.bg = options.bg;
        this.border = options.border;
        this.borderWidth = options.borderWidth ?? 1;
        this.radius = options.radius ?? 0;
        this.layoutController = new GridLayout(this, this.gridOptions);
    }

    flushLayout(): ILayoutComputeResult {
        return this.layoutController.flush();
    }

    private syncOptions(): void {
        this.layoutController.setOptions({ ...this.gridOptions });
    }

    protected handleProps(
        key: string,
        prevValue: unknown,
        nextValue: unknown
    ): boolean {
        if (this.handleBoxProp(key, nextValue)) return true;
        switch (key) {
            case 'cols':
                this.gridOptions.cols = nextValue as TrackList | undefined;
                this.syncOptions();
                return true;
            case 'rows':
                this.gridOptions.rows = nextValue as TrackList | undefined;
                this.syncOptions();
                return true;
            case 'rowHeight':
                this.gridOptions.rowHeight = nextValue as
                    | number
                    | 'auto'
                    | undefined;
                this.syncOptions();
                return true;
            case 'gap':
                this.gridOptions.gap = nextValue as Gap | undefined;
                this.syncOptions();
                return true;
            case 'padding':
                this.gridOptions.padding = nextValue as Edges | undefined;
                this.syncOptions();
                return true;
            case 'align':
                this.gridOptions.align = nextValue as Align | undefined;
                this.syncOptions();
                return true;
            case 'justifyItems':
                this.gridOptions.justifyItems = nextValue as Align | undefined;
                this.syncOptions();
                return true;
            case 'alignItems':
                this.gridOptions.alignItems = nextValue as Align | undefined;
                this.syncOptions();
                return true;
            case 'unboundedAxis':
                this.gridOptions.unboundedAxis = nextValue as
                    | UnboundedAxis
                    | undefined;
                this.syncOptions();
                return true;
            case 'roundToPixel':
                this.gridOptions.roundToPixel = nextValue as
                    | boolean
                    | undefined;
                this.syncOptions();
                return true;
            case 'onLayout':
                this.layoutController.setOnLayout(
                    typeof nextValue === 'function'
                        ? (nextValue as LayoutCallback)
                        : undefined
                );
                return true;
            default:
                return super.handleProps(key, prevValue, nextValue);
        }
    }
}

/**
 * 向指定渲染器注册 `<row>`、`<column>`、`<grid>` 标签并安装拍平子项布局属性处理器
 */
export function registerLayoutElements(renderer: IRenderTreeRoot): void {
    installLayoutPropHandlers();
    renderer.registerElement('row', () => new RowContainer());
    renderer.registerElement('column', () => new ColumnContainer());
    renderer.registerElement('grid', () => new GridContainer());
}
