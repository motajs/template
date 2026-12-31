import {
    ExcitationCurve,
    IExcitable,
    IExcitableController,
    IExcitation
} from '@motajs/animate';
import { ITextureManager } from '@user/client-base';
import { clamp, isNil } from 'lodash-es';
import { Ref, shallowRef } from 'vue';
import { CurveInput, resolveCurve } from './easing';
import {
    IImageOverlayController,
    IImageOverlayItem,
    IImageOverlayItemSave,
    IImageOverlaySave,
    IMoveImageOptions,
    IRotateImageOptions,
    IScaleImageOptions,
    IShowImageOptions
} from './types';

const enum ImageTweenTrack {
    Fade = 'fade',
    Move = 'move',
    Rotate = 'rotate',
    Scale = 'scale'
}

interface IImageTweenTask {
    /** 关联的图片编号 */
    readonly code: number | string;
    /** 所属补间轨道（同编号同轨道互斥） */
    readonly track: ImageTweenTrack;
    /** 起始时间戳（毫秒），-1 表示等待首次激励初始化 */
    startTime: number;
    /** 补间总时长（毫秒） */
    readonly duration: number;
    /** 速率曲线函数 */
    readonly curve: ExcitationCurve;
    /** 按进度 [0, 1] 写入状态的回调 */
    readonly apply: (progress: number) => void;
    /** 补间正常完成或被取消时调用 */
    readonly finish: (completed: boolean) => void;
}

