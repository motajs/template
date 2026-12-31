import { IClientPluginDefine } from '@user/client-modules';
import { ISaveableContent } from '@user/data-common';

/** 渲染端 WebGL2 光照插件 ID */
export const CLIENT_LIGHT_PLUGIN_ID = 'client-light-plugin';

/** 单层同时支持的最大点光源数量（对应着色器 UBO 容量） */
export const MAX_LIGHT_COUNT = 32;

/** 归一化 RGBA 颜色元组（各分量范围 0 到 1） */
export type LightRgba = readonly [r: number, g: number, b: number, a: number];

/** 光照颜色输入（支持 CSS 颜色字符串或 0..1 归一化四元组） */
export type LightColorInput = string | LightRgba;

/** 点光源静态或运行时配置（坐标与半径统一采用地图格坐标） */
export interface IPointLightConfig {
    /** 光源唯一标识（用于后续修改或删除） */
    readonly id: string;
    /** 光源横坐标（地图格坐标，如 2.5 表示第 2 格中心）；`followHero` 为 true 时可省略 */
    readonly x?: number;
    /** 光源纵坐标（地图格坐标，如 2.5 表示第 2 格中心）；`followHero` 为 true 时可省略 */
    readonly y?: number;
    /** 是否跟随勇士视觉中心，默认 false */
    readonly followHero?: boolean;
    /** 跟随勇士时的横向格偏移，默认 0 */
    readonly offsetX?: number;
    /** 跟随勇士时的纵向格偏移，默认 0 */
    readonly offsetY?: number;
    /** 最大照射半径（单位：地图格） */
    readonly radius: number;
    /** 开始衰减的满亮内半径（单位：地图格），默认 `radius * 0.25` */
    readonly innerRadius?: number;
    /** 光源染色与叠加权重（支持 CSS 颜色或 `[r,g,b,a]`，透明色表示纯驱散暗幕不染色） */
    readonly color?: LightColorInput;
    /** 光源强度倍率，默认 1 */
    readonly intensity?: number;
    /** 是否受墙体遮挡，默认 true；设为 false 即普通圆形光 */
    readonly occluded?: boolean;
    /** 光源高度（以墙高 1.0 为单位）：<= 1 为贴地长影，> 1 为高射光，默认 0.5 */
    readonly height?: number;
    /** 丁达尔体积散射强度（0 到 1），默认 0 关闭 */
    readonly tyndall?: number;
    /** 是否作为跨层全局光源生效，默认 false */
    readonly global?: boolean;
}

/** 修改点光源参数时的局部补丁 */
export interface IPointLightPatch {
    readonly x?: number;
    readonly y?: number;
    readonly followHero?: boolean;
    readonly offsetX?: number;
    readonly offsetY?: number;
    readonly radius?: number;
    readonly innerRadius?: number;
    readonly color?: LightColorInput;
    readonly intensity?: number;
    readonly occluded?: boolean;
    readonly height?: number;
    readonly tyndall?: number;
}

/** 单个楼层的光照环境配置 */
export interface IFloorLightConfig {
    /** 是否启用光照后处理 */
    readonly enabled: boolean;
    /** 环境暗幕颜色与暗度（归一化 RGBA） */
    readonly ambient: LightRgba;
    /** 光线浸入遮挡墙体边缘的像素深度，默认 4 */
    readonly immerse: number;
    /** 阴影与体积光柔化模糊半径（像素），0 表示关闭模糊，默认 3 */
    readonly blur: number;
}

/** 设置环境光时的可选参数 */
export interface ISetAmbientOptions {
    /** 目标楼层 id，省略时作用于当前所在楼层 */
    readonly floorId?: string;
    /** 是否启用光照；不传时若环境色透明且无灯则自动按 alpha > 0 推断 */
    readonly enabled?: boolean;
    /** 光线浸入遮挡墙体边缘的像素深度 */
    readonly immerse?: number;
    /** 阴影与体积光柔化模糊半径（像素） */
    readonly blur?: number;
    /** 渐变过渡时长（毫秒），默认 0 立即生效 */
    readonly time?: number;
}

/** 修改点光源时的可选过渡参数 */
export interface IModifyLightOptions {
    /** 目标楼层 id，省略时先查当前层再查全局光源 */
    readonly floorId?: string;
    /** 渐变过渡时长（毫秒），默认 0 立即生效 */
    readonly time?: number;
}

/** 图块自动绑定光源模板（自动填充坐标为图块中心 `x + 0.5, y + 0.5`） */
export type ITileLightTemplate = Omit<
    IPointLightConfig,
    'id' | 'x' | 'y' | 'followHero' | 'offsetX' | 'offsetY' | 'global'
>;

