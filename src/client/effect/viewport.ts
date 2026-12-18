import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import { IMapRenderer } from '@user/client-base';
import { clamp } from 'lodash-es';
import { IMapViewportEventController } from './types';

interface IViewportTask {
    /** 起始水平偏移（像素） */
    readonly startX: number;
    /** 起始竖直偏移（像素） */
    readonly startY: number;
    /** 目标水平偏移（像素） */
    readonly targetX: number;
    /** 目标竖直偏移（像素） */
    readonly targetY: number;
    /** 起始时间戳（毫秒） */
    startTime: number;
    /** 过渡时长（毫秒） */
    readonly duration: number;
    /** 结束回调 */
    readonly resolve: () => void;
}

export class MapViewportEventController
    implements IMapViewportEventController, IExcitable<number>
{
    offsetX: number = 0;
    offsetY: number = 0;
    locked: boolean = false;

    /** 激励源绑定控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 当前进行中的视口平滑移动任务 */
    private task: IViewportTask | null = null;

    constructor(
        private readonly renderer: IMapRenderer,
        excitation: IExcitation<number>
    ) {
        this.excitationController = excitation.add(this);
    }

    /**
     * 将像素视口偏移换算到 WebGL2 NDC 坐标系后写入地图渲染器变换矩阵
     */
    private applyOffset(px: number, py: number): void {
        this.offsetX = px;
        this.offsetY = py;
        const { renderWidth, renderHeight } = this.renderer;
        if (renderWidth <= 0 || renderHeight <= 0) return;
        const ndcX = (-2 * px) / renderWidth;
        const ndcY = (2 * py) / renderHeight;
        this.renderer.transform.setTranslate(ndcX, ndcY);
    }

    excited(payload: number): void {
        const task = this.task;
        if (!task) return;
        if (task.startTime < 0) {
            task.startTime = payload;
        }
        const elapsed = payload - task.startTime;
        const progress = clamp(elapsed / task.duration, 0, 1);
        const curX = task.startX + (task.targetX - task.startX) * progress;
        const curY = task.startY + (task.targetY - task.startY) * progress;
        this.applyOffset(curX, curY);
        if (progress >= 1) {
            this.task = null;
            task.resolve();
        }
    }

    setViewport(
        x: number,
        y: number,
        time: number = 0,
        relative: boolean = false,
        pixel: boolean = false
    ): Promise<void> {
        this.stopViewport();
        const unitX = pixel ? 1 : this.renderer.cellWidth;
        const unitY = pixel ? 1 : this.renderer.cellHeight;
        const rawX = x * unitX;
        const rawY = y * unitY;
        const targetX = relative ? this.offsetX + rawX : rawX;
        const targetY = relative ? this.offsetY + rawY : rawY;

        if (time <= 0) {
            this.applyOffset(targetX, targetY);
            return Promise.resolve();
        }

        const startX = this.offsetX;
        const startY = this.offsetY;
        return new Promise<void>(resolve => {
            this.task = {
                startX,
                startY,
                targetX,
                targetY,
                startTime: -1,
                duration: time,
                resolve
            };
        });
    }

    setLocked(locked: boolean): void {
        this.locked = locked;
    }

    stopViewport(): void {
        if (!this.task) return;
        const task = this.task;
        this.task = null;
        task.resolve();
    }

    reset(): void {
        this.stopViewport();
        this.locked = false;
        this.applyOffset(0, 0);
    }

    destroy(): void {
        this.reset();
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
    }
}
