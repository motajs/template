// 本文件为数据端业务配置文件，用于集中管理游戏规则、伤害计算与寻路权重常量，作者可按需修改。

//#region 显伤与战斗规则

/** 影响怪物战斗伤害与地图伤害计算的全局标志位集合；变动时会自动触发显伤重算 */
export const DAMAGE_AFFECTING_FLAGS: ReadonlySet<PropertyKey> = new Set([
    'enableNegativeDamage',
    'betweenDamageMax',
    'currHatred',
    'curse',
    'lavaDamage',
    'alwaysShowBook',
    'zoneSquare',
    'skill',
    'tianlian',
    'baichan',
    'baichan2',
    'tianlian2',
    'qingxu1',
    'qingxu2',
    'qingxu3',
    'glx01'
]);

/** 二倍斩每次战斗消耗的魔力值 */
export const DOUBLE_STRIKE_MANA_COST = 5;

//#endregion

//#region 自动寻路配置

/** 寻路默认视为终端格的切层/传送类图块 id 集合（未开启 ignoreChangeFLoor 时自动绕开） */
export const TERMINAL_FLOOR_TILE_IDS: ReadonlySet<string> = new Set([
    'upFloor',
    'downFloor',
    'portal',
    'starPortal',
    'upPortal',
    'downPortal',
    'leftPortal',
    'rightPortal'
]);

/** 寻路途经道具/资源格的默认附加代价，使寻路优先绕开可拾取资源并触发瞬移 */
export const RESOURCE_DETOUR_COST = 200;

/** 寻路途经事件、地图伤害、冰面等交互格的默认附加代价，避免误触并优先走空地瞬移 */
export const EVENT_DETOUR_COST = 500;

/** 启用血瓶绕路时，给加血拾取道具格赋予的强绕路代价 */
export const POTION_DETOUR_COST = 1000;

//#endregion