/** 供 WebGL2 渲染器读取的规范化光源运行态数据 */
export interface IResolvedPointLight {
    readonly x: number;
    readonly y: number;
    readonly innerRadius: number;
    readonly radius: number;
    readonly color: LightRgba;
    readonly intensity: number;
    readonly occluded: boolean;
    readonly height: number;
    readonly tyndall: number;
}

/** 序列化单个光源存档条目 */
export interface ISerializedPointLight {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly followHero: boolean;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly radius: number;
    readonly innerRadius: number;
    readonly color: LightRgba;
    readonly intensity: number;
    readonly occluded: boolean;
    readonly height: number;
    readonly tyndall: number;
}

/** 序列化单层光照存档 */
export interface IFloorLightSave {
    readonly enabled: boolean;
    readonly ambient: LightRgba;
    readonly immerse: number;
    readonly blur: number;
    readonly lights: readonly ISerializedPointLight[];
}

/** 光照插件完整存档结构 */
export interface ILightSaveData {
    readonly floors: Readonly<Record<string, IFloorLightSave>>;
    readonly globalLights: readonly ISerializedPointLight[];
}

//#region 动态事件参数类型

export interface ISetLightAmbientEventParam {
    /** 环境暗幕颜色（CSS 字符串或归一化 RGBA 数组），空串/transparent 且不指定 enabled 时关闭当前层光照 */
    readonly color?: LightColorInput;
    /** 目标楼层 id，默认当前楼层 */
    readonly floorId?: string;
    /** 显式指定是否启用光照 */
    readonly enabled?: boolean;
    /** 浸墙深度（像素） */
    readonly immerse?: number;
    /** 柔化模糊半径（像素） */
    readonly blur?: number;
    /** 渐变时长（毫秒） */
    readonly time?: number;
    /** 是否在后台异步执行渐变 */
    readonly async?: boolean;
}

export interface IAddLightEventParam extends IPointLightConfig {
    /** 目标楼层 id，默认当前楼层（`global: true` 时忽略） */
    readonly floorId?: string;
}

export interface IModifyLightEventParam extends IPointLightPatch {
    /** 要修改的光源 id */
    readonly id: string;
    /** 目标楼层 id，默认当前楼层 */
    readonly floorId?: string;
    /** 渐变时长（毫秒） */
    readonly time?: number;
    /** 是否在后台异步执行渐变 */
    readonly async?: boolean;
}

export interface IRemoveLightEventParam {
    /** 要移除的光源 id */
    readonly id: string;
    /** 目标楼层 id，默认当前楼层 */
    readonly floorId?: string;
}

export interface IClearLightsEventParam {
    /** 目标楼层 id，默认当前楼层 */
    readonly floorId?: string;
    /** 是否连同环境暗幕一起关闭，默认 true */
    readonly disable?: boolean;
    /** 是否同时清理跨层全局光源，默认 false */
    readonly includeGlobal?: boolean;
}

//#endregion

/** 客户端光照控制器接口 */
export interface IClientLightController extends ISaveableContent<ILightSaveData> {
    /** 设置指定楼层（默认当前层）的环境暗幕、浸墙深度与模糊半径，支持平滑过渡 */
    setAmbient(
        color: LightColorInput | undefined,
        options?: ISetAmbientOptions
    ): Promise<void>;

    /** 添加或覆盖指定 id 的点光源 */
    addLight(config: IPointLightConfig, floorId?: string): void;

    /** 修改已存在点光源的参数，支持平滑过渡 */
    modifyLight(
        id: string,
        patch: IPointLightPatch,
        options?: IModifyLightOptions
    ): Promise<void>;

    /** 移除指定 id 的点光源 */
    removeLight(id: string, floorId?: string): boolean;

    /** 清空指定楼层光源（可选同时关闭该层光照或清空全局光源） */
    clearLights(
        floorId?: string,
        disable?: boolean,
        includeGlobal?: boolean
    ): void;

    /** 为指定图块 id 或图块数字绑定自动光源模板（切层或图块变更时自动生成/移除） */
    bindTileLight(tile: number | string, template: ITileLightTemplate): void;

    /** 解除指定图块的自动光源绑定 */
    unbindTileLight(tile: number | string): void;

    /** 读取指定楼层当前环境配置快照 */
    getFloorConfig(floorId?: string): Readonly<IFloorLightConfig> | null;

    /** 立即清空全部运行时光源与楼层配置（重开游戏时调用） */
    reset(): void;

    /** 释放 WebGL2 资源与全部监听钩子 */
    destroy(): void;
}

/** 客户端 WebGL2 光照插件接口 */
export interface IClientLightPlugin extends IClientPluginDefine {
    /** 光照控制器实例 */
    readonly light: IClientLightController;
}
