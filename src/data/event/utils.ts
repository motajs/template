import { IGameMap, IMapLayer } from '@user/data-base';
import { EventAsyncCanceler, IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import { IFloorImgVisibleEventParam } from './types';

/**
 * 通过环境参量或显式楼层 id 获取可能的地图对象
 * @param env 事件运行环境
 * @param floorId 可选目标楼层 id
 */
export function getPossibleMap(
    env: IBlockEventEnv,
    floorId?: string
): IGameMap | null {
    if (!isNil(floorId)) {
        return env.state.maps.getMap(floorId);
    }
    if (env.map) return env.map;
    if (env.layer) return env.layer.map;

    if (!isNil(env.heroFloor)) {
        const map = env.state.maps.getMap(env.heroFloor);
        if (map) return map;
    }

    return null;
}

/**
 * 通过环境参量或显式楼层/图层别名获取目标图层
 * @param env 事件运行环境
 * @param floorId 可选目标楼层 id
 * @param layerAlias 可选目标图层别名
 */
export function getPossibleLayer(
    env: IBlockEventEnv,
    floorId?: string,
    layerAlias?: string
): IMapLayer | null {
    if (!isNil(layerAlias)) {
        const map = getPossibleMap(env, floorId);
        if (!map) return null;
        for (const layer of map.layerList) {
            if (layer.alias === layerAlias) return layer;
        }
        return null;
    }

    if (!isNil(floorId)) {
        const map = env.state.maps.getMap(floorId);
        return map?.eventLayer ?? null;
    }

    if (env.layer) return env.layer;

    const map = getPossibleMap(env);
    if (map?.eventLayer) return map.eventLayer;

    return null;
}

/**
 * 按同步等待或后台异步模式调度一个事件任务
 * @param env 事件运行环境
 * @param task 异步任务 Promise
 * @param asyncFlag 是否在后台异步执行不阻塞后续事件
 * @param cancel 可选的取消回调，供 stopAsync 触发
 */
export function runEventTask(
    env: IBlockEventEnv,
    task: Promise<void>,
    asyncFlag?: boolean,
    cancel?: EventAsyncCanceler
): Promise<void> | void {
    if (asyncFlag) {
        env.system.asyncManager.track(task, cancel);
        return;
    }
    return task;
}

/**
 * 批量更新指定楼层上符合条件的贴图禁用状态
 * @param param 贴图筛选参数
 * @param env 事件运行环境
 * @param disabled 是否禁用隐藏
 */
export function updateFloorImgDisabled(
    param: IFloorImgVisibleEventParam,
    env: IBlockEventEnv,
    disabled: boolean
): void {
    const map = getPossibleMap(env, param.floorId);
    if (!map) return;

    const next = map.images.map(img => {
        const matchX = isNil(param.x) || img.x === param.x;
        const matchY = isNil(param.y) || img.y === param.y;
        const matchName = isNil(param.name) || img.name === param.name;
        if (matchX && matchY && matchName) {
            return { ...img, disabled };
        }
        return img;
    });
    map.setImages(next);
}
