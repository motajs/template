import {
    ElementAnchor,
    ElementLocator,
    ElementScale,
    Font
} from '@motajs/render';
import { DefaultProps, lwh } from '@motajs/render-vue';
import {
    GameUI,
    IHotkeySystem,
    IUIController,
    KeyCode,
    KeyCodeUtils,
    SetupComponentOptions
} from '@motajs/system';
import { computed, defineComponent, ref } from 'vue';
import { IGameUIPropsBase } from '../types';
import { useKey } from '../use';
import {
    createMainKeyboardLayout,
    IKeyboardItem,
    IVirtualKeyboardLayout
} from './virtualKeyboardLayout';
import { isNil } from 'lodash-es';

/** 键盘区域四周默认内边距 */
const DEFAULT_PADDING = 10;
/** 键盘面板顶部标题与关闭栏高度 */
const HEADER_HEIGHT = 28;
/** 面板背景圆角半径 */
const PANEL_CORNER_RADIUS = 8;
/** 面板背景填充色 */
const PANEL_BG_COLOR = 'rgba(20, 22, 28, 0.96)';
/** 面板边框颜色 */
const PANEL_BORDER_COLOR = 'rgba(255, 255, 255, 0.45)';
/** 模态全屏暗幕遮罩颜色 */
const BACKDROP_COLOR = 'rgba(0, 0, 0, 0.58)';
/** 标题栏字体 */
const HEADER_FONT = Font.defaults({ size: 13 });
/** 单个按键圆角半径 */
const KEY_CORNER_RADIUS = 4;
/** 单个按键边框宽度 */
const KEY_BORDER_WIDTH = 1.5;
/** 常规按键背景填充颜色 */
const KEY_FILL_COLOR = '#222';
/** 悬停按键背景填充颜色 */
const KEY_HOVER_COLOR = '#444';
/** 激活修饰键背景填充颜色 */
const KEY_ACTIVE_COLOR = '#555';
/** 不可触发按键背景填充颜色 */
const KEY_DISABLED_COLOR = '#181818';
/** 常规按键边框颜色 */
const KEY_BORDER = 'rgba(221, 221, 221, 0.55)';
/** 激活修饰键边框颜色 */
const KEY_ACTIVE_BORDER = 'gold';
/** 常规按键文字颜色 */
const KEY_TEXT_COLOR = '#ffffff';
/** 激活修饰键文字颜色 */
const KEY_ACTIVE_TEXT_COLOR = 'gold';
/** 不可触发按键文字颜色 */
const KEY_DISABLED_TEXT_COLOR = '#666666';
/** 双字符键上方辅助字符颜色 */
const KEY_SUBTEXT_COLOR = '#aaaaaa';

/** 视为修饰键的按键码集合 */
const MODIFIER_KEYS = new Set<KeyCode>([
    KeyCode.Ctrl,
    KeyCode.Shift,
    KeyCode.Alt,
    KeyCode.Meta
]);

export interface IVirtualKeyResult {
    /** 选中的主键按键码 */
    readonly key: KeyCode;
    /** 一同选中的修饰键列表 */
    readonly modifiers: readonly KeyCode[];
}

export interface VirtualKeyboardProps extends IGameUIPropsBase, DefaultProps {
    /** 自定义键盘布局对象，不传时使用完整 104 键布局 */
    layout?: IVirtualKeyboardLayout;
    /** 初始激活的修饰键列表 */
    modifiers?: readonly KeyCode[];
    /** 是否直接触发修饰键而非切换修饰键状态，默认为 false */
    emitAssist?: boolean;
    /** 允许触发的主键列表，省略或为空时不限制 */
    emittable?: readonly KeyCode[];
    /** 键盘与背景边缘的内边距 */
    pad?: number;
    /** 面板定位锚点 */
    anc?: ElementAnchor;
    /** 可选全屏遮罩定位，传入时拦截背景点击并在点击遮罩外区时关闭 */
    backdropLoc?: ElementLocator;
}

export type VirtualKeyboardEmits = {
    /** 选中按键时触发 */
    select: (result: IVirtualKeyResult) => void;
    /** 取消输入时触发 */
    cancel: () => void;
};

const virtualKeyboardProps = {
    props: [
        'loc',
        'x',
        'y',
        'width',
        'height',
        'anc',
        'backdropLoc',
        'layout',
        'modifiers',
        'emitAssist',
        'emittable',
        'pad',
        'controller',
        'instance',
        'state'
    ],
    emits: ['select', 'cancel']
} satisfies SetupComponentOptions<
    VirtualKeyboardProps,
    VirtualKeyboardEmits,
    keyof VirtualKeyboardEmits
>;

/**
 * 判断指定按键是否为修饰键
 * @param key 按键码
 */
export function isVirtualModifierKey(key: KeyCode): boolean {
    return MODIFIER_KEYS.has(key);
}

