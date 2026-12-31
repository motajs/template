import {
    Hookable,
    HookController,
    IHookController,
    ITileLocator
} from '@motajs/common';
import {
    FaceDirection,
    ignoreReplay,
    IMoverController,
    IObjectMovable,
    IObjectMover
} from '@user/data-common';
import { IStateBase } from '@user/data-base';
import { PathFinder } from './finder';
import {
    IPathFinder,
    IPathfindingController,
    IPathfindingResult,
    IPathfindingStep,
    IPathfindingSystem,
    IPathfindingSystemHooks,
    PathFallbackPolicy,
    PathfindingStatus
} from './types';
import { dataSystemLogger } from '../logger';

export class PathfindingSystem
    extends Hookable<IPathfindingSystemHooks>
    implements IPathfindingSystem
{
    /** 寻路求解器 */
    readonly finder: IPathFinder;
    /** 当前绑定的移动器 */
    mover: IObjectMover<IObjectMovable> | null = null;

    /** 注入的瞬移回退策略，未注入时必定回退为逐步寻路 */
    private policy: PathFallbackPolicy | null = null;
    /** 最近一次寻路移动的控制器包装 */
    private current: IPathfindingController | null = null;

    constructor(readonly state: IStateBase) {
        super();
        this.finder = new PathFinder(state);
    }

    protected createController(
        hook: Partial<IPathfindingSystemHooks>
    ): IHookController<IPathfindingSystemHooks> {
        return new HookController(this, hook);
    }

    useMover(mover: IObjectMover<IObjectMovable> | null): void {
        this.mover = mover;
    }

    useFallbackPolicy(policy: PathFallbackPolicy | null): void {
        this.policy = policy;
    }

    getPath(target: ITileLocator): IPathfindingResult {
        const mover = this.mover;
        if (!mover) {
            dataSystemLogger.warn(18);
            return {
                status: PathfindingStatus.InvalidInput,
                path: []
            };
        }
        const tile = mover.tile;
        return this.finder.find({ x: tile.x, y: tile.y }, target);
    }

    /**
     * 按指定移动方式启动寻路移动，返回控制器包装。已有移动进行中时返回 `null`
     * @param path 寻路步骤序列
     * @param teleport 是否瞬移
     */
    private startMove(
        path: IPathfindingResult,
        teleport: boolean
    ): IPathfindingController | null {
        const mover = this.mover;
        if (!mover) return null;
        const current = this.current;
        if (current && !current.controller.done) return null;

        const array = path.path;

        mover.clear();
        if (teleport) {
            const last = array.at(-1)!;
            mover.tp(last.to.x, last.to.y);
            this.forEachHook(hook => hook.onBeforeTeleportTo?.(path, this));
        } else {
            for (const step of array) {
                mover.step(step.dir);
            }
        }

        const controller = mover.start();
        if (!controller) return null;
        const result: IPathfindingController = { controller, path };
        this.current = result;

        if (teleport) {
            controller.onEnd.then(() => {
                this.forEachHook(hook => hook.onAfterTeleportTo?.(path, this));
            });
        }

        return result;
    }

    /**
     * 先瞬移至目标前一格并触发瞬移钩子，随后朝目标方向迈出最后一步以触发交互或踏入目标格
     */
    private startTeleportThenStep(
        fullPath: IPathfindingResult,
        prefixPath: IPathfindingResult,
        lastStep: IPathfindingStep
    ): IPathfindingController | null {
        const mover = this.mover;
        if (!mover) return null;
        const current = this.current;
        if (current && !current.controller.done) return null;

        mover.clear();
        mover.tp(lastStep.from.x, lastStep.from.y);
        this.forEachHook(hook => hook.onBeforeTeleportTo?.(prefixPath, this));

        const tpController = mover.start();
        if (!tpController) return null;

        const { promise, resolve } = Promise.withResolvers<void>();
        let stopped = false;
        let activeController: Readonly<IMoverController> = tpController;

        const composite: IMoverController = {
            done: false,
            onEnd: promise,
            push: (...steps) => activeController.push(...steps),
            insert: (...steps) => activeController.insert(...steps),
            clear: () => activeController.clear(),
            stop: () => {
                stopped = true;
                void activeController.stop();
                return promise;
            }
        };

        const result: IPathfindingController = {
            controller: composite,
            path: fullPath
        };
        this.current = result;

        tpController.onEnd.then(() => {
            this.forEachHook(hook =>
                hook.onAfterTeleportTo?.(prefixPath, this)
            );
            if (stopped || this.current !== result) {
                composite.done = true;
                resolve();
                return;
            }
            mover.step(lastStep.dir);
            const stepController = mover.start();
            if (!stepController) {
                composite.done = true;
                resolve();
                return;
            }
            activeController = stepController;
            stepController.onEnd.then(() => {
                composite.done = true;
                resolve();
            });
        });

        return result;
    }

    @ignoreReplay(
        'Pathfinding move delegates async step recording to HeroMover.'
    )
    moveTo(target: ITileLocator): IPathfindingController | null {
        const path = this.getPath(target);
        if (path.status !== PathfindingStatus.Success) return null;
        return this.startMove(path, false);
    }

    @ignoreReplay(
        'Pathfinding move delegates async step recording to HeroMover.'
    )
    moveToWithPostfix(
        target: ITileLocator,
        postfix: readonly IPathfindingStep[]
    ): IPathfindingController | null {
        if (postfix.length === 0) {
            return this.moveTo(target);
        }
        const prefix = this.getPath(target);
        let prefixSteps: readonly IPathfindingStep[];
        if (prefix.status === PathfindingStatus.TargetUnder) {
            prefixSteps = [];
        } else if (prefix.status === PathfindingStatus.Success) {
            prefixSteps = prefix.path;
        } else {
            return null;
        }
        const combined: IPathfindingResult = {
            status: PathfindingStatus.Success,
            path: [...prefixSteps, ...postfix]
        };
        return this.startMove(combined, false);
    }

    @ignoreReplay(
        'Pathfinding teleport delegates async step recording to HeroMover.'
    )
    teleportTo(target: ITileLocator): IPathfindingController | null {
        const path = this.getPath(target);
        if (path.status !== PathfindingStatus.Success) return null;
        if (!this.policy) {
            return this.startMove(path, false);
        }
        if (!this.policy(path.path)) {
            return this.startMove(path, true);
        }
        if (path.path.length >= 3) {
            const prefix = path.path.slice(0, -1);
            if (!this.policy(prefix)) {
                const prefixPath: IPathfindingResult = {
                    status: PathfindingStatus.Success,
                    path: prefix
                };
                const lastStep = path.path[path.path.length - 1];
                return this.startTeleportThenStep(path, prefixPath, lastStep);
            }
        }
        return this.startMove(path, false);
    }

    getCurrentTarget(): Readonly<ITileLocator> | null {
        const current = this.current;
        if (!current || current.controller.done) return null;
        const last = current.path.path.at(-1);
        return last ? last.to : null;
    }

    async interrupt(): Promise<void> {
        const current = this.current;
        this.current = null;
        if (current && !current.controller.done) {
            await current.controller.stop();
        }
    }
}

