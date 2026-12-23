import { AudioLocationArray } from '@motajs/audio';
import { ElementAnchor, ElementLocator } from '@motajs/render';
import { AnimationTarget } from '@user/client-base';
import { ChoiceItem, ChoiceKey } from '../ui/choices';
import {
    CurveInput,
    IImageOverlayCrop,
    ILightPoint,
    IMoveImageOptions,
    IRotateImageOptions,
    IScaleImageOptions,
    IShowImageOptions,
    VibrateDirection
} from '../effect';

//#region 对话与提示

export interface ITipEventParam {
    /** 提示文本 */
    readonly text: string;
    /** 可选图标图块数字或 id */
    readonly icon?: number | string;
}

export const enum TextBubblePosition {
    /** 自动按目标所在半屏决定气泡在上方或下方 */
    Auto = 'auto',
    /** 固定显示在目标格子上方 */
    Up = 'up',
    /** 固定显示在目标格子下方 */
    Down = 'down'
}

export const enum TextBubbleTargetType {
    /** 贴靠勇士当前位置 */
    Hero,
    /** 贴靠指定地图格坐标 */
    Position
}

export interface ITextBubbleHeroTarget {
    /** 气泡定位目标类型：勇士 */
    readonly target: TextBubbleTargetType.Hero;
    /** 相对目标格的气泡方位，默认自动 */
    readonly position?: TextBubblePosition;
}

export interface ITextBubblePositionTarget {
    /** 气泡定位目标类型：指定地图坐标 */
    readonly target: TextBubbleTargetType.Position;
    /** 目标地图格横坐标 */
    readonly x: number;
    /** 目标地图格纵坐标 */
    readonly y: number;
    /** 相对目标格的气泡方位，默认自动 */
    readonly position?: TextBubblePosition;
}

export type TextBubbleTarget =
    | ITextBubbleHeroTarget
    | ITextBubblePositionTarget;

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
    /** 气泡定位目标配置，自动贴靠勇士或指定地图格显示 */
    readonly bubble?: TextBubbleTarget;
    /** 为 true 时以非阻塞方式挂载文本框（需后续通过 clearTextBox 清除） */
    readonly async?: boolean;
}

export interface IScrollTextEventParam {
    /** 滚动文本内容 */
    readonly text: string;
    /** 滚动速度（像素/秒），默认 50 */
    readonly speed?: number;
    /** 可选滚入前留白像素 */
    readonly pad?: number;
}

export interface IEventTextStyle {
    /** 默认文本框定位 */
    loc?: ElementLocator;
    /** 默认文本框锚点 */
    anc?: ElementAnchor;
    /** 默认窗口皮肤图片 id */
    winskin?: ImageIds;
    /** 默认背景色 */
    backColor?: CanvasStyle;
    /** 默认边框色 */
    borderColor?: CanvasStyle;
    /** 默认标题颜色 */
    titleFill?: CanvasStyle;
    /** 默认内边距 */
    padding?: number;
    /** 默认打字机每字间隔（毫秒） */
    interval?: number;
}

export interface ISetTextEventParam extends IEventTextStyle {
    /** 是否重置为默认样式 */
    readonly reset?: boolean;
}

export interface IAutoTextEventParam extends ITextEventParam {
    /** 打字结束后自动关闭的等待时长（毫秒），默认 3000 */
    readonly time?: number;
}

export interface IMoveTextBoxEventParam {
    /** 目标文本框编号 */
    readonly code: number;
    /** 目标定位 */
    readonly loc?: ElementLocator;
    /** 目标锚点 */
    readonly anc?: ElementAnchor;
    /** 可选平滑移动时长（毫秒），默认 0 表示立即移动 */
    readonly time?: number;
    /** 是否在后台异步执行平滑移动 */
    readonly async?: boolean;
}

