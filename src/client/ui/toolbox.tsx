import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    computed,
    defineComponent,
    markRaw,
    nextTick,
    onUnmounted,
    ref
} from 'vue';
import { ElementLocator, Font } from '@motajs/render';
import {
    Icon,
    IGameUIPropsBase,
    Scroll,
    TextContent,
    TextContentTyper,
    Tip,
    TipExpose,
    useKey
} from '@user/client-base';
import { IHeroItemState, IHeroState } from '@user/data-base';
import { IHeroAttr } from '@user/data-common';
import { viewport } from '@/client';
import { formatNumber } from '@/client/misc';
import { resolveItemText } from '@/data/misc';
import { DEFAULT_EQUIP_ATTRIBUTES, EquipBoxUI } from './equipbox';
import { useItemInteractive } from './itemInteract';

interface IHeroAttrItem {
    /** 勇士属性的键名 */
    readonly id: keyof IHeroAttr;
    /** 该属性在状态区域显示的中文名 */
    readonly name: string;
}

export interface ToolBoxProps extends IGameUIPropsBase {
    /** 勇士状态对象 */
    heroState: IHeroState<IHeroAttr>;
    /** 跳到装备栏时传给装备界面的属性列表，默认为空 */
    attributes?: readonly IHeroAttrItem[];
}

/** 道具栏组件的 props 声明 */
const toolBoxProps = {
    props: ['controller', 'instance', 'state', 'heroState', 'attributes']
} satisfies SetupComponentOptions<ToolBoxProps>;

/** 列表标题占用的高度 */
const HEADER_HEIGHT = 28;
/** 列表区域起始纵坐标 */
const LIST_TOP = HEADER_HEIGHT + 8;
/** 每行道具的高度 */
const ROW_HEIGHT = 46;
/** 行内图标的尺寸 */
const ROW_ICON_SIZE = 32;
/** 道具说明区域起始纵坐标（横屏） */
const DESC_TOP = 88;
/** 详情区图标尺寸 */
const DETAIL_ICON_SIZE = 32;
/** 竖屏顶部标签栏高度 */
const PORTRAIT_HEADER_HEIGHT = 36;
/** 竖屏道具列表高度 */
const PORTRAIT_LIST_HEIGHT = 304;

/** 列表标题字体 */
const titleFont = Font.defaults({ size: 14, weight: 700 });
/** 道具名称与数量字体 */
const itemFont = Font.defaults({ size: 13 });
/** 道具说明字体 */
const descFont = Font.defaults({ size: 12 });

