import { ElementLocator, Font } from '@motajs/render';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import { computed, defineComponent, ref } from 'vue';
import { Icon, IGameUIPropsBase, Scroll, useKey } from '@user/client-base';
import { IHeroState } from '@user/data-base';
import { ignoreCurrentReplaySafety, IHeroAttr } from '@user/data-common';
import { viewport } from '@/client';

export interface QuickEquipProps extends IGameUIPropsBase {
    /** 勇士状态对象 */
    readonly heroState: IHeroState<IHeroAttr>;
}

const quickEquipProps = {
    props: ['controller', 'instance', 'state', 'heroState']
} satisfies SetupComponentOptions<QuickEquipProps>;

//#region 布局常量

/** 快捷套装槽位顺序（对应 Alt + 1 ~ Alt + 0） */
const SLOT_KEYS: readonly string[] = [
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '0'
];

/** 弹窗外框边距（横屏） */
const PANEL_PAD_X = 40;
const PANEL_PAD_Y = 22;
/** 竖屏弹窗外框水平边距 */
const PORTRAIT_PANEL_PAD_X = 12;
/** 弹窗标题栏高度 */
const HEADER_HEIGHT = 34;
/** 滚动区边距 */
const SCROLL_PAD = 10;

/** 列表行内左侧「套装 X」标签区域宽度 */
const LABEL_WIDTH = 66;
/** 单个装备槽格尺寸与间距 */
const CELL_SIZE = 34;
const CELL_GAP = 6;
const CELL_STEP = CELL_SIZE + CELL_GAP;
const ICON_SIZE = 26;
const ICON_OFFSET = (CELL_SIZE - ICON_SIZE) / 2;
/** 行内上下留白与行间间距 */
const ROW_PAD_Y = 6;
const ROW_GAP = 8;
/** 右侧装备图标区左偏移 */
const GRID_LEFT = LABEL_WIDTH + 6;

const titleFont = Font.defaults({ size: 14, weight: 700 });
const labelFont = Font.defaults({ size: 13, weight: 700 });
const hintFont = Font.defaults({ size: 12 });

//#endregion

type QuickEquipMap = Record<string, (number | null)[]>;

