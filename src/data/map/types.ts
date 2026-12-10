import { ITileLocator } from '@motajs/common';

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
    // TODO: 天气系统还未重构完成
    readonly weather?: readonly [string, number];
    /** 本层背景音乐 */
    readonly bgm?: string;
}
