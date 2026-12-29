import { GameUI, SetupComponentOptions } from '@motajs/system';
import { computed, defineComponent, markRaw, onUnmounted, ref } from 'vue';
import { isNil } from 'lodash-es';
import { ElementLocator, Font, IActionEvent } from '@motajs/render';
import {
    Icon,
    IGameUIPropsBase,
    Scroll,
    TextContent,
    TextContentTyper,
    useKey
} from '@user/client-base';
import { EquipStatus, IEquipmentState, IHeroState } from '@user/data-base';
import { IHeroAttr } from '@user/data-common';
import { viewport } from '@/client';
import { equipWithEvents, unequipWithEvents } from '@/data/hero';
import { resolveItemText } from '@/data/misc';
import { QuickEquipUI } from './quickEquip';
import { ToolBoxUI } from './toolbox';

export interface IHeroAttrItem {
    /** 勇士属性的键名 */
    readonly id: keyof IHeroAttr;
    /** 该属性在状态区域显示的中文名 */
    readonly name: string;
}

/** 装备界面默认展示的勇士属性列表 */
export const DEFAULT_EQUIP_ATTRIBUTES: readonly IHeroAttrItem[] = [
    { id: 'hp', name: '生命' },
    { id: 'atk', name: '攻击' },
    { id: 'def', name: '防御' },
    { id: 'mdef', name: '护盾' }
];

export interface EquipBoxProps extends IGameUIPropsBase {
    /** 勇士状态对象 */
    heroState: IHeroState<IHeroAttr>;
    /** 状态区域要列举的属性，按数组顺序自上而下展示 */
    attributes?: readonly IHeroAttrItem[];
}

/** 装备界面组件的 props 声明 */
const equipBoxProps = {
    props: ['controller', 'instance', 'state', 'heroState', 'attributes']
} satisfies SetupComponentOptions<EquipBoxProps>;

//#region 布局常量

/** 左侧状态区域宽度（横屏） */
const STATUS_WIDTH = 180;
/** 左侧状态区域标题占用的高度 */
const STATUS_HEADER = 28;
/** 左侧状态区域每一行的高度 */
const STATUS_ROW_HEIGHT = 26;
/** 右侧区域起始横坐标（横屏） */
const RIGHT_LEFT = STATUS_WIDTH;
/** 装备描述区域顶部纵坐标（横屏） */
const DESC_TOP = 8;
/** 装备描述区域高度（横屏） */
const DESC_HEIGHT = 100;
/** 描述列表区域的顶部纵坐标，装备名与装备孔占用其上方的 56 像素 */
const DESC_LIST_TOP = DESC_TOP + 56;
/** 描述列表区域的高度 */
const DESC_LIST_HEIGHT = DESC_HEIGHT - 56;
/** 装备槽区域顶部纵坐标（横屏） */
const SLOT_TOP = DESC_TOP + DESC_HEIGHT + 4;
/** 装备槽区域高度（含圆角正方形槽框与框外槽位名） */
const SLOT_HEIGHT = 96;
/** 单个装备槽占据的横向格宽 */
const SLOT_CELL_WIDTH = 72;
/** 装备槽圆角正方形边长 */
const SLOT_BOX_SIZE = 54;
/** 装备槽圆角正方形顶部偏移 */
const SLOT_BOX_TOP = 6;
/** 装备槽内图标的尺寸 */
const SLOT_ICON_SIZE = 38;
/** 槽位描述在边框外的纵坐标 */
const SLOT_NAME_Y = SLOT_BOX_TOP + SLOT_BOX_SIZE + 14;
/** 拥有装备区域顶部纵坐标（横屏） */
const OWNED_TOP = SLOT_TOP + SLOT_HEIGHT + 4;
/** 拥有装备区域标题占用的高度 */
const OWNED_HEADER = 22;
/** 拥有装备网格区域的顶部纵坐标（横屏） */
const OWNED_LIST_TOP = OWNED_TOP + OWNED_HEADER;
/** 拥有装备网格内单个圆角正方形图标格尺寸 */
const OWNED_CELL_SIZE = 48;
/** 拥有装备网格格间距 */
const OWNED_CELL_GAP = 8;
/** 拥有装备网格左右内边距 */
const OWNED_GRID_PAD = 8;
/** 拥有装备网格单格步长 */
const OWNED_CELL_STEP = OWNED_CELL_SIZE + OWNED_CELL_GAP;
/** 拥有装备格内图标尺寸 */
const OWNED_ICON_SIZE = 34;
/** 拖拽浮层图标的尺寸 */
const DRAG_ICON_SIZE = 44;
/** 判定为拖拽所需的最小移动距离（像素） */
const DRAG_THRESHOLD = 8;

