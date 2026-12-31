import { BuiltInFunction } from '@motajs/anon-tokyo';
import { ReplayCode, ReplayCommandResult } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import { formatText } from '../misc/text';
import { IShopPlugin, unlockShopByEvent } from '../plugin/shop';
import { consumePassiveReplay } from '../replay/passive';

interface IHeadlessTipParam {
    readonly text: string;
    readonly icon?: number | string;
}

interface IHeadlessChoicesParam {
    readonly choices: readonly (
        | readonly [string | number, string]
        | readonly [string | number, string, { readonly need?: boolean }]
    )[];
    readonly flagKey?: string;
}

interface IHeadlessConfirmParam {
    readonly flagKey?: string;
}

interface IHeadlessInputParam {
    readonly flagKey?: string;
}

interface IHeadlessWaitParam {
    readonly writeFlags?: boolean;
}

interface IHeadlessWinParam {
    readonly reason?: string;
    readonly norank?: boolean;
}

interface IHeadlessLoseParam {
    readonly reason?: string;
}

interface IHeadlessOpenShopParam {
    readonly id: string;
    readonly open?: boolean;
}

/** 无头模式默认注册的 UI/交互/纯表现事件名称列表（供客户端覆盖注册前先卸载） */
export const HEADLESS_UI_EVENT_NAMES: readonly string[] = [
    'tip',
    'choices',
    'confirm',
    'input',
    'input2',
    'wait',
    'win',
    'lose',
    'text',
    'autoText',
    'setText',
    'moveTextBox',
    'clearTextBox',
    'scrollText',
    'callBook',
    'callSave',
    'callLoad',
    'autoSave',
    'restart',
    'openShop',
    'exit',
    'playBgm',
    'pauseBgm',
    'resumeBgm',
    'loadBgm',
    'freeBgm',
    'setBgmSpeed',
    'playSound',
    'stopSound',
    'setVolume',
    'setCurtain',
    'screenFlash',
    'vibrate',
    'setViewport',
    'setWeather',
    'follow',
    'unfollow',
    'showHero',
    'hideHero',
    'setHeroOpacity',
    'setHeroIcon',
    'showImage',
    'hideImage',
    'moveImage',
    'rotateImage',
    'scaleImage',
    'animate',
    'stopAnimate'
];

/** 纯渲染/音频/UI 类事件在无头模式下的空操作占位实现 */
export const HEADLESS_NOOP_EVENT_NAMES: readonly string[] = [
    'text',
    'autoText',
    'setText',
    'moveTextBox',
    'clearTextBox',
    'scrollText',
    'callBook',
    'callSave',
    'callLoad',
    'autoSave',
    'restart',
    'exit',
    'playBgm',
    'pauseBgm',
    'resumeBgm',
    'loadBgm',
    'freeBgm',
    'setBgmSpeed',
    'playSound',
    'stopSound',
    'setVolume',
    'setCurtain',
    'screenFlash',
    'vibrate',
    'setViewport',
    'setWeather',
    'follow',
    'unfollow',
    'showHero',
    'hideHero',
    'setHeroOpacity',
    'setHeroIcon',
    'showImage',
    'hideImage',
    'moveImage',
    'rotateImage',
    'scaleImage',
    'animate',
    'stopAnimate'
];

export class HeadlessNoopEvent implements BuiltInFunction<
    Record<string, unknown>,
    IBlockEventEnv
> {
    constructor(readonly name: string) {}

    func(): void {}
}

export class HeadlessEventTip implements BuiltInFunction<
    IHeadlessTipParam,
    IBlockEventEnv
