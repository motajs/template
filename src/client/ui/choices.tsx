import {
    CanvasStyle,
    ElementAnchor,
    ElementLocator,
    Font
} from '@motajs/render';
import {
    computed,
    defineComponent,
    inject,
    onUnmounted,
    ref,
    shallowReactive
} from 'vue';
import {
    Icon,
    TextContent,
    TextContentProps,
    Selection,
    Page,
    PageExpose,
    IGameUIPropsBase,
    useKey,
    Background
} from '@user/client-base';
import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import { xywh } from '@motajs/render-vue';
import { IClientCore } from '@user/client-modules';
import { ReplayCode, ReplayCommandResult } from '@user/data-common';
import { consumePassiveReplay } from '@/data/replay';

export interface ConfirmBoxProps extends IGameUIPropsBase, TextContentProps {
    /** 确认框的提示文本内容 */
    text?: string;
    /** 确认/取消按钮的字体样式 */
    selFont?: Font;
    /** 确认/取消按钮的文本颜色 */
    selFill?: CanvasStyle;
    /** 对话框内部所有元素的内边距 */
    pad?: number;
    /** 确认按钮的显示文本，默认为"确认" */
    yesText?: string;
    /** 取消按钮的显示文本，默认为"取消" */
    noText?: string;
    /** 窗口皮肤图片ID，用于对话框背景绘制 */
    winskin?: string;
    /** 是否默认选中确认按钮 */
    defaultYes?: boolean;
    /** 对话框背景颜色，当未设置 winskin 时生效 */
    color?: CanvasStyle;
    /** 对话框边框颜色，当未设置 winskin 时生效 */
    border?: CanvasStyle;
    /** 是否使用全新的按键作用域，此时选择框的按键作用域不会包含原本的按键指令实现，默认会使用全新作用域 */
    freshScope?: boolean;
}

export type ConfirmBoxEmits = {
    yes: () => void;
    no: () => void;
};

const confirmBoxProps = {
    props: [
        'text',
        'selFont',
        'selFill',
        'pad',
        'yesText',
        'noText',
        'winskin',
        'defaultYes',
        'color',
        'border',
        'freshScope',
        'state',
        'loc',
        'anc',
        'x',
        'y',
        'width',
        'height'
    ],
    emits: ['no', 'yes']
} satisfies SetupComponentOptions<
    ConfirmBoxProps,
    ConfirmBoxEmits,
    keyof ConfirmBoxEmits
>;

/**
 * 确认框组件，与 2.x 的 drawConfirm 类似，可以键盘操作，单次调用参考 {@link getConfirm}。
 * 参数参考 {@link ConfirmBoxProps}，事件参考 {@link ConfirmBoxEmits}，用例如下：
 * ```tsx
 * const onYes = () => console.log('yes');
 * const onNo = () => console.log('no');
 *
 * <ConfirmBox
 *   text="是否要返回标题界面"
 *   // 使用 winskin 图片作为背景
 *   winskin="winskin.png"
 *   // 使用颜色作为背景和边框，如果设置了 winskin，那么此参数无效
 *   color="#333"
 *   border="gold"
 *   // 设置选项的字体
 *   selFont={new Font('Verdana', 16)}
 *   // 设置选项的文本颜色
 *   selFill="#d48"
 *   // 完全继承 TextContent 的参数，因此可以填写 font 参数指定文本字体
 *   font={new Font('arial')}
 *   onYes={onYes}
 *   onNo={onNo}
 * />
 * ```
 */
export const ConfirmBox = defineComponent<
    ConfirmBoxProps,
    ConfirmBoxEmits,
    keyof ConfirmBoxEmits
