import { BuiltInFunction } from '@motajs/anon-tokyo';
import { ElementAnchor, ElementLocator } from '@motajs/render';
import { IUIController, IUIInstance } from '@motajs/system';
import { IGameUIPropsBase } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { ReplayCode, ReplayCommandResult } from '@user/data-common';
import { IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import { watch } from 'vue';
import { consumePassiveReplay } from '@/data/replay';
import { IShopPlugin } from '@/data/plugin/shop';
import { IClientShopPlugin } from '../plugin/shop';
import { getStateReseter } from '../misc';
import {
    FULL_LOC,
    HALF_HEIGHT,
    HALF_WIDTH,
    POP_BOX_WIDTH
} from '../uiConstant';
import { BookUI } from '../ui/book';
import { ChoiceKey, getChoice, getConfirm } from '../ui/choices';
import { getInput, getInputNumber } from '../ui/inputBox';
import { saveLoad, saveSave } from '../ui/save';
import { showScrollText } from '../ui/scrollText';
import { showTextbox } from '../ui/textbox';
import { GameTitleUI } from '../ui/title';
import {
    IMapViewportEventController,
    IScreenEffectController
} from '../effect';
import {
    IAutoSaveEventParam,
    ICallBookEventParam,
    ICallLoadEventParam,
    ICallSaveEventParam,
    IChoicesEventParam,
    IConfirmEventParam,
    IInputEventParam,
    IOpenShopEventParam,
    IRestartEventParam,
    IScrollTextEventParam,
    ITextEventParam,
    ITipEventParam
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
        this.state.emitTip(param.text, iconNum);
    }
}

export class EventText implements BuiltInFunction<
    ITextEventParam,
    IBlockEventEnv
> {
    name: string = 'text';

    constructor(private readonly state: IClientCore) {}

    async func(param: ITextEventParam) {
        if (isReplaying(this.state)) return;

        let iconNum: number | undefined;
        if (!isNil(param.icon)) {
            const num = this.state.tileStore.num(param.icon);
            if (!isNil(num)) {
                iconNum = num;
            }
        }

        await showTextbox(this.state, {
            text: param.text,
            title: param.title,
            icon: iconNum,
            code: param.code,
            hideBackground: param.hideBackground,
            loc: param.loc,
            anc: param.anc
        });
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
            param.text,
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
                const valid =
                    (typeof raw === 'string' || typeof raw === 'number') &&
                    param.choices.some(item => item[0] === raw);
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

        const selected = await getChoice(
            this.state.mainUIController,
            param.choices,
            MODAL_LOC,
            MODAL_ANC,
            {
                text: param.text,
                title: param.title,
                selected: param.selected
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
            param.text,
            MODAL_LOC,
            MODAL_ANC,
            {
                defaultYes: param.defaultYes,
                yesText: param.yesText,
                noText: param.noText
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
            param.text,
            INPUT_LOC,
            POP_BOX_WIDTH,
            {
                input: {
                    placeholder: param.placeholder,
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
            param.text,
            INPUT_LOC,
            POP_BOX_WIDTH,
            {
                input: {
                    placeholder: param.placeholder,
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

    async func() {
        if (isReplaying(this.state)) return false;
        return saveSave(this.state.mainUIController, FULL_LOC);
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
        this.state.save.autosave(this.state);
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
        private readonly viewportController: IMapViewportEventController
    ) {}

    async func() {
        await this.state.eventSystem.abortAll();
        this.screenEffect.reset();
        this.viewportController.reset();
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
        const clientShop =
            this.state.getClientPlugin<IClientShopPlugin>('client-shop-plugin');
        if (!dataShop || !clientShop) return;

        const shopState = dataShop.plugin.manager.getShop(param.id);
        if (!shopState || !shopState.enabled) return;

        dataShop.plugin.shop.openShop(shopState);
        if (isReplaying(this.state)) {
            dataShop.plugin.shop.closeShop();
            return;
        }

        const ins = this.state.mainUIController.open(clientShop.plugin.ShopUI, {
            shop: shopState,
            heroState: this.state.hero,
            shopSystem: dataShop.plugin.shop
        });
        await waitUIClose(this.state.mainUIController, ins);
        dataShop.plugin.shop.closeShop();
    }
}

//#endregion