> {
    name: string = 'tip';

    constructor(private readonly state: ICoreState) {}

    func(param: IHeadlessTipParam) {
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

export class HeadlessEventChoices implements BuiltInFunction<
    IHeadlessChoicesParam,
    IBlockEventEnv
> {
    name: string = 'choices';

    constructor(private readonly state: ICoreState) {}

    async func(param: IHeadlessChoicesParam) {
        const passive = await consumePassiveReplay<string | number | undefined>(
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
                if (!isNil(param.flagKey)) {
                    this.state.flags.setFieldValue(param.flagKey, raw);
                }
                return { status: ReplayCommandResult.Success, value: raw };
            }
        );
        return passive.value;
    }
}

export class HeadlessEventConfirm implements BuiltInFunction<
    IHeadlessConfirmParam,
    IBlockEventEnv
> {
    name: string = 'confirm';

    constructor(private readonly state: ICoreState) {}

    async func(param: IHeadlessConfirmParam) {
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
        return passive.value ?? false;
    }
}

export class HeadlessEventInput implements BuiltInFunction<
    IHeadlessInputParam,
    IBlockEventEnv
> {
    name: string = 'input';

    constructor(private readonly state: ICoreState) {}

    async func(param: IHeadlessInputParam) {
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
        return passive.value ?? NaN;
    }
}

export class HeadlessEventInput2 implements BuiltInFunction<
    IHeadlessInputParam,
    IBlockEventEnv
> {
    name: string = 'input2';

    constructor(private readonly state: ICoreState) {}

    async func(param: IHeadlessInputParam) {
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
        return passive.value ?? '';
    }
}

export class HeadlessEventWait implements BuiltInFunction<
    IHeadlessWaitParam,
    IBlockEventEnv
> {
    name: string = 'wait';

    constructor(private readonly state: ICoreState) {}

    async func(param: IHeadlessWaitParam) {
        const shouldWrite = param.writeFlags ?? true;
        const passive = await consumePassiveReplay<Record<string, number>>(
            this.state.replaySystem,
            ReplayCode.Wait,
            params => {
                if (params.length < 6) {
                    return {
                        status: ReplayCommandResult.Failed,
                        value: {}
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
                        value: {}
                    };
                }
                const result = { type, keyCode, x, y, px, py };
                if (shouldWrite) {
                    this.state.flags.setFieldValue('type', type);
                    this.state.flags.setFieldValue('x', x);
                    this.state.flags.setFieldValue('y', y);
                    this.state.flags.setFieldValue('px', px);
                    this.state.flags.setFieldValue('py', py);
                    this.state.flags.setFieldValue('keycode', keyCode);
                }
                return { status: ReplayCommandResult.Success, value: result };
            }
        );
        return passive.value;
    }
}

export class HeadlessEventWin implements BuiltInFunction<
    IHeadlessWinParam,
    IBlockEventEnv
> {
    name: string = 'win';

    constructor(private readonly state: ICoreState) {}

    func(param: IHeadlessWinParam) {
        this.state.flags.setFieldValue('win', true);
        if (!isNil(param.reason)) {
            this.state.flags.setFieldValue('winReason', param.reason);
        }
        if (param.norank) {
            this.state.flags.setFieldValue('norank', true);
        }
        this.state.emitTip(param.reason ?? '游戏通关');
    }
}

export class HeadlessEventLose implements BuiltInFunction<
    IHeadlessLoseParam,
    IBlockEventEnv
> {
    name: string = 'lose';

    constructor(private readonly state: ICoreState) {}

    func(param: IHeadlessLoseParam) {
        this.state.flags.setFieldValue('lose', true);
        this.state.hero?.location?.mover?.clear();
        this.state.emitTip(
            param.reason ? formatText(param.reason, this.state) : '游戏失败'
        );
    }
}

export class HeadlessEventOpenShop implements BuiltInFunction<
    IHeadlessOpenShopParam,
    IBlockEventEnv
> {
    name: string = 'openShop';

    constructor(private readonly state: ICoreState) {}

    func(param: IHeadlessOpenShopParam) {
        const shopState = unlockShopByEvent(this.state, param.id);
        if (param.open === false || !shopState || !shopState.enabled) {
            return;
        }
        const dataShop =
            this.state.getDataPlugin<IShopPlugin>('data-shop-plugin');
        dataShop?.plugin.shop.openShop(shopState);
    }
}