/** 已保存快捷套装界面：展示 1~0 共 10 套已保存装备，点击任意行将当前身上装备覆盖保存至该套 */
export const QuickEquipPanel = defineComponent<QuickEquipProps>(props => {
    const hero = props.heroState;
    const version = ref(0);
    const hoveredKey = ref<string>('');

    const savedMap = computed<QuickEquipMap>(() => {
        void version.value;
        return (
            props.state.flags.getFieldValue<QuickEquipMap>('quickEquips') ?? {}
        );
    });

    const panelPadX = computed(() =>
        viewport.isPortrait.value ? PORTRAIT_PANEL_PAD_X : PANEL_PAD_X
    );
    const panelWidth = computed(
        () => viewport.width.value - panelPadX.value * 2
    );
    const panelHeight = computed(() => viewport.height.value - PANEL_PAD_Y * 2);
    const scrollWidth = computed(() => panelWidth.value - SCROLL_PAD * 2);
    const scrollHeight = computed(
        () => panelHeight.value - HEADER_HEIGHT - SCROLL_PAD * 2
    );
    const rowWidth = computed(() => scrollWidth.value - 14);
    const gridCols = computed(() => {
        const gridWidth = rowWidth.value - GRID_LEFT - 8;
        return Math.max(1, Math.floor((gridWidth + CELL_GAP) / CELL_STEP));
    });

    const slotCount = computed(() => Math.max(1, hero.equip.slots.length));
    const subRows = computed(() => Math.ceil(slotCount.value / gridCols.value));
    const rowHeight = computed(
        () =>
            ROW_PAD_Y * 2 +
            subRows.value * CELL_SIZE +
            (subRows.value - 1) * CELL_GAP
    );

    const close = () => {
        props.controller.close(props.instance);
    };

    const saveToSlot = (slotKey: string) => {
        if (props.state.replaySystem.sandbox) {
            props.state.emitTip('回放期间无法保存快捷套装！');
            return;
        }
        const currentEquips = hero.equip.getEquips();
        const currentNums = currentEquips.map(eq => (eq ? eq.item.num : null));
        const nextMap: QuickEquipMap = {
            ...savedMap.value,
            [slotKey]: currentNums
        };
        ignoreCurrentReplaySafety();
        props.state.flags.setFieldValue('quickEquips', nextMap);
        version.value++;
        props.state.soundPlayer.play('equip.opus');
        props.state.emitTip(`已保存至快捷套装 ${slotKey}！`);
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', close);

    return () => {
        const count = slotCount.value;
        const h = rowHeight.value;
        const stepY = h + ROW_GAP;
        const map = savedMap.value;
        const fullLoc = viewport.fullLoc.value;
        const padX = panelPadX.value;
        const pW = panelWidth.value;
        const pH = panelHeight.value;
        const sW = scrollWidth.value;
        const sH = scrollHeight.value;
        const rW = rowWidth.value;
        const cols = gridCols.value;
        const panelLoc: ElementLocator = [padX, PANEL_PAD_Y, pW, pH];
        const scrollLoc: ElementLocator = [
            SCROLL_PAD,
            HEADER_HEIGHT + SCROLL_PAD,
            sW,
            sH
        ];
        const titleText = viewport.isPortrait.value
            ? '已保存套装（点击行覆盖保存）'
            : '已保存套装（点击行将当前装备保存到该套）';

        return (
            <container loc={fullLoc} nocache>
                {/* 全屏暗幕遮罩，阻止穿透点击并在点击外部时关闭 */}
                <g-rect
                    loc={fullLoc}
                    fill
                    fillStyle="rgba(0, 0, 0, 0.62)"
                    zIndex={0}
                    onClick={close}
                />
                <container loc={panelLoc} nocache zIndex={10}>
                    <g-rectr
                        loc={[0, 0, pW, pH]}
                        circle={[8]}
                        fill
                        stroke
                        fillStyle="rgba(18, 20, 26, 0.96)"
                        strokeStyle="rgba(255, 255, 255, 0.45)"
                        lineWidth={1.5}
                        zIndex={0}
                    />
                    <text
                        text={titleText}
                        loc={[14, HEADER_HEIGHT / 2 + 1]}
                        anc={[0, 0.5]}
                        font={titleFont}
                        fillStyle="gold"
                        zIndex={5}
                        noevent
                    />
                    <text
                        text="「 关闭 」"
                        loc={[pW - 12, HEADER_HEIGHT / 2 + 1]}
                        anc={[1, 0.5]}
                        font={titleFont}
                        fillStyle="#ffffff"
                        cursor="pointer"
                        zIndex={10}
                        onClick={close}
                    />
                    <g-line
                        line={[10, HEADER_HEIGHT, pW - 10, HEADER_HEIGHT]}
                        strokeStyle="rgba(255, 255, 255, 0.18)"
                        lineWidth={1}
                        zIndex={5}
                        noevent
                    />

                    <Scroll loc={scrollLoc} zIndex={5}>
                        {SLOT_KEYS.flatMap((slotKey, rowIndex) => {
                            const rowTop = rowIndex * stepY;
                            const entry = map[slotKey];
                            const hasSaved = Array.isArray(entry);
                            const isHovered = hoveredKey.value === slotKey;
                            const rowLoc: ElementLocator = [0, rowTop, rW, h];

                            const children = [
                                <g-rectr
                                    loc={rowLoc}
                                    circle={[6]}
                                    fill
                                    stroke
                                    fillStyle={
                                        isHovered
                                            ? 'rgba(255, 215, 0, 0.14)'
                                            : 'rgba(255, 255, 255, 0.05)'
                                    }
                                    strokeStyle={
                                        isHovered
                                            ? 'gold'
                                            : 'rgba(255, 255, 255, 0.18)'
                                    }
                                    lineWidth={1}
                                    cursor="pointer"
                                    onEnter={() => (hoveredKey.value = slotKey)}
                                    onLeave={() => {
                                        if (hoveredKey.value === slotKey) {
                                            hoveredKey.value = '';
                                        }
                                    }}
                                    onClick={() => saveToSlot(slotKey)}
                                />,
                                <text
                                    text={`套装 ${slotKey}`}
                                    loc={[10, rowTop + h / 2]}
                                    anc={[0, 0.5]}
                                    font={labelFont}
                                    fillStyle={hasSaved ? '#ffdd66' : '#aaaaaa'}
                                    noevent
                                />
                            ];

                            if (!hasSaved) {
                                children.push(
                                    <text
                                        text="尚未保存（点击保存当前装备）"
                                        loc={[GRID_LEFT + 4, rowTop + h / 2]}
                                        anc={[0, 0.5]}
                                        font={hintFont}
                                        fillStyle="#777777"
                                        noevent
                                    />
                                );
                                return children;
                            }

                            for (let s = 0; s < count; s++) {
                                const col = s % cols;
                                const subRow = Math.floor(s / cols);
                                const cellX = GRID_LEFT + col * CELL_STEP;
                                const cellY =
                                    rowTop + ROW_PAD_Y + subRow * CELL_STEP;
                                const num = entry[s] ?? null;

                                children.push(
                                    <g-rectr
                                        loc={[
                                            cellX,
                                            cellY,
                                            CELL_SIZE,
                                            CELL_SIZE
                                        ]}
                                        circle={[5]}
                                        fill
                                        stroke
                                        fillStyle="rgba(255, 255, 255, 0.06)"
                                        strokeStyle={
                                            num !== null
                                                ? '#888888'
                                                : 'rgba(255, 255, 255, 0.14)'
                                        }
                                        lineWidth={1}
                                        noevent
                                    />
                                );

                                if (num !== null && num > 0) {
                                    children.push(
                                        <Icon
                                            icon={num}
                                            materials={props.state.materials}
                                            loc={[
                                                cellX + ICON_OFFSET,
                                                cellY + ICON_OFFSET,
                                                ICON_SIZE,
                                                ICON_SIZE
                                            ]}
                                            noevent
                                        />
                                    );
                                }
                            }

                            return children;
                        })}
                    </Scroll>
                </container>
            </container>
        );
    };
}, quickEquipProps);

/** 已保存快捷套装界面的 UI 控制器 */
export const QuickEquipUI = new GameUI('quick-equip', QuickEquipPanel);
