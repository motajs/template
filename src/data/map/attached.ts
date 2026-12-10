import { tupleToLocatorNullable } from '@motajs/common';
import { IGameMap } from '@user/data-base';
import { IMapRawData } from '@user/data-common';
import { IMapAttachedData } from './types';

/** 地图附着数据的存储键 */
export const MAP_ATTACHED_DATA_KEY = '@template/map-data';

/**
 * 根据地图原始数据生成并绑定不进存档的楼层附着数据
 * @param gameMap 地图实例
 * @param raw 地图原始数据
 */
export function attachMapData(
    gameMap: IGameMap,
    raw: IMapRawData
): IMapAttachedData {
    const data: IMapAttachedData = {
        canFlyTo: raw.canFlyTo,
        canFlyFrom: raw.canFlyFrom,
        canUseQuickShop: raw.canUseQuickShop,
        cannotViewMap: raw.cannotViewMap,
        cannotMoveDirectly: raw.cannotMoveDirectly ?? false,
        underGround: raw.underGround ?? false,
        upFloor: tupleToLocatorNullable(raw.upFloor),
        downFloor: tupleToLocatorNullable(raw.downFloor),
        flyPoint: tupleToLocatorNullable(raw.flyPoint),
        color: raw.color,
        weather: raw.weather,
        bgm: raw.bgm
    };
    gameMap.setAttachedData(MAP_ATTACHED_DATA_KEY, data);
    return data;
}

/**
 * 获取地图上的楼层附着数据
 * @param gameMap 地图实例
 */
export function getMapAttachedData(
    gameMap: IGameMap
): IMapAttachedData | undefined {
    return gameMap.getAttachedData<IMapAttachedData>(MAP_ATTACHED_DATA_KEY);
}
