import { BuiltInFunction } from '@motajs/anon-tokyo';
import {
    EventTrigger,
    FaceDirection,
    ObjectMoveStep,
    ObjectMoveType,
    ObjectSpecialStep
} from '@user/data-common';
import { IBlockEventEnv, IStateSystem } from '@user/data-system';
import { isNil } from 'lodash-es';
import { equipWithEvents, unequipWithEvents } from '../hero/equip';
import {
    IChangeFloorEventParam,
    IChangePosEventParam,
    IJumpHeroEventParam,
    ILoadEquipEventParam,
    IMoveHeroEventParam,
    IStepHeroEventParam,
    IUnloadEquipEventParam,
    IUseItemEventParam
} from './types';
import {
    changeFloorWithEvents,
    resolveFloorStairPos,
    setNextFloorTransitionTime,
    shouldIgnoreChangeFloor
} from '../hero/floor';
import { runEventTask } from './utils';

/** 为事件脚本驱动的移动步附加 skipReplay，避免抑制事件链内触发的 choices/confirm/input 录制 */
function markStepsSkipReplay(
    steps: readonly ObjectMoveStep[]
): ObjectMoveStep[] {
    return steps.map(step => {
        if (
            step.type === ObjectMoveType.Dir ||
            step.type === ObjectMoveType.DirFace ||
            step.type === ObjectMoveType.Special ||
            step.type === ObjectMoveType.Teleport
        ) {
            return { ...step, skipReplay: true };
        }
        return step;
    });
}

export class EventMoveHero implements BuiltInFunction<
    IMoveHeroEventParam,
    IBlockEventEnv
> {
    name: string = 'moveHero';

    func(param: IMoveHeroEventParam, env: IBlockEventEnv) {
        const mover = env.state.hero.location.mover;
        const prevIgnore = mover.getConfig().ignoreTerrain;
        const prevSpeed = mover.currentSpeed;
        const ignoreTerrain = param.ignoreTerrain ?? true;
        mover.config({ ignoreTerrain });
        if (!isNil(param.time)) {
            mover.speed(param.time);
        }
        mover.push(markStepsSkipReplay(param.steps));
        if (!isNil(param.time)) {
            mover.speed(prevSpeed);
        }
        // 允许在 OnTouch / OnEnter / OnLeave 等移动回调触发的事件内嵌套执行脚本移动
        const controller = mover.start(true);
        if (!controller) {
            mover.config({ ignoreTerrain: prevIgnore });
            return;
        }

        const task = controller.onEnd.then(() => {
            mover.config({ ignoreTerrain: prevIgnore });
        });

        return runEventTask(env, task, param.async, () => controller.stop());
    }
}

export class EventStepHero implements BuiltInFunction<
    IStepHeroEventParam,
    IBlockEventEnv
> {
    name: string = 'stepHero';

    func(param: IStepHeroEventParam, env: IBlockEventEnv) {
        const mover = env.state.hero.location.mover;
        mover.push([
            {
                type: ObjectMoveType.Special,
                direction: ObjectSpecialStep.Forward,
                skipReplay: true
            }
        ]);
        const controller = mover.start(true);
        if (!controller) {
            return;
        }

        return runEventTask(env, controller.onEnd, param.async, () =>
            controller.stop()
        );
    }
}

export class EventJumpHero implements BuiltInFunction<
    IJumpHeroEventParam,
    IBlockEventEnv
> {
    name: string = 'jumpHero';

    func(param: IJumpHeroEventParam, env: IBlockEventEnv) {
        const mover = env.state.hero.location.mover;
        const prevIgnore = mover.getConfig().ignoreTerrain;
        const prevSpeed = mover.currentSpeed;
        const ignoreTerrain = param.ignoreTerrain ?? true;
        mover.config({ ignoreTerrain });
        if (!isNil(param.time)) {
            mover.speed(param.time);
        }
        mover.jump(param.x, param.y, param.rel ?? false);
        if (!isNil(param.time)) {
            mover.speed(prevSpeed);
        }
        const controller = mover.start(true);
        if (!controller) {
            mover.config({ ignoreTerrain: prevIgnore });
            return;
        }

        const task = controller.onEnd.then(() => {
            mover.config({ ignoreTerrain: prevIgnore });
        });

        return runEventTask(env, task, param.async, () => controller.stop());
    }
}

export class EventChangePos implements BuiltInFunction<
    IChangePosEventParam,
    IBlockEventEnv
