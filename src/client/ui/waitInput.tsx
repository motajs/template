import { IActionEvent } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import { IGameUIPropsBase } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { defineComponent, onBeforeMount, onBeforeUnmount } from 'vue';
import { CELL_HEIGHT, CELL_WIDTH, MAP_HEIGHT, MAP_WIDTH } from '../uiConstant';
import { MAIN_CLIENT_PLUGIN_ID } from '../constant';
import { IMainClientPlugin } from '../initialize';
import { viewport } from '../viewport';

export const enum WaitInputType {
    /** 超时结束 */
    Timeout = 0,
    /** 点击地图或屏幕 */
    Click = 1,
    /** 按下键盘按键 */
    Key = 2
}

export interface IWaitInputResult {
    /** 触发类型 */
    readonly type: WaitInputType;
    /** 点击的地图格子横坐标，非点击时为 -1 */
    readonly x: number;
    /** 点击的地图格子纵坐标，非点击时为 -1 */
    readonly y: number;
    /** 点击的相对地图像素横坐标，非点击时为 -1 */
    readonly px: number;
    /** 点击的相对地图像素纵坐标，非点击时为 -1 */
    readonly py: number;
    /** 按键键码，非按键时为 0 */
    readonly keyCode: number;
}

interface IWaitInputMaskProps extends IGameUIPropsBase, DefaultProps {
    /** 超时时长（毫秒），小于等于 0 表示无限等待 */
    timeout?: number;
    /** 捕获到输入或超时后触发 */
    onFinish?: (result: IWaitInputResult) => void;
}

const waitInputMaskProps = {
    props: ['controller', 'instance', 'state', 'timeout', 'onFinish']
} satisfies SetupComponentOptions<IWaitInputMaskProps>;

export const WaitInputMask = defineComponent<IWaitInputMaskProps>(props => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const complete = (result: IWaitInputResult) => {
        if (finished) return;
        finished = true;
        cleanup();
        props.controller.close(props.instance);
        props.onFinish?.(result);
    };

    const handleKeyDown = (ev: KeyboardEvent) => {
        if (ev.repeat) return;
        complete({
            type: WaitInputType.Key,
            x: -1,
            y: -1,
            px: -1,
            py: -1,
            keyCode: ev.keyCode
        });
    };

    const handleClick = (ev: IActionEvent) => {
        const hideStatus = props.state.flags.getFieldValueDefaults(
            'hideStatusBar',
            false
        );
        const relX = ev.offsetX - (hideStatus ? 0 : viewport.mapX.value);
        const relY = ev.offsetY - (hideStatus ? 0 : viewport.mapY.value);
        const inMapArea =
            relX >= 0 && relY >= 0 && relX < MAP_WIDTH && relY < MAP_HEIGHT;
        let gx = -1;
        let gy = -1;
        if (inMapArea) {
            const clientCore = props.state as Partial<IClientCore>;
            const mainPlugin = clientCore.getClientPlugin?.<IMainClientPlugin>(
                MAIN_CLIENT_PLUGIN_ID
            );
            const viewport = mainPlugin?.plugin.viewportController;
            const offsetX = viewport ? viewport.offsetX : 0;
            const offsetY = viewport ? viewport.offsetY : 0;
            gx = Math.floor((relX + offsetX) / CELL_WIDTH);
            gy = Math.floor((relY + offsetY) / CELL_HEIGHT);
        }
        complete({
            type: WaitInputType.Click,
            x: gx,
            y: gy,
            px: Math.floor(relX),
            py: Math.floor(relY),
            keyCode: 0
        });
    };

    const cleanup = () => {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
        if (typeof window !== 'undefined') {
            window.removeEventListener('keydown', handleKeyDown);
        }
    };

    onBeforeMount(() => {
        props.controller.hideBackground();
        if (typeof window !== 'undefined') {
            window.addEventListener('keydown', handleKeyDown);
        }
        const timeout = props.timeout ?? 0;
        if (timeout > 0) {
            timer = setTimeout(() => {
                complete({
                    type: WaitInputType.Timeout,
                    x: -1,
                    y: -1,
                    px: -1,
                    py: -1,
                    keyCode: 0
                });
            }, timeout);
        }
    });

    onBeforeUnmount(() => {
        cleanup();
        props.controller.showBackground();
        if (!finished) {
            finished = true;
            props.onFinish?.({
                type: WaitInputType.Timeout,
                x: -1,
                y: -1,
                px: -1,
                py: -1,
                keyCode: 0
            });
        }
    });

    return () => (
        <container
            loc={viewport.fullLoc.value}
            cursor="pointer"
            onClick={handleClick}
            nocache
        />
    );
}, waitInputMaskProps);

export const WaitInputMaskUI = new GameUI('wait-input-mask', WaitInputMask);

/**
 * 挂起事件并等待一次玩家点击、按键或超时
 * @param state 渲染端核心对象
 * @param timeout 可选超时时间（毫秒），默认 0（不超时）
 */
export function waitEventInput(
    state: IClientCore,
    timeout: number = 0
): Promise<IWaitInputResult> {
    return new Promise<IWaitInputResult>(resolve => {
        state.mainUIController.open(WaitInputMaskUI, {
            timeout,
            onFinish: resolve
        });
    });
}
