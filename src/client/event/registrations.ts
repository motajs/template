import { IClientCore } from '@user/client-modules';
import {
    IMapViewportEventController,
    IScreenEffectController
} from '../effect';
import {
    EventAutoSave,
    EventCallBook,
    EventCallLoad,
    EventCallSave,
    EventChoices,
    EventConfirm,
    EventInput,
    EventInput2,
    EventOpenShop,
    EventRestart,
    EventScrollText,
    EventText,
    EventTip
} from './ui';
import {
    EventFreeBgm,
    EventPauseBgm,
    EventPlayBgm,
    EventPlaySound,
    EventResumeBgm,
    EventSetVolume,
    EventStopSound
} from './audio';
import {
    EventLockViewport,
    EventScreenFlash,
    EventSetCurtain,
    EventSetViewport,
    EventVibrate
} from './effect';

/**
 * 向渲染端主对象动态注册渲染、UI、音频与画面特效事件内建函数
 * @param state 渲染端主对象
 * @param screenEffect 画面特效控制器
 * @param viewportController 地图视口控制器
 */
export function registerClientEvents(
    state: IClientCore,
    screenEffect: IScreenEffectController,
    viewportController: IMapViewportEventController
): void {
    state.eventSystem.registerBuiltIns([
        // 对话与提示
        new EventTip(state),
        new EventText(state),
        new EventScrollText(state),

        // 交互选择与输入
        new EventChoices(state),
        new EventConfirm(state),
        new EventInput(state),
        new EventInput2(state),

        // 系统面板与流程
        new EventCallBook(state),
        new EventCallSave(state),
        new EventCallLoad(state),
        new EventAutoSave(state),
        new EventRestart(state, screenEffect, viewportController),
        new EventOpenShop(state),

        // 音频控制
        new EventPlayBgm(state),
        new EventPauseBgm(state),
        new EventResumeBgm(state),
        new EventFreeBgm(state),
        new EventPlaySound(state),
        new EventStopSound(state),
        new EventSetVolume(state),

        // 画面特效与视口
        new EventSetCurtain(screenEffect),
        new EventScreenFlash(screenEffect),
        new EventVibrate(screenEffect),
        new EventSetViewport(viewportController),
        new EventLockViewport(viewportController)
    ]);
}
