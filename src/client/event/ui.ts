import { BuiltInFunction } from '@motajs/anon-tokyo';
import { ElementAnchor, ElementLocator } from '@motajs/render';
import { IUIController, IUIInstance } from '@motajs/system';
import { IGameUIPropsBase } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { ReplayCode, ReplayCommandResult } from '@user/data-common';
import { IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import { markRaw, watch } from 'vue';
import { formatText } from '@/data/misc';
import { consumePassiveReplay } from '@/data/replay';
import { IShopPlugin } from '@/data/plugin/shop';
import { IClientShopPlugin } from '../plugin/shop';
import { getStateReseter } from '../misc';
import { isAutosaveForbidden, markAutosaveDirty } from '../hook/autosave';
import {
    FULL_LOC,
    HALF_HEIGHT,
    HALF_WIDTH,
    POP_BOX_WIDTH
} from '../uiConstant';
import { BookUI } from '../ui/book';
import { ChoiceItem, ChoiceKey, getChoice, getConfirm } from '../ui/choices';
import { getInput, getInputNumber } from '../ui/inputBox';
import {
    applySaveToState,
    isSaveForbidden,
    saveLoad,
    saveSave
} from '../ui/save';
import { showScrollText } from '../ui/scrollText';
import {
    clearTextboxQueue,
    createAsyncTextbox,
    resolveBubbleTextboxLayout,
    showTextbox
} from '../ui/textbox';
import { runEventTask } from '@/data/event';
import { GameTitleUI } from '../ui/title';
import {
    IWaitInputResult,
    waitEventInput,
    WaitInputType
} from '../ui/waitInput';
import {
    IImageOverlayController,
    IMapViewportEventController,
    IScreenEffectController
} from '../effect';
import {
    IAutoSaveEventParam,
    IAutoTextEventParam,
    ICallBookEventParam,
    ICallLoadEventParam,
    ICallSaveEventParam,
    IChoicesEventParam,
    IClearTextBoxEventParam,
    IConfirmEventParam,
    IEventTextStyle,
    IExitEventParam,
    IInputEventParam,
    ILoseEventParam,
    IMoveTextBoxEventParam,
    IOpenShopEventParam,
    IRestartEventParam,
    IScrollTextEventParam,
    ISetTextEventParam,
    ITextEventParam,
    ITipEventParam,
    IWaitEventParam,
    IWinEventParam
} from './types';

/** 交互弹窗默认居中定位 */
const MODAL_LOC: ElementLocator = [HALF_WIDTH, HALF_HEIGHT, POP_BOX_WIDTH, 0];
/** 交互弹窗默认居中锚点 */
const MODAL_ANC: ElementAnchor = [0.5, 0.5];
/** 输入框默认居中定位 */
const INPUT_LOC: ElementLocator = [HALF_WIDTH, HALF_HEIGHT, void 0, void 0];

/**
 * 等待指定 UI 实例从控制器栈中关闭
 */
function waitUIClose(
    controller: IUIController<IGameUIPropsBase>,
    instance: IUIInstance
): Promise<void> {
    if (!controller.stack.includes(instance)) {
        return Promise.resolve();
    }
    return new Promise<void>(resolve => {
        const stop = watch(
            () => controller.stack.includes(instance),
            opened => {
                if (opened) return;
                stop();
                resolve();
            }
        );
    });
}

/**
 * 判断当前是否处于录像回放播放中
 */
function isReplaying(state: IClientCore): boolean {
    const sandbox = state.replaySystem.sandbox;
    return Boolean(sandbox && sandbox.playing);
}

//#region 对话与提示

export class EventTip implements BuiltInFunction<
    ITipEventParam,
    IBlockEventEnv
> {
    name: string = 'tip';

    constructor(private readonly state: IClientCore) {}

    func(param: ITipEventParam) {
        let iconNum: number | undefined;
        if (!isNil(param.icon)) {
            const num = this.state.tileStore.num(param.icon);
            if (!isNil(num)) {
                iconNum = num;
            }
        }
        this.state.emitTip(formatText(param.text, this.state), iconNum);
    }
}

export class EventText implements BuiltInFunction<
    ITextEventParam,
    IBlockEventEnv
> {
    name: string = 'text';

    constructor(
        private readonly state: IClientCore,
        private readonly textStyle: IEventTextStyle,
        private readonly viewportController?: IMapViewportEventController
    ) {}

    async func(param: ITextEventParam) {
        if (isReplaying(this.state)) return;

        let iconNum: number | undefined;
        if (!isNil(param.icon)) {
            const num = this.state.tileStore.num(param.icon);
            if (!isNil(num)) {
                iconNum = num;
            }
        }

        let loc = param.loc ?? this.textStyle.loc;
        let anc = param.anc ?? this.textStyle.anc;
        if (param.bubble && !param.loc && this.viewportController) {
            const bubbleLayout = resolveBubbleTextboxLayout(
                this.state,
                this.viewportController,
                param.bubble,
                this.textStyle.loc?.[2],
                this.textStyle.loc?.[3]
            );
            loc = bubbleLayout.loc;
            anc = param.anc ?? bubbleLayout.anc;
        }

        const options = {
            ...this.textStyle,
            text: formatText(param.text, this.state),
            title: param.title ? formatText(param.title, this.state) : void 0,
            icon: iconNum,
            code: param.code,
            hideBackground: param.hideBackground,
            loc,
            anc
        };

        if (param.async) {
            createAsyncTextbox(this.state, options);
            return;
        }

        await showTextbox(this.state, options);
    }
}

export class EventAutoText implements BuiltInFunction<
    IAutoTextEventParam,
    IBlockEventEnv
> {
    name: string = 'autoText';

    constructor(
        private readonly state: IClientCore,
        private readonly textStyle: IEventTextStyle,
        private readonly viewportController?: IMapViewportEventController
    ) {}

    async func(param: IAutoTextEventParam) {
        if (isReplaying(this.state)) return;

        let iconNum: number | undefined;
        if (!isNil(param.icon)) {
            const num = this.state.tileStore.num(param.icon);
            if (!isNil(num)) {
                iconNum = num;
            }
        }

        let loc = param.loc ?? this.textStyle.loc;
        let anc = param.anc ?? this.textStyle.anc;
        if (param.bubble && !param.loc && this.viewportController) {
            const bubbleLayout = resolveBubbleTextboxLayout(
                this.state,
                this.viewportController,
                param.bubble,
                this.textStyle.loc?.[2],
                this.textStyle.loc?.[3]
            );
            loc = bubbleLayout.loc;
            anc = param.anc ?? bubbleLayout.anc;
        }

        await showTextbox(this.state, {
            ...this.textStyle,
            text: formatText(param.text, this.state),
            title: param.title ? formatText(param.title, this.state) : void 0,
            icon: iconNum,
            code: param.code,
            hideBackground: param.hideBackground,
            loc,
            anc,
            autoCloseTime: param.time ?? 3000
        });
    }
}

export class EventSetText implements BuiltInFunction<
    ISetTextEventParam,
    IBlockEventEnv
> {
    name: string = 'setText';

    constructor(private readonly textStyle: IEventTextStyle) {}

    func(param: ISetTextEventParam) {
        if (param.reset) {
            this.textStyle.loc = void 0;
            this.textStyle.anc = void 0;
            this.textStyle.winskin = void 0;
            this.textStyle.backColor = void 0;
            this.textStyle.borderColor = void 0;
            this.textStyle.titleFill = void 0;
            this.textStyle.padding = void 0;
            this.textStyle.interval = void 0;
        }
        if (!isNil(param.loc)) this.textStyle.loc = param.loc;
        if (!isNil(param.anc)) this.textStyle.anc = param.anc;
        if (!isNil(param.winskin)) this.textStyle.winskin = param.winskin;
        if (!isNil(param.backColor)) this.textStyle.backColor = param.backColor;
        if (!isNil(param.borderColor)) {
            this.textStyle.borderColor = param.borderColor;
        }
        if (!isNil(param.titleFill)) this.textStyle.titleFill = param.titleFill;
        if (!isNil(param.padding)) this.textStyle.padding = param.padding;
        if (!isNil(param.interval)) this.textStyle.interval = param.interval;
    }
}

export class EventMoveTextBox implements BuiltInFunction<
    IMoveTextBoxEventParam,
    IBlockEventEnv
> {
    name: string = 'moveTextBox';

    constructor(private readonly state: IClientCore) {}

    func(param: IMoveTextBoxEventParam, env?: IBlockEventEnv) {
        const info = this.state.mainTextboxManager.getTextboxInfo(param.code);
        if (!info) return;
        const bind = info.instance.vBind as Record<string, unknown>;
        if (!isNil(param.anc)) {
            bind.anc = param.anc;
        }
        if (isNil(param.loc)) return;

        const targetLoc = param.loc;
        const duration = isReplaying(this.state) ? 0 : (param.time ?? 0);
        const startLoc = bind.loc as ElementLocator | undefined;
        if (duration <= 0 || !startLoc) {
            bind.loc = targetLoc;
            return;
        }

        const sx = startLoc[0] ?? 0;
        const sy = startLoc[1] ?? 0;
        const sw = startLoc[2];
        const sh = startLoc[3];
        const tx = targetLoc[0] ?? sx;
        const ty = targetLoc[1] ?? sy;
        const tw = targetLoc[2] ?? sw;
        const th = targetLoc[3] ?? sh;

        let cancelled = false;
        let finish: (() => void) | null = null;
        const task = new Promise<void>(resolve => {
            let startTime: number | null = null;
            const excitation = this.state.gameExcitation;
            const step = {
                excited: (timestamp: number) => {
                    if (cancelled) return;
                    if (startTime === null) {
                        startTime = timestamp;
                    }
                    const elapsed = timestamp - startTime;
                    const ratio = Math.min(1, Math.max(0, elapsed / duration));
                    bind.loc = [
                        sx + (tx - sx) * ratio,
                        sy + (ty - sy) * ratio,
                        sw !== undefined && tw !== undefined
                            ? sw + (tw - sw) * ratio
                            : tw,
                        sh !== undefined && th !== undefined
                            ? sh + (th - sh) * ratio
                            : th
                    ];
                    if (ratio >= 1) {
                        excitation.remove(step);
                        resolve();
                    }
                }
            };
            finish = () => {
                cancelled = true;
                excitation.remove(step);
                bind.loc = targetLoc;
                resolve();
            };
            excitation.add(step);
        });

        if (!env) return task;
        return runEventTask(env, task, param.async, () => finish?.());
    }
}

export class EventClearTextBox implements BuiltInFunction<
    IClearTextBoxEventParam,
    IBlockEventEnv
> {
    name: string = 'clearTextBox';

    constructor(private readonly state: IClientCore) {}

    func(param: IClearTextBoxEventParam) {
        if (!isNil(param.code)) {
            this.state.mainTextboxManager.deleteTextbox(param.code);
        } else {
            this.state.mainTextboxManager.deleteAllTextbox();
        }
    }
}

export class EventScrollText implements BuiltInFunction<
    IScrollTextEventParam,
    IBlockEventEnv
> {
    name: string = 'scrollText';

    constructor(private readonly state: IClientCore) {}

    async func(param: IScrollTextEventParam) {
        if (isReplaying(this.state)) return;

        await showScrollText(
            this.state.mainUIController,
            formatText(param.text, this.state),
            param.speed ?? 50,
            param.pad
        );
    }
}

//#endregion

//#region 交互选择与输入

export class EventChoices implements BuiltInFunction<
    IChoicesEventParam,
    IBlockEventEnv
> {
    name: string = 'choices';

    constructor(private readonly state: IClientCore) {}

    async func(param: IChoicesEventParam) {
        const passive = await consumePassiveReplay<ChoiceKey | undefined>(
            this.state.replaySystem,
            ReplayCode.Choice,
            params => {
                const raw = params[0];
                const matched = param.choices.find(item => item[0] === raw);
                const valid =
                    (typeof raw === 'string' || typeof raw === 'number') &&
                    Boolean(matched) &&
                    matched?.[2]?.need !== false;
                if (!valid) {
                    return {
                        status: ReplayCommandResult.Failed,
                        value: void 0
                    };
                }
                const key = raw as ChoiceKey;
                if (!isNil(param.flagKey)) {
                    this.state.flags.setFieldValue(param.flagKey, key);
                }
                return { status: ReplayCommandResult.Success, value: key };
            }
        );
        if (passive.replaying) {
            return passive.value;
        }

        const formattedChoices: ChoiceItem[] = param.choices.map(item => {
            const label = formatText(item[1], this.state);
            if (item[2]) {
                return [item[0], label, item[2]];
            }
            return [item[0], label];
        });
        const selected = await getChoice(
            this.state.mainUIController,
            formattedChoices,
            MODAL_LOC,
            MODAL_ANC,
            {
                text: param.text ? formatText(param.text, this.state) : void 0,
                title: param.title
                    ? formatText(param.title, this.state)
                    : void 0,
                selected: param.selected,
                timeout: param.timeout
            }
        );
        this.state.replaySystem.record(ReplayCode.Choice, selected);
        if (!isNil(param.flagKey)) {
            this.state.flags.setFieldValue(param.flagKey, selected);
        }
        return selected;
    }
}

export class EventConfirm implements BuiltInFunction<
    IConfirmEventParam,
    IBlockEventEnv
> {
    name: string = 'confirm';

    constructor(private readonly state: IClientCore) {}

    async func(param: IConfirmEventParam) {
        const passive = await consumePassiveReplay<boolean>(
            this.state.replaySystem,
            ReplayCode.Confirm,
            params => {
                const raw = params[0];
                if (typeof raw !== 'boolean') {
                    return {
                        status: ReplayCommandResult.Failed,
                        value: false
                    };
                }
                if (!isNil(param.flagKey)) {
                    this.state.flags.setFieldValue(param.flagKey, raw);
                }
                return { status: ReplayCommandResult.Success, value: raw };
            }
        );
        if (passive.replaying) {
            return passive.value ?? false;
        }

        const confirmed = await getConfirm(
            this.state.mainUIController,
            formatText(param.text, this.state),
            MODAL_LOC,
            MODAL_ANC,
            {
                defaultYes: param.defaultYes,
                yesText: param.yesText
                    ? formatText(param.yesText, this.state)
                    : void 0,
                noText: param.noText
                    ? formatText(param.noText, this.state)
                    : void 0
            }
        );
        this.state.replaySystem.record(ReplayCode.Confirm, confirmed);
        if (!isNil(param.flagKey)) {
            this.state.flags.setFieldValue(param.flagKey, confirmed);
        }
        return confirmed;
    }
}

export class EventInput implements BuiltInFunction<
    IInputEventParam,
    IBlockEventEnv
> {
    name: string = 'input';

    constructor(private readonly state: IClientCore) {}

    async func(param: IInputEventParam) {
        const passive = await consumePassiveReplay<number>(
            this.state.replaySystem,
            ReplayCode.Input,
            params => {
                const raw = params[0];
                if (typeof raw !== 'number') {
                    return {
                        status: ReplayCommandResult.Failed,
                        value: NaN
                    };
                }
                if (!isNil(param.flagKey)) {
                    this.state.flags.setFieldValue(param.flagKey, raw);
                }
                return { status: ReplayCommandResult.Success, value: raw };
            }
        );
        if (passive.replaying) {
            return passive.value ?? NaN;
        }

        const value = await getInputNumber(
            this.state.mainUIController,
            formatText(param.text, this.state),
            INPUT_LOC,
            POP_BOX_WIDTH,
            {
                anc: MODAL_ANC,
                input: {
                    placeholder: param.placeholder
                        ? formatText(param.placeholder, this.state)
                        : void 0,
                    value: param.defaultValue
                }
            }
        );
        const safeValue = Number.isNaN(value) ? 0 : value;
        this.state.replaySystem.record(ReplayCode.Input, safeValue);
        if (!isNil(param.flagKey)) {
            this.state.flags.setFieldValue(param.flagKey, safeValue);
        }
        return safeValue;
    }
}

export class EventInput2 implements BuiltInFunction<
    IInputEventParam,
    IBlockEventEnv
> {
    name: string = 'input2';

    constructor(private readonly state: IClientCore) {}

    async func(param: IInputEventParam) {
        const passive = await consumePassiveReplay<string>(
            this.state.replaySystem,
            ReplayCode.Input,
            params => {
                const raw = params[0];
                if (typeof raw !== 'string') {
                    return {
                        status: ReplayCommandResult.Failed,
                        value: ''
                    };
                }
                if (!isNil(param.flagKey)) {
                    this.state.flags.setFieldValue(param.flagKey, raw);
                }
                return { status: ReplayCommandResult.Success, value: raw };
            }
        );
        if (passive.replaying) {
            return passive.value ?? '';
        }

        const value = await getInput(
            this.state.mainUIController,
            formatText(param.text, this.state),
            INPUT_LOC,
            POP_BOX_WIDTH,
            {
                anc: MODAL_ANC,
                input: {
                    placeholder: param.placeholder
                        ? formatText(param.placeholder, this.state)
                        : void 0,
                    value: param.defaultValue
                }
            }
        );
        this.state.replaySystem.record(ReplayCode.Input, value);
        if (!isNil(param.flagKey)) {
            this.state.flags.setFieldValue(param.flagKey, value);
        }
        return value;
    }
}

export class EventWait implements BuiltInFunction<
    IWaitEventParam,
    IBlockEventEnv
> {
    name: string = 'wait';

    constructor(private readonly state: IClientCore) {}

    private writeResultFlags(
        result: IWaitInputResult,
        writeFlags: boolean
    ): void {
        if (!writeFlags) return;
        this.state.flags.setFieldValue('type', result.type);
        this.state.flags.setFieldValue('x', result.x);
        this.state.flags.setFieldValue('y', result.y);
        this.state.flags.setFieldValue('px', result.px);
        this.state.flags.setFieldValue('py', result.py);
        this.state.flags.setFieldValue('keycode', result.keyCode);
    }

    async func(param: IWaitEventParam) {
        const shouldWrite = param.writeFlags ?? true;
        const passive = await consumePassiveReplay<IWaitInputResult>(
            this.state.replaySystem,
            ReplayCode.Wait,
            params => {
                if (params.length < 6) {
                    return {
                        status: ReplayCommandResult.Failed,
                        value: {
                            type: WaitInputType.Timeout,
                            x: -1,
                            y: -1,
                            px: -1,
                            py: -1,
                            keyCode: 0
                        }
                    };
                }
                const [type, keyCode, x, y, px, py] = params;
                if (
                    typeof type !== 'number' ||
                    typeof keyCode !== 'number' ||
                    typeof x !== 'number' ||
                    typeof y !== 'number' ||
                    typeof px !== 'number' ||
                    typeof py !== 'number'
                ) {
                    return {
                        status: ReplayCommandResult.Failed,
                        value: {
                            type: WaitInputType.Timeout,
                            x: -1,
                            y: -1,
                            px: -1,
                            py: -1,
                            keyCode: 0
                        }
                    };
                }
                const result: IWaitInputResult = {
                    type: type as WaitInputType,
                    keyCode,
                    x,
                    y,
                    px,
                    py
                };
                this.writeResultFlags(result, shouldWrite);
                return { status: ReplayCommandResult.Success, value: result };
            }
        );
        if (passive.replaying) {
            return passive.value;
        }

        const result = await waitEventInput(this.state, param.timeout ?? 0);
        this.state.replaySystem.record(
            ReplayCode.Wait,
            result.type,
            result.keyCode,
            result.x,
            result.y,
            result.px,
            result.py
        );
        this.writeResultFlags(result, shouldWrite);
        return result;
    }
}

//#endregion

//#region 系统面板与流程

export class EventCallBook implements BuiltInFunction<
    ICallBookEventParam,
    IBlockEventEnv
> {
    name: string = 'callBook';

    constructor(private readonly state: IClientCore) {}

    async func() {
        if (isReplaying(this.state)) return;
        const ins = this.state.mainUIController.open(BookUI, {});
        await waitUIClose(this.state.mainUIController, ins);
    }
}

export class EventCallSave implements BuiltInFunction<
    ICallSaveEventParam,
    IBlockEventEnv
> {
    name: string = 'callSave';

    constructor(private readonly state: IClientCore) {}

    async func(param?: ICallSaveEventParam) {
        if (isReplaying(this.state)) return false;
        const ignoreForbid = param?.ignoreForbid ?? true;
        if (!ignoreForbid && isSaveForbidden(this.state)) {
            this.state.emitTip('当前禁止存档！');
            return false;
        }
        return saveSave(
            this.state.mainUIController,
            FULL_LOC,
            undefined,
            ignoreForbid
        );
    }
}

export class EventCallLoad implements BuiltInFunction<
    ICallLoadEventParam,
    IBlockEventEnv
> {
    name: string = 'callLoad';

    constructor(private readonly state: IClientCore) {}

    async func() {
        if (isReplaying(this.state)) return false;
        return saveLoad(this.state.mainUIController, FULL_LOC);
    }
}

export class EventAutoSave implements BuiltInFunction<
    IAutoSaveEventParam,
    IBlockEventEnv
> {
    name: string = 'autoSave';

    constructor(private readonly state: IClientCore) {}

    async func(param: IAutoSaveEventParam) {
        if (isReplaying(this.state)) return;
        if (isAutosaveForbidden(this.state)) return;
        this.state.save.autosave(this.state);
        markAutosaveDirty(this.state);
        if (param.saveToDB) {
            await this.state.save.saveAutosaveToDB();
        }
    }
}

export class EventRestart implements BuiltInFunction<
    IRestartEventParam,
    IBlockEventEnv
> {
    name: string = 'restart';

    constructor(
        private readonly state: IClientCore,
        private readonly screenEffect: IScreenEffectController,
        private readonly viewportController: IMapViewportEventController,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    async func() {
        await this.state.eventSystem.abortAll();
        clearTextboxQueue(this.state);
        this.screenEffect.reset();
        this.viewportController.reset();
        this.imageOverlay.reset();
        this.state.animationManager.stopAll();
        this.state.weather.clearWeather();
        this.state.mainUIController.closeAll();
        this.state.sceneController.closeAll();
        const reseter = getStateReseter(this.state);
        reseter?.reset();
        this.state.sceneController.open(GameTitleUI, {});
    }
}

export class EventOpenShop implements BuiltInFunction<
    IOpenShopEventParam,
    IBlockEventEnv
> {
    name: string = 'openShop';

    constructor(private readonly state: IClientCore) {}

    async func(param: IOpenShopEventParam) {
        const dataShop =
            this.state.getDataPlugin<IShopPlugin>('data-shop-plugin');
        if (!dataShop) return;

        const shopState = dataShop.plugin.manager.getShop(param.id);
        // 同步解锁目标商店与快捷商店注册表条目
        if (shopState && !shopState.enabled) {
            shopState.enable();
        }
        dataShop.plugin.quickShop?.enable(param.id);

        if (param.open === false) {
            return;
        }

        const clientShop =
            this.state.getClientPlugin<IClientShopPlugin>('client-shop-plugin');
        if (!clientShop || !shopState || !shopState.enabled) return;

        dataShop.plugin.shop.openShop(shopState);
        if (isReplaying(this.state)) {
            dataShop.plugin.shop.closeShop();
            return;
        }

        const ins = this.state.mainUIController.open(clientShop.plugin.ShopUI, {
            shop: markRaw(shopState),
            heroState: markRaw(this.state.hero),
            shopSystem: markRaw(dataShop.plugin.shop)
        });
        await waitUIClose(this.state.mainUIController, ins);
        dataShop.plugin.shop.closeShop();
    }
}

export class EventWin implements BuiltInFunction<
    IWinEventParam,
    IBlockEventEnv
> {
    name: string = 'win';

    constructor(
        private readonly state: IClientCore,
        private readonly screenEffect: IScreenEffectController,
        private readonly viewportController: IMapViewportEventController,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    async func(param: IWinEventParam) {
        this.state.flags.setFieldValue('win', true);
        if (!isNil(param.reason)) {
            this.state.flags.setFieldValue('winReason', param.reason);
        }
        if (param.norank) {
            this.state.flags.setFieldValue('norank', true);
        }
        if (isReplaying(this.state)) return;

        await showTextbox(this.state, {
            title: '恭喜通关',
            text: param.reason ?? '恭喜你获得了游戏胜利！'
        });
        if (param.noexit) return;

        await this.state.eventSystem.abortAll();
        clearTextboxQueue(this.state);
        this.screenEffect.reset();
        this.viewportController.reset();
        this.imageOverlay.reset();
        this.state.animationManager.stopAll();
        this.state.weather.clearWeather();
        this.state.mainUIController.closeAll();
        this.state.sceneController.closeAll();
        const reseter = getStateReseter(this.state);
        reseter?.reset();
        this.state.sceneController.open(GameTitleUI, {});
    }
}

/**
 * 执行游戏失败结算流程（标记 `flags.lose`、弹窗提示、中止事件、清理渲染态并重置返回标题）
 */
export async function triggerGameLose(
    state: IClientCore,
    screenEffect: IScreenEffectController,
    viewportController: IMapViewportEventController,
    imageOverlay: IImageOverlayController,
    reason?: string
): Promise<void> {
    state.flags.setFieldValue('lose', true);
    state.hero?.location?.mover?.clear();
    if (isReplaying(state)) return;

    await showTextbox(state, {
        title: '游戏结束',
        text: reason ? formatText(reason, state) : '你失败了！'
    });

    const undoStack = state.save.getUndoStack();
    const memoryAuto =
        undoStack.length > 0 ? undoStack[undoStack.length - 1] : null;
    const latestAuto = memoryAuto ?? (await state.save.load(-1));
    if (latestAuto) {
        const loadAuto = await getConfirm(
            state.mainUIController,
            '是否读取最近的自动存档？',
            [HALF_WIDTH, HALF_HEIGHT, POP_BOX_WIDTH, 0],
            [0.5, 0.5],
            { defaultYes: true }
        );
        if (loadAuto) {
            await state.eventSystem.abortAll();
            clearTextboxQueue(state);
            await applySaveToState(state, latestAuto);
            state.soundPlayer.play('load.opus');
            state.emitTip('已读取自动存档！');
            return;
        }
    }

    await state.eventSystem.abortAll();
    clearTextboxQueue(state);
    screenEffect.reset();
    viewportController.reset();
    imageOverlay.reset();
    state.animationManager.stopAll();
    state.weather.clearWeather();
    state.mainUIController.closeAll();
    state.sceneController.closeAll();
    const reseter = getStateReseter(state);
    reseter?.reset();
    state.sceneController.open(GameTitleUI, {});
}

export class EventLose implements BuiltInFunction<
    ILoseEventParam,
    IBlockEventEnv
> {
    name: string = 'lose';

    constructor(
        private readonly state: IClientCore,
        private readonly screenEffect: IScreenEffectController,
        private readonly viewportController: IMapViewportEventController,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    async func(param: ILoseEventParam) {
        await triggerGameLose(
            this.state,
            this.screenEffect,
            this.viewportController,
            this.imageOverlay,
            param.reason
        );
    }
}

export class EventExit implements BuiltInFunction<
    IExitEventParam,
    IBlockEventEnv
> {
    name: string = 'exit';

    constructor(private readonly state: IClientCore) {}

    async func() {
        await this.state.eventSystem.abortAll();
    }
}

//#endregion