export class ImageOverlayController
    implements IImageOverlayController, IExcitable<number>
{
    readonly items: Ref<readonly IImageOverlayItem[]> = shallowRef([]);

    /** 编号到图片条目的映射 */
    private readonly itemMap: Map<number | string, IImageOverlayItem> =
        new Map();
    /** 进行中的补间任务表，键为 `${String(code)}::${track}` */
    private readonly tweens: Map<string, IImageTweenTask> = new Map();
    /** 激励源绑定控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 非数字编号时的默认纵深自增计数 */
    private zCounter: number = 1;

    constructor(
        excitation: IExcitation<number>,
        private readonly materials?: ITextureManager
    ) {
        this.excitationController = excitation.add(this);
    }

    private emitItems(): void {
        // 用新数组引用通知 shallowRef 触发渲染层更新
        this.items.value = [...this.itemMap.values()];
    }

    private tweenKey(code: number | string, track: ImageTweenTrack): string {
        return `${typeof code}:${String(code)}::${track}`;
    }

    /**
     * 取消指定编号下某个轨道的补间任务
     */
    private cancelTrack(code: number | string, track: ImageTweenTrack): void {
        const key = this.tweenKey(code, track);
        const existing = this.tweens.get(key);
        if (!existing) return;
        this.tweens.delete(key);
        existing.finish(false);
    }

    /**
     * 取消指定编号下的全部补间任务
     */
    private cancelCodeTweens(code: number | string): void {
        for (const [key, task] of [...this.tweens]) {
            if (task.code !== code) continue;
            this.tweens.delete(key);
            task.finish(false);
        }
    }

    /**
     * 启动一条补间任务并替换同编号同轨道的旧任务
     */
    private startTween(
        code: number | string,
        track: ImageTweenTrack,
        duration: number,
        apply: (progress: number) => void,
        onComplete?: () => void,
        curve?: CurveInput
    ): Promise<void> {
        this.cancelTrack(code, track);
        if (duration <= 0) {
            apply(1);
            onComplete?.();
            this.emitItems();
            return Promise.resolve();
        }
        const curveFn = resolveCurve(curve);
        return new Promise<void>(resolve => {
            const key = this.tweenKey(code, track);
            this.tweens.set(key, {
                code,
                track,
                startTime: -1,
                duration,
                curve: curveFn,
                apply,
                finish: completed => {
                    if (completed) {
                        onComplete?.();
                    }
                    resolve();
                }
            });
        });
    }

    /**
     * 切换图片锚点并按当前旋转与缩放补偿坐标，保证画面不发生跳动
     */
    private applyAnchor(
        item: IImageOverlayItem,
        nextAx: number,
        nextAy: number
    ): void {
        if (item.anchorX === nextAx && item.anchorY === nextAy) return;
        const localDx = (nextAx - item.anchorX) * item.width * item.scaleX;
        const localDy = (nextAy - item.anchorY) * item.height * item.scaleY;
        const rad = (item.angle * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        item.x += localDx * cos - localDy * sin;
        item.y += localDx * sin + localDy * cos;
        item.anchorX = nextAx;
        item.anchorY = nextAy;
    }

    excited(payload: number): void {
        if (this.tweens.size === 0) return;
        let dirty = false;
        for (const [key, task] of [...this.tweens]) {
            if (task.startTime < 0) {
                task.startTime = payload;
            }
            const rawProgress = clamp(
                (payload - task.startTime) / task.duration,
                0,
                1
            );
            task.apply(task.curve(rawProgress));
            dirty = true;
            if (rawProgress >= 1) {
                this.tweens.delete(key);
                task.finish(true);
            }
        }
        if (dirty) {
            this.emitItems();
        }
    }

    showImage(options: IShowImageOptions): Promise<void> {
        this.cancelCodeTweens(options.code);

        const tex = this.materials?.getImageByAlias(options.image) ?? null;
        const defaultWidth = options.crop ? options.crop.w : (tex?.width ?? 0);
        const defaultHeight = options.crop
            ? options.crop.h
            : (tex?.height ?? 0);

        const targetAlpha = clamp(options.opacity ?? 1, 0, 1);
        const duration = options.time ?? 0;
        const scaleX = options.scaleX ?? 1;
        const scaleY = options.scaleY ?? scaleX;
        const anchorX = options.anchor ? options.anchor[0] : 0;
        const anchorY = options.anchor ? options.anchor[1] : 0;
        const defaultZ =
            typeof options.code === 'number' ? options.code : this.zCounter++;

        const item: IImageOverlayItem = {
            code: options.code,
            image: options.image,
            onMap: options.onMap ?? false,
            x: options.x,
            y: options.y,
            width: options.width ?? defaultWidth,
            height: options.height ?? defaultHeight,
            crop: options.crop ? { ...options.crop } : void 0,
            anchorX,
            anchorY,
            alpha: duration > 0 ? 0 : targetAlpha,
            angle: options.angle ?? 0,
            scaleX,
            scaleY,
            flipX: options.flipX ?? false,
            flipY: options.flipY ?? false,
            zIndex: options.zIndex ?? defaultZ
        };

        this.itemMap.set(options.code, item);
        this.emitItems();

        if (duration <= 0) {
            return Promise.resolve();
        }
        return this.startTween(
            options.code,
            ImageTweenTrack.Fade,
            duration,
            progress => {
                item.alpha = targetAlpha * progress;
            },
            void 0,
            options.curve
        );
    }

    hideImage(
        code?: number | string,
        time: number = 0,
        curve?: CurveInput
    ): Promise<void> {
        if (isNil(code)) {
            const codes = [...this.itemMap.keys()];
            if (codes.length === 0) return Promise.resolve();
            return Promise.all(
                codes.map(c => this.hideImage(c, time, curve))
            ).then(() => void 0);
        }

        const item = this.itemMap.get(code);
        if (!item) return Promise.resolve();

        this.cancelCodeTweens(code);
        if (time <= 0) {
            this.itemMap.delete(code);
            this.emitItems();
            return Promise.resolve();
        }

        const startAlpha = item.alpha;
        return this.startTween(
            code,
            ImageTweenTrack.Fade,
            time,
            progress => {
                item.alpha = startAlpha * (1 - progress);
            },
            () => {
                this.itemMap.delete(code);
            },
            curve
        );
    }

    moveImage(
        code: number | string,
        options: IMoveImageOptions
    ): Promise<void> {
        const item = this.itemMap.get(code);
        if (!item) return Promise.resolve();

        if (options.flipX !== undefined) {
            item.flipX = options.flipX;
        }
        if (options.flipY !== undefined) {
            item.flipY = options.flipY;
        }

        const startX = item.x;
        const startY = item.y;
        const startW = item.width;
        const startH = item.height;
        const startAlpha = item.alpha;

        const targetX = options.x ?? startX;
        const targetY = options.y ?? startY;
        const targetW = options.width ?? startW;
        const targetH = options.height ?? startH;
        const targetAlpha = isNil(options.opacity)
            ? startAlpha
            : clamp(options.opacity, 0, 1);

        return this.startTween(
            code,
            ImageTweenTrack.Move,
            options.time ?? 0,
            progress => {
                item.x = startX + (targetX - startX) * progress;
                item.y = startY + (targetY - startY) * progress;
                item.width = startW + (targetW - startW) * progress;
                item.height = startH + (targetH - startH) * progress;
                item.alpha = startAlpha + (targetAlpha - startAlpha) * progress;
            },
            void 0,
            options.curve
        );
    }

    rotateImage(
        code: number | string,
        options: IRotateImageOptions
    ): Promise<void> {
        const item = this.itemMap.get(code);
        if (!item) return Promise.resolve();

        // 默认围绕图片中心旋转，切换锚点时补偿坐标避免跳动
        const nextAx = options.anchor ? options.anchor[0] : 0.5;
        const nextAy = options.anchor ? options.anchor[1] : 0.5;
        this.applyAnchor(item, nextAx, nextAy);

        const startAngle = item.angle;
        const targetAngle = options.relative
            ? startAngle + options.angle
            : options.angle;

        return this.startTween(
            code,
            ImageTweenTrack.Rotate,
            options.time ?? 0,
            progress => {
                item.angle = startAngle + (targetAngle - startAngle) * progress;
            },
            void 0,
            options.curve
        );
    }

    scaleImage(
        code: number | string,
        options: IScaleImageOptions
    ): Promise<void> {
        const item = this.itemMap.get(code);
        if (!item) return Promise.resolve();

        // 默认围绕图片中心缩放，切换锚点时补偿坐标避免跳动
        const nextAx = options.anchor ? options.anchor[0] : 0.5;
        const nextAy = options.anchor ? options.anchor[1] : 0.5;
        this.applyAnchor(item, nextAx, nextAy);

        const startSx = item.scaleX;
        const startSy = item.scaleY;
        const targetSx = options.scaleX;
        const targetSy = options.scaleY ?? targetSx;

        return this.startTween(
            code,
            ImageTweenTrack.Scale,
            options.time ?? 0,
            progress => {
                item.scaleX = startSx + (targetSx - startSx) * progress;
                item.scaleY = startSy + (targetSy - startSy) * progress;
            },
            void 0,
            options.curve
        );
    }

    getImage(code: number | string): Readonly<IImageOverlayItem> | null {
        return this.itemMap.get(code) ?? null;
    }

    stopImage(code?: number | string): void {
        if (isNil(code)) {
            for (const [key, task] of [...this.tweens]) {
                this.tweens.delete(key);
                task.finish(false);
            }
            return;
        }
        this.cancelCodeTweens(code);
    }

    reset(): void {
        this.stopImage();
        this.itemMap.clear();
        this.emitItems();
    }

    saveState(): IImageOverlaySave {
        const items: IImageOverlayItemSave[] = [];
        for (const item of this.itemMap.values()) {
            items.push({
                code: item.code,
                image: item.image,
                onMap: item.onMap,
                x: item.x,
                y: item.y,
                width: item.width,
                height: item.height,
                crop: item.crop ? { ...item.crop } : void 0,
                anchorX: item.anchorX,
                anchorY: item.anchorY,
                alpha: item.alpha,
                angle: item.angle,
                scaleX: item.scaleX,
                scaleY: item.scaleY,
                flipX: item.flipX,
                flipY: item.flipY,
                zIndex: item.zIndex
            });
        }
        return { items };
    }

    loadState(save: IImageOverlaySave): void {
        this.stopImage();
        this.itemMap.clear();
        if (save && Array.isArray(save.items)) {
            for (const item of save.items) {
                this.itemMap.set(item.code, {
                    code: item.code,
                    image: item.image,
                    onMap: item.onMap,
                    x: item.x,
                    y: item.y,
                    width: item.width,
                    height: item.height,
                    crop: item.crop ? { ...item.crop } : void 0,
                    anchorX: item.anchorX,
                    anchorY: item.anchorY,
                    alpha: item.alpha,
                    angle: item.angle,
                    scaleX: item.scaleX,
                    scaleY: item.scaleY,
                    flipX: item.flipX ?? false,
                    flipY: item.flipY ?? false,
                    zIndex: item.zIndex
                });
            }
        }
        this.emitItems();
    }

    destroy(): void {
        this.reset();
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
    }
}
