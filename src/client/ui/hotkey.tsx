import {
    EVENT_KEY_CODE_MAP,
    GameUI,
    IHotkeyCommand,
    KeyCode,
    KeyCodeUtils,
    SetupComponentOptions
} from '@motajs/system';
import { ElementLocator, Font } from '@motajs/render';
import { computed, defineComponent, onUnmounted, ref, shallowRef } from 'vue';
import {
    IGameUIPropsBase,
    ListPage,
    Scroll,
    ScrollExpose,
    useKey
} from '@user/client-base';
import { SaveCompression } from '@user/data-common';
import { FULL_LOC, MAIN_HEIGHT, MAIN_WIDTH } from '@/client/uiConstant';

/** 界面左侧与顶部的内边距 */
const LEFT_PAD = 12;
const TOP_PAD = 16;
/** 左侧分组列表的宽度 */
const GROUP_WIDTH = 140;
/** 左侧分组列表占整个界面的宽度比例，交给 ListPage 决定列表区宽度 */
const GROUP_BASIS = GROUP_WIDTH / MAIN_WIDTH;
/** ListPage 内容区的宽度，即界面总宽减去左栏所占的比例 */
const CONTENT_WIDTH = MAIN_WIDTH * (1 - GROUP_BASIS);
/** 右栏指令区域的宽度，左右各留出一份内边距 */
const COMMAND_WIDTH = CONTENT_WIDTH - LEFT_PAD * 2;
/** 左侧每一行分组的高度 */
const GROUP_ROW_HEIGHT = 28;
/** 底部操作栏高度 */
const FOOTER_HEIGHT = 40;
/** 右栏指令区域的起始纵坐标，与普通设置页顶部对齐 */
const LIST_TOP = TOP_PAD;
/** 右栏指令区域的高度，底部留出恢复默认与清空按键按钮的空间 */
const LIST_HEIGHT = MAIN_HEIGHT - LIST_TOP - FOOTER_HEIGHT;
/** 右栏指令区域在 ListPage 内容区内的定位 */
const COMMAND_SCROLL_LOC: ElementLocator = [
    LEFT_PAD,
    LIST_TOP,
    COMMAND_WIDTH,
    LIST_HEIGHT
];
/** 右栏底部「清空当前」按钮定位 */
const CLEAR_BTN_LOC: ElementLocator = [
    LEFT_PAD + 8,
    MAIN_HEIGHT - FOOTER_HEIGHT / 2
];
/** 右栏底部「恢复默认」按钮定位 */
const RESET_BTN_LOC: ElementLocator = [
    LEFT_PAD + COMMAND_WIDTH - 8,
    MAIN_HEIGHT - FOOTER_HEIGHT / 2
];
/** 单个按键框的宽度 */
const KEY_BOX_WIDTH = 188;
/** 单个按键框的高度 */
const KEY_BOX_HEIGHT = 24;
/** 指令之间的纵向间隔（含底部分割线留白） */
const COMMAND_GAP = 12;
/** 按键框左边缘的横坐标（右侧为 Scroll 滚动条留出空间） */
const BOX_LEFT = COMMAND_WIDTH - KEY_BOX_WIDTH - 16;
/** 按键框命中矩形的高度，比整框少 4 像素以保留上下间隙 */
const BOX_FILL_HEIGHT = KEY_BOX_HEIGHT - 4;
/** 指令名的文本起始横坐标 */
const COMMAND_TEXT_LEFT = 8;
/** 界面内所有文本共用的字体 */
const CONTENT_FONT = Font.defaults({ size: 13 });

export interface HotkeySettingsProps extends IGameUIPropsBase {}

/** 热键设置组件的 props 声明 */
const hotkeySettingsProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<HotkeySettingsProps>;

interface ICommandRow {
    /** 该行对应的指令 */
    readonly command: IHotkeyCommand;
    /** 该行顶部纵坐标 */
    readonly top: number;
    /** 该行全部按键框占用的净高度（不含行间分割留白） */
    readonly boxesHeight: number;
    /** 该行底部分割线的纵坐标 */
    readonly dividerY: number;
}

