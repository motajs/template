import {
    CanvasStyle,
    ElementAnchor,
    ElementLocator,
    Font
} from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { GameUI, KeyCode, SetupComponentOptions } from '@motajs/system';
import { IClientCore } from '@user/client-modules';
import {
    IClientBase,
    IGameUIPropsBase,
    TextboxProps,
    TextContentTyper,
    useKey
} from '@user/client-base';
import { defineComponent, markRaw, onBeforeMount, onBeforeUnmount } from 'vue';
import { clamp } from 'lodash-es';
import {
    CELL_HEIGHT,
    CELL_WIDTH,
    MAP_HEIGHT,
    MAP_WIDTH,
    viewport
} from '@/client';
import { IMapViewportEventController } from '../effect';
import {
    TextBubblePosition,
    TextBubbleTarget,
    TextBubbleTargetType
} from '../event/types';

export interface IShowTextboxOptions extends TextboxProps {
    /** 文本框编号（同时决定主文本框管理器中的层级），不填则自动分配 */
    code?: number;
    /** 打开期间是否隐藏 mainUIController 的暗色背景，默认 true */
    hideBackground?: boolean;
    /** 打字结束后自动关闭延时（毫秒），不填或小于等于 0 时需手动确认关闭 */
    autoCloseTime?: number;
    /** 打字机逐字间隔（毫秒），默认 0 表示立即显示 */
    interval?: number;
    /** 边框颜色别名（透传至 Textbox 的 `strokeColor`） */
    borderColor?: CanvasStyle;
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

interface ITextboxQueueState {
    /** 串行队列尾部的 Promise */
    tail: Promise<void>;
    /** 当前挂起（含正在展示与排队等待）的模态文本框数量 */
    pending: number;
    /** 队列代次，调用 clearTextboxQueue 时递增，丢弃尚未打开的排队弹窗 */
    epoch: number;
}

/** 按客户端实例隔离的模态文本框串行队列 */
const textboxQueues = new WeakMap<IClientBase, ITextboxQueueState>();

function getTextboxQueue(state: IClientBase): ITextboxQueueState {
    const existing = textboxQueues.get(state);
    if (existing) return existing;
    const created: ITextboxQueueState = {
        tail: Promise.resolve(),
        pending: 0,
        epoch: 0
    };
    textboxQueues.set(state, created);
    return created;
}

/**
 * 判断当前是否存在正在显示或排队等待显示的模态文本框
 * @param state 客户端状态对象
 */
export function hasActiveTextbox(state: IClientBase): boolean {
    const queue = textboxQueues.get(state);
    return !!queue && queue.pending > 0;
}

/**
 * 清空指定客户端上尚未打开的模态文本框队列（用于重开/胜利/失败回标题时防止残余弹窗弹出）
 * @param state 客户端状态对象
 */
export function clearTextboxQueue(state: IClientBase): void {
    const queue = textboxQueues.get(state);
    if (!queue) return;
    queue.epoch++;
}

/**
 * 模态文本框的输入拦截遮罩，挂载在 mainUIController 上：
 * 与其余 UI 共享同一套 Vue 挂载生命周期与 useKey 按键作用域栈，避免跨控制器栈错位。
 */
export const TextboxMask = defineComponent<TextboxMaskProps>(props => {
    const shouldHideBack = props.hideBackground ?? true;
    let didHideBack = false;
    let fastForwardTimer: ReturnType<typeof setTimeout> | null = null;

    const handleConfirm = () => {
        props.onConfirm?.();
    };

    const scheduleCtrlFastForward = () => {
        if (fastForwardTimer !== null) return;
        fastForwardTimer = setTimeout(() => {
            fastForwardTimer = null;
            if (props.state.hotkey.system.holding.includes(KeyCode.Ctrl)) {
                handleConfirm();
                scheduleCtrlFastForward();
            }
        }, 30);
    };

    const handleCtrlKeyDown = (ev: KeyboardEvent) => {
        if (ev.key !== 'Control') return;
        handleConfirm();
        scheduleCtrlFastForward();
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/confirm', handleConfirm).implement(
        '@common/exit',
        handleConfirm
    );

    onBeforeMount(() => {
        window.addEventListener('keydown', handleCtrlKeyDown);
        if (props.state.hotkey.system.holding.includes(KeyCode.Ctrl)) {
            scheduleCtrlFastForward();
        }
        if (!shouldHideBack) return;
        if (hiddenBackCount === 0) {
            props.controller.hideBackground();
        }
        hiddenBackCount++;
        didHideBack = true;
    });

    onBeforeUnmount(() => {
        if (fastForwardTimer !== null) {
            clearTimeout(fastForwardTimer);
            fastForwardTimer = null;
        }
        window.removeEventListener('keydown', handleCtrlKeyDown);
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
            loc={viewport.fullLoc.value}
            onClick={handleConfirm}
            nocache
        />
    );
}, textboxMaskProps);

/** 模态文本框输入拦截遮罩 UI */
export const TextboxMaskUI = new GameUI('textbox-mask', TextboxMask);

/** 自定义边框/底色模式下未指定背景色时的默认底色 */
const DEFAULT_CUSTOM_BACK_COLOR = 'rgba(18, 22, 32, 0.92)';

/**
 * 合并默认文本框样式与调用方覆写项：
 * - 显式过滤 `undefined` 键，防止 `setText({ reset: true })` 等残留键覆盖默认样式；
 * - 未显式指定 `winskin` 但传入了 `borderColor` / `strokeColor` / `backColor` 时自动退出 winskin 模式，确保自定义配色立即生效。
 */
function buildTextboxProps(
    state: IClientCore,
    options: IShowTextboxOptions,
    typer: TextContentTyper
): TextboxProps {
    const {
        code: _code,
        hideBackground: _hideBg,
        autoCloseTime: _autoClose,
        interval: _interval,
        borderColor,
        loc,
        anc,
        winskin,
        backColor,
        strokeColor,
        titleFont,
        titleFill,
        titlePadding,
        padding,
        materials,
        ...rest
    } = options;

    const resolvedStroke = strokeColor ?? borderColor;
    const hasCustomColors =
        resolvedStroke !== undefined || backColor !== undefined;
    let resolvedWinskin: TextboxProps['winskin'];
    if (winskin && winskin.length > 0) {
        resolvedWinskin = winskin;
    } else if (!hasCustomColors) {
        resolvedWinskin = 'winskin.png';
    }
    const resolvedBackColor =
        backColor ??
        (resolvedWinskin === undefined ? DEFAULT_CUSTOM_BACK_COLOR : undefined);

    return {
        ...rest,
        winskin: resolvedWinskin,
        backColor: resolvedBackColor,
        strokeColor: resolvedStroke,
        titleFont: titleFont ?? DEFAULT_TITLE_FONT,
        titleFill: titleFill ?? 'gold',
        titlePadding: titlePadding ?? 6,
        padding: padding ?? 12,
        materials: materials ?? state.materials,
        loc: loc ?? DEFAULT_BOX_LOC,
        anc: anc ?? DEFAULT_BOX_ANC,
        typer
    };
}

/**
 * 打开单个模态文本框并等待其关闭（内部实现，调用方需通过 `showTextbox` 串行队列进入）
 */
function openModalTextbox(
    state: IClientCore,
    options: IShowTextboxOptions
): Promise<void> {
    const {
        code: explicitCode,
        hideBackground,
        autoCloseTime,
        interval
    } = options;
    const code = explicitCode ?? modalCodeCounter++;

    // 弹出对话框时将勇士切回站立帧，避免移动途中触发事件导致原地持续踏步
    state.heroRenderer?.stopAnimate();

    // 若外部复用同一 code，先移除旧实例以确保使用最新参数重建
    if (explicitCode !== void 0) {
        state.mainTextboxManager.deleteTextbox(code);
    }

    const typer = markRaw(
        options.typer ??
            new TextContentTyper({
                font: DEFAULT_BODY_FONT,
                fillStyle: '#ffffff',
                interval: interval ?? 0,
                materials: state.materials
            })
    );

    const textboxProps = buildTextboxProps(state, options, typer);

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

/** 气泡对话框默认宽度 */
const DEFAULT_BUBBLE_WIDTH = 240;
/** 气泡对话框默认高度 */
const DEFAULT_BUBBLE_HEIGHT = 96;
/** 气泡对话框距目标格边缘的纵向间隙 */
const BUBBLE_GAP = 8;
/** 气泡对话框距地图画布边缘的安全边距 */
const BUBBLE_MARGIN = 4;

/**
 * 按地图格子坐标与当前视口偏移计算气泡对话框在 `#map-draw` 中的定位与锚点，并自动钳位避免裁出画面
 */
export function resolveBubbleTextboxLayout(
    state: IClientCore,
    viewportController: IMapViewportEventController,
    target: TextBubbleTarget,
    boxWidth: number = DEFAULT_BUBBLE_WIDTH,
    boxHeight: number = DEFAULT_BUBBLE_HEIGHT
): { readonly loc: ElementLocator; readonly anc: ElementAnchor } {
    let tileX: number;
    let tileY: number;
    const position: TextBubblePosition =
        target.position ?? TextBubblePosition.Auto;

    if (target.target === TextBubbleTargetType.Hero) {
        const visual = state.heroRenderer.getHeroVisualPos();
        tileX = visual ? visual.x : state.hero.location.x;
        tileY = visual ? visual.y : state.hero.location.y;
    } else {
        tileX = target.x;
        tileY = target.y;
    }

    const screenX = (tileX + 0.5) * CELL_WIDTH - viewportController.offsetX;
    const screenY = (tileY + 0.5) * CELL_HEIGHT - viewportController.offsetY;

    const placeAbove =
        position === TextBubblePosition.Up ||
        (position === TextBubblePosition.Auto && screenY > MAP_HEIGHT / 2);

    const halfW = boxWidth / 2;
    const clampedX = clamp(
        screenX,
        halfW + BUBBLE_MARGIN,
        Math.max(halfW + BUBBLE_MARGIN, MAP_WIDTH - halfW - BUBBLE_MARGIN)
    );

    if (placeAbove) {
        const rawY = screenY - CELL_HEIGHT / 2 - BUBBLE_GAP;
        const clampedY = clamp(
            rawY,
            boxHeight + BUBBLE_MARGIN,
            MAP_HEIGHT - BUBBLE_MARGIN
        );
        return {
            loc: [clampedX, clampedY, boxWidth, boxHeight],
            anc: [0.5, 1]
        };
    }

    const rawY = screenY + CELL_HEIGHT / 2 + BUBBLE_GAP;
    const clampedY = clamp(
        rawY,
        BUBBLE_MARGIN,
        Math.max(BUBBLE_MARGIN, MAP_HEIGHT - boxHeight - BUBBLE_MARGIN)
    );
    return {
        loc: [clampedX, clampedY, boxWidth, boxHeight],
        anc: [0.5, 0]
    };
}

/**
 * 以非阻塞方式在主文本框管理器上创建一个持久文本框（不弹出遮罩，不阻塞后续事件，供 `moveTextBox` / `clearTextBox` 控制）
 * @returns 创建的文本框编号
 */
export function createAsyncTextbox(
    state: IClientCore,
    options: IShowTextboxOptions
): number {
    const { code: explicitCode, interval } = options;
    const code = explicitCode ?? modalCodeCounter++;

    if (explicitCode !== void 0) {
        state.mainTextboxManager.deleteTextbox(code);
    }

    const typer = markRaw(
        options.typer ??
            new TextContentTyper({
                font: DEFAULT_BODY_FONT,
                fillStyle: '#ffffff',
                interval: interval ?? 0,
                materials: state.materials
            })
    );

    const textboxProps = buildTextboxProps(state, options, typer);

    state.mainTextboxManager.createTextbox(code, textboxProps);
    return code;
}

/**
 * 通过 state.mainTextboxManager 以串行阻塞模态方式展示一个文本框：
 * 若已有模态文本框打开，新调用会排队等待前一个关闭后再依次展示，避免多个弹窗重叠；
 * 打字进行中确认会立即显示全文，打字结束后确认或点击任意位置关闭并兑现 Promise。
 * @param state 客户端核心状态对象
 * @param options 文本框展示配置
 */
export function showTextbox(
    state: IClientCore,
    options: IShowTextboxOptions
): Promise<void> {
    const queue = getTextboxQueue(state);
    const epoch = queue.epoch;
    queue.pending++;

    const task = queue.tail.then(async () => {
        if (queue.epoch !== epoch) return;
        await openModalTextbox(state, options);
    });

    const settled = task.finally(() => {
        queue.pending = Math.max(0, queue.pending - 1);
    });
    queue.tail = settled.catch(() => void 0);
    return settled;
}