>((props, { emit, attrs }) => {
    /** 当前高度，通过 TextContent autoHeight 计算 */
    const height = ref(200);
    /** 当前选中的是确认还是取消 */
    const selected = ref(!!props.defaultYes);
    /** 确认按钮的尺寸 */
    const yesSize = ref<[number, number]>([0, 0]);
    /** 取消按钮的尺寸 */
    const noSize = ref<[number, number]>([0, 0]);

    const [x, y, width] = xywh(props);

    /** 确认框的位置 */
    const loc = computed<ElementLocator>(() => {
        return [x.value, y.value, width.value, height.value];
    });
    /** 确认字符串 */
    const yesText = computed(() => props.yesText ?? '确认');
    /** 取消字符串 */
    const noText = computed(() => props.noText ?? '取消');
    /** 内边距 */
    const pad = computed(() => props.pad ?? 24);
    /** 确认的位置 */
    const yesLoc = computed<ElementLocator>(() => {
        const y = height.value - pad.value;
        return [width.value / 3, y];
    });
    /** 取消的位置 */
    const noLoc = computed<ElementLocator>(() => {
        const y = height.value - pad.value;
        return [(width.value / 3) * 2, y];
    });
    /** 文字的位置 */
    const contentLoc = computed<ElementLocator>(() => {
        const w = width.value - pad.value * 2;
        return [width.value / 2, pad.value, w, 0];
    });
    /** 选择光标的位置 */
    const selectLoc = computed<ElementLocator>(() => {
        if (selected.value) {
            const [x = 0, y = 0] = yesLoc.value;
            const [width, height] = yesSize.value;
            return [x, y + 4, width + 8, height + 8];
        } else {
            const [x = 0, y = 0] = noLoc.value;
            const [width, height] = noSize.value;
            return [x, y + 4, width + 8, height + 8];
        }
    });

    /** 更新 TextContent 高度 */
    const onUpdateHeight = (textHeight: number) => {
        height.value = textHeight + pad.value * 4;
    };

    /** 更新确认按钮的尺寸 */
    const updateYesSize = (width: number, height: number) => {
        yesSize.value = [width, height];
    };

    /** 更新取消按钮的尺寸 */
    const updateNoSize = (width: number, height: number) => {
        noSize.value = [width, height];
    };

    const key = useKey(props.state.hotkey.system, props.freshScope ?? true)!;
    key.implement('@common/confirm', () => {
        if (selected.value) emit('yes');
        else emit('no');
    });
    key.implement('@common/select-left', () => void (selected.value = true));
    key.implement('@common/select-right', () => void (selected.value = false));
    key.implement('@common/exit', () => emit('no'));

    return () => (
        <container loc={loc.value} anc={props.anc}>
            <Background
                loc={[0, 0, width.value, height.value]}
                winskin={props.winskin}
                color={props.color ?? '#333'}
                border={props.border}
                zIndex={0}
            />
            <TextContent
                {...attrs}
                loc={contentLoc.value}
                anc={[0.5, 0]}
                text={props.text}
                zIndex={5}
                autoHeight
                onUpdateHeight={onUpdateHeight}
            />
            <Selection
                loc={selectLoc.value}
                anc={[0.5, 1]}
                winskin={props.winskin}
                border={props.border}
                noevent
                zIndex={10}
            />
            <text
                loc={yesLoc.value}
                anc={[0.5, 1]}
                text={yesText.value}
                fillStyle={props.selFill}
                font={props.selFont}
                cursor="pointer"
                zIndex={15}
                onClick={() => emit('yes')}
                onEnter={() => (selected.value = true)}
                onUpdateSize={updateYesSize}
            />
            <text
                loc={noLoc.value}
                anc={[0.5, 1]}
                text={noText.value}
                fillStyle={props.selFill}
                font={props.selFont}
                cursor="pointer"
                zIndex={15}
                onClick={() => emit('no')}
                onEnter={() => (selected.value = false)}
                onUpdateSize={updateNoSize}
            />
        </container>
    );
}, confirmBoxProps);

export type ChoiceKey = string | number;

export interface IChoiceItemOption {
    /** 选项文本颜色 */
    readonly color?: CanvasStyle;
    /** 选项前置图标（图块数字或图块 id） */
    readonly icon?: number | string;
    /** 是否满足选择条件，设为 false 时置灰不可选，默认 true */
    readonly need?: boolean;
}

export type ChoiceItem<T extends ChoiceKey = ChoiceKey> =
    | [key: T, text: string]
    | [key: T, text: string, option: IChoiceItemOption];

