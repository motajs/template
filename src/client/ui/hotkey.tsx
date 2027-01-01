import {
    EVENT_KEY_CODE_MAP,
    GameUI,
    IHotkeyCommand,
    KeyCode,
    KeyCodeUtils,
    SetupComponentOptions
} from '@motajs/system';
import { Font } from '@motajs/render';
import { computed, defineComponent, onUnmounted, ref, shallowRef } from 'vue';
import {
    IGameUIPropsBase,
    ListPage,
    Scroll,
    ScrollExpose,
    useKey
} from '@user/client-base';
import { SaveCompression } from '@user/data-common';
import { viewport } from '@/client/viewport';

/** 界面左侧与顶部的内边距 */
const LEFT_PAD = 12;
const TOP_PAD = 16;
/** 左侧分组列表的宽度 */
const GROUP_WIDTH = 140;
/** 竖屏顶部标签栏高度 */
const TOP_BAR_HEIGHT = 48;
/** 左侧每一行分组的高度 */
const GROUP_ROW_HEIGHT = 28;
/** 底部操作栏高度 */
const FOOTER_HEIGHT = 40;
/** 单个按键框的宽度 */
const KEY_BOX_WIDTH = 188;
/** 竖屏单个按键框的宽度 */
const PORTRAIT_KEY_BOX_WIDTH = 156;
/** 按键框命中矩形的高度，保留上下间隙 */
const BOX_FILL_HEIGHT = 20;
/** 指令名的文本起始横坐标 */
const COMMAND_TEXT_LEFT = 8;
/** 界面内所有文本共用的字体 */
const CONTENT_FONT = Font.defaults({ size: 13 });

export interface HotkeySettingsProps extends IGameUIPropsBase {}

/** 热键设置组件的 props 声明 */
const hotkeySettingsProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<HotkeySettingsProps>;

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

    /** 渲染单个按键绑定框 */
    const renderKeyBox = (
        command: IHotkeyCommand,
        keys: readonly KeyCode[],
        index: number
    ) => {
        const isSelected =
            selectedCommand.value === command && selectedIndex.value === index;
        const showing =
            isSelected && heldKeys.value.length > 0 ? heldKeys.value : keys;
        return (
            <row
                key={index}
                center
                height={BOX_FILL_HEIGHT}
                bg="rgba(255, 255, 255, 0.08)"
                border={isSelected ? 'gold' : undefined}
                borderWidth={2}
                radius={4}
                cursor="pointer"
                onClick={getKeyClick(command, index)}
            >
                <text
                    text={formatCombination(showing)}
                    font={CONTENT_FONT}
                    fillStyle={isSelected ? 'gold' : '#ffffff'}
                    noevent
                />
            </row>
        );
    };

    /** 渲染单条热键指令行及其底部分割线 */
    const renderCommandRow = (
        command: IHotkeyCommand,
        index: number,
        keyBoxW: number
    ) => {
        const list = combinationLists.value[index] ?? [];
        return (
            <column
                key={`${selectedGroup.value}-${command.name}-${index}`}
                gap={6}
                padding={[0, 0, 0, COMMAND_TEXT_LEFT]}
            >
                <row justify="between" align="center" gap={12}>
                    <text
                        text={command.name}
                        font={CONTENT_FONT}
                        fillStyle="#ffffff"
                        noevent
                    />
                    <column gap={4} width={keyBoxW}>
                        {list.map((keys, j) => renderKeyBox(command, keys, j))}
                    </column>
                </row>
                <g-rect
                    fill
                    fillStyle="rgba(255, 255, 255, 0.14)"
                    height={1}
                    noevent
                />
            </column>
        );
    };

    /** 渲染右栏指令区与底部操作栏，作为 ListPage 默认插槽的内容 */
    const renderCommands = () => {
        const isPortrait = viewport.isPortrait.value;
        const totalW = viewport.width.value;
        const totalH = viewport.height.value;
        const contentW = isPortrait ? totalW : totalW - GROUP_WIDTH;
        const contentH = isPortrait ? totalH - TOP_BAR_HEIGHT : totalH;
        const keyBoxW = isPortrait ? PORTRAIT_KEY_BOX_WIDTH : KEY_BOX_WIDTH;
        return (
            <column loc={[0, 0, contentW, contentH]}>
                <Scroll
                    ref={scrollRef}
                    col={{
                        gap: 8,
                        padding: [TOP_PAD, LEFT_PAD + 16, 12, LEFT_PAD]
                    }}
                    grow
                >
                    {commands.value.map((cmd, i) =>
                        renderCommandRow(cmd, i, keyBoxW)
                    )}
                </Scroll>
                <g-rect
                    fill
                    fillStyle="rgba(255, 255, 255, 0.18)"
                    height={1}
                    margin={[0, LEFT_PAD]}
                    noevent
                />
                <row
                    justify="between"
                    align="center"
                    height={FOOTER_HEIGHT}
                    padding={[0, LEFT_PAD + 8]}
                >
                    <text
                        text={
                            selectedCommand.value
                                ? '清空当前按键'
                                : '点击按键框修改'
                        }
                        font={CONTENT_FONT}
                        fillStyle={
                            selectedCommand.value ? '#ff8888' : '#888888'
                        }
                        cursor={selectedCommand.value ? 'pointer' : 'default'}
                        onClick={clearSelectedKey}
                    />
                    <text
                        text="恢复默认按键"
                        font={CONTENT_FONT}
                        fillStyle="#ffdd66"
                        cursor="pointer"
                        onClick={resetAllHotkeys}
                    />
                </row>
            </column>
        );
    };

    return () => (
        <ListPage
            loc={viewport.fullLoc.value}
            basis={GROUP_WIDTH / viewport.width.value}
            topBar={viewport.isPortrait.value}
            topBarHeight={TOP_BAR_HEIGHT}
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
