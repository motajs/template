import { AudioLocationArray } from '@motajs/audio';
import { ElementAnchor, ElementLocator } from '@motajs/render';
import { ChoiceItem, ChoiceKey } from '../ui/choices';
import { VibrateDirection } from '../effect';

//#region 对话与提示

export interface ITipEventParam {
    /** 提示文本 */
    readonly text: string;
    /** 可选图标图块数字或 id */
    readonly icon?: number | string;
}

export interface ITextEventParam {
    /** 对话正文内容 */
    readonly text: string;
    /** 可选标题 */
    readonly title?: string;
    /** 可选头像图块数字或 id */
    readonly icon?: number | string;
    /** 可选文本框编号 */
    readonly code?: number;
    /** 是否隐藏暗色背景，默认 true */
    readonly hideBackground?: boolean;
    /** 可选文本框定位 */
    readonly loc?: ElementLocator;
    /** 可选文本框锚点 */
    readonly anc?: ElementAnchor;
}

export interface IScrollTextEventParam {
    /** 滚动文本内容 */
    readonly text: string;
    /** 滚动速度（像素/秒），默认 50 */
    readonly speed?: number;
    /** 可选滚入前留白像素 */
    readonly pad?: number;
}

//#endregion

//#region 交互选择与输入

export interface IChoicesEventParam<T extends ChoiceKey = ChoiceKey> {
    /** 选项数组 */
    readonly choices: ChoiceItem<T>[];
    /** 可选提示文本 */
    readonly text?: string;
    /** 可选标题 */
    readonly title?: string;
    /** 默认选中索引 */
    readonly selected?: number;
    /** 可选写入的全局 flag 键名 */
    readonly flagKey?: string;
}

export interface IConfirmEventParam {
    /** 确认提示文本 */
    readonly text: string;
    /** 默认选中确定还是取消 */
    readonly defaultYes?: boolean;
    /** 确定按钮文案 */
    readonly yesText?: string;
    /** 取消按钮文案 */
    readonly noText?: string;
    /** 可选写入的全局 flag 键名 */
    readonly flagKey?: string;
}

export interface IInputEventParam {
    /** 输入框提示文本 */
    readonly text: string;
    /** 可选占位文本 */
    readonly placeholder?: string;
    /** 可选初始值 */
    readonly defaultValue?: string;
    /** 可选写入的全局 flag 键名 */
    readonly flagKey?: string;
}

//#endregion

//#region 系统面板与流程

export interface ICallBookEventParam {}

export interface ICallSaveEventParam {}

export interface ICallLoadEventParam {}

export interface IAutoSaveEventParam {
    /** 是否立刻写入 IndexedDB，默认 false（仅压入内存撤回栈） */
    readonly saveToDB?: boolean;
}

export interface IRestartEventParam {}

export interface IOpenShopEventParam {
    /** 商店 id */
    readonly id: string;
}

//#endregion

//#region 音频控制

export interface IPlayBgmEventParam {
    /** BGM 名称 */
    readonly name: string;
    /** 起始播放时刻（秒），默认 0 */
    readonly when?: number;
}

export interface IPauseBgmEventParam {}

export interface IResumeBgmEventParam {}

export interface IFreeBgmEventParam {
    /** 要释放的 BGM 名称 */
    readonly name: string;
}

export interface IPlaySoundEventParam {
    /** 音效名称 */
    readonly name: string;
    /** 可选声源三维位置 */
    readonly position?: AudioLocationArray;
    /** 可选声源朝向 */
    readonly orientation?: AudioLocationArray;
}

export interface IStopSoundEventParam {
    /** 可选要停止的音效播放 id，不填则停止全部音效 */
    readonly id?: number;
}

export const enum AudioVolumeTarget {
    /** 同时调整 BGM 与音效音量 */
    All,
    /** 仅调整 BGM 音量 */
    Bgm,
    /** 仅调整音效音量 */
    Sound
}

export interface ISetVolumeEventParam {
    /** 目标音量（0 到 1） */
    readonly volume: number;
    /** 作用目标，默认 AudioVolumeTarget.All */
    readonly target?: AudioVolumeTarget;
}

//#endregion

//#region 画面特效与视口

export interface ISetCurtainEventParam {
    /** 幕布颜色（CSS 颜色字符串），默认 '#000000' */
    readonly color?: string;
    /** 目标不透明度（0 到 1），默认 0 */
    readonly alpha?: number;
    /** 过渡时长（毫秒），默认 0 */
    readonly time?: number;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IScreenFlashEventParam {
    /** 闪屏颜色（CSS 颜色字符串），默认 '#ffffff' */
    readonly color?: string;
    /** 闪屏峰值不透明度（0 到 1），默认 0.5 */
    readonly alpha?: number;
    /** 单次闪屏时长（毫秒），默认 500 */
    readonly time?: number;
    /** 闪屏次数，默认 1 */
    readonly times?: number;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IVibrateEventParam {
    /** 震动持续时长（毫秒），默认 500 */
    readonly time?: number;
    /** 震动幅度（像素），默认 4 */
    readonly intensity?: number;
    /** 震动方向，默认双向 */
    readonly direction?: VibrateDirection;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface ISetViewportEventParam {
    /** 目标横坐标（默认格子坐标，pixel 为 true 时为像素坐标） */
    readonly x: number;
    /** 目标纵坐标（默认格子坐标，pixel 为 true 时为像素坐标） */
    readonly y: number;
    /** 过渡时长（毫秒），默认 0 */
    readonly time?: number;
    /** 是否相对当前视口偏移，默认 false */
    readonly relative?: boolean;
    /** 是否使用像素单位，默认 false */
    readonly pixel?: boolean;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface ILockViewportEventParam {
    /** 是否锁定视口 */
    readonly locked: boolean;
}

//#endregion