/**
 * 使用新按键系统模拟一次虚拟按键组合触发
 * @param hotkey 按键系统实例
 * @param result 虚拟按键选择结果
 */
export function emitVirtualKey(
    hotkey: IHotkeySystem,
    result: IVirtualKeyResult
): void {
    for (const mod of result.modifiers) {
        hotkey.down(mod);
    }
    hotkey.down(result.key);
    hotkey.up(result.key);
    for (let i = result.modifiers.length - 1; i >= 0; i--) {
        hotkey.up(result.modifiers[i]);
    }
}

export const VirtualKeyboard = defineComponent<
    VirtualKeyboardProps,
    VirtualKeyboardEmits,
    keyof VirtualKeyboardEmits
>((props, { emit }) => {
    const [loc, width, height] = lwh(props);
    const pad = computed(() => props.pad ?? DEFAULT_PADDING);
    const layout = computed(() => props.layout ?? createMainKeyboardLayout());

    const activeModifiers = ref<KeyCode[]>(
        props.modifiers ? Array.from(new Set(props.modifiers)) : []
    );
    const hoveredIndex = ref(-1);

    const baseFont = computed(() =>
        Font.defaults({ size: layout.value.fontSize })
    );
    const compactFont = computed(() =>
        Font.defaults({
            size: Math.max(Math.round(layout.value.fontSize * 0.72), 11)
        })
    );
    const subTextFont = computed(() =>
        Font.defaults({
            size: Math.max(Math.round(layout.value.fontSize * 0.68), 10)
        })
    );

    /** 布局超出容器尺寸时按 contain 规则等比缩小并居中，未超出时保持原尺寸 */
    const layoutTransform = computed(() => {
        const rawWidth = Math.max(layout.value.width, 1);
        const rawHeight = Math.max(layout.value.height, 1);
        const availWidth = Math.max(width.value - pad.value * 2, 1);
        const availHeight = Math.max(
            height.value - HEADER_HEIGHT - pad.value * 2,
            1
        );
        const widthRatio = availWidth / rawWidth;
        const heightRatio = availHeight / rawHeight;
        const needScale = widthRatio < 1 || heightRatio < 1;
        const scale = needScale ? Math.min(widthRatio, heightRatio) : 1;
        const offsetX = (width.value - rawWidth * scale) / 2;
        const offsetY =
            HEADER_HEIGHT +
            (height.value - HEADER_HEIGHT - rawHeight * scale) / 2;
        return { rawWidth, rawHeight, scale, offsetX, offsetY };
    });
    const containLoc = computed<ElementLocator>(() => {
        const trans = layoutTransform.value;
        return [trans.offsetX, trans.offsetY, trans.rawWidth, trans.rawHeight];
    });
    const containScale = computed<ElementScale>(() => {
        const trans = layoutTransform.value;
        return [trans.scale, trans.scale];
    });

    const isKeyEnabled = (key: KeyCode): boolean => {
        if (!props.emitAssist && isVirtualModifierKey(key)) return true;
        if (!props.emittable || props.emittable.length === 0) return true;
        return props.emittable.includes(key);
    };

    const toggleModifier = (key: KeyCode): void => {
        const index = activeModifiers.value.indexOf(key);
        if (index === -1) {
            activeModifiers.value = [...activeModifiers.value, key];
        } else {
            activeModifiers.value = activeModifiers.value.filter(
                v => v !== key
            );
        }
    };

    const clickKey = (item: IKeyboardItem): void => {
        if (!isKeyEnabled(item.key)) return;
        if (!props.emitAssist && isVirtualModifierKey(item.key)) {
            toggleModifier(item.key);
            return;
        }
        const modifiers = props.emitAssist ? [] : [...activeModifiers.value];
        emit('select', { key: item.key, modifiers });
    };

    const cancel = (): void => {
        emit('cancel');
    };

    const hotkey = useKey(props.state.hotkey.system)!;
    hotkey.implement('@common/exit', cancel);

    const getKeyLabel = (item: IKeyboardItem): string => {
        return item.text ?? KeyCodeUtils.toString(item.key);
    };

    const renderPanel = () => (
        <container loc={loc.value} anc={props.anc} nocache zIndex={10}>
            <g-rectr
                loc={[0, 0, width.value, height.value]}
                circle={[PANEL_CORNER_RADIUS]}
                fill
                stroke
                fillStyle={PANEL_BG_COLOR}
                strokeStyle={PANEL_BORDER_COLOR}
                lineWidth={1.5}
                zIndex={1}
            />
            <text
                text="虚拟键盘（可先点 Ctrl / Shift / Alt 组合）"
                loc={[pad.value + 2, HEADER_HEIGHT / 2 + 2]}
                anc={[0, 0.5]}
                font={HEADER_FONT}
                fillStyle="#cccccc"
                zIndex={5}
                noevent
            />
            <text
                text="「 关闭 」"
                loc={[width.value - pad.value, HEADER_HEIGHT / 2 + 2]}
                anc={[1, 0.5]}
                font={HEADER_FONT}
                fillStyle="#ffdd66"
                cursor="pointer"
                zIndex={10}
                onClick={cancel}
            />
            <g-line
                line={[
                    pad.value,
                    HEADER_HEIGHT + 2,
                    width.value - pad.value,
                    HEADER_HEIGHT + 2
                ]}
                strokeStyle="rgba(255, 255, 255, 0.16)"
                lineWidth={1}
                zIndex={5}
                noevent
            />
            <container
                loc={containLoc.value}
                scale={containScale.value}
                zIndex={5}
            >
                {layout.value.keys.map((item, i) => {
                    const enabled = isKeyEnabled(item.key);
                    const active =
                        !props.emitAssist &&
                        activeModifiers.value.includes(item.key);
                    const hovered = hoveredIndex.value === i;

                    let fillStyle = KEY_FILL_COLOR;
                    if (!enabled) fillStyle = KEY_DISABLED_COLOR;
                    else if (hovered) fillStyle = KEY_HOVER_COLOR;
                    else if (active) fillStyle = KEY_ACTIVE_COLOR;

                    let textColor = KEY_TEXT_COLOR;
                    if (!enabled) textColor = KEY_DISABLED_TEXT_COLOR;
                    else if (active) textColor = KEY_ACTIVE_TEXT_COLOR;

                    const strokeStyle = active ? KEY_ACTIVE_BORDER : KEY_BORDER;

                    const label = getKeyLabel(item);
                    let labelFont = baseFont.value;
                    if (label.length >= 4 || !isNil(item.subText)) {
                        labelFont = compactFont.value;
                    }
                    const keyLoc: ElementLocator = [
                        item.x,
                        item.y,
                        item.width,
                        item.height
                    ];

                    const hasSub = !isNil(item.subText);
                    const offset = hasSub ? 0.72 : 0.5;

                    return (
                        <container loc={keyLoc} nocache>
                            <g-rectr
                                loc={[0, 0, item.width, item.height]}
                                circle={[KEY_CORNER_RADIUS]}
                                fill
                                stroke
                                fillStyle={fillStyle}
                                strokeStyle={strokeStyle}
                                lineWidth={KEY_BORDER_WIDTH}
                                cursor={enabled ? 'pointer' : 'inherit'}
                                onEnter={() => (hoveredIndex.value = i)}
                                onLeave={() => (hoveredIndex.value = -1)}
                                onClick={() => clickKey(item)}
                            />
                            <text
                                hidden={!hasSub}
                                text={item.subText}
                                loc={[item.width / 2, item.height * 0.28]}
                                anc={[0.5, 0.5]}
                                font={subTextFont.value}
                                fillStyle={KEY_SUBTEXT_COLOR}
                                noevent
                            />
                            <text
                                text={label}
                                loc={[item.width / 2, item.height * offset]}
                                anc={[0.5, 0.5]}
                                font={labelFont}
                                fillStyle={textColor}
                                noevent
                            />
                        </container>
                    );
                })}
            </container>
        </container>
    );

    return () => {
        if (props.backdropLoc) {
            const bdW = props.backdropLoc[2] ?? 0;
            const bdH = props.backdropLoc[3] ?? 0;
            return (
                <container loc={props.backdropLoc} nocache>
                    <g-rect
                        loc={[0, 0, bdW, bdH]}
                        fill
                        fillStyle={BACKDROP_COLOR}
                        zIndex={0}
                        onClick={cancel}
                    />
                    {renderPanel()}
                </container>
            );
        }
        return renderPanel();
    };
}, virtualKeyboardProps);

/** @see {@link VirtualKeyboard} */
export const VirtualKeyboardUI = new GameUI(
    'virtual-keyboard',
    VirtualKeyboard
);

/**
 * 打开虚拟键盘并等待玩家选择一个按键或组合键，取消时返回 `null`
 * @param controller 在哪个 UI 控制器上打开
 * @param loc 虚拟键盘面板的定位
 * @param anc 虚拟键盘面板的锚点
 * @param props 额外参数，参考 {@link VirtualKeyboardProps}
 */
export function getVirtualKeyOnce(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    anc: ElementAnchor,
    props?: Partial<VirtualKeyboardProps>
): Promise<IVirtualKeyResult | null> {
    const { promise, resolve } =
        Promise.withResolvers<IVirtualKeyResult | null>();
    const instance = controller.open(
        VirtualKeyboardUI,
        {
            ...(props ?? {}),
            loc,
            anc,
            onSelect: result => {
                controller.close(instance);
                resolve(result);
            },
            onCancel: () => {
                controller.close(instance);
                resolve(null);
            }
        },
        true
    );
    return promise;
}
