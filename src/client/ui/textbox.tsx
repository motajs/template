import { ElementAnchor, ElementLocator, Font } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import { IClientCore } from '@user/client-modules';
import {
    IGameUIPropsBase,
    TextboxProps,
    TextContentTyper,
    useKey
} from '@user/client-base';
import { defineComponent, markRaw, onBeforeMount, onBeforeUnmount } from 'vue';
import { FULL_LOC, MAP_HEIGHT, MAP_WIDTH } from '@/client';

export interface IShowTextboxOptions extends TextboxProps {
    /** 文本框编号（同时决定主文本框管理器中的层级），不填则自动分配 */
    code?: number;
    /** 打开期间是否隐藏 mainUIController 的暗色背景，默认 true */
    hideBackground?: boolean;
    /** 打字结束后自动关闭延时（毫秒），不填或小于等于 0 时需手动确认关闭 */
    autoCloseTime?: number;
}

interface TextboxMaskProps extends IGameUIPropsBase, DefaultProps {
    /** 关联的文本框编号 */
    code: number;
    /** 是否隐藏暗色背景 */
    hideBackground?: boolean;
    /** 用户按下确认/退出或点击任意位置时触发 */
    onConfirm?: () => void;
    /** 遮罩卸载时触发（用于外部 closeAll 时同步回收文本框） */
    onDispose?: () => void;
}

const textboxMaskProps = {
    props: [
        'controller',
        'instance',
        'state',
        'code',
        'hideBackground',
        'onConfirm',
        'onDispose'
    ]
} satisfies SetupComponentOptions<TextboxMaskProps>;

/** 模态文本框默认宽度（基于地图区域 416x416） */
const DEFAULT_BOX_WIDTH = 360;
/** 模态文本框默认高度 */
const DEFAULT_BOX_HEIGHT = 144;
/** 模态文本框默认居中定位（相对于 #map-draw） */
const DEFAULT_BOX_LOC: ElementLocator = [
    MAP_WIDTH / 2,
    MAP_HEIGHT / 2,
    DEFAULT_BOX_WIDTH,
    DEFAULT_BOX_HEIGHT
];
/** 模态文本框默认锚点 */
const DEFAULT_BOX_ANC: ElementAnchor = [0.5, 0.5];
/** 模态文本框默认标题字体 */
const DEFAULT_TITLE_FONT = Font.defaults({ size: 18, weight: 700 });
/** 模态文本框默认正文字体 */
const DEFAULT_BODY_FONT = Font.defaults({ size: 14 });

/** 自动分配的模态文本框编号起始值 */
let modalCodeCounter = 100;
/** 当前要求隐藏 mainUIController 暗色背景的遮罩引用计数 */
let hiddenBackCount = 0;

/**
 * 模态文本框的输入拦截遮罩，挂载在 mainUIController 上：
 * 与其余 UI 共享同一套 Vue 挂载生命周期与 useKey 按键作用域栈，避免跨控制器栈错位。
 */
export const TextboxMask = defineComponent<TextboxMaskProps>(props => {
    const shouldHideBack = props.hideBackground ?? true;
    let didHideBack = false;

    const handleConfirm = () => {
        props.onConfirm?.();
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/confirm', handleConfirm).implement(
        '@common/exit',
        handleConfirm
    );

    onBeforeMount(() => {
        if (!shouldHideBack) return;
        if (hiddenBackCount === 0) {
            props.controller.hideBackground();
        }
        hiddenBackCount++;
        didHideBack = true;
    });

    onBeforeUnmount(() => {
        if (didHideBack) {
            hiddenBackCount = Math.max(0, hiddenBackCount - 1);
            if (hiddenBackCount === 0) {
                props.controller.showBackground();
            }
            didHideBack = false;
        }
        props.onDispose?.();
    });

    return () => (
        <container
            loc={FULL_LOC}
            cursor="pointer"
            onClick={handleConfirm}
            nocache
        />
    );
}, textboxMaskProps);

/** 模态文本框输入拦截遮罩 UI */
export const TextboxMaskUI = new GameUI('textbox-mask', TextboxMask);

/**
 * 通过 state.mainTextboxManager 以阻塞模态方式展示一个文本框，
 * 打字进行中确认会立即显示全文，打字结束后确认或点击任意位置关闭并兑现 Promise。
 * @param state 客户端核心状态对象
 * @param options 文本框展示配置
 */
export function showTextbox(
    state: IClientCore,
    options: IShowTextboxOptions
): Promise<void> {
    const {
        code: explicitCode,
        hideBackground,
        autoCloseTime,
        ...rest
    } = options;
    const code = explicitCode ?? modalCodeCounter++;

    // 若外部复用同一 code，先移除旧实例以确保使用最新参数重建
    if (explicitCode !== void 0) {
        state.mainTextboxManager.deleteTextbox(code);
    }

    const typer = markRaw(
        rest.typer ??
            new TextContentTyper({
                font: DEFAULT_BODY_FONT,
                fillStyle: '#ffffff',
                interval: 0,
                materials: state.materials
            })
    );

    const textboxProps: TextboxProps = {
        loc: DEFAULT_BOX_LOC,
        anc: DEFAULT_BOX_ANC,
        winskin: 'winskin.png',
        titleFont: DEFAULT_TITLE_FONT,
        titleFill: 'gold',
        titlePadding: 6,
        padding: 12,
        materials: state.materials,
        ...rest,
        typer
    };

    const info = state.mainTextboxManager.createTextbox(code, textboxProps);
    let typing = false;
    let autoTimer: ReturnType<typeof setTimeout> | null = null;
    let triggerAutoClose: (() => void) | null = null;
    const scheduleAutoClose = () => {
        if (!autoCloseTime || autoCloseTime <= 0) return;
        if (autoTimer !== null) {
            clearTimeout(autoTimer);
        }
        autoTimer = setTimeout(() => {
            autoTimer = null;
            triggerAutoClose?.();
        }, autoCloseTime);
    };

    const typerHook = info.typer.addHook({
        onTypeStart() {
            typing = true;
            if (autoTimer !== null) {
                clearTimeout(autoTimer);
                autoTimer = null;
            }
        },
        onTypeEnd() {
            typing = false;
            scheduleAutoClose();
        }
    });

    return new Promise<void>(resolve => {
        let closed = false;

        const cleanup = () => {
            if (closed) return;
            closed = true;
            if (autoTimer !== null) {
                clearTimeout(autoTimer);
                autoTimer = null;
            }
            typerHook.unload();
            state.mainTextboxManager.deleteTextbox(code);
            resolve();
        };

        const maskIns = state.mainUIController.open(TextboxMaskUI, {
            code,
            hideBackground,
            onConfirm: () => {
                if (typing) {
                    info.typer.typeAll();
                    return;
                }
                cleanup();
                state.mainUIController.close(maskIns);
            },
            onDispose: cleanup
        });

        triggerAutoClose = () => {
            cleanup();
            state.mainUIController.close(maskIns);
        };

        if (!typing && info.typer.config.interval <= 0) {
            scheduleAutoClose();
        }
    });
}
