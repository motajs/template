import { IClientBase } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { MAIN_CLIENT_PLUGIN_ID } from '../constant';
import {
    IBlockTransitionController,
    IImageOverlayController,
    IMapViewportEventController,
    IScreenEffectController
} from '../effect';
import { IMainClientPlugin } from '../initialize';
import { getStateReseter } from '../misc';
import { clearTextboxQueue } from './textbox';
import { GameTitleUI } from './title';

export interface IResetSceneToTitleOptions {
    /** 是否在切回标题前同步重置数据与渲染状态，默认 false */
    readonly resetState?: boolean;
    /** 显式传入的画面特效控制器，缺省时从主客户端插件解析 */
    readonly screenEffect?: IScreenEffectController;
    /** 显式传入的视口控制器，缺省时从主客户端插件解析 */
    readonly viewportController?: IMapViewportEventController;
    /** 显式传入的图片覆盖层控制器，缺省时从主客户端插件解析 */
    readonly imageOverlay?: IImageOverlayController;
    /** 显式传入的图块渐变控制器，缺省时从主客户端插件解析 */
    readonly blockTransition?: IBlockTransitionController;
}

/**
 * 统一执行完整清场并返回标题场景：
 * 中止事件、清空文本框队列与默认对话框样式、重置动画/特效/视口/覆盖层/图块过渡/天气与录像沙箱，
 * 可选执行状态重置器后关闭全部 UI/场景并打开标题界面。
 * @param state 客户端主状态对象
 * @param options 可选控制器与重置开关
 */
export async function resetSceneToTitle(
    state: IClientBase,
    options: IResetSceneToTitleOptions = {}
): Promise<void> {
    await state.eventSystem.abortAll();
    clearTextboxQueue(state);
    state.mainTextboxManager?.resetDefaultStyle?.();
    state.animationManager.stopAll();
    state.heroRenderer?.stopAnimate?.();

    const core = state as Partial<IClientCore>;
    const mainPlugin = core.getClientPlugin?.<IMainClientPlugin>(
        MAIN_CLIENT_PLUGIN_ID
    );
    const screenEffect =
        options.screenEffect ?? mainPlugin?.plugin.screenEffect;
    const viewportController =
        options.viewportController ?? mainPlugin?.plugin.viewportController;
    const imageOverlay =
        options.imageOverlay ?? mainPlugin?.plugin.imageOverlay;
    const blockTransition =
        options.blockTransition ?? mainPlugin?.plugin.blockTransition;

    screenEffect?.reset();
    viewportController?.reset();
    imageOverlay?.reset();
    blockTransition?.reset();
    core.weather?.clearWeather();
    state.replaySystem?.releaseSandbox?.();
    state.mainUIController.closeAll();
    state.sceneController.closeAll();

    if (options.resetState) {
        const reseter = getStateReseter(state);
        reseter?.reset();
    }

    state.sceneController.open(GameTitleUI, {});
}
