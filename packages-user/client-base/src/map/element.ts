import {
    ActionEventMap,
    ActionType,
    EventProgress,
    IRenderItemBaseHooks,
    IRenderTreeRoot,
    MotaOffscreenCanvas2D,
    RenderItem,
    RenderItemDefaultHooks,
    Transform
} from '@motajs/render';
import { IMapRenderer, IMapRenderItem } from './types';
import { MapRenderer } from './renderer';

export class MapRenderItem extends RenderItem implements IMapRenderItem {
    /** 当前的委托 id */
    private delegation: number = -1;

    /** 当前使用的地图渲染器 */
    renderer: IMapRenderer | null = null;

    protected onConnected(root: IRenderTreeRoot): void {
        this.delegation = root.delegateExcitable(time => {
            if (!this.renderer) return;
            this.renderer.excited(time);
            if (this.renderer.needUpdate()) {
                this.update();
            }
        });
    }

    protected onDisconnected(prevRoot: IRenderTreeRoot): void {
        prevRoot.removeExcitable(this.delegation);
    }

    protected getDefaultCache(): boolean {
        return true;
    }

    protected getDefaultHook(): IRenderItemBaseHooks {
        return new RenderItemDefaultHooks(this.events);
    }

    /**
     * 重设 WebGL2 画布的宽高
     * @param width 宽度
     * @param height 高度
     */
    private sizeGL(width: number, height: number) {
        if (!this.renderer || width <= 0 || height <= 0) return;
        this.renderer.setRenderSize(width, height);
        // 画布尺寸已冻结（如辅助渲染器 expandMapRenderer）时不得修改画布大小，视口必须与实际画布一致避免异常放大
        if (this.renderer.canvasSizeFreezed) {
            this.renderer.setViewport(
                0,
                0,
                this.renderer.canvas.width,
                this.renderer.canvas.height
            );
            return;
        }
        const ratio = this.highResolution ? devicePixelRatio : 1;
        const scale = ratio * this.scale;
        const w = Math.max(1, Math.round(width * scale));
        const h = Math.max(1, Math.round(height * scale));
        this.renderer.setCanvasSize(w, h);
        this.renderer.setViewport(0, 0, w, h);
    }

    onResize(scale: number): void {
        super.onResize(scale);
        this.sizeGL(this.width, this.height);
    }

    size(width: number, height: number): void {
        super.size(width, height);
        this.sizeGL(width, height);
    }

    protected propagateEvent<T extends ActionType>(
        type: T,
        progress: EventProgress,
        event: ActionEventMap[T]
    ): void {
        //
        if (progress === EventProgress.Capture) {
            this.bubbleEvent(type, event);
        } else {
            this.parent?.bubbleEvent(type, event);
        }
    }

    protected render(canvas: MotaOffscreenCanvas2D): void {
        if (!this.renderer) return;
        this.renderer.clear(true, true);
        const map = this.renderer.render();
        const ctx = canvas.ctx;
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (canvas === this.cache) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.drawImage(
                map.canvas,
                0,
                0,
                canvas.canvas.width,
                canvas.canvas.height
            );
        } else {
            ctx.drawImage(map.canvas, 0, 0, this.width, this.height);
        }
        ctx.restore();

        // 将 WebGL2 NDC 下的地图视角矩阵换算为 Canvas2D 像素坐标系下的等价变换
        const { renderWidth, renderHeight } = this.renderer;
        const [a, b, , c, d, , e, f] = this.renderer.transform.mat;
        const ratioX = renderHeight > 0 ? renderWidth / renderHeight : 1;
        const ratioY = renderWidth > 0 ? renderHeight / renderWidth : 1;
        const tx = ((1 - a + c + e) * renderWidth) / 2;
        const ty = ((1 + b - d - f) * renderHeight) / 2;
        const vTransform = new Transform();
        vTransform.setTransform(a, -b * ratioY, -c * ratioX, d, tx, ty);

        const sorted = this.getSortedChildren() as RenderItem[];
        sorted.forEach(item => {
            if (item.hidden) return;
            // sortedChildren 内部存储 RenderItem，transform 可写，倒序相乘后直接写入，渲染完毕后回退，外部无感
            // 元素本身可以通过调整自己的 `selfTransform` 来调整渲染模式
            // TODO: 可能需要调整设计以避免使用 as RenderItem 这种 Hack 设计
            const before = item.transform;
            const targetTransform = item.transform.multiply(vTransform);
            item.transform = targetTransform;
            item.renderContent(canvas);
            item.transform = before;
        });
    }

    setRenderer(renderer: IMapRenderer | null): void {
        this.renderer = renderer;
        if (renderer) {
            this.sizeGL(this.width, this.height);
        }
        this.update();
    }

    handleProps(key: string, prevValue: any, nextValue: any): boolean {
        if (super.handleProps(key, prevValue, nextValue)) return true;
        switch (key) {
            case 'renderer': {
                if (!nextValue) {
                    this.setRenderer(null);
                    return true;
                }
                if (!this.assertType(nextValue, MapRenderer, key)) return false;
                this.setRenderer(nextValue);
                return true;
            }
        }
        return false;
    }
}