export interface IClearTextBoxEventParam {
    /** 可选文本框编号，不填时清空全部事件文本框 */
    readonly code?: number;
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
    /** 超时时长（毫秒），超时后自动确认当前选中项 */
    readonly timeout?: number;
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

export interface IWaitEventParam {
    /** 可选超时时长（毫秒），默认 0 表示不超时 */
    readonly timeout?: number;
    /** 是否自动将结果写入 flags（type/x/y/px/py/keycode），默认 true */
    readonly writeFlags?: boolean;
}

//#endregion

//#region 系统面板与流程

export interface ICallBookEventParam {}

export interface ICallSaveEventParam {
    /** 是否绕过禁存档限制（剧情存盘点默认绕过，默认 true；设为 false 时遵循 forbidSave） */
    readonly ignoreForbid?: boolean;
}

export interface ICallLoadEventParam {}

export interface IAutoSaveEventParam {
    /** 是否立刻写入 IndexedDB，默认 false（仅压入内存撤回栈） */
    readonly saveToDB?: boolean;
}

export interface IRestartEventParam {}

export interface IOpenShopEventParam {
    /** 商店 id */
    readonly id: string;
    /** 是否在解锁启用后打开商店界面，默认 true；设为 false 时仅解锁商店（含快捷商店条目） */
    readonly open?: boolean;
}

export interface IWinEventParam {
    /** 胜利结局描述 */
    readonly reason?: string;
    /** 是否不计入成绩/排行（写入 flag 供外部读取） */
    readonly norank?: boolean;
    /** 是否不返回标题界面，默认 false */
    readonly noexit?: boolean;
}

export interface ILoseEventParam {
    /** 失败描述 */
    readonly reason?: string;
}

export interface IExitEventParam {}

//#endregion

//#region 音频控制

export interface IPlayBgmEventParam {
    /** BGM 名称，空字符串时停止当前 BGM */
    readonly name: string;
    /** 起始播放时刻（秒），默认 0 */
    readonly when?: number;
    /** 切换楼层时是否保持当前 BGM 不被楼层默认 BGM 覆盖，默认 false */
    readonly keep?: boolean;
}

export interface IPauseBgmEventParam {}

export interface IResumeBgmEventParam {}

export interface ILoadBgmEventParam {
    /** 要预载的 BGM 名称 */
    readonly name: string;
}

export interface IFreeBgmEventParam {
    /** 要释放的 BGM 名称 */
    readonly name: string;
}

export interface ISetBgmSpeedEventParam {
    /** 播放速率倍率（如 1 为原速，1.5 为 1.5 倍速） */
    readonly speed: number;
    /** 是否在变速时保持原音调，默认 false */
    readonly preservesPitch?: boolean;
}

export interface IPlaySoundEventParam {
    /** 音效名称 */
    readonly name: string;
    /** 可选声源三维位置 */
    readonly position?: AudioLocationArray;
    /** 可选声源朝向 */
    readonly orientation?: AudioLocationArray;
    /** 可选播放速率（影响音调），默认 1 */
    readonly pitch?: number;
}

export interface IStopSoundEventParam {
    /** 可选要停止的音效播放 id */
    readonly id?: number;
    /** 可选按音效名称停止同名音效，id 与 name 均不填时停止全部音效 */
    readonly name?: string;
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
    /** 可选渐变时长（毫秒），默认 0 */
    readonly time?: number;
}

//#endregion

//#region 画面特效与视口

export interface ISetCurtainEventParam {
    /** 幕布颜色（CSS 颜色字符串，如 `'rgba(0, 0, 0, 0.5)'`、`'#000000'`，空字符串表示清除幕布） */
    readonly color?: string;
    /** 过渡时长（毫秒），默认 0 */
    readonly time?: number;
    /** 是否在切换楼层时继续保持该幕布，默认 false */
    readonly keep?: boolean;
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
    /** 移动速率曲线（函数或 `@motajs/animate` 曲线配置），默认线性 */
    readonly curve?: CurveInput;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IDrawLightEventParam {
    /** 环境暗幕颜色（默认 `'rgba(0, 0, 0, 0.92)'`） */
    readonly color?: string;
    /** 主光源半径（像素），<= 0 或 clear 为 true 时清除灯光 */
    readonly radius?: number;
    /** 是否跟随勇士作为主光源中心，默认 true */
    readonly followHero?: boolean;
    /** 不跟随勇士时的主光源横坐标（像素） */
    readonly x?: number;
    /** 不跟随勇士时的主光源纵坐标（像素） */
    readonly y?: number;
    /** 附加的固定点光源列表 */
    readonly extraLights?: readonly ILightPoint[];
    /** 为 true 时直接清除灯光遮罩 */
    readonly clear?: boolean;
}

export interface ISetWeatherEventParam {
    /** 天气名称（'rain' / 'snow' / 'fog' / 'cloud' / 'sun'），空字符串、'none' 或 null 表示关闭天气 */
    readonly name: string | null;
    /** 天气强度等级（1 到 10），默认 5 */
    readonly level?: number;
    /** 切换楼层时是否保持当前天气，默认 false */
    readonly keep?: boolean;
    /** 是否叠加到现有天气之上而非替换，默认 false */
    readonly append?: boolean;
    /** 为 true 时仅移除 `name` 对应的天气层，不影响其他叠加天气 */
    readonly remove?: boolean;
    /** 后处理执行优先级（数值越大越先执行），缺省使用预设默认值 */
    readonly priority?: number;
}

//#endregion

//#region 勇士渲染与跟随者

export interface IFollowEventParam {
    /** 跟随者图块数字或 id */
    readonly tile: number | string;
}

export interface IUnfollowEventParam {
    /** 按图块数字或 id 移除匹配的跟随者（可选） */
    readonly tile?: number | string;
    /** 按索引移除指定跟随者（可选） */
    readonly index?: number;
    /** 是否移除全部跟随者 */
    readonly all?: boolean;
    /** 移除中间跟随者时是否播放后续跟随者补位动画，默认 true */
    readonly animate?: boolean;
}

export interface IShowHideHeroEventParam {}

export interface ISetHeroOpacityEventParam {
    /** 目标不透明度（0 到 1） */
    readonly opacity: number;
    /** 可选渐变时长（毫秒），默认 0 表示立即设置 */
    readonly time?: number;
    /** 是否在后台异步执行渐变 */
    readonly async?: boolean;
}

export interface ISetHeroIconEventParam {
    /** 勇士贴图别名，传空字符串恢复默认贴图 */
    readonly icon: string;
}

//#endregion

//#region 图片 / 立绘覆盖层

export interface IShowImageEventParam extends IShowImageOptions {
    /** 可选源图裁剪矩形 */
    readonly crop?: IImageOverlayCrop;
    /** 是否在后台异步执行淡入 */
    readonly async?: boolean;
}

export interface IHideImageEventParam {
    /** 图片唯一编号，缺省隐藏全部图片 */
    readonly code?: number | string;
    /** 淡出时长（毫秒），默认 0 */
    readonly time?: number;
    /** 淡出速率曲线（函数或 `@motajs/animate` 曲线配置），默认线性 */
    readonly curve?: CurveInput;
    /** 是否在后台异步执行淡出 */
    readonly async?: boolean;
}

export interface IMoveImageEventParam extends IMoveImageOptions {
    /** 图片唯一编号 */
    readonly code: number | string;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IRotateImageEventParam extends IRotateImageOptions {
    /** 图片唯一编号 */
    readonly code: number | string;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

export interface IScaleImageEventParam extends IScaleImageOptions {
    /** 图片唯一编号 */
    readonly code: number | string;
    /** 是否在后台异步执行 */
    readonly async?: boolean;
}

//#endregion

//#region 动画播放

export interface IAnimateEventParam {
    /** 已注册的动画名称 */
    readonly name: string;
    /** 挂载目标：跟随勇士 / 地图坐标 / 非地图屏幕层（优先于 onMap） */
    readonly target?: AnimationTarget;
    /** 简写开关：false 等价于 target = Screen，默认 true（Map） */
    readonly onMap?: boolean;
    /** 目标横坐标（Map 下默认格子坐标，pixel 为 true 时为像素；Screen 下为像素；Hero 下为附加像素偏移） */
    readonly x?: number;
    /** 目标纵坐标 */
    readonly y?: number;
    /** Map 模式下坐标单位是否为像素，默认 false */
    readonly pixel?: boolean;
    /** 旋转角度（角度制），默认 0 */
    readonly angle?: number;
    /** 整体缩放倍率，默认 1 */
    readonly ratio?: number;
    /** 是否循环播放直至 stopAnimate 或切层清空，默认 false */
    readonly keep?: boolean;
    /** 自定义实例 id，供 stopAnimate 按 id 停止 */
    readonly id?: string;
    /** 帧间隔（毫秒），默认 50 */
    readonly interval?: number;
    /** 绘制层级，默认 0 */
    readonly zIndex?: number;
    /** 是否在后台异步播放（不阻塞后续事件），默认 false */
    readonly async?: boolean;
}

export interface IStopAnimateEventParam {
    /** 要停止的动画实例 id，缺省停止全部动画 */
    readonly id?: string;
}

//#endregion
