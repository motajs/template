import { IExcitable, IExcitation } from '@motajs/animate';
import { ITileLocator } from '@motajs/common';
import { ElementLocator, MotaOffscreenCanvas2D } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { SetupComponentOptions } from '@motajs/system';
import { IPathfindingStep } from '@user/data-system';
import { defineComponent, onUnmounted, ref } from 'vue';
import { CELL_HEIGHT, CELL_WIDTH } from '../uiConstant';

/** 点击波纹反馈的类型 */
export const enum MapClickRippleKind {
    /** 寻路成功 */
    Valid,
    /** 目标不可达 */
    Blocked
}

interface IClickRipple {
    /** 目标格子横坐标 */
    readonly x: number;
    /** 目标格子纵坐标 */
    readonly y: number;
    /** 波纹类型 */
    readonly kind: MapClickRippleKind;
    /** 起始时间戳（毫秒） */
    startTime: number;
    /** 持续时长（毫秒） */
    readonly duration: number;
}

interface ITeleportTrail {
    /** 路径格子顶点序列（含起点与终点） */
    readonly points: readonly ITileLocator[];
    /** 起始时间戳（毫秒） */
    startTime: number;
    /** 保持清晰展示的时长（毫秒） */
    readonly holdDuration: number;
    /** 淡出时长（毫秒） */
    readonly fadeDuration: number;
}

interface IWalkGuide {
    /** 当前逐步寻路的格子顶点序列 */
    readonly points: readonly ITileLocator[];
    /** 当前已走到第几个顶点索引 */
    progress: number;
}

/** 可达点击波纹时长（毫秒） */
const VALID_RIPPLE_DURATION = 380;
/** 不可达点击波纹时长（毫秒） */
const BLOCKED_RIPPLE_DURATION = 260;
/** 瞬移轨迹保持时长（毫秒） */
const TELEPORT_HOLD_DURATION = 120;
/** 瞬移轨迹淡出时长（毫秒） */
const TELEPORT_FADE_DURATION = 360;

/**
 * 将寻路步骤数组提取为连续的格子顶点序列（含起点与所有落点）
 */
function buildPathPoints(steps: readonly IPathfindingStep[]): ITileLocator[] {
    if (steps.length === 0) return [];
    const points: ITileLocator[] = [{ x: steps[0].from.x, y: steps[0].from.y }];
    for (const step of steps) {
        points.push({ x: step.to.x, y: step.to.y });
    }
    return points;
}

/**
 * 计算三次缓出曲线值
 */
function easeOutCubic(t: number): number {
    const inv = 1 - t;
    return 1 - inv * inv * inv;
}

/**
 * 地图点击与自动寻路视觉反馈控制器：
 * 管理点击圆圈波纹、瞬移短时虚线轨迹与逐步寻路引导虚线，仅在存在活跃动画时驱动刷新。
 */
export class MapPathFeedbackController implements IExcitable<number> {
    /** 当前点击波纹 */
    private ripple: IClickRipple | null = null;
    /** 当前瞬移后短时保留的虚线路径 */
    private teleportTrail: ITeleportTrail | null = null;
    /** 当前逐步寻路中的引导路径 */
    private walkGuide: IWalkGuide | null = null;
    /** 当前正在拖拽绘制的寻路预览顶点序列 */
    private dragPreview: readonly ITileLocator[] | null = null;
    /** 最新动画帧时间戳（毫秒） */
    private nowTime: number = 0;
    /** 是否已注册到激励源 */
    private animating: boolean = false;
    /** 重绘触发回调 */
    private onUpdate: (() => void) | null = null;

    constructor(private readonly excitation: IExcitation<number>) {}

    /**
     * 绑定视图重绘通知回调
     */
    bindUpdate(callback: (() => void) | null): void {
        this.onUpdate = callback;
    }

    /**
     * 触发目标格点击圆圈反馈
     */
    triggerRipple(x: number, y: number, kind: MapClickRippleKind): void {
        const duration =
            kind === MapClickRippleKind.Valid
                ? VALID_RIPPLE_DURATION
                : BLOCKED_RIPPLE_DURATION;
        this.ripple = {
            x,
            y,
            kind,
            startTime: -1,
            duration
        };
        this.ensureAnimating();
        this.onUpdate?.();
    }

    /**
     * 展示瞬移找到的细虚线路径（短暂停留后平滑淡出）
     */
    showTeleportTrail(steps: readonly IPathfindingStep[]): void {
        const points = buildPathPoints(steps);
        if (points.length < 2) return;
        this.walkGuide = null;
        this.teleportTrail = {
            points,
            startTime: -1,
            holdDuration: TELEPORT_HOLD_DURATION,
            fadeDuration: TELEPORT_FADE_DURATION
        };
        this.ensureAnimating();
        this.onUpdate?.();
    }

    /**
     * 设置逐步寻路期间的引导虚线
     */
    setWalkGuide(steps: readonly IPathfindingStep[]): void {
        const points = buildPathPoints(steps);
        if (points.length < 2) {
            this.walkGuide = null;
        } else {
            this.walkGuide = { points, progress: 0 };
        }
        this.onUpdate?.();
    }

