import { Ref } from 'vue';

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
    /** 当前是否锁定视口 */
    readonly locked: boolean;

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
     * 设置视口锁定状态
     * @param locked 是否锁定视口
     */
    setLocked(locked: boolean): void;

    /**
     * 立即中止当前进行中的视口平滑移动
     */
    stopViewport(): void;

    /**
     * 重置视口偏移至原点并解除锁定
     */
    reset(): void;

    /**
     * 销毁控制器并解绑激励源
     */
    destroy(): void;
}
