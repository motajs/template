import {
    Hookable,
    HookController,
    IHookable,
    IHookBase,
    IHookController,
    ITileLocator,
    IFaceHandler
} from '@motajs/common';
import { FaceDirection } from './types';
import { shouldReplay } from '../replay/func';

//#region 对象移动

export const enum ObjectMoveType {
    /** 绝对方向步，同步更新移动方向与朝向 */
    Dir,
    /** 绝对方向步，显式指定朝向 */
    DirFace,
    /** 速度步 */
    Speed,
    /** 纯转向步 */
    Face,
    /** 特殊步，如前进或后退 */
    Special,
    /** 动画方向步 */
    AnimDir,
    /** 传送步 */
    Teleport,
    /** 跳跃步 */
    Jump
}

export const enum ObjectSpecialStep {
    /** 前进 */
    Forward,
    /** 后退 */
    Backward
}

export const enum ObjectAnimDirection {
    /** 正向播放动画 */
    Forward,
    /** 反向播放动画 */
    Backward
}

export interface IObjectMovable {
    /** 当前横坐标 */
    readonly x: number;
    /** 当前纵坐标 */
    readonly y: number;

    /**
     * 设置对象位置
     * @param x 横坐标
     * @param y 纵坐标
     */
    setPos(x: number, y: number): void;

    /**
     * 获取当前朝向
     */
    getCurrentFaceDirection(): FaceDirection;
}

export interface IObjectMoveStepDir {
    /** 步骤类型 */
    type: ObjectMoveType.Dir;
    /** 本步移动方向 */
    move: FaceDirection;
    /** 是否跳过录像记录（如冰面滑行等由地形自动派生的内部步） */
    skipReplay?: boolean;
}

export interface IObjectMoveStepDirFace {
    /** 步骤类型 */
    type: ObjectMoveType.DirFace;
    /** 本步移动方向 */
    move: FaceDirection;
    /** 本步显式朝向 */
    face: FaceDirection;
    /** 是否跳过录像记录（如事件脚本驱动的移动） */
    skipReplay?: boolean;
}

export interface IObjectMoveStepSpeed {
    /** 步骤类型 */
    type: ObjectMoveType.Speed;
    /** 后续移动的每格耗时，单位为 ms */
    value: number;
}

export interface IObjectMoveStepFace {
    /** 步骤类型 */
    type: ObjectMoveType.Face;
    /** 要设置的朝向 */
    value: FaceDirection;
}

export interface IObjectMoveStepSpecial {
    /** 步骤类型 */
    type: ObjectMoveType.Special;
    /** 特殊步方向 */
    direction: ObjectSpecialStep;
    /** 是否跳过录像记录（如事件脚本驱动的移动） */
    skipReplay?: boolean;
}

export interface IObjectMoveAnimDir {
    /** 步骤类型 */
    type: ObjectMoveType.AnimDir;
    /** 动画播放方向 */
    dir: ObjectAnimDirection;
}

export interface IObjectMoveTP {
    /** 步骤类型 */
    type: ObjectMoveType.Teleport;
    /** 目标横坐标 */
    x: number;
    /** 目标纵坐标 */
    y: number;
    /** 是否相对模式 */
    rel: boolean;
    /** 是否跳过录像记录（如事件脚本驱动的瞬移） */
    skipReplay?: boolean;
}

export interface IObjectMoveJump {
    /** 步骤类型 */
    type: ObjectMoveType.Jump;
    /** 目标横坐标 */
    x: number;
    /** 目标纵坐标 */
    y: number;
    /** 是否相对模式 */
    rel: boolean;
}

export type ObjectMoveStep =
    | IObjectMoveStepDir
    | IObjectMoveStepDirFace
    | IObjectMoveStepSpeed
    | IObjectMoveStepFace
    | IObjectMoveStepSpecial
    | IObjectMoveAnimDir
    | IObjectMoveTP
    | IObjectMoveJump;

export interface IMoverController {
    /** 本次移动是否已经全部完成 */
    done: boolean;
    /** 当本次移动结束时兑现 */
    onEnd: Promise<void>;

    /**
     * 向当前移动队列末尾追加步骤
     * @param steps 要追加的步骤列表
     */
    push(...steps: Readonly<ObjectMoveStep>[]): void;

    /**
     * 在当前步移动之后立刻插入指定步，顺序为参数传入的顺序
     * @param steps 要插入的步骤列表
     */
    insert(...steps: Readonly<ObjectMoveStep>[]): void;