    /**
     * 逐步寻路推进至指定格时裁剪已走过的前段虚线
     */
    advanceWalkGuide(x: number, y: number): void {
        const guide = this.walkGuide;
        if (!guide) return;
        for (let i = guide.progress; i < guide.points.length; i++) {
            const p = guide.points[i];
            if (p.x === x && p.y === y) {
                guide.progress = i;
                if (guide.progress >= guide.points.length - 1) {
                    this.walkGuide = null;
                }
                this.onUpdate?.();
                return;
            }
        }
    }

    /**
     * 清除逐步寻路引导虚线
     */
    clearWalkGuide(): void {
        if (!this.walkGuide) return;
        this.walkGuide = null;
        this.onUpdate?.();
    }

    /**
     * 设置拖拽寻路期间的实时路径预览
     */
    setDragPreview(points: readonly ITileLocator[]): void {
        if (points.length === 0) {
            this.clearDragPreview();
            return;
        }
        this.dragPreview = points.map(p => ({ x: p.x, y: p.y }));
        this.onUpdate?.();
    }

    /**
     * 清除拖拽寻路实时路径预览
     */
    clearDragPreview(): void {
        if (!this.dragPreview) return;
        this.dragPreview = null;
        this.onUpdate?.();
    }

    /**
     * 清空全部点击反馈与路径轨迹（用于切层或场景销毁）
     */
    clearAll(): void {
        const hadAny =
            this.ripple !== null ||
            this.teleportTrail !== null ||
            this.walkGuide !== null ||
            this.dragPreview !== null;
        this.ripple = null;
        this.teleportTrail = null;
        this.walkGuide = null;
        this.dragPreview = null;
        this.stopAnimating();
        if (hadAny) {
            this.onUpdate?.();
        }
    }

    /**
     * 释放激励监听与状态
     */
    destroy(): void {
        this.clearAll();
        this.onUpdate = null;
    }

    private ensureAnimating(): void {
        if (this.animating) return;
        this.animating = true;
        this.excitation.add(this);
    }

    private stopAnimating(): void {
        if (!this.animating) return;
        this.animating = false;
        this.excitation.remove(this);
    }

    excited(payload: number): void {
        this.nowTime = payload;
        let active = false;

        if (this.ripple) {
            if (this.ripple.startTime < 0) {
                this.ripple.startTime = payload;
            }
            const elapsed = payload - this.ripple.startTime;
            if (elapsed >= this.ripple.duration) {
                this.ripple = null;
            } else {
                active = true;
            }
        }

        if (this.teleportTrail) {
            if (this.teleportTrail.startTime < 0) {
                this.teleportTrail.startTime = payload;
            }
            const total =
                this.teleportTrail.holdDuration +
                this.teleportTrail.fadeDuration;
            const elapsed = payload - this.teleportTrail.startTime;
            if (elapsed >= total) {
                this.teleportTrail = null;
            } else {
                active = true;
            }
        }

        if (!active) {
            this.stopAnimating();
        }
        this.onUpdate?.();
    }

    /**
     * 在地图像素坐标系内绘制点击圆圈波纹与寻路细虚线
     */
    render(canvas: MotaOffscreenCanvas2D): void {
        const ctx = canvas.ctx;
        if (
            !this.ripple &&
            !this.teleportTrail &&
            !this.walkGuide &&
            !this.dragPreview
        ) {
            return;
        }

        ctx.save();
        if (this.walkGuide) {
            this.drawDashedPath(
                ctx,
                this.walkGuide.points,
                this.walkGuide.progress,
                0.45
            );
        }
        if (this.dragPreview) {
            this.drawDragPreview(ctx, this.dragPreview);
        }
        if (this.teleportTrail) {
            const trail = this.teleportTrail;
            const elapsed =
                trail.startTime < 0
                    ? 0
                    : Math.max(0, this.nowTime - trail.startTime);
            const alpha =
                elapsed <= trail.holdDuration
                    ? 1
                    : Math.max(
                          0,
                          1 -
                              (elapsed - trail.holdDuration) /
                                  trail.fadeDuration
                      );
            if (alpha > 0) {
                this.drawDashedPath(ctx, trail.points, 0, alpha * 0.9);
            }
        }
        if (this.ripple) {
            this.drawRipple(ctx, this.ripple);
        }
        ctx.restore();
    }