export interface ChoicesProps extends TextContentProps {
    /** 选项数组 */
    choices: ChoiceItem[];
    /** 选择框的最大高度，超过时将分页显示 */
    maxHeight?: number;
    /** 选择框的提示文本内容 */
    text?: string;
    /** 选择框的标题文本 */
    title?: string;
    /** 窗口皮肤图片ID，用于对话框背景绘制 */
    winskin?: string;
    /** 对话框背景颜色，当未设置 winskin 时生效 */
    color?: CanvasStyle;
    /** 对话框边框颜色，当未设置 winskin 时生效 */
    border?: CanvasStyle;
    /** 选项文本的字体样式 */
    selFont?: Font;
    /** 选项文本的颜色 */
    selFill?: CanvasStyle;
    /** 标题文本的字体样式 */
    titleFont?: Font;
    /** 标题文本的颜色 */
    titleFill?: CanvasStyle;
    /** 对话框内部所有元素的内边距 */
    pad?: number;
    /** 选项之间的垂直间隔 */
    interval?: number;
    /** 默认选中的选项索引 */
    selected?: number;
    /** 超时时长（毫秒），大于 0 时到期自动确认当前选中项 */
    timeout?: number;
    /** 是否使用全新的按键作用域，此时选择框的按键作用域不会包含原本的按键指令实现，默认会使用全新作用域 */
    freshScope?: boolean;
}

export type ChoicesEmits = {
    choose: (key: ChoiceKey) => void;
};

const choicesProps = {
    props: [
        'choices',
        'maxHeight',
        'text',
        'title',
        'winskin',
        'color',
        'border',
        'selFont',
        'selFill',
        'titleFont',
        'titleFill',
        'pad',
        'interval',
        'selected',
        'timeout',
        'freshScope',
        'loc',
        'anc',
        'x',
        'y',
        'width',
        'height'
    ],
    emits: ['choose']
} satisfies SetupComponentOptions<
    ChoicesProps,
    ChoicesEmits,
    keyof ChoicesEmits
>;

/**
 * 选项框组件，用于在多个选项中选择一个，例如样板的系统设置就由它实现。单次调用参考 {@link getChoice}。
 * 参数参考 {@link ChoicesProps}，事件参考 {@link ChoicesEmits}。用例如下：
 * ```tsx
 * <Choices
 *   // 选项数组，每一项是一个二元素数组，第一项表示这个选项的 id，在选中时会以此作为参数传递给事件
 *   // 第二项表示这一项的内容，即展示给玩家看的内容
 *   choices={[[0, '选项1'], [100, '选项2']]}
 *   text="请选择一项"
 *   title="选项"
 *   // 使用 winskin 图片作为背景
 *   winskin="winskin.png"
 *   // 使用颜色作为背景和边框，如果设置了 winskin，那么此参数无效
 *   color="#333"
 *   border="gold"
 *   // 调整每两个选项之间的间隔
 *   interval={12}
 *   // 设置选项的字体
 *   selFont={new Font('Verdana', 16)}
 *   // 设置选项的文本颜色
 *   selFill="#d48"
 *   // 设置标题的字体
 *   titleFont={new Font('Verdana', 16)}
 *   // 设置标题的文本颜色
 *   selFill="gold"
 *   // 完全继承 TextContent 的参数，因此可以填写 font 参数指定文本字体
 *   font={new Font('arial')}
 *   // 当选择某一项时触发
 *   onChoice={(choice) => console.log(choice)}
 * />
 * ```
 */
export const Choices = defineComponent<
    ChoicesProps,
    ChoicesEmits,
    keyof ChoicesEmits
