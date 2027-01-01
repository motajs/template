import { ITexture } from '../assets';
import { SizedCanvasImageSource } from '../types';
import { IRenderStyle, NativeCanvasStyle } from './types';

/** 图案平铺模式 */
export type PatternRepetition =
    | 'repeat'
    | 'repeat-x'
    | 'repeat-y'
    | 'no-repeat';

/** 图案源：原生图像源或 `@motajs/render` 纹理对象 */
export type PatternSource = SizedCanvasImageSource | ITexture;

function isTextureSource(source: PatternSource): source is ITexture {
    return (
        typeof source === 'object' &&
        source !== null &&
        'render' in source &&
        typeof source.render === 'function'
    );
}

/**
 * 图案平铺描述对象：支持原生图片源与裁切后的 `ITexture`，按目标 `ctx` 独立缓存 `CanvasPattern`
 */
export class Pattern implements IRenderStyle {
    readonly source: PatternSource;
    readonly repetition: PatternRepetition;
    readonly transform?: DOMMatrix2DInit;

    private readonly cache = new WeakMap<
        CanvasRenderingContext2D,
        CanvasPattern
    >();
    private croppedCanvas: HTMLCanvasElement | null = null;

    constructor(
        source: PatternSource,
        repetition: PatternRepetition = 'repeat',
        transform?: DOMMatrix2DInit
    ) {
        this.source = source;
        this.repetition = repetition;
        this.transform = transform;
    }

    /** 若源是裁切后的图集子纹理，则先抽取单格离屏画布，防止平铺出整张图集 */
    private resolveImageSource(): SizedCanvasImageSource {
        if (!isTextureSource(this.source)) {
            return this.source;
        }
        const { source, rect } = this.source.render();
        const isFull =
            rect.x === 0 &&
            rect.y === 0 &&
            rect.w === source.width &&
            rect.h === source.height;
        if (isFull) return source;

        if (!this.croppedCanvas) {
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(rect.w));
            canvas.height = Math.max(1, Math.round(rect.h));
            const c = canvas.getContext('2d');
            if (c) {
                c.imageSmoothingEnabled = false;
                c.drawImage(
                    source,
                    rect.x,
                    rect.y,
                    rect.w,
                    rect.h,
                    0,
                    0,
                    canvas.width,
                    canvas.height
                );
            }
            this.croppedCanvas = canvas;
        }
        return this.croppedCanvas;
    }

    /** 在目标画布上下文上解析或命中缓存的原生 `CanvasPattern` */
    resolve(ctx: CanvasRenderingContext2D): NativeCanvasStyle {
        const cached = this.cache.get(ctx);
        if (cached) return cached;

        const img = this.resolveImageSource();
        const pattern = ctx.createPattern(img, this.repetition);
        if (!pattern) return 'transparent';
        if (this.transform && typeof pattern.setTransform === 'function') {
            pattern.setTransform(this.transform);
        }
        this.cache.set(ctx, pattern);
        return pattern;
    }
}
