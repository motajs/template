import { SelectKey } from '@motajs/common';
import {
    EventTrigger,
    FaceDirection,
    IEnemyAttr,
    ObjectMoveStep
} from '@user/data-common';
import { Statement } from '@motajs/anon-tokyo';

//#region 地图与门控制

export interface ISetBlockEventParam {
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** 要设置为的图块数字或 id */
    readonly tile: number | string;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 可选目标图层别名，默认使用事件层 */
    readonly layer?: string;
}

export interface IAnimateSetBlockEventParam extends ISetBlockEventParam {
    /** 渐变时长（毫秒），默认 500；<= 0 时等价于立即 setBlock */
    readonly time?: number;
    /** 是否在后台异步执行渐变 */
    readonly async?: boolean;
}

export interface ISetBgFgBlockEventParam {
    /** 目标图层别名，如 bg、bg2、fg、fg2 */
    readonly layer: string;
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** 要设置为的图块数字或 id */
    readonly tile: number | string;
    /** 可选目标楼层 id */
    readonly floorId?: string;
}

export interface IMoveBlockEventParam {
    /** 起始横坐标 */
    readonly x: number;
    /** 起始纵坐标 */
    readonly y: number;
    /** 移动步骤 */
    readonly steps: readonly ObjectMoveStep[];
    /** 是否保留图块的图块事件 */
    readonly keepEvent?: boolean;
    /** 移动结束后是否保留图块在终点，默认 true；false 时移动完直接移除不覆盖终点图块 */
    readonly keep?: boolean;
    /** 是否仅在目标位置安全时转回静态图块 */
    readonly safe?: boolean;
    /** 可选每步移动时长（毫秒） */
    readonly time?: number;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IJumpBlockEventParam {
    /** 起始横坐标 */
    readonly x: number;
    /** 起始纵坐标 */
    readonly y: number;
    /** 目标横坐标 */
    readonly toX: number;
    /** 目标纵坐标 */
    readonly toY: number;
    /** 是否使用相对坐标 */
    readonly rel?: boolean;
    /** 可选跳跃时长（毫秒） */
    readonly time?: number;
    /** 是否保留图块的图块事件 */
    readonly keepEvent?: boolean;
    /** 移动结束后是否保留图块在终点，默认 true；false 时移动完直接移除不覆盖终点图块 */
    readonly keep?: boolean;
    /** 是否仅在目标位置安全时转回静态图块 */
    readonly safe?: boolean;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IRemoveBlockEventParam {
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** 是否一并删除动态图块 */
    readonly dynamic?: boolean;
    /** 是否同时清除该坐标的点事件 */
    readonly clearEvent?: boolean;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 可选目标图层别名，默认使用事件层 */
    readonly layer?: string;
}

export interface ITurnBlockEventParam {
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** 目标朝向 */
    readonly direction: FaceDirection;
    /** 可选目标楼层 id */
    readonly floorId?: string;
}

export interface IOpenDoorEventParam {
    /** 门横坐标 */
    readonly x: number;
    /** 门纵坐标 */
    readonly y: number;
    /** 是否校验并消耗对应钥匙，默认 false（事件强制开门） */
    readonly needKey?: boolean;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface ICloseDoorEventParam {
    /** 门横坐标 */
    readonly x: number;
    /** 门纵坐标 */
    readonly y: number;
    /** 门图块数字或 id */
    readonly tile: number | string;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface ISetBlockOpacityEventParam {
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** 目标不透明度（0 到 1） */
    readonly opacity: number;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 可选目标图层别名，默认使用事件层 */
    readonly layer?: string;
}

export interface IShowHideBlockEventParam {
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** hide 时是否彻底删除图块而非置不透明度为 0，默认 false */
    readonly remove?: boolean;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 可选目标图层别名，默认使用事件层 */
    readonly layer?: string;
}

export interface ILayerVisibleEventParam {
    /** 目标图层别名，如 bg、bg2、fg、fg2 */
    readonly layer: string;
    /** 可选目标楼层 id */
    readonly floorId?: string;
}

export interface IReplaceBlockEventParam {
    /** 待替换的源图块数字或 id */
    readonly from: number | string;
    /** 替换后的目标图块数字或 id（0 或空字符串表示移除） */
    readonly to: number | string;
    /** 可选目标楼层 id，默认当前楼层 */
    readonly floorId?: string;
    /** 可选目标图层别名，默认使用事件层 */
    readonly layer?: string;
}

export interface ISetFloorActiveEventParam {
    /** 目标楼层 id */
    readonly floorId: string;
    /** 是否激活该楼层（激活后进入存档与楼层活跃列表） */
    readonly active: boolean;
}

export interface ISetAreaActiveEventParam {
    /** 所属分区的任意楼层 id */
    readonly floorId: string;
    /** 是否激活该分区内全部楼层 */
    readonly active: boolean;
}

export interface IFloorImgVisibleEventParam {
    /** 按坐标横坐标匹配（可选） */
    readonly x?: number;
    /** 按坐标纵坐标匹配（可选） */
    readonly y?: number;
    /** 按图片名称匹配（可选） */
    readonly name?: string;
    /** 可选目标楼层 id */
    readonly floorId?: string;
}

//#endregion

//#region 玩家控制

export interface IMoveHeroEventParam {
    /** 移动步骤 */
    readonly steps: readonly ObjectMoveStep[];
    /** 可选每步移动时长（毫秒） */
    readonly time?: number;
    /** 是否忽略地形与事件强制移动，默认为 true；设为 false 时按普通移动校验通行并触发事件 */
    readonly ignoreTerrain?: boolean;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IStepHeroEventParam {
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IJumpHeroEventParam {
    /** 目标横坐标 */
    readonly x: number;
    /** 目标纵坐标 */
    readonly y: number;
    /** 是否使用相对坐标 */
    readonly rel?: boolean;
    /** 可选跳跃时长（毫秒） */
    readonly time?: number;
    /** 是否忽略地形与事件强制跳跃，默认为 true */
    readonly ignoreTerrain?: boolean;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IChangePosEventParam {
    /** 目标横坐标 */
    readonly x: number;
    /** 目标纵坐标 */
    readonly y: number;
    /** 可选目标朝向 */
    readonly direction?: FaceDirection;
}

export interface IChangeFloorEventParam {
    /** 目标楼层 id，支持相对别名 `:before`（上一层）、`:next`（下一层）、`:now`（当前层） */
    readonly floorId: string;
    /** 目标横坐标（指定 stair 或省略时自动推算） */
    readonly x?: number;
    /** 目标纵坐标（指定 stair 或省略时自动推算） */
    readonly y?: number;
    /** 未显式指定坐标时，自动落点到目标楼层对应的楼梯位置 */
    readonly stair?: 'upFloor' | 'downFloor';
    /** 可选目标朝向，不填保持当前朝向 */
    readonly direction?: FaceDirection;
    /** 可选单次切层过渡动画时长（毫秒，0 表示跳过过渡），缺省使用系统设置 */
    readonly time?: number;
}

export interface IUseItemEventParam {
    /** 道具图块数字或字符串 id */
    readonly item: number | string;
    /** 是否不计入录像，事件内调用默认 true */
    readonly noRoute?: boolean;
}

export interface ILoadEquipEventParam {
    /** 装备实例 uid，与 item 二选一，优先使用 uid */
    readonly uid?: number;
    /** 装备图块数字或 id，未填 uid 时取该类型首个装备实例 */
    readonly item?: number | string;
    /** 目标装备槽索引或名称 */
    readonly slot: number | string;
    /** 已装备在其他槽位时是否自动卸下，默认 true */
    readonly autoUnload?: boolean;
}

export interface IUnloadEquipEventParam {
    /** 要卸下的装备槽索引 */
    readonly slot: number;
}

//#endregion

//#region 战斗、怪物、商店与全局状态

export interface IBattleEventParam {
    /** 怪物图块数字或 id（未指定坐标时按模板创建独立怪物战斗） */
    readonly enemy?: number | string;
    /** 地图上的怪物横坐标（与 y 同时填写时按当前楼层视图战斗） */
    readonly x?: number;
    /** 地图上的怪物纵坐标 */
    readonly y?: number;
    /** 是否强制战斗（跳过战败保护），默认 true */
    readonly force?: boolean;
}

export interface ISetEnemyEventParam {
    /** 目标怪物图块数字或 id */
    readonly enemy: number | string;
    /** 直接覆写的属性键值 */
    readonly attr?: Partial<IEnemyAttr>;
    /** 增量修改的数值属性键值 */
    readonly add?: Partial<Record<SelectKey<IEnemyAttr, number>, number>>;
    /** 修改怪物特殊属性（清空、添加/覆盖或移除） */
    readonly special?: {
        /** 是否先清空怪物已有全部特殊属性，默认 false */
        readonly clear?: boolean;
        /** 要添加或覆写的特殊属性 `[code, value?]` */
        readonly add?: readonly (readonly [number, unknown?])[];
        /** 要移除的特殊属性编号列表 */
        readonly remove?: readonly number[];
    };
}

export interface IDisableShopEventParam {
    /** 商店 id */
    readonly id: string;
    /** 是否启用商店，默认 false（禁用） */
    readonly enabled?: boolean;
}

export type SetValueOperator = '=' | '+=' | '-=' | '*=' | '/=' | '%=';

export interface ISetValueEventParam {
    /** 目标键名：支持 `status:<属性名>`、`item:<道具id>`、`flag:<键名>` 或直接填 Flag 键名 */
    readonly name: string;
    /** 赋值或运算的右值 */
    readonly value: unknown;
    /** 运算符，默认 `'='` */
    readonly operator?: SetValueOperator;
}

export interface ISetGlobalValueEventParam {
    /** 全局变量键名 */
    readonly key: string;
    /** 要设置的值 */
    readonly value: unknown;
}

export interface ISetGlobalFlagEventParam {
    /** 全局开关键名 */
    readonly key: string;
    /** 开关布尔值 */
    readonly value: boolean;
}

export interface ISetFloorEventParam {
    /** 要修改的楼层字段名（支持 title/ratio/background 及楼层附着字段如 bgm、canFlyTo 等） */
    readonly name: string;
    /** 目标值 */
    readonly value: unknown;
    /** 可选目标楼层 id，不填默认当前楼层 */
    readonly floorId?: string;
}

export interface IShowHideStatusBarEventParam {
    /** 隐藏状态栏时是否一并隐藏底部工具栏（写入 flags.hideToolbox） */
    readonly toolbox?: boolean;
}

export interface IRandEventParam {
    /** 正整数上限（不含），省略或 <= 0 时返回 `[0, 1)` 浮点数 */
    readonly max?: number;
    /** 可选写入的 flag 键名 */
    readonly flagKey?: string;
}

export interface IForbidSaveEventParam {
    /** 是否禁止存档 */
    readonly forbid: boolean;
}

//#endregion

//#region 事件与异步控制

export interface IInsertEventsEventParam {
    /** 事件 id 顺序 */
    readonly ids: readonly string[];
    /** 透传给子事件的自定义参数对象 */
    readonly custom?: Record<string, unknown>;
}

export type IInsertEventEventParam =
    | Statement[]
    | {
          readonly statements: Statement[];
          /** 透传给子事件的自定义参数对象 */
          readonly custom?: Record<string, unknown>;
      };

export interface ITriggerEventParam {
    /** 目标横坐标 */
    readonly x: number;
    /** 目标纵坐标 */
    readonly y: number;
    /** 触发器类型，默认 EventTrigger.OnTouch */
    readonly trigger?: EventTrigger;
    /** 可选目标楼层 id */
    readonly floorId?: string;
    /** 可选目标图层别名，默认使用事件层 */
    readonly layer?: string;
}

export interface ISleepEventParam {
    /** 延时时长（毫秒） */
    readonly time: number;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
    /** 为 true 时不可通过按住 Ctrl 快进跳过 */
    readonly noSkip?: boolean;
}

export interface IWaitAsyncEventParam {
    /** 为 true 时不等待后台播放的动画（animate）任务 */
    readonly excludeAnim?: boolean;
    /** 为 true 时一并等待当前正在播放的音效结束 */
    readonly includeSound?: boolean;
}

export interface IStopAsyncEventParam {}

//#endregion
