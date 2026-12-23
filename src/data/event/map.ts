import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IBlockEventEnv } from '@user/data-system';
import {
    IAnimateSetBlockEventParam,
    ICloseDoorEventParam,
    IFloorImgVisibleEventParam,
    IJumpBlockEventParam,
    ILayerVisibleEventParam,
    IMoveBlockEventParam,
    IOpenDoorEventParam,
    IRemoveBlockEventParam,
    IReplaceBlockEventParam,
    ISetAreaActiveEventParam,
    ISetBgFgBlockEventParam,
    ISetBlockEventParam,
    ISetBlockOpacityEventParam,
    ISetFloorActiveEventParam,
    IShowHideBlockEventParam,
    ITurnBlockEventParam
} from './types';
import { isNil } from 'lodash-es';
import { logger, sleep } from '@motajs/common';
import { openDoorWithEvents } from '../hero/door';
import {
    getPossibleLayer,
    runEventTask,
    updateFloorImgDisabled
} from './utils';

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

export class EventAnimateSetBlock implements BuiltInFunction<
    IAnimateSetBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'animateSetBlock';

    func(param: IAnimateSetBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        const num =
            param.tile === 0 || param.tile === ''
                ? 0
                : env.state.tileStore.num(param.tile);
        if (isNil(num)) {
            logger.warn(1001, String(param.tile));
            return;
        }

        const time = env.state.replaySystem.replaying ? 0 : (param.time ?? 500);
        if (time <= 0) {
            layer.setBlock(num, param.x, param.y);
            layer.setBlockAlpha(param.x, param.y, 1);
            return;
        }

        let cancelled = false;
        const run = async () => {
            const steps = Math.max(4, Math.min(30, Math.round(time / 16)));
            const interval = time / steps;
            const prevBlock = layer.getBlock(param.x, param.y);

            if (num === 0) {
                // 渐变消失后移除图块
                for (let i = 1; i <= steps; i++) {
                    if (cancelled) return;
                    layer.setBlockAlpha(param.x, param.y, 1 - i / steps);
                    await sleep(interval);
                }
                if (cancelled) return;
                layer.removeBlock(param.x, param.y);
                layer.setBlockAlpha(param.x, param.y, 1);
                return;
            }

            if (prevBlock > 0 && prevBlock !== num) {
                // 旧图块先淡出，再切换新图块淡入
                const half = Math.max(2, Math.floor(steps / 2));
                const halfInterval = time / (half * 2);
                for (let i = 1; i <= half; i++) {
                    if (cancelled) return;
                    layer.setBlockAlpha(param.x, param.y, 1 - i / half);
                    await sleep(halfInterval);
                }
                if (cancelled) return;
                layer.setBlock(num, param.x, param.y);
                layer.setBlockAlpha(param.x, param.y, 0);
                for (let i = 1; i <= half; i++) {
                    if (cancelled) return;
                    layer.setBlockAlpha(param.x, param.y, i / half);
                    await sleep(halfInterval);
                }
                return;
            }

            // 空白格上直接淡入新图块
            layer.setBlock(num, param.x, param.y);
            layer.setBlockAlpha(param.x, param.y, 0);
            for (let i = 1; i <= steps; i++) {
                if (cancelled) return;
                layer.setBlockAlpha(param.x, param.y, i / steps);
                await sleep(interval);
            }
        };

        return runEventTask(env, run(), param.async, () => {
            cancelled = true;
            layer.setBlock(num, param.x, param.y);
            layer.setBlockAlpha(param.x, param.y, 1);
        });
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

        const task = controller.onEnd.then(async () => {
            if (param.keep === false) {
                await layer.deleteDynamic(dynamic);
            } else if (param.safe) {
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

        const task = controller.onEnd.then(async () => {
            if (param.keep === false) {
                await layer.deleteDynamic(dynamic);
            } else if (param.safe) {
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
        if (param.clearEvent) {
            layer.event(param.x, param.y)?.clear();
        }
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

        return runEventTask(
            env,
            openDoorWithEvents(
                env.state,
                env.system,
                layer,
                param.x,
                param.y,
                param.needKey ?? false
            ).then(() => void 0),
            param.async
        );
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

export class EventSetBlockOpacity implements BuiltInFunction<
    ISetBlockOpacityEventParam,
    IBlockEventEnv
> {
    name: string = 'setBlockOpacity';

    func(param: ISetBlockOpacityEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        layer.setBlockAlpha(param.x, param.y, param.opacity);
    }
}

export class EventShowBlock implements BuiltInFunction<
    IShowHideBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'show';

    func(param: IShowHideBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        layer.setBlockAlpha(param.x, param.y, 1);
    }
}

export class EventHideBlock implements BuiltInFunction<
    IShowHideBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'hide';

    func(param: IShowHideBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        if (param.remove) {
            layer.removeBlock(param.x, param.y);
        } else {
            layer.setBlockAlpha(param.x, param.y, 0);
        }
    }
}

export class EventShowBgFgMap implements BuiltInFunction<
    ILayerVisibleEventParam,
    IBlockEventEnv
> {
    name: string = 'showBgFgMap';

    func(param: ILayerVisibleEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer) return;

        layer.setVisible(true);
    }
}

export class EventHideBgFgMap implements BuiltInFunction<
    ILayerVisibleEventParam,
    IBlockEventEnv
> {
    name: string = 'hideBgFgMap';

    func(param: ILayerVisibleEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer) return;

        layer.setVisible(false);
    }
}

export class EventShowFloorImg implements BuiltInFunction<
    IFloorImgVisibleEventParam,
    IBlockEventEnv
> {
    name: string = 'showFloorImg';

    func(param: IFloorImgVisibleEventParam, env: IBlockEventEnv) {
        updateFloorImgDisabled(param, env, false);
    }
}

export class EventHideFloorImg implements BuiltInFunction<
    IFloorImgVisibleEventParam,
    IBlockEventEnv
> {
    name: string = 'hideFloorImg';

    func(param: IFloorImgVisibleEventParam, env: IBlockEventEnv) {
        updateFloorImgDisabled(param, env, true);
    }
}

export class EventReplaceBlock implements BuiltInFunction<
    IReplaceBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'replaceBlock';

    func(param: IReplaceBlockEventParam, env: IBlockEventEnv): number {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer) return 0;

        const fromNum =
            param.from === 0 || param.from === ''
                ? 0
                : env.state.tileStore.num(param.from);
        const toNum =
            param.to === 0 || param.to === ''
                ? 0
                : env.state.tileStore.num(param.to);
        if (isNil(fromNum) || isNil(toNum)) {
            logger.warn(1001, String(isNil(fromNum) ? param.from : param.to));
            return 0;
        }
        if (fromNum === toNum) return 0;

        const data = layer.getMapData();
        const width = layer.width;
        const targets: [number, number][] = [];
        for (let i = 0; i < data.length; i++) {
            if (data[i] === fromNum) {
                targets.push([i % width, Math.floor(i / width)]);
            }
        }
        for (const [x, y] of targets) {
            if (toNum === 0) {
                layer.removeBlock(x, y);
            } else {
                layer.setBlock(toNum, x, y);
            }
        }
        return targets.length;
    }
}

export class EventSetFloorActive implements BuiltInFunction<
    ISetFloorActiveEventParam,
    IBlockEventEnv
> {
    name: string = 'setFloorActive';

    func(param: ISetFloorActiveEventParam, env: IBlockEventEnv) {
        env.state.maps.setMapActiveStatus(param.floorId, param.active);
    }
}

export class EventSetAreaActive implements BuiltInFunction<
    ISetAreaActiveEventParam,
    IBlockEventEnv
> {
    name: string = 'setAreaActive';

    func(param: ISetAreaActiveEventParam, env: IBlockEventEnv) {
        if (param.active) {
            env.state.maps.activeArea(param.floorId);
        } else {
            env.state.maps.deactiveArea(param.floorId);
        }
    }
}
