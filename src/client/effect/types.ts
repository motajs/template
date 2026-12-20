import { Ref } from 'vue';
import { ISaveableContent } from '@user/data-common';

export const enum VibrateDirection {
    /** 水平与竖直双向震动 */
    Both,
    /** 仅水平方向震动 */
    Horizontal,
    /** 仅竖直方向震动 */
    Vertical
}

export interface IScreenEffectController {
    /** 当前幕布颜色 */
    readonly curtainColor: Ref<string>;
    /** 当前幕布不透明度（0 到 1） */
    readonly curtainAlpha: Ref<number>;
    /** 当前闪屏颜色 */
    readonly flashColor: Ref<string>;
    /** 当前闪屏不透明度（0 到 1） */
    readonly flashAlpha: Ref<number>;
    /** 当前震屏水平偏移（像素） */
    readonly vibrateOffsetX: Ref<number>;
    /** 当前震屏竖直偏移（像素） */
    readonly vibrateOffsetY: Ref<number>;

    /**
     * 设置画面色调幕布，支持按指定时长平滑过渡
     * @param color 幕布颜色（CSS 颜色字符串）
     * @param alpha 目标不透明度（0 到 1）
     * @param time 过渡时长（毫秒），默认 0 表示立即生效
     */
    setCurtain(color: string, alpha: number, time?: number): Promise<void>;

    /**
     * 立即中止当前进行中的幕布过渡动画
     */
    stopCurtain(): void;

    /**
     * 执行画面闪屏效果
     * @param color 闪屏颜色（CSS 颜色字符串）
     * @param alpha 闪屏峰值不透明度（0 到 1）
     * @param time 单次闪屏总时长（毫秒）
     * @param times 闪屏次数，默认 1
     */
    screenFlash(
        color: string,
        alpha: number,
        time: number,
        times?: number
    ): Promise<void>;

    /**
     * 立即中止当前闪屏并清零闪屏不透明度
     */
    stopFlash(): void;

    /**
     * 执行画面震动效果
     * @param time 震动持续时长（毫秒）
     * @param intensity 震动最大幅度（像素），默认 4
     * @param direction 震动方向，默认双向
     */
    vibrate(
        time: number,
        intensity?: number,
        direction?: VibrateDirection
    ): Promise<void>;

    /**
     * 立即中止当前震动并复位偏移
     */
    stopVibrate(): void;

    /**
     * 重置全部画面效果（清零幕布、闪屏与震动偏移）
     */
    reset(): void;

    /**
     * 销毁控制器并解绑激励源
     */
    destroy(): void;
}

export interface IMapViewportEventController {
    /** 当前视口左上角水平偏移（像素） */
    readonly offsetX: number;
    /** 当前视口左上角竖直偏移（像素） */
    readonly offsetY: number;

    /**
     * 设置地图视口位置，支持按指定时长平滑过渡
     * @param x 目标横坐标（默认格子坐标，pixel 为 true 时为像素坐标）
     * @param y 目标纵坐标（默认格子坐标，pixel 为 true 时为像素坐标）
     * @param time 过渡时长（毫秒），默认 0 表示立即生效
     * @param relative 是否为相对当前视口的偏移量，默认 false
     * @param pixel 坐标单位是否为像素，默认 false（按地图格子尺寸换算）
     */
    setViewport(
        x: number,
        y: number,
        time?: number,
        relative?: boolean,
        pixel?: boolean
    ): Promise<void>;

    /**
     * 立即中止当前进行中的视口平滑移动
     */
    stopViewport(): void;

    /**
     * 重置视口偏移至原点
     */
    reset(): void;

    /**
     * 销毁控制器并解绑激励源
     */
    destroy(): void;
}

export interface IImageOverlayCrop {
    /** 源图裁剪左上角横坐标 */
    readonly x: number;
    /** 源图裁剪左上角纵坐标 */
    readonly y: number;
    /** 源图裁剪宽度 */
    readonly w: number;
    /** 源图裁剪高度 */
    readonly h: number;
}

export interface IImageOverlayItem {
    /** 图片唯一编号 */
    readonly code: number | string;
    /** 贴图别名 */
    image: string;
    /** 是否挂载在地图渲染器内随摄像机移动 */
    onMap: boolean;
    /** 锚点横坐标（像素） */
    x: number;
    /** 锚点纵坐标（像素） */
    y: number;
    /** 显示宽度（像素） */
    width: number;
    /** 显示高度（像素） */
    height: number;
    /** 可选源图裁剪矩形 */
    crop?: IImageOverlayCrop;
    /** 水平锚点比例（0 到 1） */
    anchorX: number;
    /** 竖直锚点比例（0 到 1） */
    anchorY: number;
    /** 当前不透明度（0 到 1） */
    alpha: number;
    /** 当前旋转角度（角度制） */
    angle: number;
    /** 水平缩放比例 */
    scaleX: number;
    /** 竖直缩放比例 */
    scaleY: number;
    /** 绘制纵深层级 */
    zIndex: number;
}

