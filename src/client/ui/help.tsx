import {
    GameUI,
    IHotkeyCommand,
    KeyCode,
    KeyCodeUtils,
    SetupComponentOptions
} from '@motajs/system';
import { ElementLocator, Font } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { layoutCol } from '@motajs/layout';
import { computed, defineComponent, ref } from 'vue';
import {
    IGameUIPropsBase,
    ListPage,
    Scroll,
    ScrollExpose,
    useKey
} from '@user/client-base';
import { MAIN_HEIGHT, MAIN_WIDTH } from '@/client/uiConstant';
import { viewport } from '@/client/viewport';

/** 左侧分组栏宽度 */
const GROUP_WIDTH = 160;
/** 左侧分组栏占整个界面的宽度比例 */
const GROUP_BASIS = GROUP_WIDTH / MAIN_WIDTH;
/** 左侧分组行高 */
const GROUP_LINE_HEIGHT = 24;
/** 每条说明行高 */
const ROW_HEIGHT = 24;
/** 标题字体 */
const TITLE_FONT = Font.defaults({ size: 15, weight: 700 });
/** 正文字体 */
const BODY_FONT = Font.defaults({ size: 13 });

/** 鼠标与基础交互说明列表 */
const BASIC_TIPS: readonly [string, string][] = [
    ['点击地图格', '自动寻路或单击瞬移至目标格'],
    ['点击勇士自身', '顺时针原地转向（同 Z 键）'],
    ['按住方向键', '连续向该方向移动，撞墙/遇怪停止'],
    ['按住 Ctrl 键', '对话/等待期间快速跳过剧情文本'],
    ['录像回放点击地图', '切换播放 / 暂停，滚轮调节倍速'],
    ['Alt + 数字键 1~0', '快速切换已在装备栏保存的套装'],
    ['浏览地图滚轮', '上下切换楼层，Alt+滚轮缩放视角']
];

/** 数字键显示顺序（与键盘主行 1~9, 0 一致） */
const DIGIT_ORDER: readonly KeyCode[] = [
    KeyCode.Digit1,
    KeyCode.Digit2,
    KeyCode.Digit3,
    KeyCode.Digit4,
    KeyCode.Digit5,
    KeyCode.Digit6,
    KeyCode.Digit7,
    KeyCode.Digit8,
    KeyCode.Digit9,
    KeyCode.Digit0
];

/** 尝试将同修饰键前缀的连续数字键组合折叠为简写（如 Alt + 1~0） */
function tryCollapseDigitRange(
    combos: readonly (readonly KeyCode[])[]
): string | null {
    if (combos.length < 3) return null;
    const prefixLen = combos[0].length - 1;
    if (prefixLen < 0) return null;
    const prefix = combos[0].slice(0, prefixLen);
    const digitIndices: number[] = [];
    for (const keys of combos) {
        if (keys.length !== prefixLen + 1) return null;
        for (let i = 0; i < prefixLen; i++) {
            if (keys[i] !== prefix[i]) return null;
        }
        const digitIdx = DIGIT_ORDER.indexOf(keys[prefixLen]);
        if (digitIdx < 0) return null;
        digitIndices.push(digitIdx);
    }
    const sorted = [...digitIndices].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] !== sorted[i - 1] + 1) return null;
    }
    const first = KeyCodeUtils.toString(DIGIT_ORDER[sorted[0]]);
    const last = KeyCodeUtils.toString(DIGIT_ORDER[sorted[sorted.length - 1]]);
    const prefixText =
        prefix.length > 0
            ? `${prefix.map(k => KeyCodeUtils.toString(k)).join(' + ')} + `
            : '';
    return `${prefixText}${first}~${last}`;
}

/** 将一组按键组合格式化为可读快捷键文本 */
function formatCommandHotkeys(command: IHotkeyCommand): string {
    const combos: KeyCode[][] = [];
    for (const [, keys] of command.iterateKeyCombinations()) {
        if (keys.length === 0) continue;
        combos.push(keys.slice());
    }
    if (combos.length === 0) return '未绑定';
    const collapsed = tryCollapseDigitRange(combos);
    if (collapsed) return collapsed;
    const parts = combos.map(keys =>
        keys.map((k: KeyCode) => KeyCodeUtils.toString(k)).join(' + ')
    );
    if (parts.length > 3) {
        return `${parts.slice(0, 3).join(' / ')} 等${parts.length}组`;
    }
    return parts.join(' / ');
}