>((props, { emit, attrs }) => {
    const state = inject<IClientCore | null>('@default/state', null);

    /** 标题高度 */
    const titleHeight = ref(0);
    /** 正文高度 */
    const contentHeight = ref(0);
    /** 当前选中项 */
    const selected = ref(props.selected ?? 0);
    /** 分页组件 */
    const pageCom = ref<PageExpose>();
    /** 选择框尺寸 */
    const choiceSize = shallowReactive<[number, number][]>([]);

    const [x, y, width] = xywh(props);

    /** 标题字体 */
    const titleFont = computed(
        () => props.titleFont ?? Font.defaults({ size: 18 })
    );
    /** 选择项的字体 */
    const selFont = computed(() => props.selFont ?? new Font());
    /** 面板的最大高度 */
    const maxHeight = computed(() => props.maxHeight ?? 360);
    /** 对话框内容的内边距 */
    const pad = computed(() => props.pad ?? 28);
    /** 选择项的行间距 */
    const choiceInterval = computed(() => props.interval ?? 16);
    /** 是否有正文 */
    const hasText = computed(() => !!props.text);
    /** 是否有标题 */
    const hasTitle = computed(() => !!props.title);
    /** 正文的宽度 */
    const contentWidth = computed(() => width.value - pad.value * 2);
    /** 单个选择项的高度 */
    const choiceHeight = computed(
        () => selFont.value.size + 8 + choiceInterval.value
    );
    /** 正文内容的顶部纵坐标 */
    const contentY = computed(() => {
        if (hasTitle.value) {
            return pad.value + titleHeight.value + pad.value / 2;
        } else {
            return pad.value;
        }
    });
    /** 选择项内容的顶部纵坐标 */
    const choicesY = computed(() => {
        const padding = pad.value;
        const text = hasText.value;
        let y = padding;
        if (hasTitle.value) {
            y += titleHeight.value;
            if (text) {
                y += padding / 2;
            } else {
                y += padding;
            }
        }
        if (text) {
            y += contentHeight.value;
            y += padding / 2;
        }
        return y;
    });
    /** 不显示分页栏时，选择项区域可用的最大高度 */
    const choicesSinglePageMaxHeight = computed(
        () => maxHeight.value - choicesY.value - pad.value
    );
    /** 显示分页栏时，选择项区域可用的最大高度 */
    const choicesPagedMaxHeight = computed(
        () =>
            maxHeight.value -
            choicesY.value -
            pad.value * 2 -
            selFont.value.size -
            8
    );
    /** 每页的选择项数量 */
    const choiceCountPerPage = computed(() => {
        const totalHeight = props.choices.length * choiceHeight.value;
        if (totalHeight <= choicesSinglePageMaxHeight.value) {
            return Math.max(props.choices.length, 1);
        }
        return Math.max(
            Math.floor(choicesPagedMaxHeight.value / choiceHeight.value),
            1
        );
    });
    /** 页码数 */
    const pages = computed(() =>
        Math.ceil(props.choices.length / choiceCountPerPage.value)
    );
    /** 当前页选择项的整体高度 */
    const choicesHeight = computed(() => {
        const padBottom = pages.value > 1 ? pad.value + selFont.value.size : 0;
        if (props.choices.length > choiceCountPerPage.value) {
            return choiceCountPerPage.value * choiceHeight.value + padBottom;
        } else {
            return props.choices.length * choiceHeight.value + padBottom;
        }
    });
    /** 容器的高度 */
    const boxHeight = computed(() => {
        if (props.choices.length > choiceCountPerPage.value) {
            return (
                choicesHeight.value +
                choicesY.value +
                // 不乘2是因为 choiceY 已经算上了顶部填充
                pad.value
            );
        } else {
            return (
                choicesHeight.value +
                choicesY.value +
                // 不乘2是因为 choiceY 已经算上了顶部填充
                pad.value
            );
        }
    });
    /** 容器的定位 */
    const boxLoc = computed<ElementLocator>(() => {
        return [x.value, y.value, width.value, boxHeight.value];
    });
    /** 标题的定位 */
    const titleLoc = computed<ElementLocator>(() => {
        return [width.value / 2, pad.value];
    });
    /** 正文的定位 */
    const contentLoc = computed<ElementLocator>(() => {
        return [width.value / 2, contentY.value, contentWidth.value, 0];
    });
    /** 选择项容器的定位 */
    const choiceLoc = computed<ElementLocator>(() => {
        return [
            width.value / 2,
            choicesY.value,
            contentWidth.value,
            choicesHeight.value
        ];
    });
    /** 当前选中项的定位 */
    const selectionLoc = computed<ElementLocator>(() => {
        const [w = 200, h = 200] = choiceSize[selected.value] ?? [];
        return [
            width.value / 2 - pad.value,
            (selected.value + 0.5) * choiceHeight.value,
            w + 8,
            h + 8
        ];
    });

    /** 获取当前页的内容 */
    const getPageContent = (page: number) => {
        const count = choiceCountPerPage.value;
        return props.choices.slice(page * count, (page + 1) * count);
    };

    /** 获取指定索引的选择项坐标 */
    const getChoiceLoc = (index: number): ElementLocator => {
        return [
            width.value / 2 - pad.value,
            choiceHeight.value * (index + 0.5)
        ];
    };

    /** 更新正文的高度 */
    const updateContentHeight = (height: number) => {
        contentHeight.value = height;
    };

    /** 更新标题的高度 */
    const updateTitleHeight = (_width: number, height: number) => {
        titleHeight.value = height;
    };

    /** 更新选择项的尺寸 */
    const updateChoiceSize = (index: number, width: number, height: number) => {
        choiceSize[index] = [width, height];
    };

    /** 切换页码时将选中项回到第一个 */
    const onPageChange = () => {
        selected.value = 0;
    };

    const isChoiceEnabled = (item: ChoiceItem | undefined): boolean => {
        return item !== undefined && item[2]?.need !== false;
    };

    const resolveChoiceIcon = (item: ChoiceItem): number | null => {
        const rawIcon = item[2]?.icon;
        if (rawIcon === undefined || !state) return null;
        const num = state.tileStore.num(rawIcon);
        return num !== undefined && num > 0 ? num : null;
    };

    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
    const clearChoiceTimeout = () => {
        if (timeoutTimer !== null) {
            clearTimeout(timeoutTimer);
            timeoutTimer = null;
        }
    };

    const emitChooseIfEnabled = (item: ChoiceItem | undefined) => {
        if (!item) return;
        if (!isChoiceEnabled(item)) {
            state?.soundPlayer.play('error.opus');
            return;
        }
        clearChoiceTimeout();
        emit('choose', item[0]);
    };

    if (props.timeout && props.timeout > 0) {
        timeoutTimer = setTimeout(() => {
            timeoutTimer = null;
            const page = pageCom.value?.now() ?? 0;
            const index = page * choiceCountPerPage.value + selected.value;
            const current = props.choices[index];
            if (isChoiceEnabled(current)) {
                emit('choose', current[0]);
                return;
            }
            const firstEnabled = props.choices.find(isChoiceEnabled);
            if (firstEnabled) {
                emit('choose', firstEnabled[0]);
            } else if (props.choices.length > 0) {
                emit('choose', props.choices[0][0]);
            }
        }, props.timeout);
    }

    onUnmounted(() => {
        clearChoiceTimeout();
    });

    if (state) {
        const key = useKey(state.hotkey.system, props.freshScope)!;
        key.implement('@common/select-up', () => {
            if (selected.value === 0) {
                if (pageCom.value?.now() !== 0) {
                    pageCom.value?.movePage(-1);
                    selected.value = choiceCountPerPage.value - 1;
                }
            } else {
                selected.value--;
            }
        });
        key.implement('@common/select-down', () => {
            const page = pageCom.value?.now() ?? 0;
            if (selected.value === choiceCountPerPage.value - 1) {
                if (page < pages.value - 1) {
                    pageCom.value?.movePage(1);
                    selected.value = 0;
                }
            } else {
                const index = page * choiceCountPerPage.value + selected.value;
                if (index < props.choices.length - 1) {
                    selected.value++;
                }
            }
        });
        key.implement('@common/select-left', () => pageCom.value?.movePage(-1));
        key.implement('@common/select-right', () => pageCom.value?.movePage(1));
        key.implement('@common/confirm', () => {
            const page = pageCom.value?.now() ?? 0;
            const index = page * choiceCountPerPage.value + selected.value;
            emitChooseIfEnabled(props.choices[index]);
        });
    }

    return () => (
        <container loc={boxLoc.value} anc={props.anc} nocache>
            <Background
                loc={[0, 0, width.value, boxHeight.value]}
                winskin={props.winskin}
                color={props.color ?? '#333'}
                border={props.border}
            />
            <text
                hidden={!hasTitle.value}
                loc={titleLoc.value}
                anc={[0.5, 0]}
                text={props.title}
                font={titleFont.value}
                fillStyle={props.titleFill ?? 'gold'}
                zIndex={5}
                onUpdateSize={updateTitleHeight}
            />
            <TextContent
                {...attrs}
                hidden={!hasText.value}
                text={props.text}
                loc={contentLoc.value}
                anc={[0.5, 0]}
                width={contentWidth.value}
                zIndex={5}
                autoHeight
                onUpdateHeight={updateContentHeight}
            />
            <Page
                ref={pageCom}
                loc={choiceLoc.value}
                anc={[0.5, 0]}
                pages={pages.value}
                font={props.selFont}
                hideIfSingle
                onPageChange={onPageChange}
            >
                {(page: number) => [
                    <Selection
                        loc={selectionLoc.value}
                        anc={[0.5, 0.5]}
                        winskin={props.winskin}
                        color={props.color}
                        border={props.border}
                    />,
                    ...getPageContent(page).flatMap((v, i) => {
                        const opt = v[2];
                        const disabled = opt?.need === false;
                        const fillStyle = disabled
                            ? '#888888'
                            : (opt?.color ?? props.selFill ?? '#ffffff');
                        const iconNum = resolveChoiceIcon(v);
                        const [cx = 0, cy = 0] = getChoiceLoc(i);
                        const iconSize = Math.min(20, selFont.value.size + 4);
                        const textWidth = choiceSize[i]?.[0] ?? 0;
                        const textNode = (
                            <text
                                key={`choice-${page}-${String(v[0])}`}
                                text={v[1]}
                                loc={[iconNum ? cx + iconSize / 2 + 2 : cx, cy]}
                                anc={[0.5, 0.5]}
                                font={props.selFont}
                                cursor={disabled ? 'default' : 'pointer'}
                                zIndex={5}
                                fillStyle={fillStyle}
                                onClick={() => emitChooseIfEnabled(v)}
                                onUpdateSize={(width, height) =>
                                    updateChoiceSize(
                                        i,
                                        iconNum ? width + iconSize + 6 : width,
                                        height
                                    )
                                }
                                onEnter={() => (selected.value = i)}
                            />
                        );
                        if (iconNum !== null && state) {
                            const iconX = cx - textWidth / 2 + iconSize / 2;
                            return [
                                <Icon
                                    key={`icon-${page}-${String(v[0])}`}
                                    icon={iconNum}
                                    materials={state.materials}
                                    loc={[iconX, cy, iconSize, iconSize]}
                                    anc={[0.5, 0.5]}
                                    alpha={disabled ? 0.5 : 1}
                                    zIndex={5}
                                    noanti
                                    noevent
                                />,
                                textNode
                            ];
                        }
                        return [textNode];
                    })
                ]}
            </Page>
        </container>
    );
}, choicesProps);

