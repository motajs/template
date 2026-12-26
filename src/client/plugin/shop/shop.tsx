import { GameUI, KeyCode, SetupComponentOptions } from '@motajs/system';
import {
    computed,
    defineComponent,
    markRaw,
    onMounted,
    onUnmounted,
    ref,
    toRaw
} from 'vue';
import { Font } from '@motajs/render';
import {
    Scroll,
    TextContent,
    Icon,
    TextContentTyper,
    useKey
} from '@user/client-base';
import { IHeroState } from '@user/data-base';
import { IHeroAttr } from '@user/data-common';
import { IGameUIPropsBase } from '@user/client-base';
import {
    IShopState,
    IShopSystem,
    ShopCurrency,
    ShopTradeResult
} from '@/data/plugin/shop';
import { resolveItemText } from '@/data/misc';
import { viewport } from '@/client';
import { triggerAutosaveIfAllowed } from '@/client/hook/autosave';
import { formatNumber } from '@/client/misc';
import { DefaultProps } from '@motajs/render-vue';

export interface IShopProps extends IGameUIPropsBase, DefaultProps {
    /** 商店状态对象 */
    shop: IShopState;
    /** 勇士状态对象 */
    heroState: IHeroState<IHeroAttr>;
    /** 商店系统对象，负责执行购买与售出交易 */
    shopSystem: IShopSystem;
}

/** 商店界面组件的 props 声明 */
const shopProps = {
    props: [
        'controller',
        'instance',
        'state',
        'shop',
        'heroState',
        'shopSystem'
    ]
} satisfies SetupComponentOptions<IShopProps>;

interface IShopItemEntry {
    /** 道具图块数字 */
    readonly num: number;
    /** 道具字符串 id */
    readonly id: string;
    /** 道具名称 */
    readonly name: string;
    /** 道具描述 */
    readonly text: string;
    /** 商店库存 */
    readonly stock: number;
    /** 玩家拥有数量 */
    readonly owned: number;
    /** 道具买入价 */
    readonly buyPrice: number;
    /** 道具卖出价 */
    readonly sellPrice: number;
}

/** 顶部购买 / 售出切换栏的高度 */
const MODE_BAR_HEIGHT = 36;
/** 左侧商店列表的宽度（横屏） */
const LIST_WIDTH = 250;
/** 左侧商店列表的顶部纵坐标 */
const LIST_TOP = MODE_BAR_HEIGHT + 4;
/** 商店列表中每一行的高度 */
const ROW_HEIGHT = 40;
/** 行内图标的尺寸 */
const ROW_ICON_SIZE = 28;
/** 右侧信息区域的起始横坐标（横屏） */
const INFO_LEFT = LIST_WIDTH;
/** 道具名称的纵坐标（横屏） */
const NAME_TOP = MODE_BAR_HEIGHT + 8;
/** 道具描述区域的顶部纵坐标（横屏） */
const DESC_TOP = NAME_TOP + 24;
/** 道具描述区域的高度（横屏） */
const DESC_HEIGHT = 96;
/** 价格信息区域每行的高度 */
const INFO_ROW_HEIGHT = 20;
/** 价格信息区域的顶部纵坐标（横屏） */
const PRICE_TOP = DESC_TOP + DESC_HEIGHT + 6;
/** 购买数量标题的纵坐标（横屏） */
const COUNT_LABEL_Y = PRICE_TOP + INFO_ROW_HEIGHT * 5 + 10;
/** 数量按钮所在行的纵坐标（横屏） */
const COUNT_ROW_Y = COUNT_LABEL_Y + 22;
/** 确认按钮的纵坐标（横屏） */
const CONFIRM_Y = COUNT_ROW_Y + 26;
/** 数量按钮每次大步进的数量 */
const COUNT_STEP = 10;
/** 竖屏商品列表高度 */
const PORTRAIT_LIST_HEIGHT = 224;

