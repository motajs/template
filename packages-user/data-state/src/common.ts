import { SelectKey } from '@motajs/common';
import { IMapAreaInterval, MapArea } from '@user/data-base';
import { FaceDirection, IHeroAttr } from '@user/data-common';

//#region 数据端主配置

export interface ICoreStateContentDefaultConfig {
    /** 怪物默认对象路径 */
    readonly enemyDefault: string;
    /** 道具默认对象路径 */
    readonly itemDefault: string;
    /** 地图默认对象路径 */
    readonly mapDefault: string;
    /** 图块默认对象路径 */
    readonly tileDefault: string;
}

export interface ICoreStateContentConfig {
    /** 配置的默认对象配置路径 */
    readonly defaults: ICoreStateContentDefaultConfig;
    /** 地图文件夹路径 */
    readonly mapsDir: string;
    /** 需要加载的地图列表文件的文件路径 */
    readonly mapListDir: string;
    /** 事件分组文件夹路径 */
    readonly eventsDir?: string;
    /** 需要加载的事件分组列表文件路径 */
    readonly eventListDir?: string;
    /** 怪物数据文件路径 */
    readonly enemyDir: string;
    /** 道具数据文件路径 */
    readonly itemDir: string;
    /** 道具效果文件路径 */
    readonly itemEffectDir: string;
    /** 图库数据文件路径 */
    readonly tileDir: string;
}

export interface ICoreStateHeroInitConfig<T> {
    /** 勇士的初始横坐标 */
    readonly x: number;
    /** 勇士的初始纵坐标 */
    readonly y: number;
    /** 勇士的初始朝向，默认朝下 */
    readonly direction?: FaceDirection;
    /** 勇士初始所在楼层 */
    readonly floorId: string;
    /** 勇士的初始装备栏 */
    readonly equipSlots: string[];
    /** 勇士的初始属性 */
    readonly attribute: Readonly<T>;
}

export const enum ShopCurrency {
    /** 使用金币（money）结算 */
    Money = 'money',
    /** 使用经验（exp）结算 */
    Exp = 'exp'
}

export interface ICoreStateShopInitConfig {
    /** 该商店的 id */
    readonly id: string;
    /** 商店显示名称，可选 */
    readonly name?: string;
    /** 初始状态下该商店是否启用 */
    readonly enabled: boolean;
    /** 结算货币类型，默认金币 */
    readonly currency?: ShopCurrency;
    /** 商店初始状态下拥有的库存 `[itemNum, count]` */
    readonly items: [number, number][];
    /** 商店初始价格配置 `[itemNum, buyPrice, sellPrice]`，可选 */
    readonly prices?: [number, number, number][];
}

export const enum QuickShopTargetType {
    /** 打开道具买卖商店 UI */
    Shop,
    /** 触发公共事件商店 */
    Event
}

export interface ICoreStateQuickShopInitConfig {
    /** 快捷商店条目 id */
    readonly id: string;
    /** 快捷商店列表中的显示标题 */
    readonly title: string;
    /** 条目类型：道具商店或公共事件商店 */
    readonly type: QuickShopTargetType;
    /** 目标 id：当 `type === QuickShopTargetType.Shop` 时为商店 id，当 `type === QuickShopTargetType.Event` 时为事件 id */
    readonly target: string;
    /** 初始是否启用 */
    readonly enabled: boolean;
}

export interface ICoreStateLevelUpEntry {
    /** 达到该等级所需的经验值 */
    readonly need: number;
    /** 该等级对应的称号文本，可选 */
    readonly title?: string;
    /** 升级时自动增加的勇士数值属性，可选 */
    readonly add?: Partial<Record<SelectKey<IHeroAttr, number>, number>>;
    /** 升级时触发的事件 id，可选 */
    readonly event?: string;
    /** 升级时是否扣除 `need` 对应的经验值，默认 false */
    readonly clear?: boolean;
}

export interface ICoreStateInitConfig {
    /** 初始事件 id，游戏开始时将在执行完毕此事件后正式开始 */
    readonly startEvent: string;
    /** 确定性随机数初始种子（可选） */
    readonly seed?: number;
    /** 勇士初始状态，包含起始位置、初始属性等 */
    readonly hero: ICoreStateHeroInitConfig<IHeroAttr>;
    /** 商店初始状态 */
    readonly shop: ICoreStateShopInitConfig[];
    /** 快捷商店初始列表（可选） */
    readonly quickShops?: ICoreStateQuickShopInitConfig[];
}

export interface ICoreStateFlagConfig {
    /** 楼层传送是否要求在楼梯边才能使用 */
    readonly flyNearStair: boolean;
    /** 楼层传送是否为平面塔模式，即传送时会传送至上一次离开此位置的位置而非楼梯口 */
    readonly flyRecordLocation: boolean;
    /** 道具在首次拾取时是否显示其文字说明 */
    readonly itemHint: boolean;
    /** 是否启用负伤机制，开启后怪物总伤害可以变为负值 */
    readonly enableNegativeDamage: boolean;
    /** 是否限制夹击最高伤害为两夹击怪物中伤害最高者 */
    readonly betweenDamageMax: boolean;
    /** 是否启用轻按机制，即可以按下空格来拾取玩家四周的物品 */
    readonly enablePick: boolean;
    /** 若在寻路时需要穿过楼梯，是否允许穿越 */
    readonly ignoreChangeFLoor: boolean;
    /** 若继续前进会导致勇士受到地图伤害而死亡，是否允许前进 */
    readonly allowDeadZone: boolean;
    /** 是否允许点击瞬移 */
    readonly enableTeleport: boolean;
    /** 是否开启录像折叠，这可以使走路的录像大幅减少，但可能导致某些机制出错，可查看文档详细了解 */
    readonly enableRouteFolding: boolean;
    /** 是否开启瞬移合并机制，开启后，连续瞬移会在录像中合并为单次瞬移，但可能导致某些机制出错 */
    readonly enableTeleportMerge: boolean;
}

export interface ICoreStateLevelChooseConfig {
    /** 显示在标题界面的难度名称 */
    readonly title: string;
    /** 难度的唯一标识符 */
    readonly name: string;
    /** 难度编号 */
    readonly hard: number;
    /** 标题按钮高亮颜色（CSS 颜色字符串） */
    readonly color: string;
    /** 选择该难度时执行的事件 id，可选 */
    readonly event?: string;
}

export interface ICoreStateCoreConfig {
    /** 游戏的唯一标识符 */
    readonly name: string;
    /** 呈现给玩家的游戏名称 */
    readonly title: string;
    /** 游戏版本号，仅呈现作用，对游戏本身没有任何影响 */
    readonly version: string;
    /** 标题界面可选的难度列表 */
    readonly levelChoose: ICoreStateLevelChooseConfig[];
    /** 经验升级配置表（可选） */
    readonly levelUp?: ICoreStateLevelUpEntry[];
    /** 地图分区配置（支持单分区的一维区间数组，或多分区时的二维区间数组） */
    readonly floorAreas: (IMapAreaInterval | MapArea)[];
    /** 游戏数据配置 */
    readonly content: ICoreStateContentConfig;
    /** 游戏的初始状态数据 */
    readonly init: ICoreStateInitConfig;
    /** 游戏的全局设置 */
    readonly flag: ICoreStateFlagConfig;
}

//#endregion