/**
 * 弹出一个确认框，然后将确认结果返回，例如给玩家弹出一个确认框，并获取玩家是否确认：
 * ```ts
 * const confirm = await getConfirm(
 *   // 在哪个 UI 控制器上打开，对于一般 UI 组件来说，直接填写 props.controller 即可
 *   props.controller,
 *   // 确认内容
 *   '确认要 xxx 吗？',
 *   // 确认框的位置，高度参数由组件内部计算得出，指定无效
 *   [240, 240, 240, 0],
 *   // 确认框的锚点
 *   [0.5, 0.5],
 *   // 可以给选择框传入其他的 props，例如指定字体，此项可选
 *   { font: new Font('Verdana', 20) }
 * );
 * // 之后，就可以直接判断 confirm 来执行不同的操作了
 * if (confirm) { ... }
 * ```
 * @param controller UI 控制器
 * @param text 确认文本内容
 * @param loc 确认框的位置
 * @param anc 确认框的锚点
 * @param props 额外的 props，参考 {@link ConfirmBoxProps}
 */
export function getConfirm(
    controller: IUIController<IGameUIPropsBase>,
    text: string,
    loc: ElementLocator,
    anc: ElementAnchor,
    props?: Partial<ConfirmBoxProps>
) {
    return new Promise<boolean>(res => {
        const instance = controller.open(
            ConfirmBoxUI,
            {
                ...(props ?? {}),
                loc,
                anc,
                text,
                onYes: () => {
                    controller.close(instance);
                    res(true);
                },
                onNo: () => {
                    controller.close(instance);
                    res(false);
                }
            },
            true
        );
    });
}

