import { ITileLocator } from '@motajs/common';
import { FaceDirection, ISaveableContent } from '@user/data-common';

export interface IMapAttachedData {
    /** 是否允许传送至此楼层 */
    readonly canFlyTo: boolean;
    /** 是否允许从本楼层传送出去 */
    readonly canFlyFrom: boolean;
    /** 是否允许使用快捷商店 */
    readonly canUseQuickShop: boolean;
    /** 是否禁止在浏览地图中查看本楼层 */
    readonly cannotViewMap: boolean;
    /** 是否禁止在此楼层瞬移 */
    readonly cannotMoveDirectly: boolean;
    /** 是否为地下层 */
    readonly underGround: boolean;
    /** 上楼点坐标 */
    readonly upFloor: ITileLocator | null;
    /** 下楼点坐标 */
    readonly downFloor: ITileLocator | null;
    /** 楼传落点坐标 */
    readonly flyPoint: ITileLocator | null;
    /** 默认画面色调 RGBA */
    readonly color?: string;
    /** 楼层天气配置 */
    readonly weather?: readonly [string, number];
    /** 本层背景音乐 */
    readonly bgm?: string;
    /** 坐标级禁止离开方向映射，键为 `"x,y"` */
    readonly cannotMove?: Readonly<Record<string, readonly FaceDirection[]>>;
    /** 坐标级禁止进入方向映射，键为 `"x,y"` */
    readonly cannotMoveIn?: Readonly<Record<string, readonly FaceDirection[]>>;
}

export interface ISaveableMapAttachedData extends ISaveableContent<IMapAttachedData> {
    /**
     * 获取当前的楼层附着数据
     */
    getData(): IMapAttachedData;

    /**
     * 修改楼层附着数据的单个字段
     * @param key 字段名称
     * @param value 目标值
     */
    setField<K extends keyof IMapAttachedData>(
        key: K,
        value: IMapAttachedData[K]
    ): void;
}
