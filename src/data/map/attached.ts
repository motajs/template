import { tupleToLocatorNullable } from '@motajs/common';
import { IGameMap } from '@user/data-base';
import { IMapRawData, shouldReplay } from '@user/data-common';
import { IMapAttachedData, ISaveableMapAttachedData } from './types';

/** 地图附着数据的存储键 */
export const MAP_ATTACHED_DATA_KEY = '@template/map-data';

class SaveableMapAttachedData implements ISaveableMapAttachedData {
    /** 当前楼层附着数据 */
    private data: IMapAttachedData;

    constructor(
        private readonly gameMap: IGameMap,
        initial: IMapAttachedData
    ) {
        this.data = initial;
    }

    getData(): IMapAttachedData {
        return this.data;
    }

    @shouldReplay('Setting map attached data field should be replayed.')
    setField<K extends keyof IMapAttachedData>(
        key: K,
        value: IMapAttachedData[K]
    ): void {
        this.data = {
            ...this.data,
            [key]: value
        };
        this.gameMap.markDirty(true);
    }

    saveState(): IMapAttachedData {
        return structuredClone(this.data);
    }

    loadState(save: IMapAttachedData): void {
        this.data = structuredClone(save);
    }
}

/**
 * 根据地图原始数据生成并绑定可存档的楼层附着数据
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
        bgm: raw.bgm,
        cannotMove: raw.cannotMove
            ? structuredClone(raw.cannotMove)
            : undefined,
        cannotMoveIn: raw.cannotMoveIn
            ? structuredClone(raw.cannotMoveIn)
            : undefined
    };
    const holder = new SaveableMapAttachedData(gameMap, data);
    gameMap.setSaveableAttachedData(MAP_ATTACHED_DATA_KEY, holder);
    return data;
}

/**
 * 获取地图上的楼层附着数据
 * @param gameMap 地图实例
 */
export function getMapAttachedData(
    gameMap: IGameMap
): IMapAttachedData | undefined {
    const holder = gameMap.getSaveableAttachedData<ISaveableMapAttachedData>(
        MAP_ATTACHED_DATA_KEY
    );
    return holder?.getData();
}

/**
 * 修改地图上的楼层附着数据字段，修改会标记地图为脏并随存档持久化
 * @param gameMap 地图实例
 * @param key 字段名称
 * @param value 目标值
 */
export function setMapAttachedField<K extends keyof IMapAttachedData>(
    gameMap: IGameMap,
    key: K,
    value: IMapAttachedData[K]
): boolean {
    const holder = gameMap.getSaveableAttachedData<ISaveableMapAttachedData>(
        MAP_ATTACHED_DATA_KEY
    );
    if (!holder) return false;
    holder.setField(key, value);
    return true;
}