/**
 * 弹出一个选择框，然后将选择结果返回，例如给玩家弹出一个选择框，并获取玩家选择了哪个：
 * ```ts
 * const choice = await getChoice(
 *   // 在哪个 UI 控制器上打开，对于一般 UI 组件来说，直接填写 props.controller 即可
 *   props.controller,
 *   // 选项内容，参考 Choices 的注释
 *   [[0, '选项1'], [1, '选项2'], [2, '选项3']],
 *   // 选择框的位置，高度参数由组件内部计算得出，指定无效
 *   [240, 240, 240, 0],
 *   // 选择框的锚点
 *   [0.5, 0.5],
 *   // 可以给选择框传入其他的 props，例如指定标题，此项可选
 *   { title: '选项标题' }
 * );
 * // 之后，就可以直接判断 choice 来执行不同的操作了
 * if (choice === 0) { ... }
 * ```
 * @param controller UI 控制器
 * @param choices 选择框的选项
 * @param loc 选择框的位置
 * @param anc 选择框的锚点
 * @param props 额外的 props，参考 {@link ChoicesProps}
 */
export function getChoice<T extends ChoiceKey = ChoiceKey>(
    controller: IUIController<IGameUIPropsBase>,
    choices: ChoiceItem<T>[],
    loc: ElementLocator,
    anc: ElementAnchor,
    props?: Partial<ChoicesProps>
): Promise<T> {
    return new Promise<T>(res => {
        const instance = controller.open(
            ChoicesUI,
            {
                ...(props ?? {}),
                choices,
                loc,
                anc,
                onChoose: key => {
                    controller.close(instance);
                    res(key as T);
                }
            },
            true
        );
    });
}

