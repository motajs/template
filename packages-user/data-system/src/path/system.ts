import {
    Hookable,
    HookController,
    IHookController,
    ITileLocator,
    logger
} from '@motajs/common';
import {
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
            logger.warn(173);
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