export interface HelpProps extends IGameUIPropsBase, DefaultProps {}

const helpProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<HelpProps>;

/** 游戏操作与快捷键动态说明界面 */
export const Help = defineComponent<HelpProps>(props => {
    const groups = Array.from(props.state.hotkey.iterateGroups());
    const list: [string, string][] = [
        ['basic', '基础操作'],
        ...groups.map<[string, string]>(([id, group]) => [id, group.name])
    ];
    const selected = ref<string>('basic');
    const scrollRef = ref<ScrollExpose>();

    const rows = computed<readonly [string, string][]>(() => {
        if (selected.value === 'basic') {
            return BASIC_TIPS;
        }
        const group = props.state.hotkey.getGroup(selected.value);
        if (!group) return [];
        return group.commands.map(cmd => [cmd.name, formatCommandHotkeys(cmd)]);
    });

    const close = () => {
        props.controller.close(props.instance);
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', close).implement('@ui/help', close);

    const topBarHeight = 48;

    const renderRows = () => {
        const portrait = viewport.isPortrait.value;
        const contentWidth = portrait
            ? viewport.width.value - 24
            : MAIN_WIDTH - GROUP_WIDTH - 24;
        const contentHeight = portrait
            ? viewport.height.value - topBarHeight - 24
            : MAIN_HEIGHT - 24;
        const contentLoc: ElementLocator = [
            12,
            12,
            contentWidth,
            contentHeight
        ];
        const titleText =
            selected.value === 'basic'
                ? '常用鼠标与键盘操作'
                : `${props.state.hotkey.getGroup(selected.value)?.name ?? ''}快捷键`;
        // 纯函数竖排：零额外容器嵌套，直接算出标题与每行纵坐标
        const listLayout = layoutCol(
            [0, 0, contentWidth, 0],
            [24, ...rows.value.map(() => ROW_HEIGHT)],
            { gap: 4, padding: [4, 16, 12, 4] }
        );
        const titleLoc = listLayout.locs[0];
        const rightEdge = contentWidth - 16;
        return (
            <Scroll ref={scrollRef} loc={contentLoc}>
                <text
                    text={titleText}
                    loc={[titleLoc[0], (titleLoc[1] ?? 0) + 12]}
                    anc={[0, 0.5]}
                    font={TITLE_FONT}
                    fillStyle="gold"
                    noevent
                />
                {rows.value.map(([label, detail], index) => {
                    const rowLoc = listLayout.locs[index + 1];
                    const midY = (rowLoc[1] ?? 0) + ROW_HEIGHT / 2;
                    return [
                        <text
                            text={label}
                            loc={[rowLoc[0], midY]}
                            anc={[0, 0.5]}
                            font={BODY_FONT}
                            fillStyle="#eeeeee"
                            noevent
                        />,
                        <text
                            text={detail}
                            loc={[rightEdge, midY]}
                            anc={[1, 0.5]}
                            font={BODY_FONT}
                            fillStyle="#ffdd66"
                            noevent
                        />
                    ];
                })}
            </Scroll>
        );
    };

    return () => (
        <ListPage
            list={list}
            selected={selected.value}
            loc={viewport.fullLoc.value}
            basis={GROUP_BASIS}
            topBar={viewport.isPortrait.value}
            topBarHeight={topBarHeight}
            lineHeight={GROUP_LINE_HEIGHT}
            font={BODY_FONT}
            close
            onUpdate={(id: string) => {
                selected.value = id;
                scrollRef.value?.scrollTo(0, 0);
            }}
            onClose={close}
            nocache
        >
            {{ default: () => renderRows() }}
        </ListPage>
    );
}, helpProps);

/** 操作说明界面的 UI 控制器 */
export const HelpUI = new GameUI('help', Help);