> {
    name: string = 'changePos';

    func(param: IChangePosEventParam, env: IBlockEventEnv) {
        const location = env.state.hero.location;
        if (!isNil(param.x) && !isNil(param.y)) {
            location.setPos(param.x, param.y);
        }
        if (
            !isNil(param.direction) &&
            param.direction !== FaceDirection.Unknown
        ) {
            location.mover.setFaceDir(param.direction);
        }
    }
}

export class EventChangeFloor implements BuiltInFunction<
    IChangeFloorEventParam,
    IBlockEventEnv
> {
    name: string = 'changeFloor';

    /**
     * 解析楼层别名（`:before` / `:next` / `:now`）为真实楼层 id
     */
    private resolveFloorId(rawId: string, env: IBlockEventEnv): string | null {
        const currFloor =
            env.state.hero.location.floorId ??
            env.heroFloor ??
            env.map?.floorId;
        if (rawId === ':now') {
            return currFloor ?? null;
        }
        if (rawId === ':before' || rawId === ':next') {
            if (!currFloor) return null;
            const list = env.state.maps.maps;
            const idx = list.indexOf(currFloor);
            if (idx === -1) return null;
            const delta = rawId === ':next' ? 1 : -1;
            return list[idx + delta] ?? null;
        }
        return rawId;
    }

    async func(param: IChangeFloorEventParam, env: IBlockEventEnv) {
        if (env.trigger === EventTrigger.OnEnter && env.triggerLocator) {
            const ignored = await shouldIgnoreChangeFloor(
                env.state as IStateSystem,
                env.triggerLocator.x,
                env.triggerLocator.y
            );
            if (ignored) return;
        }

        const resolvedId = this.resolveFloorId(param.floorId, env);
        if (!resolvedId) return;

        const target = env.state.maps.getMap(resolvedId);
        if (!target) return;

        const heroLoc = env.state.hero.location;
        let x: number;
        let y: number;
        if (!isNil(param.x) && !isNil(param.y)) {
            x = param.x;
            y = param.y;
        } else if (param.stair) {
            const pos = resolveFloorStairPos(
                env.state,
                target,
                param.stair,
                heroLoc.x,
                heroLoc.y
            );
            x = pos.x;
            y = pos.y;
        } else {
            x = isNil(param.x)
                ? Math.max(0, Math.min(heroLoc.x, target.width - 1))
                : param.x;
            y = isNil(param.y)
                ? Math.max(0, Math.min(heroLoc.y, target.height - 1))
                : param.y;
        }

        const face =
            !isNil(param.direction) && param.direction !== FaceDirection.Unknown
                ? param.direction
                : env.state.hero.location.mover.faceDirection;
        const triggerSource =
            env.map && env.triggerLocator
                ? {
                      floorId: env.map.floorId,
                      x: env.triggerLocator.x,
                      y: env.triggerLocator.y
                  }
                : undefined;

        const hasTimeOverride = !isNil(param.time);
        if (hasTimeOverride) {
            setNextFloorTransitionTime(env.state, param.time);
        }
        const changed = await changeFloorWithEvents(
            env.state,
            env.system,
            {
                target,
                x,
                y,
                face
            },
            triggerSource
        );
        if (hasTimeOverride && !changed) {
            setNextFloorTransitionTime(env.state, undefined);
        }
    }
}

export class EventUseItem implements BuiltInFunction<
    IUseItemEventParam,
    IBlockEventEnv
> {
    name: string = 'useItem';

    func(param: IUseItemEventParam, env: IBlockEventEnv) {
        return env.state.hero.items.useItem(param.item, param.noRoute ?? true);
    }
}

export class EventLoadEquip implements BuiltInFunction<
    ILoadEquipEventParam,
    IBlockEventEnv
> {
    name: string = 'loadEquip';

    async func(param: ILoadEquipEventParam, env: IBlockEventEnv) {
        let uid = param.uid;
        if (isNil(uid) && !isNil(param.item)) {
            const list = env.state.hero.items.equipment.instancesOf(param.item);
            if (list.length > 0) {
                uid = list[0].uid;
            }
        }
        if (isNil(uid)) return undefined;
        const { unloadedUid } = await equipWithEvents(
            env.state,
            uid,
            param.slot,
            param.autoUnload ?? true,
            true,
            env.system
        );
        return unloadedUid;
    }
}

export class EventUnloadEquip implements BuiltInFunction<
    IUnloadEquipEventParam,
    IBlockEventEnv
> {
    name: string = 'unloadEquip';

    async func(param: IUnloadEquipEventParam, env: IBlockEventEnv) {
        return unequipWithEvents(env.state, param.slot, true, env.system);
    }
}