/** 拖拽路径最大点数上限，防止长时间来回拖拽无限增长 */
const MAX_DRAG_PATH_POINTS = 256;

/**
 * 将拖拽指针所在格按四向逐格插值追加到拖拽路径顶点序列，保证相邻顶点严格四连通
 * @param points 当前拖拽路径顶点列表（至少包含按下起点）
 * @param target 指针当前所在格坐标
 * @returns 是否有新增顶点
 */
export function appendDragWaypoint(
    points: ITileLocator[],
    target: Readonly<ITileLocator>
): boolean {
    if (points.length === 0) {
        points.push({ x: target.x, y: target.y });
        return true;
    }
    let last = points[points.length - 1];
    if (last.x === target.x && last.y === target.y) {
        return false;
    }
    let added = false;
    while (
        (last.x !== target.x || last.y !== target.y) &&
        points.length < MAX_DRAG_PATH_POINTS
    ) {
        const dx = target.x - last.x;
        const dy = target.y - last.y;
        let nextX = last.x;
        let nextY = last.y;
        if (Math.abs(dy) >= Math.abs(dx)) {
            nextY += dy > 0 ? 1 : -1;
        } else {
            nextX += dx > 0 ? 1 : -1;
        }
        const next: ITileLocator = { x: nextX, y: nextY };
        points.push(next);
        last = next;
        added = true;
    }
    return added;
}

/**
 * 将严格四连通的拖拽顶点序列转换为寻路后缀步骤列表
 * @param points 拖拽路径顶点列表（含起点与所有途经点）
 */
export function buildDragPostfixSteps(
    points: readonly ITileLocator[]
): IPathfindingStep[] {
    const steps: IPathfindingStep[] = [];
    for (let i = 1; i < points.length; i++) {
        const from = points[i - 1];
        const to = points[i];
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        let dir: FaceDirection | null = null;
        if (dx === 1 && dy === 0) {
            dir = FaceDirection.Right;
        } else if (dx === -1 && dy === 0) {
            dir = FaceDirection.Left;
        } else if (dx === 0 && dy === 1) {
            dir = FaceDirection.Down;
        } else if (dx === 0 && dy === -1) {
            dir = FaceDirection.Up;
        }
        if (dir === null) continue;
        steps.push({
            dir,
            from: { x: from.x, y: from.y },
            to: { x: to.x, y: to.y }
        });
    }
    return steps;
}
