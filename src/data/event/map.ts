import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IBlockEventEnv } from '@user/data-system';
import {
    ICloseDoorEventParam,
    IJumpBlockEventParam,
    IMoveBlockEventParam,
    IOpenDoorEventParam,
    IRemoveBlockEventParam,
    ISetBgFgBlockEventParam,
    ISetBlockEventParam,
    ITurnBlockEventParam
} from './types';
import { isNil } from 'lodash-es';
import { logger } from '@motajs/common';
import { getPossibleLayer, runEventTask } from './utils';

export class EventSetBlock implements BuiltInFunction<
    ISetBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'setBlock';

    func(param: ISetBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer) return;

        if (!layer.inMap(param.x, param.y)) return;

        const num = env.state.tileStore.num(param.tile);
        if (isNil(num)) {
            logger.warn(1001, String(param.tile));
            return;
        }

        layer.setBlock(num, param.x, param.y);
    }
}

export class EventSetBgFgBlock implements BuiltInFunction<
    ISetBgFgBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'setBgFgBlock';

    func(param: ISetBgFgBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        const num = env.state.tileStore.num(param.tile);
        if (isNil(num)) {
            logger.warn(1001, String(param.tile));
            return;
        }

        layer.setBlock(num, param.x, param.y);
    }
}

export class EventMoveBlock implements BuiltInFunction<
    IMoveBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'moveBlock';

    func(param: IMoveBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId);
        if (!layer) return;

        const { x, y, keepEvent } = param;
        const dynamic = layer.transferToDynamic(x, y, keepEvent);
        if (!dynamic) return;

        if (!isNil(param.time)) {
            dynamic.mover.speed(param.time);
        }
        dynamic.mover.push(param.steps);
        const controller = dynamic.mover.start();
        if (!controller) return;

        const task = controller.onEnd.then(() => {
            if (param.safe) {
                layer.transferToStaticIfSafe(dynamic, keepEvent);
            } else {
                layer.transferToStatic(dynamic, keepEvent);
            }
        });

        return runEventTask(env, task, param.async, () => controller.stop());
    }
}

export class EventJumpBlock implements BuiltInFunction<
    IJumpBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'jumpBlock';

    func(param: IJumpBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId);
        if (!layer) return;

        const { x, y, keepEvent } = param;
        const dynamic = layer.transferToDynamic(x, y, keepEvent);
        if (!dynamic) return;

        if (!isNil(param.time)) {
            dynamic.mover.speed(param.time);
        }
        dynamic.mover.jump(param.toX, param.toY, param.rel ?? false);
        const controller = dynamic.mover.start();
        if (!controller) return;

        const task = controller.onEnd.then(() => {
            if (param.safe) {
                layer.transferToStaticIfSafe(dynamic, keepEvent);
            } else {
                layer.transferToStatic(dynamic, keepEvent);
            }
        });

        return runEventTask(env, task, param.async, () => controller.stop());
    }
}

export class EventRemoveBlock implements BuiltInFunction<
    IRemoveBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'removeBlock';

    async func(param: IRemoveBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        if (param.dynamic) {
            const dynamics = [...layer.getDynamicTilesAt(param.x, param.y)];
            await Promise.all(dynamics.map(tile => layer.deleteDynamic(tile)));
        }

        layer.removeBlock(param.x, param.y);
    }
}

export class EventTurnBlock implements BuiltInFunction<
    ITurnBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'turnBlock';

    func(param: ITurnBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        layer.setStaticDirection(param.x, param.y, param.direction);
    }
}

export class EventOpenDoor implements BuiltInFunction<
    IOpenDoorEventParam,
    IBlockEventEnv
> {
    name: string = 'openDoor';

    func(param: IOpenDoorEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        return runEventTask(env, layer.openDoor(param.x, param.y), param.async);
    }
}

export class EventCloseDoor implements BuiltInFunction<
    ICloseDoorEventParam,
    IBlockEventEnv
> {
    name: string = 'closeDoor';

    func(param: ICloseDoorEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        const num = env.state.tileStore.num(param.tile);
        if (isNil(num)) {
            logger.warn(1001, String(param.tile));
            return;
        }

        return runEventTask(
            env,
            layer.closeDoor(num, param.x, param.y),
            param.async
        );
    }
}