/** 道具栏组件 */
export const ToolBox = defineComponent<ToolBoxProps>(props => {
    /** 勇士状态对象 */
    const hero = props.heroState;
    /** 道具数量变动触发的版本号 */
    const version = ref(0);
    const itemHook = hero.items.addHook({
        onItemCountChange: () => {
            version.value++;
        }
    });
    onUnmounted(() => {
        itemHook.unload();
    });

    /** 当前所在的道具列 */
    const mode = ref<'permanent' | 'consumable'>('consumable');
    /** 当前列中选中的行号 */
    const index = ref(0);
    /** 提示组件 */
    const tipRef = ref<TipExpose>();

    /** 描述文本的打字机 */
    const typer = markRaw(
        new TextContentTyper({ font: descFont, fillStyle: '#ddd' })
    );

    /**
     * 枚举背包内该消耗类型的道具，过滤掉在道具栏隐藏的道具，
     * 并按数量从多到少排序，数量相同时按图块数字升序
     * @param consumable 保留的道具是否为可消耗道具
     */
    const collect = (consumable: boolean) => {
        void version.value;
        const list: IHeroItemState<IHeroAttr>[] = [];
        for (const pair of hero.items.iterateItems()) {
            const item = pair[1];
            if (item.raw.hideInToolbox === true) continue;
            if (item.consumable === consumable) list.push(item);
        }
        return list.sort((a, b) =>
            a.count !== b.count ? b.count - a.count : a.num - b.num
        );
    };

    /** 永久道具列表 */
    const permItems = computed(() => collect(false));
    /** 可消耗道具列表 */
    const consItems = computed(() => collect(true));
    /** 跳到装备栏时传递的属性列表 */
    const attributes =
        props.attributes && props.attributes.length > 0
            ? props.attributes
            : DEFAULT_EQUIP_ATTRIBUTES;

    /** 当前列选中的道具状态，未选中时为 null */
    const selectedItem = computed<IHeroItemState<IHeroAttr> | null>(() => {
        const list =
            mode.value === 'permanent' ? permItems.value : consItems.value;
        return list[index.value] ?? null;
    });

    /** 使用当前选中的道具（回放期间只读禁用；对称飞与生命魔杖走交互预览/批量输入） */
    const useSelected = () => {
        if (props.state.replaySystem.sandbox) {
            tipRef.value?.drawTip('回放期间道具栏为只读状态！');
            return;
        }
        const item = selectedItem.value;
        if (!item) return;
        const canUse = item.raw.effect?.canUse?.(item.raw, props.state) ?? true;
        if (!canUse && item.id !== 'centerFly') {
            tipRef.value?.drawTip('当前无法使用道具！', item.num);
            return;
        }
        const hold = props.controller.keep();
        props.controller.close(props.instance);
        nextTick(() => {
            useItemInteractive(props.controller, props.state, item.num);
            hold.safelyUnload();
        });
    };

    /**
     * 生成道具行的点击处理器，再次点击当前项时使用道具
     * @param item 被点击的道具状态
     * @param column 被点击的道具列
     */
    const getItemClick =
        (item: IHeroItemState<IHeroAttr>, column: 'permanent' | 'consumable') =>
        () => {
            const list =
                column === 'permanent' ? permItems.value : consItems.value;
            const row = list.indexOf(item);
            if (mode.value === column && index.value === row) {
                useSelected();
                return;
            }
            mode.value = column;
            index.value = row < 0 ? 0 : row;
        };

    /** 切换到目标道具列，并把行号夹到该列范围内 */
    const switchColumn = (column: 'permanent' | 'consumable') => {
        if (mode.value === column) return;
        mode.value = column;
        const list = column === 'permanent' ? permItems.value : consItems.value;
        const max = list.length - 1;
        if (index.value > max) index.value = max < 0 ? 0 : max;
    };

    /**
     * 按给定步长移动选中行，并限制在当前列范围内
     * @param delta 移动的步长
     */
    const moveRow = (delta: number) => {
        const list =
            mode.value === 'permanent' ? permItems.value : consItems.value;
        const max = list.length - 1;
        if (max < 0) return;
        index.value = Math.min(Math.max(index.value + delta, 0), max);
    };

    /** 打开装备栏界面 */
    const toEquip = () => {
        const hold = props.controller.keep();
        props.controller.close(props.instance);
        props.controller.open(EquipBoxUI, {
            heroState: props.heroState,
            attributes
        });
        hold.safelyUnload();
    };

    /** 关闭当前道具栏界面 */
    const exit = () => props.controller.close(props.instance);

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/select-left', () => switchColumn('permanent'))
        .implement('@common/select-right', () => switchColumn('consumable'))
        .implement('@common/select-up', () => moveRow(-1))
        .implement('@common/select-down', () => moveRow(1))
        .implement('@common/confirm', useSelected)
        .implement('@common/exit', exit)
        .implement('@ui/toolbox', exit)
        .implement('@ui/command', toEquip);

    const renderItemRows = (
        items: readonly IHeroItemState<IHeroAttr>[],
        column: 'permanent' | 'consumable',
        colWidth: number
    ) =>
        items.map((item, i) => {
            const y = i * ROW_HEIGHT;
            const isSelected = mode.value === column && i === index.value;
            const cellLoc: ElementLocator = [
                4,
                y + 2,
                colWidth - 8,
                ROW_HEIGHT - 4
            ];
            return [
                <g-rectr
                    loc={cellLoc}
                    circle={[4]}
                    fill
                    fillStyle={
                        isSelected
                            ? 'rgba(255, 204, 0, 0.28)'
                            : 'rgba(255, 255, 255, 0.05)'
                    }
                    cursor="pointer"
                    onClick={getItemClick(item, column)}
                />,
                <Icon
                    icon={item.num}
                    materials={props.state.materials}
                    loc={[10, y + 7, ROW_ICON_SIZE, ROW_ICON_SIZE]}
                    noevent
                />,
                <text
                    text={item.raw.name}
                    loc={[50, y + ROW_HEIGHT / 2]}
                    anc={[0, 0.5]}
                    font={itemFont}
                    fillStyle="#eeeeee"
                    noevent
                />,
                <text
                    text={formatNumber(item.count)}
                    loc={[colWidth - 8, y + ROW_HEIGHT / 2]}
                    anc={[1, 0.5]}
                    font={itemFont}
                    fillStyle="#cccccc"
                    noevent
                />
            ];
        });

    const renderPortrait = (current: IHeroItemState<IHeroAttr> | null) => {
        const w = viewport.width.value;
        const h = viewport.height.value;
        const listTop = PORTRAIT_HEADER_HEIGHT + 4;
        const listH = Math.max(PORTRAIT_LIST_HEIGHT, h - 256);
        const splitY = listTop + listH + 4;
        const detailTop = splitY + 8;
        const descTop = detailTop + 44;
        const descH = Math.max(48, h - descTop - 36);
        const activeItems =
            mode.value === 'permanent' ? permItems.value : consItems.value;
        return (
            <container loc={viewport.fullLoc.value}>
                <Tip
                    ref={tipRef}
                    loc={[8, 8, 220, 32]}
                    corner={16}
                    zIndex={50}
                />
                <text
                    text="可消耗道具"
                    loc={[12, PORTRAIT_HEADER_HEIGHT / 2]}
                    anc={[0, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle={mode.value === 'consumable' ? 'gold' : '#999999'}
                    onClick={() => switchColumn('consumable')}
                />
                <text
                    text="永久道具"
                    loc={[110, PORTRAIT_HEADER_HEIGHT / 2]}
                    anc={[0, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle={mode.value === 'permanent' ? 'gold' : '#999999'}
                    onClick={() => switchColumn('permanent')}
                />
                <text
                    text="装备栏 ->"
                    loc={[w - 12, PORTRAIT_HEADER_HEIGHT / 2]}
                    anc={[1, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="gold"
                    onClick={toEquip}
                />
                <g-line
                    line={[
                        8,
                        PORTRAIT_HEADER_HEIGHT,
                        w - 8,
                        PORTRAIT_HEADER_HEIGHT
                    ]}
                    strokeStyle="rgba(255, 255, 255, 0.2)"
                    lineWidth={1}
                />
                <Scroll noscroll loc={[0, listTop, w, listH]}>
                    {renderItemRows(activeItems, mode.value, w)}
                </Scroll>
                <g-line
                    line={[8, splitY, w - 8, splitY]}
                    strokeStyle="rgba(255, 255, 255, 0.25)"
                    lineWidth={1}
                />
                <Icon
                    icon={current ? current.num : 0}
                    materials={props.state.materials}
                    loc={[12, detailTop, DETAIL_ICON_SIZE, DETAIL_ICON_SIZE]}
                    noevent
                    hidden={!current}
                />
                <text
                    text={current ? current.raw.name : '未选择道具'}
                    loc={[52, detailTop + 2]}
                    anc={[0, 0]}
                    font={titleFont}
                    fillStyle="gold"
                />
                <text
                    text={
                        current
                            ? current.consumable
                                ? '消耗道具'
                                : '永久道具'
                            : ''
                    }
                    loc={[52, detailTop + 22]}
                    anc={[0, 0]}
                    font={descFont}
                    fillStyle="#bbbbbb"
                />
                <text
                    text="「 使用道具 」"
                    loc={[w - 12, detailTop + 16]}
                    anc={[1, 0.5]}
                    font={titleFont}
                    fillStyle="#66ff99"
                    cursor="pointer"
                    hidden={!current}
                    onClick={useSelected}
                />
                <Scroll noscroll loc={[4, descTop, w - 8, descH]}>
                    <TextContent
                        text={
                            current
                                ? resolveItemText(current.raw, props.state)
                                : ''
                        }
                        width={w - 24}
                        loc={[8, 4, w - 24, descH - 8]}
                        typer={typer}
                    />
                </Scroll>
                <text
                    text="退出"
                    loc={[w - 12, h - 10]}
                    anc={[1, 1]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={exit}
                />
            </container>
        );
    };

    const renderLandscape = (current: IHeroItemState<IHeroAttr> | null) => {
        const w = viewport.width.value;
        const h = viewport.height.value;
        const colW = w / 3;
        const infoLeft = colW * 2;
        const listH = h - LIST_TOP - 36;
        const descH = h - DESC_TOP - 36;
        return (
            <container loc={viewport.fullLoc.value}>
                <Tip
                    ref={tipRef}
                    loc={[8, 8, 200, 32]}
                    corner={16}
                    zIndex={50}
                />
                {/* 右上角跳到装备栏 */}
                <text
                    text="装备栏 →"
                    loc={[w - 8, HEADER_HEIGHT / 2]}
                    anc={[1, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="gold"
                    onClick={toEquip}
                />
                {/* 永久道具列 */}
                <text
                    text="永久道具"
                    loc={[8, HEADER_HEIGHT / 2]}
                    anc={[0, 0.5]}
                    font={titleFont}
                    fillStyle="gold"
                />
                {/* 可消耗道具列 */}
                <text
                    text="可消耗道具"
                    loc={[colW + 8, HEADER_HEIGHT / 2]}
                    anc={[0, 0.5]}
                    font={titleFont}
                    fillStyle="gold"
                />
                <Scroll noscroll loc={[0, LIST_TOP, colW, listH]}>
                    {renderItemRows(permItems.value, 'permanent', colW)}
                </Scroll>
                <Scroll noscroll loc={[colW, LIST_TOP, colW, listH]}>
                    {renderItemRows(consItems.value, 'consumable', colW)}
                </Scroll>
                {/* 详情图标、名称与类型 */}
                <Icon
                    icon={current ? current.num : 0}
                    materials={props.state.materials}
                    loc={[infoLeft + 8, 8, DETAIL_ICON_SIZE, DETAIL_ICON_SIZE]}
                    noevent
                    hidden={!current}
                />
                {/* 道具名称 */}
                <text
                    text={current ? current.raw.name : '未选择道具'}
                    loc={[infoLeft + 48, 12]}
                    anc={[0, 0]}
                    font={titleFont}
                    fillStyle="gold"
                />
                <text
                    text={
                        current
                            ? current.consumable
                                ? '消耗道具'
                                : '永久道具'
                            : ''
                    }
                    loc={[infoLeft + 48, 34]}
                    anc={[0, 0]}
                    font={descFont}
                    fillStyle="#bbbbbb"
                />
                <text
                    text="点击该物品以使用"
                    loc={[infoLeft + 8, 58]}
                    anc={[0, 0]}
                    font={descFont}
                    fillStyle="#dddddd"
                    hidden={!current}
                />
                {/* 道具说明 */}
                {/* 未选择道具时的说明占位 */}
                <text
                    text="未选择道具"
                    loc={[infoLeft + 8, DESC_TOP + 4]}
                    anc={[0, 0]}
                    font={descFont}
                    fillStyle="#888888"
                    hidden={!!current}
                />
                <Scroll noscroll loc={[infoLeft, DESC_TOP, colW, descH]}>
                    <TextContent
                        text={
                            current
                                ? resolveItemText(current.raw, props.state)
                                : ''
                        }
                        width={colW - 16}
                        loc={[8, 4, colW - 16, descH - 8]}
                        typer={typer}
                    />
                </Scroll>
                {/* 右下角退出按钮 */}
                <text
                    text="退出"
                    loc={[w - 12, h - 10]}
                    anc={[1, 1]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={exit}
                />
            </container>
        );
    };

    return () => {
        const current = selectedItem.value;
        return viewport.isPortrait.value
            ? renderPortrait(current)
            : renderLandscape(current);
    };
}, toolBoxProps);

/** 道具栏的 UI 控制器 */
export const ToolBoxUI = new GameUI('toolbox', ToolBox);