    private drawDashedPath(
        ctx: CanvasRenderingContext2D,
        points: readonly ITileLocator[],
        startIndex: number,
        alpha: number
    ): void {
        if (points.length - startIndex < 2) return;
        const first = points[startIndex];
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        ctx.beginPath();
        ctx.moveTo((first.x + 0.5) * CELL_WIDTH, (first.y + 0.5) * CELL_HEIGHT);
        for (let i = startIndex + 1; i < points.length; i++) {
            const p = points[i];
            ctx.lineTo((p.x + 0.5) * CELL_WIDTH, (p.y + 0.5) * CELL_HEIGHT);
        }

        // 外层柔和暗底描边，保证浅色草地/冰面和深色地板上都有清晰对比度
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(20, 20, 20, ${(alpha * 0.45).toFixed(3)})`;
        ctx.stroke();

        // 主细虚线
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = `rgba(255, 230, 138, ${alpha.toFixed(3)})`;
        ctx.stroke();
        ctx.setLineDash([]);

        // 在起点与拐角处绘制细小圆点增强路径辨识度
        ctx.fillStyle = `rgba(255, 236, 168, ${alpha.toFixed(3)})`;
        for (let i = startIndex; i < points.length - 1; i++) {
            const isStart = i === startIndex;
            const isCorner =
                i > startIndex &&
                i < points.length - 1 &&
                (points[i].x - points[i - 1].x !==
                    points[i + 1].x - points[i].x ||
                    points[i].y - points[i - 1].y !==
                        points[i + 1].y - points[i].y);
            if (!isStart && !isCorner) continue;
            const cx = (points[i].x + 0.5) * CELL_WIDTH;
            const cy = (points[i].y + 0.5) * CELL_HEIGHT;
            ctx.beginPath();
            ctx.arc(cx, cy, isStart ? 2.5 : 2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    private drawDragPreview(
        ctx: CanvasRenderingContext2D,
        points: readonly ITileLocator[]
    ): void {
        if (points.length === 0) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (points.length >= 2) {
            const first = points[0];
            ctx.beginPath();
            ctx.moveTo(
                (first.x + 0.5) * CELL_WIDTH,
                (first.y + 0.5) * CELL_HEIGHT
            );
            for (let i = 1; i < points.length; i++) {
                const p = points[i];
                ctx.lineTo((p.x + 0.5) * CELL_WIDTH, (p.y + 0.5) * CELL_HEIGHT);
            }
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(20, 20, 20, 0.45)';
            ctx.stroke();

            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(138, 224, 255, 0.88)';
            ctx.stroke();
        }

        for (let i = 0; i < points.length; i++) {
            const p = points[i];
            const cx = (p.x + 0.5) * CELL_WIDTH;
            const cy = (p.y + 0.5) * CELL_HEIGHT;
            const isEnd = i === points.length - 1;
            const isStart = i === 0;
            const radius = isEnd ? 3.5 : isStart ? 3 : 2;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.fillStyle = isEnd
                ? 'rgba(255, 236, 168, 0.95)'
                : 'rgba(168, 234, 255, 0.9)';
            ctx.fill();
        }
        ctx.restore();
    }

    private drawRipple(
        ctx: CanvasRenderingContext2D,
        ripple: IClickRipple
    ): void {
        const elapsed =
            ripple.startTime < 0
                ? 0
                : Math.max(0, this.nowTime - ripple.startTime);
        const progress = Math.min(1, elapsed / ripple.duration);
        const eased = easeOutCubic(progress);
        const fade = 1 - progress;
        const cx = (ripple.x + 0.5) * CELL_WIDTH;
        const cy = (ripple.y + 0.5) * CELL_HEIGHT;

        const isValid = ripple.kind === MapClickRippleKind.Valid;
        const rgb = isValid ? '255, 228, 132' : '255, 112, 112';
        const maxRadius = isValid ? 14 : 11;
        const ringRadius = 4 + (maxRadius - 4) * eased;

        ctx.save();
        // 外圈扩散细环
        ctx.beginPath();
        ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = `rgba(${rgb}, ${(fade * 0.9).toFixed(3)})`;
        ctx.stroke();

        // 中心圆点
        const dotRadius = Math.max(0.8, 3.2 * (1 - eased * 0.55));
        ctx.beginPath();
        ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${(fade * 0.95).toFixed(3)})`;
        ctx.fill();
        ctx.restore();
    }
}

export interface IPathFeedbackLayerProps extends DefaultProps {
    /** 地图寻路反馈控制器 */
    controller: MapPathFeedbackController;
    /** 覆盖区域定位 */
    loc: ElementLocator;
    /** 图层层级 */
    zIndex?: number;
}

const pathFeedbackLayerProps = {
    props: ['controller', 'loc', 'zIndex']
} satisfies SetupComponentOptions<IPathFeedbackLayerProps>;

/**
 * 挂载在 `<map-render>` 内的寻路点击与虚线轨迹反馈层（随地图摄像机矩阵自动变换）
 */
export const PathFeedbackLayer = defineComponent<IPathFeedbackLayerProps>(
    props => {
        const tick = ref(0);
        props.controller.bindUpdate(() => {
            tick.value++;
        });
        onUnmounted(() => {
            props.controller.bindUpdate(null);
        });

        const render = (canvas: MotaOffscreenCanvas2D) => {
            props.controller.render(canvas);
        };

        return () => (
            <custom
                loc={props.loc}
                zIndex={props.zIndex}
                nocache
                noevent
                render={render}
                bindings={[tick.value]}
            />
        );
    },
    pathFeedbackLayerProps
);
