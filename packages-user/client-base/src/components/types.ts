import { ExcitationCurve } from '@motajs/animate';
import { CanvasStyle, ElementAnchor, ElementLocator } from '@motajs/render';
import {
    IUIController,
    IUIDefaultPropsBase,
    IUIInstance
} from '@motajs/system';
import { TextboxProps } from './textbox';
import { TextContentTyper } from './textboxTyper';
import { ITextureManager } from '../material';

export interface ITextboxDefaultStyle {
    /** 默认文本框定位 */
    loc?: ElementLocator;
    /** 默认文本框锚点 */
    anc?: ElementAnchor;
    /** 默认窗口皮肤图片 id */
    winskin?: string;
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

export interface ITextboxInfo {
    /** 文本框对应的 UI 实例 */
    readonly instance: IUIInstance;
    /** 打字机对象 */
    readonly typer: TextContentTyper;
}

export interface ITextboxManager {
    /** 使用的 UI 控制器 */
    readonly ui: IUIController<IUIDefaultPropsBase>;
    /** 使用的贴图素材管理器 */
    readonly materials: ITextureManager;

    /**
     * 创建一个新的文本框，如果代码已存在则会返回已存在的那个。`code` 越大，显示层级越高
     * @param code 文本框使用的代码，同时负责文本框的标识与 `zIndex` 排序
     * @param props 传递给 Textbox 的初始参数，填写 `typer` 将会覆盖默认使用的打字机对象，不填也可以通过 `getTextboxInfo` 获取
     */
    createTextbox(code: number, props?: TextboxProps): ITextboxInfo;

    /**
     * 删除指定代码对应的文本框
     * @param code 文本框使用的代码
     */
    deleteTextbox(code: number): void;

    /**
     * 删除所有文本框
     */
    deleteAllTextbox(): void;

    /**
     * 获取指定代码对应的文本框信息
     * @param code 文本框使用的代码
     */
    getTextboxInfo(code: number): ITextboxInfo | null;

    /**
     * 隐藏指定的文本框
     * @param code 文本框使用的代码
     */
    hideTextbox(code: number): void;

    /**
     * 显示指定的文本框
     * @param code 文本框使用的代码
     */
    showTextbox(code: number): void;

    /**
     * 隐藏所有文本框
     */
    hideAllTextbox(): void;

    /**
     * 显示所有文本框
     */
    showAllTextbox(): void;

    /**
     * 获取当前默认对话框样式配置快照
     */
    getDefaultStyle(): Readonly<ITextboxDefaultStyle>;

    /**
     * 更新默认对话框样式配置
     * @param style 要更新的样式字段
     * @param reset 是否先清空旧的默认样式再应用新字段
     */
    setDefaultStyle(style: ITextboxDefaultStyle, reset?: boolean): void;

    /**
     * 将默认对话框样式重置为空
     */
    resetDefaultStyle(): void;

    /**
     * 平滑移动或立即重定位指定编号的文本框
     * @param code 文本框编号
     * @param loc 目标定位，缺省时不修改位置
     * @param anc 目标锚点，缺省时不修改锚点
     * @param time 过渡时长（毫秒），默认 0 表示立即移动
     * @param curve 速率曲线，默认线性
     */
    moveTextbox(
        code: number,
        loc?: ElementLocator,
        anc?: ElementAnchor,
        time?: number,
        curve?: ExcitationCurve
    ): Promise<void>;

    /**
     * 中止指定编号（或全部）文本框进行中的位移动画
     * @param code 文本框编号，缺省中止全部
     * @param snapToTarget 为 true 时立即落位到目标位置，默认 true
     */
    stopTextboxMove(code?: number, snapToTarget?: boolean): void;
}
