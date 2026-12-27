import { BuiltInFunction } from '@motajs/anon-tokyo';
import { ElementAnchor } from '@motajs/render';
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
import { isAutosaveForbidden, markAutosaveDirty } from '../hook/autosave';
import { POP_BOX_WIDTH } from '../uiConstant';
import {
    getViewportFullLoc,
    getViewportInputLoc,
    getViewportModalLoc
} from '../viewport';
import { BookUI } from '../ui/book';
import { ChoiceItem, ChoiceKey, getChoice, getConfirm } from '../ui/choices';
import { getInput, getInputNumber, getInputOptional } from '../ui/inputBox';
import { waitbox } from '../ui/waitBox';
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
import {
    downloadCurrentReplay,
    getCookie,
    notifyParentWindow,
    openTowerCommentPage,
    SiteUploadStatus,
    uploadWinScore
} from '../misc';
import { resetSceneToTitle } from '../ui/sceneFlow';
import {
    IWaitInputResult,
    waitEventInput,
    WaitInputType
} from '../ui/waitInput';
import {
    IImageOverlayController,
    IMapViewportEventController,
    IScreenEffectController,
    resolveCurve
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

/** 交互弹窗默认居中锚点 */
const MODAL_ANC: ElementAnchor = [0.5, 0.5];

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
    if (state.flags?.getFieldValue?.<boolean>('__replayInit__')) {
        return true;
    }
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
        private readonly viewportController?: IMapViewportEventController
    ) {}

    async func(param: ITextEventParam) {
        if (isReplaying(this.state)) return;

        const textStyle = this.state.mainTextboxManager.getDefaultStyle();

        let iconNum: number | undefined;
        if (!isNil(param.icon)) {
            const num = this.state.tileStore.num(param.icon);
            if (!isNil(num)) {
                iconNum = num;
            }
        }

        let loc = param.loc ?? textStyle.loc;
        let anc = param.anc ?? textStyle.anc;
        if (param.bubble && !param.loc && this.viewportController) {
            const bubbleLayout = resolveBubbleTextboxLayout(
                this.state,
                this.viewportController,
                param.bubble,
                textStyle.loc?.[2],
                textStyle.loc?.[3]
            );
            loc = bubbleLayout.loc;
            anc = param.anc ?? bubbleLayout.anc;
        }

        const options = {
            ...textStyle,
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
        private readonly viewportController?: IMapViewportEventController
    ) {}

    async func(param: IAutoTextEventParam) {
        if (isReplaying(this.state)) return;

        const textStyle = this.state.mainTextboxManager.getDefaultStyle();

        let iconNum: number | undefined;
        if (!isNil(param.icon)) {
            const num = this.state.tileStore.num(param.icon);
            if (!isNil(num)) {
                iconNum = num;
            }
        }

        let loc = param.loc ?? textStyle.loc;
        let anc = param.anc ?? textStyle.anc;
        if (param.bubble && !param.loc && this.viewportController) {
            const bubbleLayout = resolveBubbleTextboxLayout(
                this.state,
                this.viewportController,
                param.bubble,
                textStyle.loc?.[2],
                textStyle.loc?.[3]
            );
            loc = bubbleLayout.loc;
            anc = param.anc ?? bubbleLayout.anc;
        }

        await showTextbox(this.state, {
            ...textStyle,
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

    constructor(private readonly state: IClientCore) {}

    func(param: ISetTextEventParam) {
        this.state.mainTextboxManager.setDefaultStyle(param, param.reset);
    }
}

export class EventMoveTextBox implements BuiltInFunction<
    IMoveTextBoxEventParam,
    IBlockEventEnv
> {
    name: string = 'moveTextBox';

    constructor(private readonly state: IClientCore) {}

    func(param: IMoveTextBoxEventParam, env?: IBlockEventEnv) {
        const duration = isReplaying(this.state) ? 0 : (param.time ?? 0);
        const curve = resolveCurve(param.curve);
        const task = this.state.mainTextboxManager.moveTextbox(
            param.code,
            param.loc,
            param.anc,
            duration,
            curve
        );
        if (duration <= 0) return;
        if (!env) return task;
        return runEventTask(env, task, param.async, () => {
            this.state.mainTextboxManager.stopTextboxMove(param.code, true);
        });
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
            getViewportModalLoc(POP_BOX_WIDTH, 0),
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
            getViewportModalLoc(POP_BOX_WIDTH, 0),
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
            getViewportInputLoc(),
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
            getViewportInputLoc(),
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
            getViewportFullLoc(),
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
        return saveLoad(this.state.mainUIController, getViewportFullLoc());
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
        await resetSceneToTitle(this.state, {
            resetState: true,
            screenEffect: this.screenEffect,
            viewportController: this.viewportController,
            imageOverlay: this.imageOverlay
        });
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

        const ending = param.reason ?? '恭喜通关';
        const norank = Boolean(
            param.norank ||
            this.state.flags.getFieldValueDefaults?.('norank', false)
        );
        const debugMode = Boolean(
            this.state.flags.getFieldValueDefaults?.('debugPass', false) ||
            this.state.flags.getFieldValueDefaults?.('debug', false)
        );

        notifyParentWindow('win', {
            ending,
            norank,
            hp: this.state.hero?.attribute?.getFinalAttribute?.('hp') ?? 0
        });

        await showTextbox(this.state, {
            title: '恭喜通关',
            text: param.reason ?? '恭喜你获得了游戏胜利！'
        });
        if (param.noexit) return;

        // 完整通关流程：调试态跳过上传，正常态按旧站顺序依次询问成绩上传、录像下载与榜单评论跳转
        if (debugMode) {
            await showTextbox(this.state, {
                title: '系统提示',
                text: '调试模式下无法上传成绩'
            });
        } else {
            const wantRecord = await getConfirm(
                this.state.mainUIController,
                '你想记录你的ID和成绩吗？',
                getViewportModalLoc(POP_BOX_WIDTH, 0),
                MODAL_ANC,
                { defaultYes: true }
            );
            if (wantRecord) {
                const cookieId = getCookie('id') ?? '';
                const hint = cookieId
                    ? `请输入你的ID：\n（输入数字用户编号 ${cookieId} 可成为蓝名成绩并计入用户通关数）`
                    : '请输入你的ID：\n（登录状态下输入数字用户编号可成为蓝名成绩并计入用户通关数）';
                const username = await getInputOptional(
                    this.state.mainUIController,
                    hint,
                    getViewportInputLoc(),
                    POP_BOX_WIDTH,
                    {
                        anc: MODAL_ANC,
                        input: { value: cookieId }
                    }
                );
                if (username === null) {
                    void uploadWinScore(this.state, {
                        username: null,
                        ending,
                        norank
                    });
                } else {
                    let keepTrying = true;
                    while (keepTrying) {
                        const result = await waitbox(
                            this.state.mainUIController,
                            getViewportModalLoc(POP_BOX_WIDTH, 0),
                            POP_BOX_WIDTH,
                            uploadWinScore(this.state, {
                                username,
                                ending,
                                norank
                            }),
                            {
                                anc: MODAL_ANC,
                                text: '正在提交成绩，请稍候...'
                            }
                        );
                        if (
                            result.status === SiteUploadStatus.NetworkError ||
                            result.status === SiteUploadStatus.ServerError
                        ) {
                            const retry = await getConfirm(
                                this.state.mainUIController,
                                '成绩提交失败，是否重试？',
                                getViewportModalLoc(POP_BOX_WIDTH, 0),
                                MODAL_ANC,
                                { defaultYes: true }
                            );
                            if (!retry) {
                                keepTrying = false;
                                this.state.emitTip?.(
                                    '成绩上传失败，建议下载录像保存！'
                                );
                            }
                        } else {
                            keepTrying = false;
                            if (result.status === SiteUploadStatus.Success) {
                                this.state.emitTip?.('成绩提交成功！');
                            }
                        }
                    }
                }
            } else {
                void uploadWinScore(this.state, {
                    username: null,
                    ending,
                    norank
                });
            }

            const wantDownload = await getConfirm(
                this.state.mainUIController,
                '你想下载录像吗？',
                getViewportModalLoc(POP_BOX_WIDTH, 0),
                MODAL_ANC,
                { defaultYes: false }
            );
            if (wantDownload) {
                downloadCurrentReplay(this.state);
            }

            const wantRate = await getConfirm(
                this.state.mainUIController,
                '恭喜通关！你想查看榜单、评论，\n以及评分和标色投票吗？',
                getViewportModalLoc(POP_BOX_WIDTH, 0),
                MODAL_ANC,
                { defaultYes: false }
            );
            if (wantRate) {
                openTowerCommentPage(this.state);
            }
        }

        await resetSceneToTitle(this.state, {
            resetState: true,
            screenEffect: this.screenEffect,
            viewportController: this.viewportController,
            imageOverlay: this.imageOverlay
        });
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

    notifyParentWindow('lose', { reason: reason ?? '' });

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
            getViewportModalLoc(POP_BOX_WIDTH, 0),
            MODAL_ANC,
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

    await resetSceneToTitle(state, {
        resetState: true,
        screenEffect,
        viewportController,
        imageOverlay
    });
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