/** 区域标题字体 */
const titleFont = Font.defaults({ size: 15, weight: 700 });
/** 属性名与描述文本字体 */
const labelFont = Font.defaults({ size: 13 });
/** 已装备角标字体 */
const badgeFont = Font.defaults({ size: 11, weight: 700 });

//#endregion

/** 装备界面组件 */
export const EquipBox = defineComponent<EquipBoxProps>(props => {
    //#region 状态与钩子同步

    /** 勇士状态对象 */
    const hero = props.heroState;
    /** 装备、道具或属性变动时自增，统一驱动界面重算 */
    const version = ref(0);

    const attrHook = hero.attribute.addHook({
        onUpdateAttribute: () => {
            version.value++;
        }
    });
    const itemHook = hero.items.addHook({
        onItemCountChange: () => {
            version.value++;
        }
    });
    onUnmounted(() => {
        attrHook.unload();
        itemHook.unload();
    });

    /** 当前选中的装备实例 uid，-1 表示未选中 */
    const selected = ref(-1);
    /** 被拖拽的装备实例 uid，-1 表示当前没有拖拽 */
    const dragUid = ref(-1);
    /** 拖拽来源的装备槽索引，-1 表示来自拥有装备列表 */
    const dragFromSlot = ref(-1);
    /** 拖拽起点的绝对横坐标 */
    const dragStartX = ref(0);
    /** 拖拽起点的绝对纵坐标 */
    const dragStartY = ref(0);
    /** 指针当前的绝对横坐标 */
    const dragX = ref(0);
    /** 指针当前的绝对纵坐标 */
    const dragY = ref(0);
    /** 本次按下是否已越过阈值进入拖拽 */
    const dragging = ref(false);
    /** 指针当前悬停的装备槽索引，-1 表示未悬停在任何槽 */
    const hoverSlot = ref(-1);

    /** 打字机对象 */
    const typer = markRaw(
        new TextContentTyper({ font: labelFont, fillStyle: '#ddd' })
    );

    //#endregion

    //#region 派生数据

    /**
     * 获取装备可装备至的同类型第一个槽位索引，找不到时返回 -1
     * @param uid 装备实例 uid
     */
    const getTargetSlot = (uid: number) => {
        for (let i = 0; i < hero.equip.slots.length; i++) {
            if (hero.equip.canEquipTo(uid, i) !== EquipStatus.CannotEquip) {
                return i;
            }
        }
        return -1;
    };

    /** 拥有装备列表，按装备道具图块数字升序排列 */
    const owned = computed(() => {
        void version.value;
        const list = hero.items.equipment.instances();
        return list.slice().sort((a, b) => a.item.num - b.item.num);
    });

    /** 各装备槽当前所装备的实例，未装备的槽为 null */
    const equippedList = computed(() => {
        void version.value;
        return hero.equip.slots.map((_, i) => {
            const uid = hero.equip.getEquipped(i);
            if (isNil(uid)) return null;
            return hero.items.equipment.get(uid);
        });
    });

    /** 当前已穿戴装备的 uid 集合（用于在下方纯图标网格右上角显示 E 标记） */
    const equippedUidSet = computed(() => {
        const set = new Set<number>();
        for (const item of equippedList.value) {
            if (item) set.add(item.uid);
        }
        return set;
    });

    /** 当前选中的装备实例，未选中时为 null */
    const selectedEquip = computed(() => {
        void version.value;
        if (selected.value < 0) return null;
        return hero.items.equipment.get(selected.value);
    });

    /** 选中装备所处的装备槽索引，未装备时为 -1 */
    const selectedSlot = computed(() => {
        void version.value;
        if (selected.value < 0) return -1;
        for (let i = 0; i < hero.equip.slots.length; i++) {
            if (hero.equip.getEquipped(i) === selected.value) return i;
        }
        return -1;
    });

    // 未装备的装备与同类型第一个槽位对比；已装备的装备仅展示卸下带来的增减
    const diff = computed<Readonly<Partial<IHeroAttr>> | null>(() => {
        void version.value;
        if (selected.value < 0) return null;
        const equippedSlot = selectedSlot.value;
        if (equippedSlot >= 0) {
            return hero.equip.compareEquip(-1, selected.value, equippedSlot);
        }
        const target = getTargetSlot(selected.value);
        if (target < 0) return null;
        const existing = hero.equip.getEquipped(target);
        const another = isNil(existing) ? -1 : existing;
        return hero.equip.compareEquip(selected.value, another, target);
    });

    /** 被拖拽装备的图块数字，未拖拽时为 -1 */
    const dragNum = computed(() => {
        void version.value;
        if (dragUid.value < 0) return -1;
        const equip = hero.items.equipment.get(dragUid.value);
        return equip ? equip.item.num : -1;
    });

    //#endregion

    //#region 穿脱与拖拽交互

    /**
     * 开始跟踪一次装备按下，记录起点并按来源区分装备槽与拥有装备
     * @param uid 装备实例 uid
     * @param fromSlot 装备所处的装备槽索引，来自拥有装备列表时为 -1
     * @param x 按下点的绝对横坐标
     * @param y 按下点的绝对纵坐标
     */
    const startPress = (
        uid: number,
        fromSlot: number,
        x: number,
        y: number
    ) => {
        dragUid.value = uid;
        dragFromSlot.value = fromSlot;
        dragStartX.value = x;
        dragStartY.value = y;
        dragX.value = x;
        dragY.value = y;
        dragging.value = false;
        hoverSlot.value = -1;
    };

    /**
     * 跟踪指针移动，越过阈值后进入拖拽态并更新浮层位置
     * @param x 指针当前的绝对横坐标
     * @param y 指针当前的绝对纵坐标
     */
    const movePress = (x: number, y: number) => {
        if (dragUid.value < 0) return;
        dragX.value = x;
        dragY.value = y;
        const dx = x - dragStartX.value;
        const dy = y - dragStartY.value;
        if (dx * dx + dy * dy > DRAG_THRESHOLD * DRAG_THRESHOLD) {
            dragging.value = true;
        }
    };

    /** 穿戴装备到指定槽位并执行可能的穿戴事件与音效（回放期间只读禁用） */
    const doEquip = (uid: number, slot: number) => {
        if (props.state.replaySystem.sandbox) {
            props.state.emitTip('回放期间装备栏为只读状态！');
            return;
        }
        if (hero.equip.getEquipped(slot) === uid) return;
        equipWithEvents(props.state, uid, slot, true, false).then(res => {
            version.value++;
            if (res.equipped) {
                props.state.soundPlayer.play('equip.opus');
            }
        });
    };

    /** 卸下指定槽位的装备并执行可能的卸下事件与音效（回放期间只读禁用） */
    const doUnequip = (slot: number) => {
        if (props.state.replaySystem.sandbox) {
            props.state.emitTip('回放期间装备栏为只读状态！');
            return;
        }
        const uid = hero.equip.getEquipped(slot);
        if (isNil(uid)) return;
        props.state.soundPlayer.play('equip.opus');
        unequipWithEvents(props.state, slot, false).then(() => {
            version.value++;
        });
    };

    /** 查找指定装备当前穿戴的槽位索引，未穿戴返回 -1 */
    const findEquippedSlot = (uid: number): number => {
        for (let i = 0; i < hero.equip.slots.length; i++) {
            if (hero.equip.getEquipped(i) === uid) return i;
        }
        return -1;
    };

    // 释放指针：未越过阈值视为点击选中（再次点击穿戴或卸下）；越过阈值则按来源执行穿脱
    const endPress = () => {
        if (dragUid.value < 0) return;
        const uid = dragUid.value;
        const fromSlot = dragFromSlot.value;
        const target = hoverSlot.value;
        const wasDragging = dragging.value;
        dragUid.value = -1;
        dragFromSlot.value = -1;
        dragging.value = false;
        hoverSlot.value = -1;
        if (!wasDragging) {
            // 再次点击已选中的装备时自动切换穿戴/卸下
            if (selected.value === uid) {
                const curSlot =
                    fromSlot >= 0 ? fromSlot : findEquippedSlot(uid);
                if (curSlot >= 0) {
                    doUnequip(curSlot);
                } else {
                    const slot = getTargetSlot(uid);
                    if (slot >= 0) doEquip(uid, slot);
                }
                return;
            }
            selected.value = uid;
            return;
        }
        if (fromSlot >= 0) {
            // 拖拽已装备的装备：拖到另一有效槽位则换槽，拖离槽区则卸下
            if (target === fromSlot) return;
            if (
                target >= 0 &&
                hero.equip.canEquipTo(uid, target) !== EquipStatus.CannotEquip
            ) {
                doEquip(uid, target);
            } else {
                doUnequip(fromSlot);
            }
            return;
        }
        if (
            target >= 0 &&
            hero.equip.getEquipped(target) !== uid &&
            hero.equip.canEquipTo(uid, target) !== EquipStatus.CannotEquip
        ) {
            doEquip(uid, target);
            selected.value = uid;
        }
    };

    /** 键盘在拥有装备图标网格中按步长移动选中项 */
    const moveSelection = (delta: number) => {
        const list = owned.value;
        if (list.length === 0) return;
        const idx = list.findIndex(item => item.uid === selected.value);
        let next = 0;
        if (idx === -1) {
            next = delta > 0 ? 0 : list.length - 1;
        } else {
            next = Math.min(Math.max(idx + delta, 0), list.length - 1);
        }
        selected.value = list[next].uid;
    };

    /** 键盘确认：已穿戴则卸下，未穿戴则穿到首个可用槽位 */
    const confirmSelected = () => {
        if (selected.value < 0) return;
        if (selectedSlot.value >= 0) {
            doUnequip(selectedSlot.value);
            return;
        }
        const slot = getTargetSlot(selected.value);
        if (slot >= 0) doEquip(selected.value, slot);
    };

    /** 关闭当前装备界面 */
    const exit = () => props.controller.close(props.instance);

    /** 打开已保存快捷套装界面以保存当前身上装备 */
    const openQuickEquip = () => {
        props.controller.open(QuickEquipUI, {
            heroState: hero
        });
    };

    /** 打开道具栏界面 */
    const toTool = () => {
        const hold = props.controller.keep();
        props.controller.close(props.instance);
        props.controller.open(ToolBoxUI, {
            heroState: hero,
            attributes: props.attributes
        });
        hold.safelyUnload();
    };

    /** 拥有装备网格可用宽度 */
    const ownedGridWidth = computed(() =>
        viewport.isPortrait.value
            ? viewport.width.value
            : viewport.width.value - RIGHT_LEFT
    );
    /** 拥有装备网格每行列数 */
    const ownedGridCols = computed(() =>
        Math.max(
            1,
            Math.floor(
                (ownedGridWidth.value - OWNED_GRID_PAD * 2 + OWNED_CELL_GAP) /
                    OWNED_CELL_STEP
            )
        )
    );

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/select-left', () => moveSelection(-1))
        .implement('@common/select-right', () => moveSelection(1))
        .implement('@common/select-up', () =>
            moveSelection(-ownedGridCols.value)
        )
        .implement('@common/select-down', () =>
            moveSelection(ownedGridCols.value)
        )
        .implement('@common/confirm', confirmSelected)
        .implement('@common/exit', exit)
        .implement('@ui/command', exit)
        .implement('@ui/toolbox', toTool);

    /** 把指针移动转发给拖拽跟踪 */
    const onMove = (ev: IActionEvent) => {
        movePress(ev.absoluteX, ev.absoluteY);
    };

    /** 生成装备槽的悬停处理器，指针进入时记录当前槽位 */
    const getSlotEnter = (slot: number) => () => {
        hoverSlot.value = slot;
    };

    /** 生成装备槽的离开处理器，仅在仍悬停该槽时清除悬停态 */
    const getSlotLeave = (slot: number) => () => {
        if (hoverSlot.value === slot) hoverSlot.value = -1;
    };

    /** 生成装备槽图标的按下处理器，按下时以槽位来源开始跟踪 */
    const getSlotDown =
        (equip: IEquipmentState<IHeroAttr> | null, slot: number) =>
        (ev: IActionEvent) => {
            if (!equip) return;
            startPress(equip.uid, slot, ev.absoluteX, ev.absoluteY);
        };

    /** 生成拥有装备图标格的按下处理器，按下时以拥有装备来源开始跟踪 */
    const getOwnedDown = (uid: number) => (ev: IActionEvent) => {
        startPress(uid, -1, ev.absoluteX, ev.absoluteY);
    };

    //#endregion

    //#region 渲染

    const renderSlotsScroll = (scrollLoc: ElementLocator) => (
        <Scroll hor noscroll loc={scrollLoc}>
            {hero.equip.slots.map((name, i) => {
                const slotEquip = equippedList.value[i];
                const isSelected =
                    !!slotEquip && slotEquip.uid === selected.value;
                const isHoverDrop = dragging.value && hoverSlot.value === i;
                const cellX = i * SLOT_CELL_WIDTH;
                const boxX = cellX + (SLOT_CELL_WIDTH - SLOT_BOX_SIZE) / 2;
                const iconOffset = (SLOT_BOX_SIZE - SLOT_ICON_SIZE) / 2;
                const slotBoxLoc: ElementLocator = [
                    boxX,
                    SLOT_BOX_TOP,
                    SLOT_BOX_SIZE,
                    SLOT_BOX_SIZE
                ];
                const slotIconLoc: ElementLocator = [
                    boxX + iconOffset,
                    SLOT_BOX_TOP + iconOffset,
                    SLOT_ICON_SIZE,
                    SLOT_ICON_SIZE
                ];
                const slotNameLoc: ElementLocator = [
                    cellX + SLOT_CELL_WIDTH / 2,
                    SLOT_NAME_Y
                ];
                let boxFill = 'rgba(255, 255, 255, 0.08)';
                if (isHoverDrop) {
                    boxFill = 'rgba(255, 204, 0, 0.24)';
                } else if (isSelected) {
                    boxFill = 'rgba(255, 204, 0, 0.14)';
                }
                const highlighted = isSelected || isHoverDrop;
                return [
                    <g-rectr
                        loc={slotBoxLoc}
                        circle={[8]}
                        fill
                        stroke
                        fillStyle={boxFill}
                        strokeStyle={highlighted ? 'gold' : '#666666'}
                        lineWidth={highlighted ? 2 : 1}
                        cursor="pointer"
                        onEnter={getSlotEnter(i)}
                        onLeave={getSlotLeave(i)}
                    />,
                    <Icon
                        icon={slotEquip ? slotEquip.item.num : 0}
                        materials={props.state.materials}
                        loc={slotIconLoc}
                        cursor="pointer"
                        onEnter={getSlotEnter(i)}
                        onLeave={getSlotLeave(i)}
                        onDown={getSlotDown(slotEquip, i)}
                    />,
                    <text
                        text={name}
                        loc={slotNameLoc}
                        anc={[0.5, 0.5]}
                        font={labelFont}
                        fillStyle="#cccccc"
                        noevent
                    />
                ];
            })}
        </Scroll>
    );

    const renderOwnedScroll = (
        scrollLoc: ElementLocator,
        equippedSet: Set<number>
    ) => {
        const cols = ownedGridCols.value;
        return (
            <Scroll noscroll loc={scrollLoc}>
                {owned.value.map((item, i) => {
                    const isSelected = item.uid === selected.value;
                    const isEquipped = equippedSet.has(item.uid);
                    const col = i % cols;
                    const row = Math.floor(i / cols);
                    const cellX = OWNED_GRID_PAD + col * OWNED_CELL_STEP;
                    const cellY = 4 + row * OWNED_CELL_STEP;
                    const iconPad = (OWNED_CELL_SIZE - OWNED_ICON_SIZE) / 2;
                    const ownedCellLoc: ElementLocator = [
                        cellX,
                        cellY,
                        OWNED_CELL_SIZE,
                        OWNED_CELL_SIZE
                    ];
                    const ownedIconLoc: ElementLocator = [
                        cellX + iconPad,
                        cellY + iconPad,
                        OWNED_ICON_SIZE,
                        OWNED_ICON_SIZE
                    ];
                    let cellFill = 'rgba(255, 255, 255, 0.06)';
                    let cellStroke = '#555555';
                    if (isSelected) {
                        cellFill = 'rgba(255, 204, 0, 0.25)';
                        cellStroke = 'gold';
                    } else if (isEquipped) {
                        cellFill = 'rgba(102, 255, 136, 0.12)';
                        cellStroke = '#66cc88';
                    }
                    return [
                        <g-rectr
                            loc={ownedCellLoc}
                            circle={[6]}
                            fill
                            stroke
                            fillStyle={cellFill}
                            strokeStyle={cellStroke}
                            lineWidth={isSelected ? 2 : 1}
                            cursor="pointer"
                            onDown={getOwnedDown(item.uid)}
                        />,
                        <Icon
                            icon={item.item.num}
                            materials={props.state.materials}
                            loc={ownedIconLoc}
                            noevent
                        />,
                        // Scroll 会覆盖直接子元素的 hidden，未装备时以空文本隐藏 E 标记
                        <text
                            text={isEquipped ? 'E' : ''}
                            loc={[cellX + OWNED_CELL_SIZE - 4, cellY + 2]}
                            anc={[1, 0]}
                            font={badgeFont}
                            fillStyle="#66ff88"
                            noevent
                        />
                    ];
                })}
            </Scroll>
        );
    };

    return () => {
        void version.value;
        const equip = selectedEquip.value;
        const d = diff.value;
        const attributes = props.attributes ?? DEFAULT_EQUIP_ATTRIBUTES;
        const slotText = equip?.item.equip?.slots?.length
            ? equip.item.equip.slots.join(' / ')
            : '无';
        const equipDesc = equip ? resolveItemText(equip.item, props.state) : '';
        const isSelectedEquipped = selectedSlot.value >= 0;
        let equipTitle = '';
        if (equip) {
            equipTitle = isSelectedEquipped
                ? `${equip.item.name} [已装备]`
                : equip.item.name;
        }
        const dragLoc: ElementLocator = [
            dragX.value - DRAG_ICON_SIZE / 2,
            dragY.value - DRAG_ICON_SIZE / 2,
            DRAG_ICON_SIZE,
            DRAG_ICON_SIZE
        ];
        const equippedSet = equippedUidSet.value;
        const w = viewport.width.value;
        const h = viewport.height.value;

        if (viewport.isPortrait.value) {
            const halfW = w / 2;
            const statusTop = 34;
            const statusHeight = 46;
            const slotTop = 86;
            const descTop = slotTop + SLOT_HEIGHT + 4;
            const ownedTop = descTop + 88;
            const ownedListTop = ownedTop + OWNED_HEADER;
            const ownedListH = Math.max(80, h - ownedListTop - 34);

            return (
                <container
                    loc={viewport.fullLoc.value}
                    onMove={onMove}
                    onUp={endPress}
                >
                    <text
                        text="装备栏"
                        loc={[12, 16]}
                        anc={[0, 0.5]}
                        font={titleFont}
                        fillStyle="gold"
                    />
                    <text
                        text="道具栏 ->"
                        loc={[w - 12, 16]}
                        anc={[1, 0.5]}
                        font={titleFont}
                        cursor="pointer"
                        fillStyle="gold"
                        onClick={toTool}
                    />
                    <g-line
                        line={[8, 30, w - 8, 30]}
                        strokeStyle="rgba(255, 255, 255, 0.2)"
                        lineWidth={1}
                    />
                    {/* 竖屏紧凑两列状态与属性差值条 */}
                    <Scroll noscroll loc={[0, statusTop, w, statusHeight]}>
                        {attributes.map((attr, i) => {
                            const value = hero.attribute.getFinalAttribute(
                                attr.id
                            );
                            let delta = 0;
                            if (d) {
                                const raw = d[attr.id];
                                if (typeof raw === 'number') delta = raw;
                            }
                            const col = i % 2;
                            const row = Math.floor(i / 2);
                            const x0 = col * halfW;
                            const cy = row * 22 + 11;
                            const valueX =
                                delta === 0 ? x0 + halfW - 12 : x0 + halfW - 60;
                            let deltaText = '';
                            if (delta > 0) deltaText = `(+${delta})`;
                            else if (delta < 0) deltaText = `(${delta})`;
                            return [
                                <text
                                    text={attr.name}
                                    loc={[x0 + 12, cy]}
                                    anc={[0, 0.5]}
                                    font={labelFont}
                                    fillStyle="#dddddd"
                                />,
                                <text
                                    text={String(value)}
                                    loc={[valueX, cy]}
                                    anc={[1, 0.5]}
                                    font={labelFont}
                                    fillStyle="#ffffff"
                                />,
                                <text
                                    text={deltaText}
                                    loc={[x0 + halfW - 12, cy]}
                                    anc={[1, 0.5]}
                                    font={labelFont}
                                    fillStyle={
                                        delta > 0 ? '#57ff78' : '#ff5a5a'
                                    }
                                />
                            ];
                        })}
                    </Scroll>
                    <g-line
                        line={[8, 82, w - 8, 82]}
                        strokeStyle="rgba(255, 255, 255, 0.2)"
                        lineWidth={1}
                    />
                    {renderSlotsScroll([0, slotTop, w, SLOT_HEIGHT])}
                    <g-line
                        line={[8, descTop - 2, w - 8, descTop - 2]}
                        strokeStyle="rgba(255, 255, 255, 0.2)"
                        lineWidth={1}
                    />
                    <text
                        text="未选择装备"
                        loc={[12, descTop + 4]}
                        anc={[0, 0]}
                        font={labelFont}
                        fillStyle="#888888"
                        hidden={!!equip}
                    />
                    <text
                        text={equipTitle}
                        loc={[12, descTop + 4]}
                        anc={[0, 0]}
                        font={titleFont}
                        fillStyle="gold"
                        hidden={!equip}
                    />
                    <text
                        text={equip ? `装备孔：${slotText}` : ''}
                        loc={[12, descTop + 24]}
                        anc={[0, 0]}
                        font={labelFont}
                        fillStyle="#bbbbbb"
                        hidden={!equip}
                    />
                    <text
                        text={
                            isSelectedEquipped
                                ? '「 卸下装备 」'
                                : '「 穿戴装备 」'
                        }
                        loc={[w - 12, descTop + 16]}
                        anc={[1, 0.5]}
                        font={titleFont}
                        fillStyle={isSelectedEquipped ? '#ffaaaa' : '#66ff99'}
                        cursor="pointer"
                        hidden={!equip}
                        onClick={confirmSelected}
                    />
                    <Scroll noscroll loc={[4, descTop + 42, w - 8, 42]}>
                        <TextContent
                            text={equipDesc}
                            width={w - 24}
                            loc={[8, 2, w - 24, 38]}
                            typer={typer}
                        />
                    </Scroll>
                    <g-line
                        line={[8, ownedTop - 2, w - 8, ownedTop - 2]}
                        strokeStyle="rgba(255, 255, 255, 0.2)"
                        lineWidth={1}
                    />
                    <text
                        text="拥有装备"
                        loc={[12, ownedTop + 2]}
                        anc={[0, 0]}
                        font={titleFont}
                        fillStyle="gold"
                    />
                    {renderOwnedScroll(
                        [0, ownedListTop, w, ownedListH],
                        equippedSet
                    )}
                    <text
                        text="保存套装"
                        loc={[12, h - 10]}
                        anc={[0, 1]}
                        font={titleFont}
                        cursor="pointer"
                        fillStyle="gold"
                        onClick={openQuickEquip}
                    />
                    <text
                        text="退出"
                        loc={[w - 12, h - 10]}
                        anc={[1, 1]}
                        font={titleFont}
                        cursor="pointer"
                        fillStyle="#ffffff"
                        onClick={exit}
                    />
                    <Icon
                        icon={dragNum.value > 0 ? dragNum.value : 0}
                        materials={props.state.materials}
                        loc={dragLoc}
                        noevent
                        zIndex={100}
                        hidden={!dragging.value}
                    />
                </container>
            );
        }

        const rightW = w - RIGHT_LEFT;
        const ownedListH = h - OWNED_LIST_TOP - 32;
        const statusScrollLoc: ElementLocator = [
            0,
            STATUS_HEADER,
            STATUS_WIDTH,
            h - STATUS_HEADER - 36
        ];
        const descScrollLoc: ElementLocator = [
            RIGHT_LEFT,
            DESC_LIST_TOP,
            rightW,
            DESC_LIST_HEIGHT
        ];
        const slotScrollLoc: ElementLocator = [
            RIGHT_LEFT,
            SLOT_TOP,
            rightW,
            SLOT_HEIGHT
        ];
        const ownedScrollLoc: ElementLocator = [
            RIGHT_LEFT,
            OWNED_LIST_TOP,
            rightW,
            ownedListH
        ];

        return (
            <container
                loc={viewport.fullLoc.value}
                onMove={onMove}
                onUp={endPress}
            >
                {/* 右上角跳到道具栏 */}
                <text
                    text="道具栏 →"
                    loc={[w - 8, 8]}
                    anc={[1, 0]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="gold"
                    onClick={toTool}
                />
                {/* 状态区 */}
                <text
                    text="状态"
                    loc={[8, 8]}
                    anc={[0, 0]}
                    font={titleFont}
                    fillStyle="gold"
                />
                <Scroll noscroll loc={statusScrollLoc}>
                    {/* 每行属性名、数值与增减值，直接作为 Scroll 子项 */}
                    {attributes.map((attr, i) => {
                        const value = hero.attribute.getFinalAttribute(attr.id);
                        let delta = 0;
                        if (d) {
                            const raw = d[attr.id];
                            if (typeof raw === 'number') delta = raw;
                        }
                        const valueX =
                            delta === 0 ? STATUS_WIDTH - 8 : STATUS_WIDTH - 60;
                        const y = i * STATUS_ROW_HEIGHT;
                        const deltaLoc: ElementLocator = [
                            STATUS_WIDTH - 8,
                            y + STATUS_ROW_HEIGHT / 2
                        ];
                        let deltaText = '';
                        if (delta > 0) {
                            deltaText = `(+${delta})`;
                        } else if (delta < 0) {
                            deltaText = `(${delta})`;
                        }
                        return [
                            <text
                                text={attr.name}
                                loc={[8, y + STATUS_ROW_HEIGHT / 2]}
                                anc={[0, 0.5]}
                                font={labelFont}
                                fillStyle="#dddddd"
                            />,
                            <text
                                text={String(value)}
                                loc={[valueX, y + STATUS_ROW_HEIGHT / 2]}
                                anc={[1, 0.5]}
                                font={labelFont}
                                fillStyle="#ffffff"
                            />,
                            // Scroll 会覆盖直接子元素的 hidden，增减值为 0 时改用空文本
                            <text
                                text={deltaText}
                                loc={deltaLoc}
                                anc={[1, 0.5]}
                                font={labelFont}
                                fillStyle={delta > 0 ? '#57ff78' : '#ff5a5a'}
                            />
                        ];
                    })}
                </Scroll>

                {/* 左侧属性列与右侧装备区的竖向分割线 */}
                <g-line
                    line={[RIGHT_LEFT, 8, RIGHT_LEFT, h - 36]}
                    strokeStyle="rgba(255, 255, 255, 0.2)"
                    lineWidth={1}
                    noevent
                />

                {/* 描述区 */}
                <text
                    text="未选择装备"
                    loc={[RIGHT_LEFT + 8, DESC_TOP + 12]}
                    anc={[0, 0]}
                    font={labelFont}
                    fillStyle="#888888"
                    hidden={!!equip}
                />
                <text
                    text={equipTitle}
                    loc={[RIGHT_LEFT + 8, DESC_TOP + 12]}
                    anc={[0, 0]}
                    font={titleFont}
                    fillStyle="gold"
                    hidden={!equip}
                />
                <text
                    text={equip ? `装备孔：${slotText}` : ''}
                    loc={[RIGHT_LEFT + 8, DESC_TOP + 36]}
                    anc={[0, 0]}
                    font={labelFont}
                    fillStyle="#bbbbbb"
                    hidden={!equip}
                />
                <Scroll noscroll loc={descScrollLoc}>
                    <TextContent
                        text={equipDesc}
                        width={rightW - 16}
                        loc={[8, 4, rightW - 16, DESC_HEIGHT - 60]}
                        typer={typer}
                    />
                </Scroll>

                {/* 装备槽区：圆角正方形槽框 + 框外槽位描述 */}
                {renderSlotsScroll(slotScrollLoc)}

                {/* 拥有装备区：纯图标圆角正方形网格，已装备角标显示 E */}
                <text
                    text="拥有装备"
                    loc={[RIGHT_LEFT + 8, OWNED_TOP + 2]}
                    anc={[0, 0]}
                    font={titleFont}
                    fillStyle="gold"
                />
                {renderOwnedScroll(ownedScrollLoc, equippedSet)}

                {/* 左下角保存套装按钮 */}
                <text
                    text="保存套装"
                    loc={[12, h - 10]}
                    anc={[0, 1]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="gold"
                    onClick={openQuickEquip}
                />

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

                {/* 拖拽浮层 */}
                <Icon
                    icon={dragNum.value > 0 ? dragNum.value : 0}
                    materials={props.state.materials}
                    loc={dragLoc}
                    noevent
                    zIndex={100}
                    hidden={!dragging.value}
                />
            </container>
        );
    };

    //#endregion
}, equipBoxProps);

/** 装备界面的 UI 控制器 */
export const EquipBoxUI = new GameUI('equipbox', EquipBox);