/**
 * 弹出一个确认框并将结果接入新版被动录像系统（回放时消费被动确认步，游玩时录制 `ReplayCode.Confirm`）。
 * @param controller UI 控制器
 * @param text 确认文本内容
 * @param loc 确认框的位置
 * @param anc 确认框的锚点
 * @param props 额外的 props，参考 {@link ConfirmBoxProps}
 */
export async function routedConfirm(
    controller: IUIController<IGameUIPropsBase>,
    text: string,
    loc: ElementLocator,
    anc: ElementAnchor,
    props?: Partial<ConfirmBoxProps>
): Promise<boolean> {
    const state =
        props?.state ?? controller.createPropsBase(null as never).state;
    const passive = await consumePassiveReplay<boolean>(
        state.replaySystem,
        ReplayCode.Confirm,
        params => {
            const raw = params[0];
            if (typeof raw !== 'boolean') {
                return {
                    status: ReplayCommandResult.Failed,
                    value: false
                };
            }
            return { status: ReplayCommandResult.Success, value: raw };
        }
    );
    if (passive.replaying) {
        return passive.value ?? false;
    }

    const confirm = await getConfirm(controller, text, loc, anc, props);
    state.replaySystem.record(ReplayCode.Confirm, confirm);
    return confirm;
}

/**
 * 弹出一个选择框并将结果接入新版被动录像系统（回放时消费被动选择步，游玩时录制 `ReplayCode.Choice`）。
 * @param controller UI 控制器
 * @param choices 选择框的选项
 * @param loc 选择框的位置
 * @param anc 选择框的锚点
 * @param props 额外的 props，参考 {@link ChoicesProps}
 */
export async function routedChoices<T extends ChoiceKey>(
    controller: IUIController<IGameUIPropsBase>,
    choices: ChoiceItem<T>[],
    loc: ElementLocator,
    anc: ElementAnchor,
    props?: Partial<ChoicesProps>
): Promise<T> {
    const state = controller.createPropsBase(null as never).state;
    const passive = await consumePassiveReplay<T | undefined>(
        state.replaySystem,
        ReplayCode.Choice,
        params => {
            const raw = params[0];
            const matched = choices.find(item => item[0] === raw);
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
            return { status: ReplayCommandResult.Success, value: raw as T };
        }
    );
    if (passive.replaying) {
        return passive.value ?? choices[0][0];
    }

    const choice = await getChoice(controller, choices, loc, anc, props);
    state.replaySystem.record(ReplayCode.Choice, choice);
    return choice;
}

/** @see {@link ConfirmBox} */
export const ConfirmBoxUI = new GameUI('confirm-box', ConfirmBox);
/** @see {@link Choices} */
export const ChoicesUI = new GameUI('choices', Choices);
