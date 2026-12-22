import {
    ExcitationCurve,
    IExcitable,
    IExcitableController,
    IExcitation
} from '@motajs/animate';
import { IMapRenderer } from '@user/client-base';
import { clamp } from 'lodash-es';
import { CurveInput, resolveCurve } from './easing';
import {
    ICameraFollowTarget,
    IMapViewportEventController,
    IViewportSave
} from './types';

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
    /** 速率曲线函数 */
    readonly curve: ExcitationCurve;
    /** 结束回调 */
    readonly resolve: () => void;
}

export class MapViewportEventController
    implements IMapViewportEventController, IExcitable<number>
{
    offsetX: number = 0;
    offsetY: number = 0;
    following: boolean = true;

    /** 激励源绑定控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 当前进行中的视口平滑移动任务 */
    private task: IViewportTask | null = null;
    /** 自动跟随目标读取函数 */
    private followGetter: (() => ICameraFollowTarget | null) | null = null;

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

    bindFollowTarget(getter: (() => ICameraFollowTarget | null) | null): void {
        this.followGetter = getter;
        if (this.following) {
            this.syncFollow();
        }
    }

    pauseFollow(): void {
        this.following = false;
    }

    resumeFollow(): void {
        this.stopViewport();
        this.following = true;
        this.syncFollow();
    }

    syncFollow(): void {
        if (!this.following || !this.followGetter) return;
        const target = this.followGetter();
        if (!target) return;

        const cellW = this.renderer.cellWidth;
        const cellH = this.renderer.cellHeight;
        const viewW = this.renderer.renderWidth;
        const viewH = this.renderer.renderHeight;
        if (cellW <= 0 || cellH <= 0 || viewW <= 0 || viewH <= 0) return;

        const mapPixelW = target.mapWidth * cellW;
        const mapPixelH = target.mapHeight * cellH;
        const maxX = Math.max(0, mapPixelW - viewW);
        const maxY = Math.max(0, mapPixelH - viewH);
        const targetX = clamp((target.x + 0.5) * cellW - viewW / 2, 0, maxX);
        const targetY = clamp((target.y + 0.5) * cellH - viewH / 2, 0, maxY);

        if (
            Math.abs(targetX - this.offsetX) > 0.01 ||
            Math.abs(targetY - this.offsetY) > 0.01
        ) {
            this.applyOffset(targetX, targetY);
        }
    }

    excited(payload: number): void {
        const task = this.task;
        if (task) {
            if (task.startTime < 0) {
                task.startTime = payload;
            }
            const elapsed = payload - task.startTime;
            const rawProgress = clamp(elapsed / task.duration, 0, 1);
            const progress = task.curve(rawProgress);
            const curX = task.startX + (task.targetX - task.startX) * progress;
            const curY = task.startY + (task.targetY - task.startY) * progress;
            this.applyOffset(curX, curY);
            if (rawProgress >= 1) {
                this.task = null;
                task.resolve();
            }
            return;
        }
        if (this.following) {
            this.syncFollow();
        }
    }

    setViewport(
        x: number,
        y: number,
        time: number = 0,
        relative: boolean = false,
        pixel: boolean = false,
        curve?: CurveInput
    ): Promise<void> {
        this.following = false;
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
        const curveFn = resolveCurve(curve);
        return new Promise<void>(resolve => {
            this.task = {
                startX,
                startY,
                targetX,
                targetY,
                startTime: -1,
                duration: time,
                curve: curveFn,
                resolve
            };
        });
    }

    stopViewport(): void {
        if (!this.task) return;
        const task = this.task;
        this.task = null;
        task.resolve();
    }

    reset(): void {
        this.stopViewport();
        this.following = true;
        if (this.followGetter && this.followGetter()) {
            this.syncFollow();
        } else {
            this.applyOffset(0, 0);
        }
    }

    saveState(): IViewportSave {
        return {
            offsetX: this.offsetX,
            offsetY: this.offsetY,
            following: this.following
        };
    }

    loadState(save: IViewportSave): void {
        this.stopViewport();
        if (!save || save.following !== false) {
            this.following = true;
            if (this.followGetter && this.followGetter()) {
                this.syncFollow();
            } else {
                this.applyOffset(0, 0);
            }
            return;
        }
        this.following = false;
        this.applyOffset(save.offsetX ?? 0, save.offsetY ?? 0);
    }

    destroy(): void {
        this.followGetter = null;
        this.stopViewport();
        this.applyOffset(0, 0);
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
    }
}