    /**
     * 清空当前移动队列中尚未执行的剩余步骤
     */
    clear(): void;

    /**
     * 停止当前移动，在当前步骤完成后兑现
     */
    stop(): Promise<void>;
}

export interface IObjectMoverHooks<T extends IObjectMovable> extends IHookBase {
    /**
     * 当移动开始时触发
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     */
    onMoveStart?(tile: T, mover: IObjectMover<T>): Promise<void>;

    /**
     * 当移动结束时触发
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     */
    onMoveEnd?(tile: T, mover: IObjectMover<T>): Promise<void>;

    /**
     * 当最后一步执行完毕且移动队列已清空、即将进入移动结束结算前触发。
     * 可在此钩子中通过 `controller.push` 追加后续步骤，从而延续当前移动而不触发 `onMoveEnd`
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     * @param controller 当前移动控制器
     */
    onBeforeMoveEnd?(
        tile: T,
        mover: IObjectMover<T>,
        controller: Readonly<IMoverController>
    ): Promise<void>;

    /**
     * 当单步移动开始前触发，此时对象坐标仍为移动前坐标
     * @param code 当前步移动代码
     * @param step 当前步骤
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     */
    onStepStart?(
        code: number,
        step: Readonly<ObjectMoveStep>,
        tile: T,
        mover: IObjectMover<T>
    ): Promise<void>;

    /**
     * 当单步移动结束后触发，此时对象坐标已更新为移动后坐标
     * @param code 当前步移动代码
     * @param step 当前步骤
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     */
    onStepEnd?(
        code: number,
        step: Readonly<ObjectMoveStep>,
        tile: T,
        mover: IObjectMover<T>,
        controller?: Readonly<IMoverController>
    ): Promise<void>;

    /**
     * 当设置移动对象的位置时触发，仅 `setPos` 可以触发
     * @param x 横坐标
     * @param y 纵坐标
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     */
    onSetPos?(x: number, y: number, tile: T, mover: IObjectMover<T>): void;

    /**
     * 当设置移动对象的朝向方向时触发，仅 `setFaceDir` 可以触发
     * @param dir 面朝朝向
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     */
    onSetFaceDir?(dir: FaceDirection, tile: T, mover: IObjectMover<T>): void;

    /**
     * 当设置移动对象的移动方向时触发，仅 `setMoveDir` 可以触发
     * @param dir 移动朝向
     * @param tile 移动器绑定的图块
     * @param mover 当前移动器
     */
    onSetMoveDir?(dir: FaceDirection, tile: T, mover: IObjectMover<T>): void;
}

export interface IObjectMover<T extends IObjectMovable> extends IHookable<
    IObjectMoverHooks<T>
