export class MotaOffscreenCanvas2D {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;

    width: number;
    height: number;

    /** 是否是高清画布 */
    highResolution: boolean = true;
    /** 是否启用抗锯齿 */
    antiAliasing: boolean = true;

    scale: number = 0;

    /** 更新标识符，如果发生变化则说明画布被动清空 */
    symbol: number = 0;

    /**
     * 创建一个新的离屏画布\
     * **注意**：如果你在自定义渲染元素中使用，请避免使用此构造函数，而应该使用 `RenderItem.requireCanvas`，
     * 之后如果不使用，再使用 `RenderItem.deleteCanvas` 删除。
     * @param alpha 是否启用透明度通道
     * @param canvas 指定画布，不指定时会自动创建一个新画布
     */
    constructor(alpha: boolean = true, canvas?: HTMLCanvasElement) {
        this.canvas = canvas ?? document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d', { alpha })!;
        this.width = this.canvas.width / devicePixelRatio;
        this.height = this.canvas.height / devicePixelRatio;
        this.setScale(1);
    }

    /**
     * 设置画布的缩放比
     * @param scale 缩放比
     */
    setScale(scale: number) {
        if (scale === this.scale) {
            this.clear();
            return;
        }
        this.scale = scale;
        this.applySize(this.width, this.height);
    }

    /**
     * 设置画布的大小
     */
    size(width: number, height: number) {
        this.applySize(width, height);
    }

    /**
     * 更新离屏画布的实际像素尺寸，并按实际像素与逻辑尺寸的比值设置缩放，
     * 避免非整数缩放时画布宽度被截断导致右侧或底部内容被裁剪
     */
    private applySize(width: number, height: number) {
        const w = Math.max(width, 1);
        const h = Math.max(height, 1);
        const baseRatio = this.highResolution ? devicePixelRatio : 1;
        const ratio = baseRatio * this.scale;
        const pixelWidth = Math.max(1, Math.round(w * ratio));
        const pixelHeight = Math.max(1, Math.round(h * ratio));
        this.canvas.width = pixelWidth;
        this.canvas.height = pixelHeight;
        this.width = w;
        this.height = h;
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.scale(pixelWidth / w, pixelHeight / h);
        this.ctx.imageSmoothingEnabled = this.antiAliasing;
    }

    /**
     * 设置当前画布是否为高清画布
     */
    setHD(hd: boolean) {
        this.highResolution = hd;
        this.size(this.width, this.height);
    }

    /**
     * 设置当前画布的抗锯齿设置
     */
    setAntiAliasing(anti: boolean) {
        this.antiAliasing = anti;
        this.ctx.imageSmoothingEnabled = anti;
    }

    /**
     * 清空画布
     */
    clear() {
        this.ctx.save();
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.restore();
    }
}
