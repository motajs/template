import {
    ExcitationCurve,
    IExcitable,
    IExcitableController,
    IExcitation,
    linear
} from '@motajs/animate';
import { ElementAnchor, ElementLocator } from '@motajs/render';
import {
    IUIController,
    IUIDefaultPropsBase,
    UIController
} from '@motajs/system';
import { clamp, isNil } from 'lodash-es';
import { ITextboxDefaultStyle, ITextboxInfo, ITextboxManager } from './types';
import { TextboxProps, TextboxUI } from './textbox';
import { TextContentTyper } from './textboxTyper';
import { ITextureManager } from '../material';
import { markRaw } from 'vue';

/** 默认线性插值曲线 */
const LINEAR_CURVE: ExcitationCurve = linear();

interface ITextboxMoveTask {
    /** 文本框编号 */
    readonly code: number;
    /** 文本框参数对象引用 */
    readonly bind: Record<string, unknown>;
    /** 起始横坐标 */
    readonly sx: number;
    /** 起始纵坐标 */
    readonly sy: number;
    /** 起始宽度 */
    readonly sw: number | undefined;
    /** 起始高度 */
    readonly sh: number | undefined;
    /** 目标横坐标 */
    readonly tx: number;
    /** 目标纵坐标 */
    readonly ty: number;
    /** 目标宽度 */
    readonly tw: number | undefined;
    /** 目标高度 */
    readonly th: number | undefined;
    /** 目标完整定位数组 */
    readonly targetLoc: ElementLocator;
    /** 过渡时长（毫秒） */
    readonly duration: number;
    /** 速率曲线 */
    readonly curve: ExcitationCurve;
    /** 起始时间戳，首次激励时写入 */
    startTime: number | null;
    /** 过渡结束或被中止时的回调 */
    readonly resolve: () => void;
}

export class TextboxManager implements ITextboxManager, IExcitable<number> {
    /** 文本框映射 */
    private readonly textboxMap: Map<number, ITextboxInfo> = new Map();
    /** 默认对话框样式配置 */
    private readonly defaultStyle: ITextboxDefaultStyle = {};
    /** 进行中的文本框位移动画任务 */
    private readonly moveTasks: Map<number, ITextboxMoveTask> = new Map();
    /** 激励源挂载句柄（仅存在进行中的位移动画时挂载） */
    private excitationController: IExcitableController<number> | null = null;

    readonly ui: IUIController<IUIDefaultPropsBase>;

    constructor(
        readonly materials: ITextureManager,
        readonly excitation?: IExcitation<number>
    ) {
        this.ui = new UIController();
        this.ui.setPropsBaseCreator((instance, controller) => ({
            instance,
            controller
        }));
        this.ui.showAll(false);
    }

    createTextbox(code: number, props?: TextboxProps): ITextboxInfo {
        const exist = this.textboxMap.get(code);
        if (exist) return exist;
        const typer = markRaw(
            props?.typer ?? new TextContentTyper({ materials: this.materials })
        );
        const instance = this.ui.open(
            TextboxUI,
            props ? { ...props, typer, zIndex: code } : { typer, zIndex: code }
        );
        const info: ITextboxInfo = {
            instance,
            typer
        };
        this.textboxMap.set(code, info);
        return info;
    }

    deleteTextbox(code: number): void {
        this.stopTextboxMove(code, false);
        const info = this.textboxMap.get(code);
        if (!info) return;
        this.ui.close(info.instance);
        this.textboxMap.delete(code);
    }

    deleteAllTextbox(): void {
        this.stopTextboxMove(void 0, false);
        this.ui.closeAll();
        this.textboxMap.clear();
    }

    getTextboxInfo(code: number): ITextboxInfo | null {
        return this.textboxMap.get(code) ?? null;
    }

    hideTextbox(code: number): void {
        const info = this.textboxMap.get(code);
        if (!info) return;
        info.instance.hide();
    }

    showTextbox(code: number): void {
        const info = this.textboxMap.get(code);
        if (!info) return;
        info.instance.show();
    }

    hideAllTextbox(): void {
        this.textboxMap.forEach(v => v.instance.hide());
    }

    showAllTextbox(): void {
        this.textboxMap.forEach(v => v.instance.show());
    }

    getDefaultStyle(): Readonly<ITextboxDefaultStyle> {
        return this.defaultStyle;
    }