> {
    /** 当前是否正在移动 */
    readonly moving: boolean;
    /** 当前是否正由移动器内部写回单步落点坐标（用于区分步骤动画落点与外部显式 setPos） */
    readonly applyingStepPos: boolean;
    /** 当前绑定的对象 */
    readonly tile: T;
    /** 当前朝向 */
    readonly faceDirection: FaceDirection;
    /** 当前移动方向 */
    readonly moveDirection: FaceDirection;
    /** 当前动画播放方向 */
    readonly currAnimDir: ObjectAnimDirection;
    /** 当前移动速度，单位毫秒 */
    readonly currentSpeed: number;
    /** 朝向信息对象 */
    readonly faceHandler: IFaceHandler<FaceDirection>;

    /**
     * 立刻设置移动对象的位置
     * @param x 横坐标
     * @param y 纵坐标
     */
    setPos(x: number, y: number): void;

    /**
     * 立刻设置移动对象的朝向
     * @param dir 朝向
     */
    setFaceDir(dir: FaceDirection): void;

    /**
     * 立刻设置移动对象的移动方向
     * @param dir 朝向
     */
    setMoveDir(dir: FaceDirection): void;

    /**
     * 添加一个瞬移步，到这一步时目标将会瞬移至指定位置
     * @param x 瞬移目标横坐标
     * @param y 瞬移目标纵坐标
     * @param rel 是否使用相对模式，相对模式下目标位置为当前位置加上前两个参数
     */
    tp(x: number, y: number, rel?: boolean): this;

    /**
     * 添加一个跳跃步，目标将会跳跃至指定位置
     * @param x 跳跃目标横坐标
     * @param y 跳跃目标纵坐标
     * @param rel 是否使用相对模式，相对模式下目标位置为当前位置加上前两个参数
     */
    jump(x: number, y: number, rel?: boolean): this;

    /**
     * 追加若干个绝对方向步，并同步更新移动方向与朝向
     * @param dir 移动方向
     * @param count 追加次数，默认 1
     */
    step(dir: FaceDirection, count?: number): this;

    /**
     * 追加若干个绝对方向步，移动方向与朝向分别指定
     * @param move 移动方向
     * @param face 朝向方向
     * @param count 追加次数，默认 1
     */
    stepFace(move: FaceDirection, face: FaceDirection, count?: number): this;

    /**
     * 追加若干个前进步，沿当前朝向方向移动
     * @param count 追加次数，默认 1
     */
    forward(count?: number): this;

    /**
     * 追加若干个后退步，沿当前朝向的反方向后退
     *
     * 每一步都以当前朝向为基准，因此连续后退保持在同一轴线上，朝向不变
     * @param count 追加次数，默认 1
     */
    backward(count?: number): this;

    /**
     * 设置后续移动速度
     * @param value 每格耗时，单位为 ms
     */
    speed(value: number): this;

    /**
     * 追加一个纯转向步骤
     * @param dir 目标朝向
     */
    face(dir: FaceDirection): this;

    /**
     * 设置后续步骤的动画播放方向
     * @param dir 动画播放方向
     */
    animDir(dir: ObjectAnimDirection): this;

    /**
     * 直接在当前的移动规划后追加新的移动步
     * @param steps 要追加的移动步
     */
    push(steps: readonly ObjectMoveStep[]): this;

    /**
     * 清空尚未执行的步骤队列
     */
    clear(): this;

    /**
     * 清空待执行队列并停止所有正在执行的活跃移动批次，防止外层残余寻路步骤继续执行
     */
    stopActiveMove(): void;

    /**
     * 开始执行当前计划队列
     * @param nested 是否允许在已有外层移动流程挂起时启动嵌套子移动（供事件指令调用），默认 false
     * @returns 若当前已在移动且未启用 `nested`，则返回 `null`
     */
    start(nested?: boolean): Readonly<IMoverController> | null;
}

//#endregion

//#region 移动基类