/** 标题与按钮字体 */
const titleFont = Font.defaults({ size: 14, weight: 700 });
/** 列表与信息字体 */
const textFont = Font.defaults({ size: 12 });

/** 商店界面组件 */
export const Shop = defineComponent<IShopProps>(props => {
    /** 商店状态对象 */
    const shop = toRaw(props.shop);
    /** 勇士状态对象 */
    const hero = toRaw(props.heroState);
    /** 商店系统对象 */
    const shopSystem = toRaw(props.shopSystem);

    // 打开数据端当前商店，使其成为购买 / 售出交易的作用对象，卸载时关闭；默认选中首项方便键盘操作
    onMounted(() => {
        shopSystem.openShop(shop);
        if (selected.value < 0 && entries.value.length > 0) {
            selectItem(entries.value[0].num);
        }
        window.addEventListener('keydown', handleTabSwitch);
    });
    onUnmounted(() => {
        window.removeEventListener('keydown', handleTabSwitch);
        shopSystem.closeShop();
    });

    /** 当前的购买 / 售出模式 */
    const mode = ref<'buy' | 'sell'>('buy');
    /** 当前选中的道具图块数字，-1 表示未选中 */
    const selected = ref(-1);
    /** 当前购买 / 售出数量 */
    const count = ref(0);
    /** 交易版本号，成交后递增以触发库存与持有数重算 */
    const tradeVersion = ref(0);
    /** 按道具图块数字分别记忆的购买数量 */
    const buyCounts = new Map<number, number>();
    /** 按道具图块数字分别记忆的售出数量 */
    const sellCounts = new Map<number, number>();

    /** 打字机对象 */
    const typer = markRaw(
        new TextContentTyper({
            materials: props.state.materials,
            font: textFont,
            fillStyle: '#ddd'
        })
    );

    /** 商店道具列表，按图块数字升序排列 */
    const entries = computed<IShopItemEntry[]>(() => {
        void tradeVersion.value;
        const list: IShopItemEntry[] = [];
        for (const pair of shop.iterateItems()) {
            const num = pair[0];
            const data = props.state.itemStore.getData(num);
            if (!data) continue;
            const id = props.state.tileStore.id(num);
            const price = shop.getPrice(num);
            list.push({
                num,
                id: id ?? '',
                name: data.name,
                text: resolveItemText(data, props.state),
                stock: shop.getCount(num),
                owned: hero.items.itemCount(num),
                buyPrice: price[0],
                sellPrice: price[1]
            });
        }
        return list.sort((a, b) => a.num - b.num);
    });

    /** 当前选中的道具条目，未选中时为 null */
    const current = computed<IShopItemEntry | null>(() => {
        for (const entry of entries.value) {
            if (entry.num === selected.value) return entry;
        }
        return null;
    });

    /** 当前商店货币单位文案（金币 / 经验） */
    const currencyLabel = computed(() =>
        shop.currency === ShopCurrency.Exp ? '经验' : '金币'
    );

    /** 当前模式下可调整的数量上限（购买时同时受库存与当前持币量限制） */
    const countLimit = () => {
        if (selected.value < 0) return 0;
        if (mode.value === 'buy') {
            const stock = shop.getCount(selected.value);
            if (stock <= 0) return 0;
            const [buyPrice] = shop.getPrice(selected.value);
            if (buyPrice <= 0) return stock;
            const ownedCurrency = hero.attribute.getBaseAttribute(
                shop.currency
            );
            const affordable = Math.floor(
                Math.max(0, ownedCurrency) / buyPrice
            );
            return Math.min(stock, affordable);
        }
        return hero.items.itemCount(selected.value);
    };

    /** 将当前数量限制在上限与 0 之间 */
    const clampCount = () => {
        const limit = countLimit();
        if (count.value < 0) count.value = 0;
        if (count.value > limit) count.value = limit;
    };

    /** 保存当前选中道具在当前模式下记忆的数量 */
    const saveCount = () => {
        if (selected.value < 0) return;
        const map = mode.value === 'buy' ? buyCounts : sellCounts;
        map.set(selected.value, count.value);
    };

    /** 载入选中道具在当前模式下记忆的数量并限制在合法范围 */
    const loadCount = () => {
        const map = mode.value === 'buy' ? buyCounts : sellCounts;
        const stored = selected.value < 0 ? undefined : map.get(selected.value);
        count.value = stored ?? 0;
        clampCount();
    };

    /**
     * 选中一个道具，保存原选中道具的数量并恢复新选中道具的数量
     * @param num 被选中道具的图块数字
     */
    const selectItem = (num: number) => {
        saveCount();
        selected.value = num;
        loadCount();
    };

    /**
     * 切换购买 / 售出模式，两种模式的数量分别记忆
     * @param next 切换到的模式
     */
    const changeMode = (next: 'buy' | 'sell') => {
        saveCount();
        mode.value = next;
        loadCount();
    };

    /**
     * 调整数量，按步进上下调整后限制在合法范围
     * @param delta 数量的变化量
     */
    const adjustCount = (delta: number) => {
        count.value += delta;
        clampCount();
    };

    /** 执行当前模式下的交易，数量为 0 时不执行 */
    const confirm = () => {
        if (selected.value < 0 || count.value === 0) return;
        const result =
            mode.value === 'buy'
                ? shopSystem.buyItem(selected.value, count.value)
                : shopSystem.sellItem(selected.value, count.value);
        if (result === ShopTradeResult.Success) {
            tradeVersion.value++;
            props.state.soundPlayer.play('shop.opus');
            triggerAutosaveIfAllowed(props.state, false);
        } else {
            props.state.soundPlayer.play('error.opus');
        }
        count.value = 0;
        saveCount();
    };

    /** 上下移动当前选中的商品项 */
    const moveItem = (delta: number) => {
        const list = entries.value;
        if (list.length === 0) return;
        const curIdx = list.findIndex(v => v.num === selected.value);
        if (curIdx < 0) {
            selectItem(list[0].num);
            return;
        }
        const nextIdx = (curIdx + delta + list.length) % list.length;
        selectItem(list[nextIdx].num);
    };

    /** 切换买卖页签（供 Tab 或商店快捷键复用） */
    const toggleMode = () => {
        changeMode(mode.value === 'buy' ? 'sell' : 'buy');
    };

    const handleTabSwitch = (ev: KeyboardEvent) => {
        if (ev.key !== 'Tab') return;
        ev.preventDefault();
        toggleMode();
    };

    /** 关闭当前商店界面 */
    const exit = () => props.controller.close(props.instance);

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', exit)
        .implement('@common/select-up', () => moveItem(-1))
        .implement('@common/select-down', () => moveItem(1))
        .implement('@common/select-left', () => {
            const shift = props.state.hotkey.system.holding.includes(
                KeyCode.Shift
            );
            adjustCount(shift ? -COUNT_STEP : -1);
        })
        .implement('@common/select-right', () => {
            const shift = props.state.hotkey.system.holding.includes(
                KeyCode.Shift
            );
            adjustCount(shift ? COUNT_STEP : 1);
        })
        .implement('@common/confirm', () => {
            if (selected.value < 0 && entries.value.length > 0) {
                selectItem(entries.value[0].num);
                return;
            }
            if (count.value === 0) {
                adjustCount(1);
            }
            confirm();
        })
        .implement('@ui/shop', toggleMode);

    const renderItemList = (listW: number, listH: number) => (
        <Scroll loc={[0, LIST_TOP, listW, listH]}>
            {entries.value.map((item, i) => {
                const isSelected = item.num === selected.value;
                return (
                    <container
                        key={item.num}
                        loc={[0, i * ROW_HEIGHT, listW, ROW_HEIGHT]}
                        cursor="pointer"
                        onClick={() => selectItem(item.num)}
                    >
                        <g-rectr
                            loc={[4, 2, listW - 8, ROW_HEIGHT - 4]}
                            circle={[4]}
                            fill
                            fillStyle={
                                isSelected
                                    ? 'rgba(255, 204, 0, 0.28)'
                                    : 'rgba(255, 255, 255, 0.05)'
                            }
                        />
                        <Icon
                            icon={item.num}
                            materials={props.state.materials}
                            loc={[10, 6, ROW_ICON_SIZE, ROW_ICON_SIZE]}
                        />
                        <text
                            text={item.name}
                            loc={[46, ROW_HEIGHT / 2]}
                            anc={[0, 0.5]}
                            font={textFont}
                            fillStyle="#eeeeee"
                        />
                        <text
                            text={formatNumber(item.stock)}
                            loc={[listW - 10, ROW_HEIGHT / 2]}
                            anc={[1, 0.5]}
                            font={textFont}
                            fillStyle="#cccccc"
                        />
                    </container>
                );
            })}
        </Scroll>
    );

    const renderPortrait = (entry: IShopItemEntry | null, total: number) => {
        const w = viewport.width.value;
        const h = viewport.height.value;
        const halfW = w / 2;
        const listH = Math.max(PORTRAIT_LIST_HEIGHT, h - 340);
        const splitY = LIST_TOP + listH + 4;
        const nameY = splitY + 14;
        const descTop = splitY + 28;
        const descH = 56;
        const priceTop = descTop + descH + 4;
        const countLabelY = priceTop + INFO_ROW_HEIGHT * 3 + 12;
        const countRowY = countLabelY + 24;
        const confirmY = countRowY + 24;
        return (
            <container loc={viewport.fullLoc.value}>
                <container loc={[0, 0, w, MODE_BAR_HEIGHT]}>
                    <text
                        text="购买选项"
                        loc={[halfW - 70, MODE_BAR_HEIGHT / 2]}
                        anc={[0.5, 0.5]}
                        font={titleFont}
                        cursor="pointer"
                        fillStyle={mode.value === 'buy' ? 'gold' : '#888888'}
                        onClick={() => changeMode('buy')}
                    />
                    <text
                        text="售出选项"
                        loc={[halfW + 70, MODE_BAR_HEIGHT / 2]}
                        anc={[0.5, 0.5]}
                        font={titleFont}
                        cursor="pointer"
                        fillStyle={mode.value === 'sell' ? 'gold' : '#888888'}
                        onClick={() => changeMode('sell')}
                    />
                </container>
                {renderItemList(w, listH)}
                <g-line
                    line={[8, splitY, w - 8, splitY]}
                    strokeStyle="rgba(255, 255, 255, 0.25)"
                    lineWidth={1}
                />
                <text
                    text={entry ? entry.name : '未选择道具'}
                    loc={[14, nameY]}
                    anc={[0, 0.5]}
                    font={titleFont}
                    fillStyle="gold"
                />
                <Scroll noscroll loc={[0, descTop, w, descH]}>
                    <TextContent
                        text={entry ? entry.text : ''}
                        width={w - 28}
                        loc={[14, 4, w - 28, descH - 8]}
                        typer={typer}
                    />
                </Scroll>
                <container loc={[0, priceTop, w, INFO_ROW_HEIGHT * 3]}>
                    <text
                        text={`买价(${currencyLabel.value})`}
                        loc={[14, 10]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.buyPrice) : '-'}
                        loc={[halfW - 10, 10]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="lightgreen"
                    />
                    <text
                        text={`卖价(${currencyLabel.value})`}
                        loc={[halfW + 10, 10]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.sellPrice) : '-'}
                        loc={[w - 14, 10]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="lightcoral"
                    />
                    <text
                        text="存货"
                        loc={[14, 30]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.stock) : '-'}
                        loc={[halfW - 10, 30]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="#cccccc"
                    />
                    <text
                        text="拥有"
                        loc={[halfW + 10, 30]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.owned) : '-'}
                        loc={[w - 14, 30]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="#cccccc"
                    />
                    <text
                        text={`总价(${currencyLabel.value})`}
                        loc={[14, 50]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={formatNumber(total)}
                        loc={[w - 14, 50]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="gold"
                    />
                </container>
                <text
                    text={mode.value === 'buy' ? '购买数量' : '售出数量'}
                    loc={[halfW, countLabelY]}
                    anc={[0.5, 0.5]}
                    font={textFont}
                    fillStyle="#cccccc"
                />
                <text
                    text="<<"
                    loc={[halfW - 92, countRowY]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(-COUNT_STEP)}
                />
                <text
                    text="<"
                    loc={[halfW - 48, countRowY]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(-1)}
                />
                <text
                    text={String(count.value)}
                    loc={[halfW, countRowY]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    fillStyle="gold"
                />
                <text
                    text=">"
                    loc={[halfW + 48, countRowY]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(1)}
                />
                <text
                    text=">>"
                    loc={[halfW + 92, countRowY]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(COUNT_STEP)}
                />
                <container
                    loc={[24, confirmY, w - 48, 34]}
                    cursor="pointer"
                    onClick={confirm}
                >
                    <g-rectr
                        loc={[0, 0, w - 48, 34]}
                        circle={[17]}
                        fill
                        stroke
                        fillStyle="rgba(50, 54, 159, 0.7)"
                        strokeStyle="gold"
                        lineWidth={2}
                    />
                    <text
                        text={mode.value === 'buy' ? '确认购买' : '确认售出'}
                        loc={[(w - 48) / 2, 17]}
                        anc={[0.5, 0.5]}
                        font={titleFont}
                        fillStyle="#ffffff"
                    />
                </container>
                <text
                    text="退出"
                    loc={[w - 14, h - 12]}
                    anc={[1, 1]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={exit}
                />
            </container>
        );
    };

    const renderLandscape = (entry: IShopItemEntry | null, total: number) => {
        const w = viewport.width.value;
        const h = viewport.height.value;
        const listH = h - LIST_TOP - 16;
        const infoW = w - INFO_LEFT;
        return (
            <container loc={viewport.fullLoc.value}>
                {/* 顶部购买 / 售出切换栏 */}
                <container loc={[0, 0, w, MODE_BAR_HEIGHT]}>
                    <text
                        text="购买选项"
                        loc={[w / 2 - 70, MODE_BAR_HEIGHT / 2]}
                        anc={[0.5, 0.5]}
                        font={titleFont}
                        cursor="pointer"
                        fillStyle={mode.value === 'buy' ? 'gold' : '#888888'}
                        onClick={() => changeMode('buy')}
                    />
                    <text
                        text="售出选项"
                        loc={[w / 2 + 70, MODE_BAR_HEIGHT / 2]}
                        anc={[0.5, 0.5]}
                        font={titleFont}
                        cursor="pointer"
                        fillStyle={mode.value === 'sell' ? 'gold' : '#888888'}
                        onClick={() => changeMode('sell')}
                    />
                </container>
                {/* 商店列表 */}
                {renderItemList(LIST_WIDTH, listH)}
                {/* 选中道具名称 */}
                <text
                    text={entry ? entry.name : '未选择道具'}
                    loc={[INFO_LEFT + 14, NAME_TOP + 13]}
                    anc={[0, 0.5]}
                    font={titleFont}
                    fillStyle="gold"
                />
                {/* 选中道具描述 */}
                <Scroll
                    noscroll
                    loc={[INFO_LEFT, DESC_TOP, infoW, DESC_HEIGHT]}
                >
                    <TextContent
                        text={entry ? entry.text : ''}
                        width={infoW - 28}
                        loc={[14, 4, infoW - 28, DESC_HEIGHT - 8]}
                        typer={typer}
                    />
                </Scroll>
                {/* 价格信息 */}
                <container
                    loc={[INFO_LEFT, PRICE_TOP, infoW, INFO_ROW_HEIGHT * 5]}
                >
                    <text
                        text={`买价(${currencyLabel.value})`}
                        loc={[14, 10]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.buyPrice) : '-'}
                        loc={[infoW - 14, 10]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="lightgreen"
                    />
                    <text
                        text={`卖价(${currencyLabel.value})`}
                        loc={[14, 30]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.sellPrice) : '-'}
                        loc={[infoW - 14, 30]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="lightcoral"
                    />
                    <text
                        text="存货"
                        loc={[14, 50]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.stock) : '-'}
                        loc={[infoW - 14, 50]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="#cccccc"
                    />
                    <text
                        text="拥有"
                        loc={[14, 70]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={entry ? formatNumber(entry.owned) : '-'}
                        loc={[infoW - 14, 70]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="#cccccc"
                    />
                    <text
                        text={`总价(${currencyLabel.value})`}
                        loc={[14, 90]}
                        anc={[0, 0.5]}
                        font={textFont}
                        fillStyle="#dddddd"
                    />
                    <text
                        text={formatNumber(total)}
                        loc={[infoW - 14, 90]}
                        anc={[1, 0.5]}
                        font={textFont}
                        fillStyle="gold"
                    />
                </container>
                {/* 数量选择 */}
                <text
                    text={mode.value === 'buy' ? '购买数量' : '售出数量'}
                    loc={[INFO_LEFT + infoW / 2, COUNT_LABEL_Y]}
                    anc={[0.5, 0.5]}
                    font={textFont}
                    fillStyle="#cccccc"
                />
                <text
                    text="<<"
                    loc={[INFO_LEFT + infoW / 2 - 70, COUNT_ROW_Y]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(-COUNT_STEP)}
                />
                <text
                    text="<"
                    loc={[INFO_LEFT + infoW / 2 - 40, COUNT_ROW_Y]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(-1)}
                />
                <text
                    text={String(count.value)}
                    loc={[INFO_LEFT + infoW / 2, COUNT_ROW_Y]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    fillStyle="gold"
                />
                <text
                    text=">"
                    loc={[INFO_LEFT + infoW / 2 + 40, COUNT_ROW_Y]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(1)}
                />
                <text
                    text=">>"
                    loc={[INFO_LEFT + infoW / 2 + 70, COUNT_ROW_Y]}
                    anc={[0.5, 0.5]}
                    font={titleFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={() => adjustCount(COUNT_STEP)}
                />
                {/* 购买 / 售出确认按钮 */}
                <container
                    loc={[INFO_LEFT + 14, CONFIRM_Y, infoW - 28, 30]}
                    cursor="pointer"
                    onClick={confirm}
                >
                    <g-rectr
                        loc={[0, 0, infoW - 28, 30]}
                        circle={[15]}
                        fill
                        stroke
                        fillStyle="rgba(50, 54, 159, 0.7)"
                        strokeStyle="gold"
                        lineWidth={2}
                    />
                    <text
                        text={mode.value === 'buy' ? '确认购买' : '确认售出'}
                        loc={[(infoW - 28) / 2, 15]}
                        anc={[0.5, 0.5]}
                        font={titleFont}
                        fillStyle="#ffffff"
                    />
                </container>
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
        const entry = current.value;
        let total = 0;
        if (entry) {
            const price =
                mode.value === 'buy' ? entry.buyPrice : entry.sellPrice;
            total = count.value * price;
        }
        return viewport.isPortrait.value
            ? renderPortrait(entry, total)
            : renderLandscape(entry, total);
    };
}, shopProps);

/** 商店界面的 UI 控制器 */
export const ShopUI = new GameUI('shop', Shop);
