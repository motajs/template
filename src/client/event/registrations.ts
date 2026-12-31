import { IClientCore } from '@user/client-modules';
import { HEADLESS_UI_EVENT_NAMES } from '@/data/event';
import {
    IBlockTransitionController,
    IImageOverlayController,
    IMapViewportEventController,
    IScreenEffectController
} from '../effect';
import {
    EventAutoSave,
    EventAutoText,
    EventCallBook,
    EventCallLoad,
    EventCallSave,
    EventChoices,
    EventClearTextBox,
    EventConfirm,
    EventExit,
    EventInput,
    EventInput2,
    EventLose,
    EventMoveTextBox,
    EventOpenShop,
    EventRestart,
    EventScrollText,
    EventSetText,
    EventText,
    EventTip,
    EventWait,
    EventWin
} from './ui';
import {
    EventFreeBgm,
    EventLoadBgm,
    EventPauseBgm,
    EventPlayBgm,
    EventPlaySound,
    EventResumeBgm,
    EventSetBgmSpeed,
    EventSetVolume,
    EventStopSound
} from './audio';
import {
    EventScreenFlash,
    EventSetCurtain,
    EventSetViewport,
    EventSetWeather,
    EventVibrate
} from './effect';
import {
    EventFollow,
    EventHideHero,
    EventSetHeroIcon,
    EventSetHeroOpacity,
    EventShowHero,
    EventUnfollow
} from './hero';
import { EventAnimate, EventStopAnimate } from './animation';
import { ClientEventAnimateSetBlock } from './map';
import { ClientEventSleep } from './sleep';
import {
    EventHideImage,
    EventMoveImage,
    EventRotateImage,
    EventScaleImage,
    EventShowImage
} from './image';

/**
 * 向渲染端主对象动态注册渲染、UI、音频与画面特效事件内建函数
 * @param state 渲染端主对象
 * @param screenEffect 画面特效控制器
 * @param viewportController 地图视口控制器
 * @param imageOverlay 图片覆盖层控制器
 * @param blockTransition 图块渐变过渡控制器
 */
export function registerClientEvents(
    state: IClientCore,
    screenEffect: IScreenEffectController,
    viewportController: IMapViewportEventController,
    imageOverlay: IImageOverlayController,
    blockTransition: IBlockTransitionController
): void {
    // 卸载数据端默认的无头实现，由渲染端完整版本接管
    for (const name of [...HEADLESS_UI_EVENT_NAMES, 'animateSetBlock']) {
        if (state.eventSystem.hasBuiltIn(name)) {
            state.eventSystem.unregisterBuiltIn(name);
        }
    }

    state.eventSystem.registerBuiltIns([
        // 对话与提示
        new EventTip(state),
        new EventText(state, viewportController),
        new EventAutoText(state, viewportController),
        new EventSetText(state),
        new EventMoveTextBox(state),
        new EventClearTextBox(state),
        new EventScrollText(state),

        // 交互选择与输入
        new EventChoices(state),
        new EventConfirm(state),
        new EventInput(state),
        new EventInput2(state),
        new EventWait(state),

        // 系统面板与流程
        new EventCallBook(state),
        new EventCallSave(state),
        new EventCallLoad(state),
        new EventAutoSave(state),
        new EventRestart(state, screenEffect, viewportController, imageOverlay),
        new EventOpenShop(state),
        new EventWin(state, screenEffect, viewportController, imageOverlay),
        new EventLose(state, screenEffect, viewportController, imageOverlay),
        new EventExit(state),

        // 音频控制
        new EventPlayBgm(state),
        new EventPauseBgm(state),
        new EventResumeBgm(state),
        new EventLoadBgm(state),
        new EventFreeBgm(state),
        new EventSetBgmSpeed(state),
        new EventPlaySound(state),
        new EventStopSound(state),
        new EventSetVolume(state),

        // 画面特效与视口
        new EventSetCurtain(screenEffect),
        new EventScreenFlash(screenEffect),
        new EventVibrate(screenEffect),
        new EventSetViewport(viewportController),
        new EventSetWeather(state),

        // 勇士渲染与跟随者
        new EventFollow(state),
        new EventUnfollow(state),
        new EventShowHero(state),
        new EventHideHero(state),
        new EventSetHeroOpacity(state),
        new EventSetHeroIcon(state),

        // 图片 / 立绘覆盖层
        new EventShowImage(state, imageOverlay),
        new EventHideImage(state, imageOverlay),
        new EventMoveImage(state, imageOverlay),
        new EventRotateImage(state, imageOverlay),
        new EventScaleImage(state, imageOverlay),

        // 动画、图块过渡与客户端延时控制
        new EventAnimate(state),
        new EventStopAnimate(state),
        new ClientEventAnimateSetBlock(state, blockTransition),
        new ClientEventSleep(state)
    ]);
}