export abstract class ObjectMover<T extends IObjectMovable>
    extends Hookable<IObjectMoverHooks<T>>
    implements IObjectMover<T>
{
    abstract readonly tile: T;

    /** 尚未开始执行的移动步骤队列 */
    protected readonly moveQueue: Readonly<ObjectMoveStep>[] = [];

    /** 当前是否正在移动 */
    moving: boolean = false;
    /** 当前是否正由移动器内部写回单步落点坐标 */
    applyingStepPos: boolean = false;
    /** 当前朝向 */
    faceDirection: FaceDirection = FaceDirection.Unknown;
    /** 当前移动方向 */
    moveDirection: FaceDirection = FaceDirection.Unknown;
    /** 当前动画播放方向 */
    currAnimDir: ObjectAnimDirection = ObjectAnimDirection.Forward;
    /** 当前移动速度，单位毫秒 */
    currentSpeed: number = 100;

    /** 当前活跃的移动流程嵌套层数（支持事件中嵌套触发子移动） */
    private activeMoveCount: number = 0;

    readonly faceHandler: IFaceHandler<FaceDirection>;

    constructor(
        faceHandler: IFaceHandler<FaceDirection>,
        direction: FaceDirection
    ) {
        super();
        this.faceHandler = faceHandler;
        this.faceDirection = direction;
    }

    protected createController(
        hook: Partial<IObjectMoverHooks<T>>
    ): IHookController<IObjectMoverHooks<T>> {
        return new HookController(this, hook);
    }

    /**
     * 当移动开始时执行
     * @param tile 移动图块
     * @param controller 移动控制器
     */
    protected abstract onMoveStart(
        tile: T,
        controller: Readonly<IMoverController>
    ): Promise<void>;

    /**
     * 当移动结束时触发
     * @param tile 移动图块
     * @param controller 移动控制器
     */
    protected abstract onMoveEnd(
        tile: T,
        controller: Readonly<IMoverController>
    ): Promise<void>;

    /**
     * 当单步移动开始时触发，返回移动代码，此移动代码将会传递至 {@link onStepEnd}
     * @param step 当前移动步对象
     * @param tile 移动图块
     * @param controller 移动控制器
     */
    protected abstract onStepStart(
        step: Readonly<ObjectMoveStep>,
        tile: T,
        controller: Readonly<IMoverController>
    ): Promise<number>;

    /**
     * 当单步移动结束时触发，返回坐标对象代表这一步移动结果
     * @param code 移动代码，由 {@link onStepStart} 返回值传递而来
     * @param step 当前移动步对象
     * @param tile 移动图块
     * @param controller 移动控制器
     */
    protected abstract onStepEnd(
        code: number,
        step: Readonly<ObjectMoveStep>,
        tile: T,
        controller: Readonly<IMoverController>
    ): Promise<ITileLocator>;

    /**
     * 当单步移动结束后触发，此时对象坐标已经被设置
     * @param code 移动代码，由 {@link onStepStart} 返回值传递而来
     * @param step 当前移动步对象
     * @param tile 移动图块
     * @param controller 移动控制器
     */
    protected abstract onStepSettled(
        before: ITileLocator,
        curr: ITileLocator,
        tile: T,
        step: Readonly<ObjectMoveStep>,
        controller: Readonly<IMoverController>
    ): Promise<void>;

    /**
     * 向计划队列末尾追加一个步骤
     * @param step 要追加的步骤
     */
    protected pushStep(step: Readonly<ObjectMoveStep>): void {
        this.moveQueue.push(step);
    }

    /**
     * 根据步骤内容预先同步移动器内部状态
     *
     * 前进以已确定的移动方向为基准；后退固定以当前朝向为基准，
     * 从而不会因本步写入的反方向而让基准在多步之间摆动
     * @param step 当前步骤
     */
    private prepareStep(step: Readonly<ObjectMoveStep>): void {
        switch (step.type) {
            case ObjectMoveType.Dir:
                this.moveDirection = step.move;
                this.faceDirection = step.move;
                break;
            case ObjectMoveType.DirFace:
                this.moveDirection = step.move;
                this.faceDirection = step.face;
                break;
            case ObjectMoveType.Face:
                this.faceDirection = step.value;
                break;
            case ObjectMoveType.Special: {
                const dir = this.faceDirection;
                if (step.direction === ObjectSpecialStep.Backward) {
                    this.moveDirection = this.faceHandler.opposite(dir);
                    this.faceDirection = dir;
                } else {
                    this.moveDirection = dir;
                    this.faceDirection = dir;
                }
                break;
            }
            case ObjectMoveType.AnimDir:
                this.currAnimDir = step.dir;
                break;
            case ObjectMoveType.Speed:
                this.currentSpeed = step.value;
                break;
        }
    }

    setPos(x: number, y: number): void {
        this.tile.setPos(x, y);
        this.forEachHook(hook => {
            hook.onSetPos?.(x, y, this.tile, this);
        });
    }

    @shouldReplay('Setting object face direction should be replayed.')
    setFaceDir(dir: FaceDirection): void {
        this.faceDirection = dir;
        this.forEachHook(hook => {
            hook.onSetFaceDir?.(dir, this.tile, this);
        });
    }

    @shouldReplay('Setting object move direction should be replayed.')
    setMoveDir(dir: FaceDirection): void {
        this.moveDirection = dir;
        this.forEachHook(hook => {
            hook.onSetMoveDir?.(dir, this.tile, this);
        });
    }

    tp(x: number, y: number, rel: boolean = false): this {
        this.pushStep({
            type: ObjectMoveType.Teleport,
            x,
            y,
            rel
        });
        return this;
    }

    jump(x: number, y: number, rel: boolean = false): this {
        this.pushStep({
            type: ObjectMoveType.Jump,
            x,
            y,
            rel
        });
        return this;
    }

    step(dir: FaceDirection, count: number = 1): this {
        for (let i = 0; i < count; i++) {
            this.pushStep({
                type: ObjectMoveType.Dir,
                move: dir
            });
        }
        return this;
    }

    stepFace(
        move: FaceDirection,
        face: FaceDirection,
        count: number = 1
    ): this {
        for (let i = 0; i < count; i++) {
            this.pushStep({
                type: ObjectMoveType.DirFace,
                move,
                face
            });
        }
        return this;
    }

    forward(count: number = 1): this {
        for (let i = 0; i < count; i++) {
            this.pushStep({
                type: ObjectMoveType.Special,
                direction: ObjectSpecialStep.Forward
            });
        }
        return this;
    }

    backward(count: number = 1): this {
        for (let i = 0; i < count; i++) {
            this.pushStep({
                type: ObjectMoveType.Special,
                direction: ObjectSpecialStep.Backward
            });
        }
        return this;
    }

    speed(value: number): this {
        this.pushStep({
            type: ObjectMoveType.Speed,
            value
        });
        return this;
    }

    face(dir: FaceDirection): this {
        this.pushStep({
            type: ObjectMoveType.Face,
            value: dir
        });
        return this;
    }

    animDir(dir: ObjectAnimDirection): this {
        this.pushStep({
            type: ObjectMoveType.AnimDir,
            dir
        });
        return this;
    }

    push(steps: ObjectMoveStep[]): this {
        this.moveQueue.push(...steps);
        return this;
    }

    /** 当前正在执行的移动批次控制器集合 */
    private readonly activeControllers: Set<IMoverController> = new Set();

    clear(): this {
        this.moveQueue.length = 0;
        return this;
    }

    stopActiveMove(): void {
        this.clear();
        for (const controller of this.activeControllers) {
            controller.clear();
            void controller.stop();
        }
    }

    /**
     * 开始移动流程
     * @param queue 移动队列
     * @param controller 当前批次移动控制器
     * @param isStopped 判断当前批次是否已请求停止
     */
    private async moveProgress(
        queue: Readonly<ObjectMoveStep>[],
        controller: Readonly<IMoverController>,
        isStopped: () => boolean
    ) {
        // 移动开始
        await this.onMoveStart(this.tile, controller);
        await Promise.all(
            this.forEachHook(hook => {
                return hook.onMoveStart?.(this.tile, this);
            })
        );

        // 移动流程
        while (queue.length > 0) {
            const step = queue.shift();
            if (!step || !this.moving || isStopped()) break;
            this.prepareStep(step);
            const code = await this.onStepStart(step, this.tile, controller);
            const stepStartHooks = this.forEachHook(hook =>
                hook.onStepStart?.(code, step, this.tile, this)
            );
            await Promise.all(stepStartHooks);
            const loc = await this.onStepEnd(code, step, this.tile, controller);
            const before: ITileLocator = { x: this.tile.x, y: this.tile.y };
            const curr: ITileLocator = { x: loc.x, y: loc.y };
            if (this.tile.x !== loc.x || this.tile.y !== loc.y) {
                this.applyingStepPos = true;
                this.tile.setPos(loc.x, loc.y);
                this.applyingStepPos = false;
            }
            await this.onStepSettled(before, curr, this.tile, step, controller);
            const stepEndHooks = this.forEachHook(hook =>
                hook.onStepEnd?.(code, step, this.tile, this, controller)
            );
            await Promise.all(stepEndHooks);
            if (!this.moving || isStopped()) break;
            if (queue.length === 0) {
                const beforeEndHooks = this.forEachHook(hook =>
                    hook.onBeforeMoveEnd?.(this.tile, this, controller)
                );
                await Promise.all(beforeEndHooks);
            }
        }

        // 移动结束
        await this.onMoveEnd(this.tile, controller);
        const moveEndHooks = this.forEachHook(hook =>
            hook.onMoveEnd?.(this.tile, this)
        );
        await Promise.all(moveEndHooks);
    }

    start(nested: boolean = false): IMoverController | null {
        if (!nested && this.moving) return null;

        const queue = this.moveQueue.slice();
        this.clear();
        let stopped = false;

        this.moveDirection = FaceDirection.Unknown;

        const { promise, resolve } = Promise.withResolvers<void>();

        const controller: IMoverController = {
            done: false,
            onEnd: promise,
            push: (...steps: ObjectMoveStep[]) => {
                if (!this.moving || stopped || controller.done) {
                    return;
                }
                queue.push(...steps);
            },
            insert: (...steps: ObjectMoveStep[]) => {
                if (!this.moving || stopped || controller.done) {
                    return;
                }
                queue.unshift(...steps);
            },
            clear: () => {
                queue.length = 0;
            },
            stop: () => {
                stopped = true;
                return controller.onEnd;
            }
        };

        this.activeControllers.add(controller);
        this.activeMoveCount++;
        this.moving = true;
        const moving = this.moveProgress(queue, controller, () => stopped);
        moving.finally(() => {
            this.activeControllers.delete(controller);
            this.activeMoveCount = Math.max(0, this.activeMoveCount - 1);
            this.moving = this.activeMoveCount > 0;
            controller.done = true;
            resolve();
        });

        return controller;
    }
}

//#endregion
