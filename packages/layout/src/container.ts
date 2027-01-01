import {
    Container,
    IRenderTreeRoot,
    MotaOffscreenCanvas2D
} from '@motajs/render';
import { FlexLayout, GridLayout, LayoutCallback } from './controller';
import { installLayoutPropHandlers } from './registry';
import { IFlexOptions, IGridOptions, ILayoutComputeResult } from './types';

/**
 * 布局容器基类：继承 `Container` 且默认关闭离屏画布缓存，提供轻量 `clip` 矩形裁剪
 */
abstract class LayoutContainerBase extends Container {
    /** 是否在渲染子元素前按容器尺寸做轻量 `ctx.clip()` 裁剪 */
    clip: boolean = false;

    protected override getDefaultCache(): boolean {
        return false;
    }

    setClip(enabled: boolean): void {
        if (this.clip === enabled) return;
        this.clip = enabled;
        this.update();
    }

    protected override render(canvas: MotaOffscreenCanvas2D): void {
        if (!this.clip || this.enableCache) {
            super.render(canvas);
            return;
        }
        const ctx = canvas.ctx;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, this.width, this.height);
        ctx.clip();
        super.render(canvas);
        ctx.restore();
    }

    abstract flushLayout(): ILayoutComputeResult;
}

const FLEX_PROP_KEYS = new Set<string>([
    'direction',
    'wrap',
    'justify',
    'align',
    'alignContent',
    'gap',
    'rowGap',
    'columnGap',
    'padding',
    'roundToPixel',
    'unboundedAxis'
]);

const GRID_PROP_KEYS = new Set<string>([
    'columns',
    'rows',
    'autoRows',
    'autoColumns',
    'autoFlow',
    'gap',
    'rowGap',
    'columnGap',
    'padding',
    'justifyItems',
    'alignItems',
    'justifyContent',
    'alignContent',
    'roundToPixel',
    'unboundedAxis'
]);

/**
 * 原生 Flex 布局容器渲染元素（`<flex>`），零 Vue 包装开销
 */
export class FlexContainer extends LayoutContainerBase {
    readonly layoutController: FlexLayout;
    private readonly flexConfig: Record<string, unknown> = {};

    constructor(options: Readonly<IFlexOptions> = {}) {
        super();
        Object.assign(this.flexConfig, options);
        this.layoutController = new FlexLayout(this, options);
    }

    setFlexOptions(options: Readonly<IFlexOptions>): void {
        Object.assign(this.flexConfig, options);
        this.layoutController.setOptions(this.flexConfig as IFlexOptions);
    }

    flushLayout(): ILayoutComputeResult {
        return this.layoutController.flush();
    }

    protected override handleProps(
        key: string,
        _prevValue: unknown,
        nextValue: unknown
    ): boolean {
        if (key === 'clip') {
            this.setClip(Boolean(nextValue));
            return true;
        }
        if (key === 'onLayout') {
            this.layoutController.setOnLayout(
                typeof nextValue === 'function'
                    ? (nextValue as LayoutCallback)
                    : undefined
            );
            return true;
        }
        if (FLEX_PROP_KEYS.has(key)) {
            if (nextValue === undefined) {
                delete this.flexConfig[key];
            } else {
                this.flexConfig[key] = nextValue;
            }
            this.layoutController.setOptions(this.flexConfig as IFlexOptions);
            return true;
        }
        return super.handleProps(key, _prevValue, nextValue);
    }

    override destroy(): void {
        this.layoutController.destroy();
        super.destroy();
    }
}

/**
 * 原生 Grid 布局容器渲染元素（`<grid>`），零 Vue 包装开销
 */
export class GridContainer extends LayoutContainerBase {
    readonly layoutController: GridLayout;
    private readonly gridConfig: Record<string, unknown> = {};

    constructor(options: Readonly<IGridOptions> = {}) {
        super();
        Object.assign(this.gridConfig, options);
        this.layoutController = new GridLayout(this, options);
    }

    setGridOptions(options: Readonly<IGridOptions>): void {
        Object.assign(this.gridConfig, options);
        this.layoutController.setOptions(this.gridConfig as IGridOptions);
    }

    flushLayout(): ILayoutComputeResult {
        return this.layoutController.flush();
    }

    protected override handleProps(
        key: string,
        _prevValue: unknown,
        nextValue: unknown
    ): boolean {
        if (key === 'clip') {
            this.setClip(Boolean(nextValue));
            return true;
        }
        if (key === 'onLayout') {
            this.layoutController.setOnLayout(
                typeof nextValue === 'function'
                    ? (nextValue as LayoutCallback)
                    : undefined
            );
            return true;
        }
        if (GRID_PROP_KEYS.has(key)) {
            if (nextValue === undefined) {
                delete this.gridConfig[key];
            } else {
                this.gridConfig[key] = nextValue;
            }
            this.layoutController.setOptions(this.gridConfig as IGridOptions);
            return true;
        }
        return super.handleProps(key, _prevValue, nextValue);
    }

    override destroy(): void {
        this.layoutController.destroy();
        super.destroy();
    }
}

/**
 * 向目标渲染器注册 `<flex>` 与 `<grid>` 原生布局标签并安装 `layout` 属性侧载处理器（幂等）
 */
export function registerLayoutElements(renderer: IRenderTreeRoot): void {
    installLayoutPropHandlers();
    if (!renderer.hasTag('flex')) {
        renderer.registerElement('flex', () => new FlexContainer());
    }
    if (!renderer.hasTag('grid')) {
        renderer.registerElement('grid', () => new GridContainer());
    }
}