/** 热键设置界面，左栏切换分组，右栏为每条指令的每个按键组合显示一个可点击框 */
export const HotkeySettings = defineComponent<HotkeySettingsProps>(props => {
    const hotkey = props.state.hotkey;
    const groups = Array.from(hotkey.iterateGroups());
    const selectedGroup = ref(groups.length > 0 ? groups[0][0] : '');
    /** 分组列表的显示项，第一项为分组 id，第二项为分组名称 */
    const groupItems: [string, string][] = groups.map(([id, group]) => [
        id,
        group.name
    ]);
    const commands = computed(() => {
        const group = hotkey.getGroup(selectedGroup.value);
        return group ? group.commands : [];
    });
    const selectedCommand = shallowRef<IHotkeyCommand | null>(null);
    const selectedIndex = ref(-1);
    const heldKeys = ref<KeyCode[]>([]);
    const combinationLists = ref<KeyCode[][][]>([]);
    const scrollRef = ref<ScrollExpose>();

    /** 将按键组合格式化为显示文本，空组合显示为未设置 */
    const formatCombination = (keys: readonly KeyCode[]): string => {
        if (keys.length === 0) return '未设置';
        return keys.map(key => KeyCodeUtils.toString(key)).join(' + ');
    };

    /** 重建按键组合快照，指令实例不是响应式的，不重建会让写回后的界面仍显示旧组合 */
    const refreshCombinations = (): void => {
        const lists: KeyCode[][][] = [];
        for (const command of commands.value) {
            const keys: KeyCode[][] = [];
            for (const pair of command.iterateKeyCombinations()) {
                keys.push(pair[1].slice());
            }
            lists.push(keys);
        }
        combinationLists.value = lists;
    };

    // 一次遍历预计算每条指令的顶部纵坐标与底部分割线位置，避免逐行求和
    const commandRows = computed<ICommandRow[]>(() => {
        const rows: ICommandRow[] = [];
        let top = 4;
        for (const command of commands.value) {
            const count = Math.max(command.length, 1);
            const boxesHeight = (count - 1) * KEY_BOX_HEIGHT + BOX_FILL_HEIGHT;
            const dividerY = top + boxesHeight + COMMAND_GAP / 2;
            rows.push({ command, top, boxesHeight, dividerY });
            top += count * KEY_BOX_HEIGHT + COMMAND_GAP;
        }
        return rows;
    });

    /** 移除文档上的按键监听 */
    const removeCapture = (): void => {
        document.removeEventListener('keydown', onKeyDown, true);
        document.removeEventListener('keyup', onKeyUp, true);
    };

    /** 取消捕获并清空选中态 */
    const cancelCapture = (): void => {
        removeCapture();
        selectedCommand.value = null;
        selectedIndex.value = -1;
        heldKeys.value = [];
    };

    /** 切换分组后右栏指令随之切换，取消当前捕获并回到顶部 */
    const selectGroup = (id: string): void => {
        cancelCapture();
        selectedGroup.value = id;
        refreshCombinations();
        scrollRef.value?.scrollTo(0, 0);
    };

    /** 选中一个按键框，并以捕获阶段监听文档按键事件 */
    const selectKey = (command: IHotkeyCommand, index: number): void => {
        cancelCapture();
        selectedCommand.value = command;
        selectedIndex.value = index;
        document.addEventListener('keydown', onKeyDown, true);
        document.addEventListener('keyup', onKeyUp, true);
    };

    /** 生成按键框的点击处理器，捕获该框对应的指令与组合下标 */
    const getKeyClick = (command: IHotkeyCommand, index: number) => () => {
        selectKey(command, index);
    };

    /** 捕获阶段处理按下事件，忽略重复与无法映射的按键 */
    const onKeyDown = (event: KeyboardEvent): void => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        const code = EVENT_KEY_CODE_MAP[event.keyCode];
        if (code === KeyCode.Unknown || !code) return;
        if (!heldKeys.value.includes(code)) heldKeys.value.push(code);
    };

    /** 捕获阶段处理抬起事件，首次抬起结束捕获并以抬起键作为主键 */
    const onKeyUp = (event: KeyboardEvent): void => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        const code = EVENT_KEY_CODE_MAP[event.keyCode];
        if (code === KeyCode.Unknown || !code) return;
        const command = selectedCommand.value;
        if (!command) {
            cancelCapture();
            return;
        }
        const combination = heldKeys.value.filter(key => key !== code);
        combination.push(code);
        command.setKeyCombination(selectedIndex.value, combination);
        props.state.save.setGlobal(
            '@system/hotkey',
            props.state.hotkey.saveState(SaveCompression.NoCompression)
        );
        refreshCombinations();
        cancelCapture();
    };

    onUnmounted(cancelCapture);
    refreshCombinations();

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', () => {
        if (selectedCommand.value) return;
        props.controller.close(props.instance);
    });

    /** 持久化当前全部热键配置至全局存储 */
    const persistHotkeys = (): void => {
        void props.state.save.setGlobal(
            '@system/hotkey',
            props.state.hotkey.saveState(SaveCompression.NoCompression)
        );
    };

    /** 清空当前选中的按键框组合 */
    const clearSelectedKey = (): void => {
        const command = selectedCommand.value;
        if (!command || selectedIndex.value < 0) return;
        command.setKeyCombination(selectedIndex.value, []);
        persistHotkeys();
        refreshCombinations();
        cancelCapture();
        props.state.emitTip(`已清空「${command.name}」的该按键绑定`);
    };

    /** 将全部热键恢复为默认组合 */
    const resetAllHotkeys = (): void => {
        cancelCapture();
        for (const [, group] of hotkey.iterateGroups()) {
            for (const command of group.commands) {
                command.reset();
            }
        }
        persistHotkeys();
        refreshCombinations();
        props.state.emitTip('已恢复全部默认按键！');
    };

    /** 关闭界面，返回文本是实际的关闭路径 */
    const close = (): void => {
        cancelCapture();
        props.controller.close(props.instance);
    };

    /** 渲染右栏指令区与底部操作栏，作为 ListPage 默认插槽的内容 */
    const renderCommands = () => (
        <container loc={[0, 0, CONTENT_WIDTH, MAIN_HEIGHT]} nocache>
            <Scroll ref={scrollRef} loc={COMMAND_SCROLL_LOC}>
                {/* 每条指令名、按键框与行间分割线展开为同级子项 */}
                {commandRows.value.map((row, i) => {
                    const list = combinationLists.value[i] ?? [];
                    const nameLoc: ElementLocator = [
                        COMMAND_TEXT_LEFT,
                        row.top + row.boxesHeight / 2
                    ];
                    return [
                        <text
                            text={row.command.name}
                            loc={nameLoc}
                            anc={[0, 0.5]}
                            font={CONTENT_FONT}
                            fillStyle="#ffffff"
                            noevent
                        />,
                        ...list.map((keys, j) => {
                            const boxTop = row.top + j * KEY_BOX_HEIGHT;
                            const isSelected =
                                selectedCommand.value === row.command &&
                                selectedIndex.value === j;
                            const showing =
                                isSelected && heldKeys.value.length > 0
                                    ? heldKeys.value
                                    : keys;
                            const boxLoc: ElementLocator = [
                                BOX_LEFT,
                                boxTop,
                                KEY_BOX_WIDTH,
                                BOX_FILL_HEIGHT
                            ];
                            const textLoc: ElementLocator = [
                                BOX_LEFT + KEY_BOX_WIDTH / 2,
                                boxTop + BOX_FILL_HEIGHT / 2
                            ];
                            // 每个组合展开为按键框与文本两个同级子项
                            return [
                                // 选中按键框同样只切换这个既有矩形的描边
                                <g-rectr
                                    loc={boxLoc}
                                    circle={[4]}
                                    fill
                                    stroke
                                    fillStyle="rgba(255, 255, 255, 0.08)"
                                    strokeStyle={
                                        isSelected ? 'gold' : 'transparent'
                                    }
                                    lineWidth={isSelected ? 2 : 1}
                                    cursor="pointer"
                                    onClick={getKeyClick(row.command, j)}
                                />,
                                <text
                                    text={formatCombination(showing)}
                                    loc={textLoc}
                                    anc={[0.5, 0.5]}
                                    font={CONTENT_FONT}
                                    fillStyle={isSelected ? 'gold' : '#ffffff'}
                                    noevent
                                />
                            ];
                        }),
                        <g-line
                            line={[
                                COMMAND_TEXT_LEFT,
                                row.dividerY,
                                COMMAND_WIDTH - 16,
                                row.dividerY
                            ]}
                            strokeStyle="rgba(255, 255, 255, 0.14)"
                            lineWidth={1}
                            noevent
                        />
                    ];
                })}
            </Scroll>
            <g-line
                line={[
                    LEFT_PAD,
                    MAIN_HEIGHT - FOOTER_HEIGHT,
                    LEFT_PAD + COMMAND_WIDTH,
                    MAIN_HEIGHT - FOOTER_HEIGHT
                ]}
                strokeStyle="rgba(255, 255, 255, 0.18)"
                lineWidth={1}
                noevent
            />
            <text
                text={selectedCommand.value ? '清空当前按键' : '点击按键框修改'}
                loc={CLEAR_BTN_LOC}
                anc={[0, 0.5]}
                font={CONTENT_FONT}
                fillStyle={selectedCommand.value ? '#ff8888' : '#888888'}
                cursor={selectedCommand.value ? 'pointer' : 'default'}
                onClick={clearSelectedKey}
            />
            <text
                text="恢复默认按键"
                loc={RESET_BTN_LOC}
                anc={[1, 0.5]}
                font={CONTENT_FONT}
                fillStyle="#ffdd66"
                cursor="pointer"
                onClick={resetAllHotkeys}
            />
        </container>
    );

    return () => (
        <ListPage
            loc={FULL_LOC}
            basis={GROUP_BASIS}
            list={groupItems}
            selected={selectedGroup.value}
            lineHeight={GROUP_ROW_HEIGHT}
            font={CONTENT_FONT}
            close
            onUpdate={selectGroup}
            onClose={close}
            nocache
        >
            {{ default: () => renderCommands() }}
        </ListPage>
    );
}, hotkeySettingsProps);

/** 热键设置界面的 UI 控制器 */
export const HotkeySettingsUI = new GameUI('hotkey-settings', HotkeySettings);
