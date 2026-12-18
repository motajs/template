import {
    ExcitationCurve,
    ExcitationCurve2D,
    IExcitation,
    linear
} from '@motajs/animate';
import { IOverlayBlock, IRenderBlockMover } from './types';

export class RenderBlockMover implements IRenderBlockMover {
    /** 绑定的覆盖层图块 */
    private block: IOverlayBlock | null = null;
    /** 当前动画开始的时刻 */
    private startTime: number = 0;
    /** 是否是直线动画 */
    private line: boolean = false;
    /** 是否是相对模式 */
    private relative: boolean = false;
    /** 目标横坐标 */
    private targetX: number = 0;
    /** 目标纵坐标 */
    private targetY: number = 0;
    /** 直线移动的横坐标增量 */
    private dx: number = 0;
    /** 直线移动的纵坐标增量 */
    private dy: number = 0;
    /** 动画时长 */
    private time: number = 0;
    /** 速率曲线 */
    private timing: ExcitationCurve = linear();
    /** 移动轨迹曲线 */
    private curve: ExcitationCurve2D = () => [0, 0];
    /** 动画开始时横坐标 */
    private startX: number = 0;
    /** 动画开始时纵坐标 */
    private startY: number = 0;
    /** 当前动画是否已经结束 */
    private end: boolean = true;
    /** 兑现函数 */
    private promiseFunc: () => void = () => {};

    constructor(private readonly excitation: IExcitation<number>) {}

    bind(block: IOverlayBlock): void {
        this.block = block;
    }

    lineTo(
        x: number,
        y: number,
        time: number,
        timing?: ExcitationCurve
    ): Promise<this> {
        if (!this.block || !this.end) return Promise.resolve(this);
        this.startX = this.block.x;
        this.startY = this.block.y;
        this.targetX = x;
        this.targetY = y;
        this.dx = x - this.startX;
        this.dy = y - this.startY;
        this.time = time;
        this.relative = false;
        this.startTime = this.excitation.payload();
        if (time <= 0) {
            this.block.setPos(x, y);
            this.end = true;
            return Promise.resolve(this);
        }
        this.end = false;
        this.timing = timing ?? linear();
        this.line = true;
        const { promise, resolve } = Promise.withResolvers<this>();
        this.promiseFunc = () => resolve(this);
        return promise;
    }

    moveAs(
        curve: ExcitationCurve2D,
        time: number,
        timing?: ExcitationCurve
    ): Promise<this> {
        if (!this.block || !this.end) return Promise.resolve(this);
        this.time = time;
        this.line = false;
        this.relative = false;
        this.startX = this.block.x;
        this.startY = this.block.y;
        this.startTime = this.excitation.payload();
        if (time <= 0) {
            const [tx, ty] = curve(1);
            this.block.setPos(tx, ty);
            this.end = true;
            return Promise.resolve(this);
        }
        this.end = false;
        this.timing = timing ?? linear();
        this.curve = curve;
        const { promise, resolve } = Promise.withResolvers<this>();
        this.promiseFunc = () => resolve(this);
        return promise;
    }

    moveRelative(
        curve: ExcitationCurve2D,
        time: number,
        timing?: ExcitationCurve
    ): Promise<this> {
        if (!this.block || !this.end) return Promise.resolve(this);
        this.time = time;
        this.line = false;
        this.relative = true;
        this.startX = this.block.x;
        this.startY = this.block.y;
        this.startTime = this.excitation.payload();
        if (time <= 0) {
            const [tx, ty] = curve(1);
            this.block.setPos(tx + this.startX, ty + this.startY);
            this.end = true;
            return Promise.resolve(this);
        }
        this.end = false;
        this.timing = timing ?? linear();
        this.curve = curve;
        const { promise, resolve } = Promise.withResolvers<this>();
        this.promiseFunc = () => resolve(this);
        return promise;
    }

    excited(timestamp: number): void {
        if (!this.block || this.end) return;
        const dt = timestamp - this.startTime;
        if (this.line) {
            if (dt >= this.time) {
                this.block.setPos(this.targetX, this.targetY);
                this.end = true;
                this.promiseFunc();
            } else {
                const progress = this.timing(dt / this.time);
                this.block.setPos(
                    this.startX + progress * this.dx,
                    this.startY + progress * this.dy
                );
            }
            return;
        }
        if (dt >= this.time) {
            const [tx, ty] = this.curve(1);
            if (this.relative) {
                this.block.setPos(tx + this.startX, ty + this.startY);
            } else {
                this.block.setPos(tx, ty);
            }
            this.end = true;
            this.promiseFunc();
        } else {
            const progress = this.timing(dt / this.time);
            const [tx, ty] = this.curve(progress);
            if (this.relative) {
                this.block.setPos(tx + this.startX, ty + this.startY);
            } else {
                this.block.setPos(tx, ty);
            }
        }
    }

    endMoving(keep: boolean = false): void {
        if (!this.block || this.end) return;
        this.end = true;
        if (!keep) {
            if (this.line) {
                this.block.setPos(this.targetX, this.targetY);
            } else {
                const [tx, ty] = this.curve(1);
                if (this.relative) {
                    this.block.setPos(tx + this.startX, ty + this.startY);
                } else {
                    this.block.setPos(tx, ty);
                }
            }
        }
        this.promiseFunc();
    }
}