    setDefaultStyle(style: ITextboxDefaultStyle, reset: boolean = false): void {
        if (reset) {
            this.resetDefaultStyle();
        }
        if (!isNil(style.loc)) this.defaultStyle.loc = style.loc;
        if (!isNil(style.anc)) this.defaultStyle.anc = style.anc;
        if (!isNil(style.winskin)) this.defaultStyle.winskin = style.winskin;
        if (!isNil(style.backColor)) {
            this.defaultStyle.backColor = style.backColor;
        }
        if (!isNil(style.borderColor)) {
            this.defaultStyle.borderColor = style.borderColor;
        }
        if (!isNil(style.titleFill)) {
            this.defaultStyle.titleFill = style.titleFill;
        }
        if (!isNil(style.padding)) this.defaultStyle.padding = style.padding;
        if (!isNil(style.interval)) this.defaultStyle.interval = style.interval;
    }

    resetDefaultStyle(): void {
        delete this.defaultStyle.loc;
        delete this.defaultStyle.anc;
        delete this.defaultStyle.winskin;
        delete this.defaultStyle.backColor;
        delete this.defaultStyle.borderColor;
        delete this.defaultStyle.titleFill;
        delete this.defaultStyle.padding;
        delete this.defaultStyle.interval;
    }

    moveTextbox(
        code: number,
        loc?: ElementLocator,
        anc?: ElementAnchor,
        time: number = 0,
        curve: ExcitationCurve = LINEAR_CURVE
    ): Promise<void> {
        const info = this.textboxMap.get(code);
        if (!info) return Promise.resolve();
        const bind = info.instance.vBind as Record<string, unknown>;
        if (!isNil(anc)) {
            bind.anc = anc;
        }
        if (isNil(loc)) return Promise.resolve();

        this.stopTextboxMove(code, false);

        const startLoc = bind.loc as ElementLocator | undefined;
        if (time <= 0 || !startLoc || !this.excitation) {
            bind.loc = loc;
            return Promise.resolve();
        }

        const sx = startLoc[0] ?? 0;
        const sy = startLoc[1] ?? 0;
        const sw = startLoc[2];
        const sh = startLoc[3];
        const tx = loc[0] ?? sx;
        const ty = loc[1] ?? sy;
        const tw = loc[2] ?? sw;
        const th = loc[3] ?? sh;

        return new Promise<void>(resolve => {
            this.moveTasks.set(code, {
                code,
                bind,
                sx,
                sy,
                sw,
                sh,
                tx,
                ty,
                tw,
                th,
                targetLoc: loc,
                duration: time,
                curve,
                startTime: null,
                resolve
            });
            this.ensureExcitationBound();
        });
    }

    stopTextboxMove(code?: number, snapToTarget: boolean = true): void {
        if (!isNil(code)) {
            const task = this.moveTasks.get(code);
            if (!task) return;
            this.moveTasks.delete(code);
            if (snapToTarget) {
                task.bind.loc = task.targetLoc;
            }
            task.resolve();
            this.releaseExcitationIfIdle();
            return;
        }

        const tasks = [...this.moveTasks.values()];
        this.moveTasks.clear();
        this.releaseExcitationIfIdle();
        for (const task of tasks) {
            if (snapToTarget) {
                task.bind.loc = task.targetLoc;
            }
            task.resolve();
        }
    }

    excited(timestamp: number): void {
        if (this.moveTasks.size === 0) {
            this.releaseExcitationIfIdle();
            return;
        }

        const finished: ITextboxMoveTask[] = [];
        for (const task of this.moveTasks.values()) {
            if (task.startTime === null) {
                task.startTime = timestamp;
            }
            const elapsed = timestamp - task.startTime;
            const ratio = clamp(elapsed / task.duration, 0, 1);
            const eased = task.curve(ratio);
            const nextW =
                task.sw !== undefined && task.tw !== undefined
                    ? task.sw + (task.tw - task.sw) * eased
                    : task.tw;
            const nextH =
                task.sh !== undefined && task.th !== undefined
                    ? task.sh + (task.th - task.sh) * eased
                    : task.th;
            task.bind.loc = [
                task.sx + (task.tx - task.sx) * eased,
                task.sy + (task.ty - task.sy) * eased,
                nextW,
                nextH
            ];
            if (ratio >= 1) {
                finished.push(task);
            }
        }

        for (const task of finished) {
            this.moveTasks.delete(task.code);
            task.bind.loc = task.targetLoc;
            task.resolve();
        }
        this.releaseExcitationIfIdle();
    }

    private ensureExcitationBound(): void {
        if (!this.excitation || this.excitationController) return;
        this.excitationController = this.excitation.add(this);
    }

    private releaseExcitationIfIdle(): void {
        if (this.moveTasks.size > 0 || !this.excitationController) return;
        this.excitationController.revoke();
        this.excitationController = null;
    }
}
