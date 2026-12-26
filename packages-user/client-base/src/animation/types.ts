import { IAnimationParsedData } from '@motajs/render-anim';
import { Ref } from 'vue';

export const enum AnimationTarget {
    /** 跟随勇士移动，挂在 `<map-render>` 内实时同步勇士位置 */
    Hero = 'hero',
    /** 固定在地图坐标上，挂在 `<map-render>` 内随地图摄像机移动 */
    Map = 'map',
    /** 屏幕局部覆盖层，挂在 `#map-draw` 内不随地图摄像机移动 */
    Screen = 'screen'
}

export interface IAnimationPlayOptions {
    /** 已注册的动画名称 */
    readonly name: string;
    /** 挂载目标：跟随勇士 / 地图坐标 / 非地图屏幕层，默认 Map */
    readonly target?: AnimationTarget;
    /** 目标横坐标：Map 下默认格子坐标（pixel 为 true 时为像素）；Screen 下为像素；Hero 下为附加像素偏移 */
    readonly x?: number;
    /** 目标纵坐标：Map 下默认格子坐标（pixel 为 true 时为像素）；Screen 下为像素；Hero 下为附加像素偏移 */
    readonly y?: number;
    /** Map 模式下坐标单位是否为像素，默认 false（格子坐标并自动居中到格子中心） */
    readonly pixel?: boolean;
    /** 顺时针旋转角度（角度制），默认 0 */
    readonly angle?: number;
    /** 整体缩放倍率，默认 1 */
    readonly ratio?: number;
    /** 是否循环播放直到手动停止或切层清空，默认 false */
    readonly keep?: boolean;
    /** 自定义实例 id，可用于后续 `stop(id)` 精确停止 */
    readonly id?: string;
    /** 帧间隔（毫秒），默认 50 */
    readonly interval?: number;
    /** 绘制纵深层级，默认 0 */
    readonly zIndex?: number;
}

export interface IAnimationPlayInstance {
    /** 实例唯一标识 */
    readonly id: string;
    /** 动画名称 */
    readonly name: string;
    /** 挂载目标类型 */
    readonly target: AnimationTarget;
    /** 已解析的动画数据 */
    readonly data: IAnimationParsedData;
    /** 当前绘制原点横坐标（像素） */
    x: number;
    /** 当前绘制原点纵坐标（像素） */
    y: number;
    /** 跟随勇士时的附加水平像素偏移 */
    readonly offsetX: number;
    /** 跟随勇士时的附加竖直像素偏移 */
    readonly offsetY: number;
    /** 旋转角度（角度制） */
    readonly angle: number;
    /** 整体缩放倍率 */
    readonly ratio: number;
    /** 是否循环播放 */
    readonly keep: boolean;
    /** 帧间隔（毫秒） */
    readonly interval: number;
    /** 绘制层级 */
    readonly zIndex: number;
}

export interface IAnimationPlayHandle {
    /** 动画实例唯一 id */
    readonly id: string;
    /** 动画播放完成或被中止时兑现的 Promise */
    readonly done: Promise<void>;
    /** 立即停止当前动画实例 */
    stop(): void;
}

export interface IAnimationManager {
    /** 当前全部播放中的动画实例（供渲染组件订阅） */
    readonly instances: Ref<readonly IAnimationPlayInstance[]>;

    /**
     * 注册一段已解析的动画数据
     * @param name 动画名称
     * @param data 已解析的动画数据
     */
    registerAnimation(name: string, data: IAnimationParsedData): void;

    /**
     * 获取已注册的动画数据
     * @param name 动画名称
     */
    getAnimation(name: string): IAnimationParsedData | null;

    /**
     * 判断指定动画是否已注册
     * @param name 动画名称
     */
    hasAnimation(name: string): boolean;

    /**
     * 播放一段动画并返回控制句柄
     * @param options 播放参数
     */
    play(options: IAnimationPlayOptions): IAnimationPlayHandle;

    /**
     * 停止指定 id 的动画实例
     * @param id 动画实例 id
     */
    stop(id: string): void;

    /**
     * 获取当前所有正在播放中的动画实例只读快照列表
     */
    getPlayingAnimates(): readonly IAnimationPlayInstance[];

    /**
     * 停止全部播放中的动画实例
     */
    stopAll(): void;

    /**
     * 切层或读档时清空地图与勇士相关动画
     */
    clearOnFloorChange(): void;

    /**
     * 由渲染层 `<animated>` 切帧时调用，负责播放该帧携带的音效
     * @param id 动画实例 id
     * @param frame 当前已推进的累计帧数（从 1 开始）
     */
    onInstanceFrame(id: string, frame: number): void;

    /**
     * 由渲染层 `<animated>` 播放完毕时调用，移除实例并兑现 Promise
     * @param id 动画实例 id
     */
    onInstanceEnd(id: string): void;

    /**
     * 销毁动画管理器并释放全部实例与激励绑定
     */
    destroy(): void;
}
