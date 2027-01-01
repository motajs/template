import { ITileLocator, IFaceHandler } from '@motajs/common';
import {
    FaceDirection,
    IMoverController,
    ObjectMoveStep,
    ObjectMover,
    ObjectMoveType,
    IDataCommon,
    ReplayCode,
    shouldReplay
} from '@user/data-common';
import {
    HeroMoveCode,
    IHeroLocation,
    IHeroMover,
    IHeroMoverConfig,
    IHeroMoveTopHandler,
    IHeroMoveTopImpl,
    IPendingHitReplay,
    IPendingStepReplay
} from './types';
import { isNil } from 'lodash-es';
import { IPassCheckHandler } from '../map';
import { dataBaseLogger } from '../logger';

export class HeroMover<T extends IHeroLocation>
    extends ObjectMover<T>
    implements IHeroMover<T>
{
    readonly state: IDataCommon;

    /** 是否忽略地形碰撞检测 */
    private ignoreTerrain: boolean = false;
    /** 是否在特定时机触发自动存档 */
    private autoSave: boolean = false;
    /** 是否允许到达地图外 */
    private allowOutBound: boolean = false;

    /** 勇士移动顶层实现对象 */
    private topImpl: IHeroMoveTopImpl | null = null;
    /** 当前在途移动步（Step 或 Hit）刚刚写入录像末尾的指令信息，供移动前/战前/开门前自动存档排除该在途步 */
    private pendingStepReplay: IPendingStepReplay | null = null;

    constructor(
        readonly tile: T,
        faceHandler: IFaceHandler<FaceDirection>
    ) {
        super(faceHandler, FaceDirection.Unknown);
        this.state = tile.state;
    }

    config(config: Partial<IHeroMoverConfig>): this {
        if (!isNil(config.ignoreTerrain)) {
            this.ignoreTerrain = config.ignoreTerrain;
        }
        if (!isNil(config.autoSave)) {
            this.autoSave = config.autoSave;
        }
        if (!isNil(config.allowOutBound)) {
            this.allowOutBound = config.allowOutBound;
        }
        return this;
    }

    getConfig(): Readonly<IHeroMoverConfig> {
        return {
            ignoreTerrain: this.ignoreTerrain,
            autoSave: this.autoSave,
            allowOutBound: this.allowOutBound
        };
    }

    useTopImplementation(impl: IHeroMoveTopImpl | null): void {
        this.topImpl = impl;
    }

    getPendingStepReplay(): IPendingStepReplay | null {
        if (!this.pendingStepReplay) return null;
        const array = this.state.replaySystem.array;
        const idx = this.pendingStepReplay.index;
        if (idx < 0 || idx >= array.length) return null;
        const step = array.get(idx);
        if (step.command !== this.pendingStepReplay.code) return null;
        return this.pendingStepReplay;
    }

    getPendingHitReplay(): IPendingHitReplay | null {
        const pending = this.getPendingStepReplay();
        if (!pending || pending.moveCode !== HeroMoveCode.Hit) return null;
        return {
            index: pending.index,
            code: pending.code
        };
    }

    /**
     * 创建顶层信息对象
     * @param curr 勇士所在位置
     * @param dir 勇士移动方向
     * @param floorId 当前楼层 id
     */
    private createHandler(
        curr: ITileLocator,
        step: Readonly<ObjectMoveStep>,
        floorId: string | undefined
    ): IHeroMoveTopHandler {
        switch (step.type) {
            case ObjectMoveType.Dir:
            case ObjectMoveType.DirFace:
            case ObjectMoveType.Special: {
                const { x, y } = this.faceHandler.movement(this.moveDirection);
                const nx = curr.x + x;
                const ny = curr.y + y;
                return {
                    currLoc: { x: curr.x, y: curr.y },
                    nextLoc: { x: nx, y: ny },
                    direction: this.moveDirection,
                    floorId,
                    face: this.faceHandler,
                    state: this.state
                };
            }
            case ObjectMoveType.Jump:
            case ObjectMoveType.Teleport: {
                const nx = step.rel ? curr.x + step.x : step.x;
                const ny = step.rel ? curr.y + step.y : step.y;
                return {
                    currLoc: { x: curr.x, y: curr.y },
                    nextLoc: { x: nx, y: ny },
                    direction: this.moveDirection,
                    floorId,
                    face: this.faceHandler,
                    state: this.state
                };
            }
            case ObjectMoveType.AnimDir:
            case ObjectMoveType.Face:
            case ObjectMoveType.Speed: {
                return {
                    currLoc: { x: curr.x, y: curr.y },
                    nextLoc: { x: curr.x, y: curr.y },
                    direction: this.moveDirection,
                    floorId,
                    face: this.faceHandler,
                    state: this.state
                };
            }
        }
    }

    /**
     * 根据当前位置及要移动至的位置创建信息对象
     * @param curr 当前位置
     * @param next 移动至的位置
     * @param floorId 楼层 id
     */
    private createHandlerFromLoc(
        curr: ITileLocator,
        next: ITileLocator,
        floorId: string | undefined,
        controller?: Readonly<IMoverController>
    ): IHeroMoveTopHandler {
        return {
            currLoc: { x: curr.x, y: curr.y },
            nextLoc: { x: next.x, y: next.y },
            direction: this.moveDirection,
            floorId,
            face: this.faceHandler,
            controller,
            state: this.state
        };
    }

    protected async onMoveStart(): Promise<void> {
        if (!this.topImpl) {
            dataBaseLogger.warn(25);
        }
    }

    protected async onMoveEnd(): Promise<void> {
        this.pendingStepReplay = null;
    }

    @shouldReplay('Hero moving step should be replayed.')
    protected async onStepStart(
        step: Readonly<ObjectMoveStep>,
        tile: IHeroLocation
    ): Promise<number> {
        this.pendingStepReplay = null;
        if (!this.topImpl) return HeroMoveCode.Stop;

        const type = step.type;
        const handler = this.createHandler(tile, step, tile.floorId);

        // 边界判断
        const { x: nx, y: ny } = handler.nextLoc;
        const inBound = this.topImpl.inBound(nx, ny, handler.floorId);
        if (!this.allowOutBound && !inBound) return HeroMoveCode.CannotMove;

        // 移动步判断
        if (
            type === ObjectMoveType.Dir ||
            type === ObjectMoveType.DirFace ||
            type === ObjectMoveType.Special
        ) {
            let code: number;
            if (this.ignoreTerrain) {
                code = HeroMoveCode.Step;
            } else {
                const passHandler: IPassCheckHandler = {
                    currLoc: handler.currLoc,
                    nextLoc: handler.nextLoc,
                    direction: handler.direction,
                    map: this.tile.map,
                    state: handler.state
                };
                const predicate = this.topImpl.predicate();
                const canPass = predicate.canPass(passHandler);
                if (canPass) {
                    const hit = predicate.shouldHit(passHandler);
                    code = hit ? HeroMoveCode.Hit : HeroMoveCode.Step;
                } else {
                    code = HeroMoveCode.CannotMove;
                }
            }

            // 方向非法时保持告警 176；仅在实际迈步或发生撞击交互且非地形/脚本派生步时记录录像，纯撞墙与冰面滑行不重复入录像
            const replay = this.state.replaySystem;
            const skipReplay = Boolean(step.skipReplay);
            const isValidDir =
                handler.direction === FaceDirection.Up ||
                handler.direction === FaceDirection.Right ||
                handler.direction === FaceDirection.Left ||
                handler.direction === FaceDirection.Down;
            if (!isValidDir) {
                dataBaseLogger.warn(28);
            } else if (
                !skipReplay &&
                (code === HeroMoveCode.Step || code === HeroMoveCode.Hit)
            ) {
                const prevLength = replay.array.length;
                let recordedCode: ReplayCode | null = null;
                switch (handler.direction) {
                    case FaceDirection.Up:
                        recordedCode = ReplayCode.Up;
                        break;
                    case FaceDirection.Right:
                        recordedCode = ReplayCode.Right;
                        break;
                    case FaceDirection.Left:
                        recordedCode = ReplayCode.Left;
                        break;
                    case FaceDirection.Down:
                        recordedCode = ReplayCode.Down;
                        break;
                }
                if (recordedCode !== null) {
                    replay.record(recordedCode);
                    if (replay.array.length > prevLength) {
                        this.pendingStepReplay = {
                            index: replay.array.length - 1,
                            code: recordedCode,
                            moveCode: code
                        };
                    }
                }
            }

            return code;
        }

        // 瞬移录像记录
        if (type === ObjectMoveType.Teleport && !step.skipReplay) {
            this.state.replaySystem.record(ReplayCode.Teleport, step.x, step.y);
        }

        // 跳跃和瞬移
        if (type === ObjectMoveType.Jump || type === ObjectMoveType.Teleport) {
            if (this.ignoreTerrain) {
                return HeroMoveCode.Step;
            } else {
                if (inBound) {
                    return HeroMoveCode.Step;
                } else {
                    return HeroMoveCode.Stop;
                }
            }
        }

        // 其他的一律可以直接执行
        return HeroMoveCode.Step;
    }

    @shouldReplay('Hero moving step should be replayed.')
    protected async onStepEnd(
        code: number,
        step: Readonly<ObjectMoveStep>,
        tile: IHeroLocation,
        controller: Readonly<IMoverController>
    ): Promise<ITileLocator> {
        if (!this.topImpl) return { x: tile.x, y: tile.y };

        const trigger = !this.ignoreTerrain;

        const handler = this.createHandler(tile, step, tile.floorId);

        if (code === HeroMoveCode.CannotMove) {
            if (trigger) {
                await this.topImpl.cannotEnter(handler);
            }
            this.pendingStepReplay = null;
            // 这里不能 await，因为其 Promise 会在当前步结束后兑现，如果 await 就会卡住
            controller.stop();
            return { x: tile.x, y: tile.y };
        }

        if (code === HeroMoveCode.Stop) {
            this.pendingStepReplay = null;
            controller.stop();
            return { x: tile.x, y: tile.y };
        }

        if (code === HeroMoveCode.Hit) {
            if (trigger) {
                await this.topImpl.hit(handler);
            }
            this.pendingStepReplay = null;
            controller.stop();
            return { x: tile.x, y: tile.y };
        }

        this.pendingStepReplay = null;

        if (code === HeroMoveCode.Step) {
            return handler.nextLoc;
        }

        return { x: tile.x, y: tile.y };
    }

    @shouldReplay('Hero moving step should be replayed.')
    protected async onStepSettled(
        before: ITileLocator,
        curr: ITileLocator,
        tile: T,
        _step: Readonly<ObjectMoveStep>,
        controller: Readonly<IMoverController>
    ): Promise<void> {
        if (!this.topImpl) return;

        const handler = this.createHandlerFromLoc(
            before,
            curr,
            tile.floorId,
            controller
        );

        const trigger = !this.ignoreTerrain;

        if (trigger) {
            await this.topImpl.leave(handler);
            await this.topImpl.enter(handler);
        }
    }
}