export interface IImageOverlayItemSave {
    /** 图片唯一编号 */
    readonly code: number | string;
    /** 贴图别名 */
    readonly image: string;
    /** 是否挂载在地图渲染器内随摄像机移动 */
    readonly onMap: boolean;
    /** 锚点横坐标（像素） */
    readonly x: number;
    /** 锚点纵坐标（像素） */
    readonly y: number;
    /** 显示宽度（像素） */
    readonly width: number;
    /** 显示高度（像素） */
    readonly height: number;
    /** 可选源图裁剪矩形 */
    readonly crop?: IImageOverlayCrop;
    /** 水平锚点比例（0 到 1） */
    readonly anchorX: number;
    /** 竖直锚点比例（0 到 1） */
    readonly anchorY: number;
    /** 当前不透明度（0 到 1） */
    readonly alpha: number;
    /** 当前旋转角度（角度制） */
    readonly angle: number;
    /** 水平缩放比例 */
    readonly scaleX: number;
    /** 竖直缩放比例 */
    readonly scaleY: number;
    /** 绘制纵深层级 */
    readonly zIndex: number;
}

export interface IImageOverlaySave {
    /** 当前全部在屏覆盖层图片条目 */
    readonly items: readonly IImageOverlayItemSave[];
}

export interface IShowImageOptions {
    /** 图片唯一编号 */
    readonly code: number | string;
    /** 贴图别名 */
    readonly image: string;
    /** 初始横坐标（像素） */
    readonly x: number;
    /** 初始纵坐标（像素） */
    readonly y: number;
    /** 显示宽度（像素），缺省按裁剪宽度或原图宽度 */
    readonly width?: number;
    /** 显示高度（像素），缺省按裁剪高度或原图高度 */
    readonly height?: number;
    /** 源图裁剪矩形 */
    readonly crop?: IImageOverlayCrop;
    /** 锚点比例 `[ax, ay]`，默认 `[0, 0]` */
    readonly anchor?: readonly [number, number];
    /** 目标不透明度（0 到 1），默认 1 */
    readonly opacity?: number;
    /** 初始旋转角度（角度制），默认 0 */
    readonly angle?: number;
    /** 初始水平缩放比例，默认 1 */
    readonly scaleX?: number;
    /** 初始竖直缩放比例，默认与 scaleX 一致 */
    readonly scaleY?: number;
    /** 是否挂载在 `<map-render>` 内随地图摄像机移动，默认 false */
    readonly onMap?: boolean;
    /** 绘制纵深层级，缺省使用数字 code 或递增顺序 */
    readonly zIndex?: number;
    /** 淡入时长（毫秒），默认 0 表示立即显示 */
    readonly time?: number;
}

export interface IMoveImageOptions {
    /** 目标横坐标（像素），不传保持原值 */
    readonly x?: number;
    /** 目标纵坐标（像素），不传保持原值 */
    readonly y?: number;
    /** 目标宽度（像素），不传保持原值 */
    readonly width?: number;
    /** 目标高度（像素），不传保持原值 */
    readonly height?: number;
    /** 目标不透明度（0 到 1），不传保持原值 */
    readonly opacity?: number;
    /** 补间时长（毫秒），默认 0 表示立即生效 */
    readonly time?: number;
}

export interface IRotateImageOptions {
    /** 目标角度或增量角度（角度制） */
    readonly angle: number;
    /** 是否相对当前角度累加，默认 false */
    readonly relative?: boolean;
    /** 旋转中心锚点比例 `[ax, ay]`，缺省默认中心 `[0.5, 0.5]` */
    readonly anchor?: readonly [number, number];
    /** 补间时长（毫秒），默认 0 表示立即生效 */
    readonly time?: number;
}

export interface IScaleImageOptions {
    /** 目标水平缩放比例 */
    readonly scaleX: number;
    /** 目标竖直缩放比例，缺省与 scaleX 一致 */
    readonly scaleY?: number;
    /** 缩放中心锚点比例 `[ax, ay]`，缺省默认中心 `[0.5, 0.5]` */
    readonly anchor?: readonly [number, number];
    /** 补间时长（毫秒），默认 0 表示立即生效 */
    readonly time?: number;
}

export interface IImageOverlayController extends ISaveableContent<IImageOverlaySave> {
    /** 当前全部覆盖层图片条目列表（供渲染组件订阅） */
    readonly items: Ref<readonly IImageOverlayItem[]>;

    /**
     * 显示或替换指定编号的图片
     * @param options 图片显示参数
     */
    showImage(options: IShowImageOptions): Promise<void>;

    /**
     * 隐藏指定编号或全部图片
     * @param code 图片编号，缺省隐藏全部
     * @param time 淡出时长（毫秒），默认 0
     */
    hideImage(code?: number | string, time?: number): Promise<void>;

    /**
     * 平移、缩放尺寸或调整不透明度
     * @param code 图片编号
     * @param options 目标属性与时长
     */
    moveImage(code: number | string, options: IMoveImageOptions): Promise<void>;

    /**
     * 旋转指定编号的图片
     * @param code 图片编号
     * @param options 旋转角度、中心锚点与时长
     */
    rotateImage(
        code: number | string,
        options: IRotateImageOptions
    ): Promise<void>;

    /**
     * 缩放指定编号的图片
     * @param code 图片编号
     * @param options 缩放比例、中心锚点与时长
     */
    scaleImage(
        code: number | string,
        options: IScaleImageOptions
    ): Promise<void>;

    /**
     * 获取指定编号的当前图片状态快照
     * @param code 图片编号
     */
    getImage(code: number | string): Readonly<IImageOverlayItem> | null;

    /**
     * 立即中止指定编号（或全部）图片进行中的补间动画
     * @param code 图片编号，缺省中止全部
     */
    stopImage(code?: number | string): void;

    /**
     * 清空全部图片与进行中的补间动画
     */
    reset(): void;

    /**
     * 销毁控制器并解绑激励源
     */
    destroy(): void;
}
