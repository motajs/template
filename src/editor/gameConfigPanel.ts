import {
    EditorFileChangeKind,
    IEditorFileSystem,
    IEditorPanel,
    IEditorPanelContext,
    IEditorPanelFactoryParam,
    IEditorPanelType,
    IResourceIdentifier
} from '@motajs/editor-core';
import { IMapTileGroup } from '@motajs/editor-impl/map';
import {
    parseTableText,
    serializeTableText,
    SYSTEM_PREFIX_END_MARKER
} from '@motajs/editor-impl/shared';
import {
    Button,
    ColorPicker,
    Input,
    InputNumber,
    message,
    Segmented,
    Select,
    Spin,
    Switch,
    Tag
} from 'antd';
import {
    createElement,
    CSSProperties,
    FC,
    ReactElement,
    ReactNode,
    useMemo,
    useState,
    useSyncExternalStore
} from 'react';
import {
    createEditorResourceCatalog,
    EventSelectCell,
    IEditorResourceCatalog
} from './fieldWidgets';
import { TEMPLATE_TILE_TABLE_PATH } from './tileCatalog';

//#region 简易状态存储

class SimpleStore<T> {
    private current: T;
    private readonly listeners = new Set<() => void>();

    constructor(initialState: T) {
        this.current = initialState;
    }

    get state(): T {
        return this.current;
    }

    setState(updater: (prev: T) => T): void {
        this.current = updater(this.current);
        for (const listener of this.listeners) {
            listener();
        }
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    getSnapshot = (): T => this.current;
}

function useSimpleStore<T>(store: SimpleStore<T>): T {
    return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

//#endregion

//#region 常量与类型

export const GAME_CONFIG_PANEL_TYPE_ID = 'game-config';

export type GameConfigTab = 'shop' | 'quickShop' | 'levelChoose' | 'levelUp';

const CORE_CONFIG_PATH = 'public/content/core.jsonc';
const ITEM_CONFIG_PATH = 'public/content/item.jsonc';
const DEFAULT_CORE_PREFIX = `// Type: packages-user/data-state/src/common.ts ICoreStateCoreConfig\n${SYSTEM_PREFIX_END_MARKER}\n`;

const LEVEL_UP_ATTR_FIELDS: readonly {
    readonly key: string;
    readonly label: string;
}[] = [
    { key: 'hp', label: '生命 (hp)' },
    { key: 'hpmax', label: '生命上限 (hpmax)' },
    { key: 'atk', label: '攻击 (atk)' },
    { key: 'def', label: '防御 (def)' },
    { key: 'mdef', label: '护盾 (mdef)' },
    { key: 'mana', label: '魔力 (mana)' },
    { key: 'manamax', label: '魔力上限 (manamax)' },
    { key: 'level', label: '等级 (level)' },
    { key: 'money', label: '金币 (money)' },
    { key: 'exp', label: '经验 (exp)' }
];

const LEVEL_UP_SHORT_LABELS: Readonly<Record<string, string>> = {
    hp: '生命',
    hpmax: '生命上限',
    atk: '攻击',
    def: '防御',
    mdef: '护盾',
    mana: '魔力',
    manamax: '魔力上限',
    level: '等级',
    money: '金币',
    exp: '经验'
};

const LEVEL_COLOR_PRESETS: readonly {
    readonly color: string;
    readonly label: string;
}[] = [
    { color: 'rgb(0, 255, 0)', label: '绿' },
    { color: 'rgb(255, 255, 0)', label: '黄' },
    { color: 'rgb(255, 80, 80)', label: '红' },
    { color: 'rgb(40, 194, 255)', label: '蓝' },
    { color: 'rgb(210, 130, 255)', label: '紫' },
    { color: 'rgb(255, 165, 0)', label: '橙' }
];

export interface IShopGoodRow {
    readonly itemNum: number;
    readonly count: number;
    readonly buyPrice: number | null;
    readonly sellPrice: number | null;
}

export interface IShopDraft {
    readonly id: string;
    readonly name: string;
    readonly enabled: boolean;
    readonly currency: 'money' | 'exp';
    readonly goods: readonly IShopGoodRow[];
}

export interface IQuickShopDraft {
    readonly id: string;
    readonly title: string;
    readonly type: 0 | 1;
    readonly target: string;
    readonly enabled: boolean;
}

export interface ILevelChooseDraft {
    readonly title: string;
    readonly name: string;
    readonly hard: number;
    readonly color: string;
    readonly event: string;
}

export interface ILevelUpDraft {
    readonly need: number;
    readonly title: string;
    readonly add: Readonly<Record<string, number>>;
    readonly event: string;
    readonly clear: boolean;
}

interface IItemOption {
    readonly num: number;
    readonly id: string;
    readonly name: string;
}

interface ITileThumbInfo {
    readonly imagePath: string;
    readonly x: number;
    readonly y: number;
    readonly cellWidth: number;
    readonly cellHeight: number;
}

interface IGameConfigViewState {
    readonly tab: GameConfigTab;
    readonly loading: boolean;
    readonly error?: string;
    readonly shops: readonly IShopDraft[];
    readonly quickShops: readonly IQuickShopDraft[];
    readonly levelChoose: readonly ILevelChooseDraft[];
    readonly levelUp: readonly ILevelUpDraft[];
    readonly selectedShopIndex: number;
    readonly selectedQuickIndex: number;
    readonly selectedLevelChooseIndex: number;
    readonly selectedLevelUpIndex: number;
    readonly search: string;
    readonly unsaved: boolean;
    readonly saving: boolean;
    readonly items: readonly IItemOption[];
    readonly tileUrls: Readonly<Record<string, string>>;
    readonly tilePreviews: ReadonlyMap<number, ITileThumbInfo>;
}

export interface IGameConfigPanelOptions {
    readonly fs: IEditorFileSystem;
    readonly getTileGroups: () => Promise<readonly IMapTileGroup[]>;
    readonly onOpenEvent: (eventId: string) => void;
}

const SECTION_CARD_STYLE: CSSProperties = {
    border: '1px solid #e8e8e8',
    borderRadius: 6,
    background: '#fff',
    padding: 14,
    display: 'flex',
    flexDirection: 'column',
    gap: 12
};

const FIELD_LABEL_STYLE: CSSProperties = {
    fontSize: 12,
    color: 'rgba(0, 0, 0, 0.65)',
    marginBottom: 4
};

//#endregion

//#region 纯数据解析与序列化

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value)
        ? value
        : fallback;
}

function toFiniteInt(value: unknown, fallback: number): number {
    return Math.trunc(toFiniteNumber(value, fallback));
}

function moveArrayItem<T>(list: readonly T[], from: number, to: number): T[] {
    if (
        from < 0 ||
        from >= list.length ||
        to < 0 ||
        to >= list.length ||
        from === to
    ) {
        return [...list];
    }
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
}

function generateUniqueId(prefix: string, existing: readonly string[]): string {
    const used = new Set(existing);
    let idx = 1;
    while (used.has(`${prefix}${idx}`)) {
        idx++;
    }
    return `${prefix}${idx}`;
}

/** 从 core.jsonc 的 init.shop 解析道具商店草稿列表 */
export function parseShopsFromRaw(raw: unknown): IShopDraft[] {
    if (!Array.isArray(raw)) return [];
    const result: IShopDraft[] = [];

    for (const entry of raw) {
        if (!isPlainRecord(entry)) continue;
        const id = typeof entry.id === 'string' ? entry.id : '';
        const name = typeof entry.name === 'string' ? entry.name : '';
        const enabled = entry.enabled !== false;
        const currency = entry.currency === 'exp' ? 'exp' : 'money';

        const priceMap = new Map<
            number,
            { readonly buy: number; readonly sell: number }
        >();
        const priceOrder: number[] = [];
        if (Array.isArray(entry.prices)) {
            for (const row of entry.prices) {
                if (!Array.isArray(row) || row.length < 2) continue;
                const num = toFiniteInt(row[0], 0);
                if (num <= 0) continue;
                const buy = toFiniteNumber(row[1], 0);
                const sell = toFiniteNumber(row[2], 0);
                if (!priceMap.has(num)) priceOrder.push(num);
                priceMap.set(num, { buy, sell });
            }
        }

        const goods: IShopGoodRow[] = [];
        const seenNums = new Set<number>();
        if (Array.isArray(entry.items)) {
            for (const row of entry.items) {
                if (!Array.isArray(row) || row.length < 2) continue;
                const itemNum = toFiniteInt(row[0], 0);
                if (itemNum <= 0) continue;
                const count = toFiniteInt(row[1], 0);
                const price = priceMap.get(itemNum);
                seenNums.add(itemNum);
                goods.push({
                    itemNum,
                    count,
                    buyPrice: price !== undefined ? price.buy : null,
                    sellPrice: price !== undefined ? price.sell : null
                });
            }
        }

        for (const num of priceOrder) {
            if (seenNums.has(num)) continue;
            const price = priceMap.get(num);
            if (price === undefined) continue;
            goods.push({
                itemNum: num,
                count: 0,
                buyPrice: price.buy,
                sellPrice: price.sell
            });
        }

        result.push({ id, name, enabled, currency, goods });
    }

    return result;
}

/** 将道具商店草稿列表序列化回 core.jsonc 的 init.shop 格式 */
export function serializeShopsToRaw(
    shops: readonly IShopDraft[]
): Record<string, unknown>[] {
    return shops.map(shop => {
        const items: [number, number][] = [];
        const prices: [number, number, number][] = [];

        for (const good of shop.goods) {
            items.push([Math.trunc(good.itemNum), Math.trunc(good.count)]);
            if (good.buyPrice !== null || good.sellPrice !== null) {
                prices.push([
                    Math.trunc(good.itemNum),
                    good.buyPrice ?? 0,
                    good.sellPrice ?? 0
                ]);
            }
        }

        const out: Record<string, unknown> = { id: shop.id };
        if (shop.name.trim().length > 0) out.name = shop.name;
        out.enabled = shop.enabled;
        if (shop.currency === 'exp') out.currency = 'exp';
        out.items = items;
        if (prices.length > 0) out.prices = prices;
        return out;
    });
}

/** 从 core.jsonc 的 init.quickShops 解析快捷商店草稿列表 */
export function parseQuickShopsFromRaw(raw: unknown): IQuickShopDraft[] {
    if (!Array.isArray(raw)) return [];
    const result: IQuickShopDraft[] = [];

    for (const entry of raw) {
        if (!isPlainRecord(entry)) continue;
        const id = typeof entry.id === 'string' ? entry.id : '';
        const title = typeof entry.title === 'string' ? entry.title : '';
        const type: 0 | 1 = entry.type === 1 ? 1 : 0;
        const target = typeof entry.target === 'string' ? entry.target : '';
        const enabled = entry.enabled !== false;
        result.push({ id, title, type, target, enabled });
    }

    return result;
}

/** 将快捷商店草稿列表序列化回 core.jsonc 的 init.quickShops 格式 */
export function serializeQuickShopsToRaw(
    quickShops: readonly IQuickShopDraft[]
): Record<string, unknown>[] {
    return quickShops.map(entry => ({
        id: entry.id,
        title: entry.title,
        type: entry.type,
        target: entry.target,
        enabled: entry.enabled
    }));
}

/** 从 core.jsonc 的 levelChoose 解析难度选择草稿列表 */
export function parseLevelChooseFromRaw(raw: unknown): ILevelChooseDraft[] {
    if (!Array.isArray(raw)) return [];
    const result: ILevelChooseDraft[] = [];

    for (const entry of raw) {
        if (!isPlainRecord(entry)) continue;
        const title = typeof entry.title === 'string' ? entry.title : '';
        const name = typeof entry.name === 'string' ? entry.name : '';
        const hard = toFiniteInt(entry.hard, result.length + 1);
        const color =
            typeof entry.color === 'string' && entry.color.length > 0
                ? entry.color
                : 'rgb(255, 255, 255)';
        const event = typeof entry.event === 'string' ? entry.event : '';
        result.push({ title, name, hard, color, event });
    }

    return result;
}

/** 将难度选择草稿列表序列化回 core.jsonc 的 levelChoose 格式 */
export function serializeLevelChooseToRaw(
    entries: readonly ILevelChooseDraft[]
): Record<string, unknown>[] {
    return entries.map(entry => {
        const out: Record<string, unknown> = {
            title: entry.title,
            name: entry.name,
            hard: Math.trunc(entry.hard),
            color: entry.color
        };
        if (entry.event.trim().length > 0) {
            out.event = entry.event;
        }
        return out;
    });
}

/** 从 core.jsonc 的 levelUp 解析经验升级草稿列表 */
export function parseLevelUpFromRaw(raw: unknown): ILevelUpDraft[] {
    if (!Array.isArray(raw)) return [];
    const result: ILevelUpDraft[] = [];

    for (const entry of raw) {
        if (!isPlainRecord(entry)) continue;
        const need = toFiniteNumber(entry.need, 0);
        const title = typeof entry.title === 'string' ? entry.title : '';
        const event = typeof entry.event === 'string' ? entry.event : '';
        const clear = entry.clear === true;
        const add: Record<string, number> = {};
        if (isPlainRecord(entry.add)) {
            for (const [key, val] of Object.entries(entry.add)) {
                if (
                    typeof val === 'number' &&
                    Number.isFinite(val) &&
                    val !== 0
                ) {
                    add[key] = val;
                }
            }
        }
        result.push({ need, title, add, event, clear });
    }

    return result;
}

/** 将经验升级草稿列表序列化回 core.jsonc 的 levelUp 格式 */
export function serializeLevelUpToRaw(
    entries: readonly ILevelUpDraft[]
): Record<string, unknown>[] {
    return entries.map(entry => {
        const out: Record<string, unknown> = {
            need: entry.need
        };
        if (entry.title.trim().length > 0) {
            out.title = entry.title;
        }
        const cleanedAdd: Record<string, number> = {};
        for (const [key, val] of Object.entries(entry.add)) {
            if (typeof val === 'number' && Number.isFinite(val) && val !== 0) {
                cleanedAdd[key] = val;
            }
        }
        if (Object.keys(cleanedAdd).length > 0) {
            out.add = cleanedAdd;
        }
        if (entry.event.trim().length > 0) {
            out.event = entry.event;
        }
        if (entry.clear) {
            out.clear = true;
        }
        return out;
    });
}

//#endregion

//#region 图标与通用小组件

function createConfigIcon(): ReactNode {
    return createElement(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true },
        createElement('path', {
            d: 'M2.5 4.5H13.5M2.5 8H13.5M2.5 11.5H13.5',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round'
        }),
        createElement('circle', {
            cx: 5.5,
            cy: 4.5,
            r: 1.5,
            fill: 'currentColor'
        }),
        createElement('circle', {
            cx: 10.5,
            cy: 8,
            r: 1.5,
            fill: 'currentColor'
        }),
        createElement('circle', {
            cx: 6.5,
            cy: 11.5,
            r: 1.5,
            fill: 'currentColor'
        })
    );
}

function renderItemThumb(
    num: number,
    previews: ReadonlyMap<number, ITileThumbInfo>,
    urls: Readonly<Record<string, string>>,
    size: number
): ReactElement {
    const info = previews.get(num);
    const url = info !== undefined ? urls[info.imagePath] : undefined;
    if (info === undefined || url === undefined) {
        return createElement(
            'span',
            {
                style: {
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: size,
                    height: size,
                    flexShrink: 0,
                    borderRadius: 3,
                    border: '1px solid #d9d9d9',
                    background: '#fafafa',
                    fontSize: 10,
                    color: '#999'
                }
            },
            `#${num}`
        );
    }

    const scale = Math.min(size / info.cellWidth, size / info.cellHeight);
    const innerStyle: CSSProperties = {
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: info.cellWidth,
        height: info.cellHeight,
        backgroundImage: `url("${url}")`,
        backgroundPosition: `-${info.x}px -${info.y}px`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        transform: `translate(-50%, -50%) scale(${scale})`,
        transformOrigin: 'center center'
    };

    return createElement(
        'span',
        {
            style: {
                position: 'relative',
                display: 'inline-block',
                width: size,
                height: size,
                flexShrink: 0,
                borderRadius: 3,
                border: '1px solid #e5e5e5',
                background: '#fafafa',
                overflow: 'hidden'
            }
        },
        createElement('span', { style: innerStyle })
    );
}

function renderReorderButtons(
    index: number,
    length: number,
    onMove: (from: number, to: number) => void
): ReactElement {
    return createElement(
        'div',
        {
            style: { display: 'flex', gap: 2, flexShrink: 0 },
            onClick: e => e.stopPropagation()
        },
        createElement(
            Button,
            {
                size: 'small',
                type: 'text',
                disabled: index === 0,
                style: { padding: '0 4px', height: 20 },
                title: '上移',
                onClick: () => onMove(index, index - 1)
            },
            '↑'
        ),
        createElement(
            Button,
            {
                size: 'small',
                type: 'text',
                disabled: index >= length - 1,
                style: { padding: '0 4px', height: 20 },
                title: '下移',
                onClick: () => onMove(index, index + 1)
            },
            '↓'
        )
    );
}

//#endregion

//#region Tab 1: 道具商店编辑视图

interface IItemShopEditorProps {
    readonly shop: IShopDraft;
    readonly items: readonly IItemOption[];
    readonly tileUrls: Readonly<Record<string, string>>;
    readonly tilePreviews: ReadonlyMap<number, ITileThumbInfo>;
    readonly onChange: (next: IShopDraft) => void;
}

function ItemShopEditor(props: IItemShopEditorProps): ReactElement {
    const [newItemNum, setNewItemNum] = useState<number | undefined>(undefined);
    const [newCount, setNewCount] = useState<number>(10);
    const [newBuy, setNewBuy] = useState<number | null>(20);
    const [newSell, setNewSell] = useState<number | null>(10);

    const itemMap = useMemo(() => {
        const map = new Map<number, IItemOption>();
        for (const item of props.items) map.set(item.num, item);
        return map;
    }, [props.items]);

    const itemOptions = useMemo(() => {
        const seen = new Set<number>();
        const list: { value: number; label: string }[] = [];
        for (const item of props.items) {
            seen.add(item.num);
            list.push({
                value: item.num,
                label: `${item.name} (#${item.num}${item.id.length > 0 ? ` / ${item.id}` : ''})`
            });
        }
        for (const good of props.shop.goods) {
            if (seen.has(good.itemNum)) continue;
            seen.add(good.itemNum);
            list.push({
                value: good.itemNum,
                label: `未知道具 (#${good.itemNum})`
            });
        }
        return list;
    }, [props.items, props.shop.goods]);

    const renderItemOption = (oriOption: {
        data: Record<string, unknown>;
        label?: ReactNode;
    }): ReactNode => {
        const num =
            typeof oriOption.data.value === 'number' ? oriOption.data.value : 0;
        return createElement(
            'div',
            {
                style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    minWidth: 0
                }
            },
            renderItemThumb(num, props.tilePreviews, props.tileUrls, 20),
            createElement(
                'span',
                {
                    style: {
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                    }
                },
                oriOption.label
            )
        );
    };

    const renderItemLabel = (entry: {
        label: ReactNode;
        value: string | number;
    }): ReactNode => {
        const num = typeof entry.value === 'number' ? entry.value : 0;
        return createElement(
            'span',
            {
                style: {
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    maxWidth: '100%'
                }
            },
            renderItemThumb(num, props.tilePreviews, props.tileUrls, 16),
            createElement(
                'span',
                {
                    style: {
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                    }
                },
                entry.label
            )
        );
    };

    const updateGood = (index: number, patch: Partial<IShopGoodRow>): void => {
        const nextGoods = props.shop.goods.map((row, idx) =>
            idx === index ? { ...row, ...patch } : row
        );
        props.onChange({ ...props.shop, goods: nextGoods });
    };

    const moveGood = (from: number, to: number): void => {
        props.onChange({
            ...props.shop,
            goods: moveArrayItem(props.shop.goods, from, to)
        });
    };

    const removeGood = (index: number): void => {
        props.onChange({
            ...props.shop,
            goods: props.shop.goods.filter((_, idx) => idx !== index)
        });
    };

    const addGood = (): void => {
        if (newItemNum === undefined) {
            message.warning('请先选择要上架的道具');
            return;
        }
        props.onChange({
            ...props.shop,
            goods: [
                ...props.shop.goods,
                {
                    itemNum: newItemNum,
                    count: newCount,
                    buyPrice: newBuy,
                    sellPrice: newSell
                }
            ]
        });
        setNewItemNum(undefined);
    };

    const currencyUnit = props.shop.currency === 'exp' ? '经验' : '金币';

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                padding: 16,
                paddingBottom: 160
            }
        },
        createElement(
            'div',
            { style: SECTION_CARD_STYLE },
            createElement(
                'div',
                { style: { fontWeight: 600, fontSize: 14 } },
                '基础配置'
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 12
                    }
                },
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '商店 ID'
                    ),
                    createElement(Input, {
                        size: 'small',
                        value: props.shop.id,
                        placeholder: '例如 shop1',
                        onChange: e =>
                            props.onChange({
                                ...props.shop,
                                id: e.target.value
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '显示名称'
                    ),
                    createElement(Input, {
                        size: 'small',
                        value: props.shop.name,
                        placeholder: '例如 贪婪之神（钥匙店）',
                        onChange: e =>
                            props.onChange({
                                ...props.shop,
                                name: e.target.value
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '结算货币'
                    ),
                    createElement(Select, {
                        size: 'small',
                        style: { width: '100%' },
                        value: props.shop.currency,
                        options: [
                            { value: 'money', label: '金币 (money)' },
                            { value: 'exp', label: '经验 (exp)' }
                        ],
                        onChange: (val: unknown) =>
                            props.onChange({
                                ...props.shop,
                                currency: val === 'exp' ? 'exp' : 'money'
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '初始启用'
                    ),
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                height: 24
                            }
                        },
                        createElement(Switch, {
                            size: 'small',
                            checked: props.shop.enabled,
                            onChange: checked =>
                                props.onChange({
                                    ...props.shop,
                                    enabled: checked
                                })
                        }),
                        createElement(
                            'span',
                            { style: { fontSize: 12, color: '#666' } },
                            props.shop.enabled
                                ? '游戏开始时可访问'
                                : '初始关闭（需事件启用）'
                        )
                    )
                )
            )
        ),
        createElement(
            'div',
            { style: SECTION_CARD_STYLE },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                    }
                },
                createElement(
                    'span',
                    { style: { fontWeight: 600, fontSize: 14 } },
                    `商品库存与价格 (${props.shop.goods.length} 项)`
                ),
                createElement(
                    'span',
                    { style: { fontSize: 12, color: '#888' } },
                    `买入/卖出价单位：${currencyUnit}，留空表示不单独配置价格`
                )
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '2.4fr 96px 104px 104px 116px',
                        gap: 8,
                        padding: '6px 8px',
                        background: '#fafafa',
                        borderRadius: 4,
                        border: '1px solid #f0f0f0',
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'rgba(0, 0, 0, 0.72)'
                    }
                },
                createElement('span', null, '道具'),
                createElement('span', null, '初始库存'),
                createElement('span', null, `买入价 (${currencyUnit})`),
                createElement('span', null, `卖出价 (${currencyUnit})`),
                createElement('span', null, '操作')
            ),
            props.shop.goods.length === 0
                ? createElement(
                      'div',
                      {
                          style: {
                              padding: '16px 8px',
                              textAlign: 'center',
                              color: '#999',
                              fontSize: 12,
                              border: '1px dashed #e5e5e5',
                              borderRadius: 4
                          }
                      },
                      '暂无商品，请在下方选择道具并添加'
                  )
                : createElement(
                      'div',
                      {
                          style: {
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6
                          }
                      },
                      ...props.shop.goods.map((good, idx) => {
                          const matched = itemMap.get(good.itemNum);
                          return createElement(
                              'div',
                              {
                                  key: `${good.itemNum}-${idx}`,
                                  style: {
                                      display: 'grid',
                                      gridTemplateColumns:
                                          '2.4fr 96px 104px 104px 116px',
                                      gap: 8,
                                      alignItems: 'center',
                                      padding: '6px 8px',
                                      border: '1px solid #f0f0f0',
                                      borderRadius: 4,
                                      background: '#fff'
                                  }
                              },
                              createElement(Select, {
                                  size: 'small',
                                  showSearch: true,
                                  optionFilterProp: 'label',
                                  style: { width: '100%' },
                                  value: good.itemNum,
                                  options: itemOptions,
                                  optionRender: renderItemOption,
                                  labelRender: renderItemLabel,
                                  title: matched?.name,
                                  onChange: (val: unknown) => {
                                      if (typeof val === 'number') {
                                          updateGood(idx, { itemNum: val });
                                      }
                                  }
                              }),
                              createElement(InputNumber, {
                                  size: 'small',
                                  min: 0,
                                  precision: 0,
                                  style: { width: '100%' },
                                  value: good.count,
                                  onChange: val =>
                                      updateGood(idx, {
                                          count: toFiniteInt(val, 0)
                                      })
                              }),
                              createElement(InputNumber, {
                                  size: 'small',
                                  min: 0,
                                  style: { width: '100%' },
                                  placeholder: '不设置',
                                  value: good.buyPrice,
                                  onChange: val =>
                                      updateGood(idx, {
                                          buyPrice:
                                              typeof val === 'number' &&
                                              Number.isFinite(val)
                                                  ? val
                                                  : null
                                      })
                              }),
                              createElement(InputNumber, {
                                  size: 'small',
                                  min: 0,
                                  style: { width: '100%' },
                                  placeholder: '不设置',
                                  value: good.sellPrice,
                                  onChange: val =>
                                      updateGood(idx, {
                                          sellPrice:
                                              typeof val === 'number' &&
                                              Number.isFinite(val)
                                                  ? val
                                                  : null
                                      })
                              }),
                              createElement(
                                  'div',
                                  {
                                      style: {
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 4
                                      }
                                  },
                                  createElement(
                                      Button,
                                      {
                                          size: 'small',
                                          type: 'text',
                                          disabled: idx === 0,
                                          title: '上移',
                                          onClick: () => moveGood(idx, idx - 1)
                                      },
                                      '↑'
                                  ),
                                  createElement(
                                      Button,
                                      {
                                          size: 'small',
                                          type: 'text',
                                          disabled:
                                              idx ===
                                              props.shop.goods.length - 1,
                                          title: '下移',
                                          onClick: () => moveGood(idx, idx + 1)
                                      },
                                      '↓'
                                  ),
                                  createElement(
                                      Button,
                                      {
                                          size: 'small',
                                          type: 'text',
                                          danger: true,
                                          onClick: () => removeGood(idx)
                                      },
                                      '删除'
                                  )
                              )
                          );
                      })
                  ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '2.4fr 96px 104px 104px 116px',
                        gap: 8,
                        alignItems: 'center',
                        padding: '8px',
                        background: '#f7faff',
                        border: '1px dashed #91caff',
                        borderRadius: 4
                    }
                },
                createElement(Select, {
                    size: 'small',
                    showSearch: true,
                    allowClear: true,
                    optionFilterProp: 'label',
                    style: { width: '100%' },
                    placeholder: '搜索并选择要添加的道具...',
                    value: newItemNum,
                    options: itemOptions,
                    optionRender: renderItemOption,
                    labelRender: renderItemLabel,
                    onChange: (val: unknown) =>
                        setNewItemNum(typeof val === 'number' ? val : undefined)
                }),
                createElement(InputNumber, {
                    size: 'small',
                    min: 0,
                    precision: 0,
                    style: { width: '100%' },
                    placeholder: '库存',
                    value: newCount,
                    onChange: val => setNewCount(toFiniteInt(val, 0))
                }),
                createElement(InputNumber, {
                    size: 'small',
                    min: 0,
                    style: { width: '100%' },
                    placeholder: '买入价',
                    value: newBuy,
                    onChange: val =>
                        setNewBuy(
                            typeof val === 'number' && Number.isFinite(val)
                                ? val
                                : null
                        )
                }),
                createElement(InputNumber, {
                    size: 'small',
                    min: 0,
                    style: { width: '100%' },
                    placeholder: '卖出价',
                    value: newSell,
                    onChange: val =>
                        setNewSell(
                            typeof val === 'number' && Number.isFinite(val)
                                ? val
                                : null
                        )
                }),
                createElement(
                    Button,
                    {
                        size: 'small',
                        type: 'primary',
                        disabled: newItemNum === undefined,
                        onClick: addGood
                    },
                    '+ 添加商品'
                )
            )
        )
    );
}

//#endregion

//#region Tab 2: 快捷商店编辑视图

interface IQuickShopEditorProps {
    readonly quickShop: IQuickShopDraft;
    readonly shops: readonly IShopDraft[];
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (next: IQuickShopDraft) => void;
    readonly onJumpToShop: (shopId: string) => void;
    readonly onOpenEvent: (eventId: string) => void;
}

function QuickShopEditor(props: IQuickShopEditorProps): ReactElement {
    const shopOptions = useMemo(() => {
        const list = props.shops.map(s => ({
            value: s.id,
            label: s.name.length > 0 ? `${s.name} (${s.id})` : s.id
        }));
        if (
            props.quickShop.type === 0 &&
            props.quickShop.target.length > 0 &&
            !list.some(item => item.value === props.quickShop.target)
        ) {
            list.unshift({
                value: props.quickShop.target,
                label: `${props.quickShop.target} (未在道具商店列表找到)`
            });
        }
        return list;
    }, [props.shops, props.quickShop.type, props.quickShop.target]);

    const matchedShopExists = props.shops.some(
        s => s.id === props.quickShop.target
    );

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                padding: 16,
                maxWidth: 680
            }
        },
        createElement(
            'div',
            { style: SECTION_CARD_STYLE },
            createElement(
                'div',
                { style: { fontWeight: 600, fontSize: 14 } },
                '快捷商店配置'
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 12
                    }
                },
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '条目 ID'
                    ),
                    createElement(Input, {
                        size: 'small',
                        value: props.quickShop.id,
                        placeholder: '唯一标识符',
                        onChange: e =>
                            props.onChange({
                                ...props.quickShop,
                                id: e.target.value
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '显示标题'
                    ),
                    createElement(Input, {
                        size: 'small',
                        value: props.quickShop.title,
                        placeholder: '玩家在快捷商店列表看到的名称',
                        onChange: e =>
                            props.onChange({
                                ...props.quickShop,
                                title: e.target.value
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '快捷商店类型'
                    ),
                    createElement(Select, {
                        size: 'small',
                        style: { width: '100%' },
                        value: props.quickShop.type,
                        options: [
                            { value: 0, label: '道具商店 (打开买卖界面)' },
                            { value: 1, label: '公共事件商店 (执行指定事件)' }
                        ],
                        onChange: (val: unknown) =>
                            props.onChange({
                                ...props.quickShop,
                                type: val === 1 ? 1 : 0
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '初始启用'
                    ),
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                height: 24
                            }
                        },
                        createElement(Switch, {
                            size: 'small',
                            checked: props.quickShop.enabled,
                            onChange: checked =>
                                props.onChange({
                                    ...props.quickShop,
                                    enabled: checked
                                })
                        }),
                        createElement(
                            'span',
                            { style: { fontSize: 12, color: '#666' } },
                            props.quickShop.enabled
                                ? '在快捷商店列表中可见'
                                : '初始隐藏（需事件启用）'
                        )
                    )
                )
            ),
            createElement(
                'div',
                null,
                createElement(
                    'div',
                    { style: FIELD_LABEL_STYLE },
                    props.quickShop.type === 0 ? '目标道具商店' : '目标公共事件'
                ),
                props.quickShop.type === 0
                    ? createElement(
                          'div',
                          {
                              style: {
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8
                              }
                          },
                          createElement(Select, {
                              size: 'small',
                              showSearch: true,
                              allowClear: true,
                              optionFilterProp: 'label',
                              style: { flex: 1 },
                              placeholder: '选择道具商店...',
                              value:
                                  props.quickShop.target.length > 0
                                      ? props.quickShop.target
                                      : undefined,
                              options: shopOptions,
                              onChange: (val: unknown) =>
                                  props.onChange({
                                      ...props.quickShop,
                                      target: typeof val === 'string' ? val : ''
                                  })
                          }),
                          matchedShopExists
                              ? createElement(
                                    Button,
                                    {
                                        size: 'small',
                                        onClick: () =>
                                            props.onJumpToShop(
                                                props.quickShop.target
                                            )
                                    },
                                    '编辑该商店'
                                )
                              : null
                      )
                    : createElement(EventSelectCell, {
                          value: props.quickShop.target,
                          nullable: false,
                          disabled: false,
                          catalog: props.catalog,
                          placeholder: '搜索公共事件 (common)...',
                          onOpenEvent: props.onOpenEvent,
                          onChange: val =>
                              props.onChange({
                                  ...props.quickShop,
                                  target: typeof val === 'string' ? val : ''
                              })
                      })
            )
        )
    );
}

//#endregion

//#region Tab 3: 难度选择编辑视图

interface ILevelChooseEditorProps {
    readonly entry: ILevelChooseDraft;
    readonly allEntries: readonly ILevelChooseDraft[];
    readonly selectedIndex: number;
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (next: ILevelChooseDraft) => void;
    readonly onSelectIndex: (index: number) => void;
    readonly onOpenEvent: (eventId: string) => void;
}

function LevelChooseEditor(props: ILevelChooseEditorProps): ReactElement {
    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                padding: 16,
                maxWidth: 720
            }
        },
        createElement(
            'div',
            { style: SECTION_CARD_STYLE },
            createElement(
                'div',
                { style: { fontWeight: 600, fontSize: 14 } },
                '难度配置'
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 12
                    }
                },
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '显示名称 (title)'
                    ),
                    createElement(Input, {
                        size: 'small',
                        value: props.entry.title,
                        placeholder: '显示在标题界面的难度名称，例如：简单',
                        onChange: e =>
                            props.onChange({
                                ...props.entry,
                                title: e.target.value
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '唯一标识 (name)'
                    ),
                    createElement(Input, {
                        size: 'small',
                        value: props.entry.name,
                        placeholder: '例如：easy / medium / hard',
                        onChange: e =>
                            props.onChange({
                                ...props.entry,
                                name: e.target.value
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '难度编号 (hard)'
                    ),
                    createElement(InputNumber, {
                        size: 'small',
                        precision: 0,
                        style: { width: '100%' },
                        value: props.entry.hard,
                        onChange: val =>
                            props.onChange({
                                ...props.entry,
                                hard: toFiniteInt(val, 1)
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '标题按钮高亮颜色 (color)'
                    ),
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6
                            }
                        },
                        createElement(ColorPicker, {
                            size: 'small',
                            value: props.entry.color,
                            onChange: color =>
                                props.onChange({
                                    ...props.entry,
                                    color: color.toRgbString()
                                })
                        }),
                        createElement(Input, {
                            size: 'small',
                            style: { flex: 1 },
                            value: props.entry.color,
                            placeholder: '如 rgb(0, 255, 0)',
                            onChange: e =>
                                props.onChange({
                                    ...props.entry,
                                    color: e.target.value
                                })
                        })
                    )
                )
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap'
                    }
                },
                createElement(
                    'span',
                    { style: { fontSize: 12, color: '#888' } },
                    '常用配色：'
                ),
                ...LEVEL_COLOR_PRESETS.map(preset =>
                    createElement(
                        'button',
                        {
                            key: preset.color,
                            type: 'button',
                            onClick: () =>
                                props.onChange({
                                    ...props.entry,
                                    color: preset.color
                                }),
                            style: {
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '2px 7px',
                                border: '1px solid #d9d9d9',
                                borderRadius: 4,
                                background: '#fff',
                                cursor: 'pointer',
                                fontSize: 11
                            }
                        },
                        createElement('span', {
                            style: {
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: preset.color,
                                border: '1px solid rgba(0, 0, 0, 0.2)'
                            }
                        }),
                        preset.label
                    )
                )
            ),
            createElement(
                'div',
                null,
                createElement(
                    'div',
                    { style: FIELD_LABEL_STYLE },
                    '选择该难度时触发的公共事件 (event，可选)'
                ),
                createElement(EventSelectCell, {
                    value: props.entry.event,
                    nullable: false,
                    disabled: false,
                    catalog: props.catalog,
                    placeholder: '留空则不额外触发难度事件',
                    onOpenEvent: props.onOpenEvent,
                    onChange: val =>
                        props.onChange({
                            ...props.entry,
                            event: typeof val === 'string' ? val : ''
                        })
                })
            )
        ),
        // 标题界面难度菜单实时预览
        createElement(
            'div',
            { style: SECTION_CARD_STYLE },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                    }
                },
                createElement(
                    'span',
                    { style: { fontWeight: 600, fontSize: 14 } },
                    '标题界面难度按钮预览'
                ),
                createElement(
                    'span',
                    { style: { fontSize: 12, color: '#888' } },
                    '点击预览项可快速切换编辑目标'
                )
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        justifyContent: 'center',
                        padding: '16px 12px',
                        borderRadius: 6,
                        background:
                            'linear-gradient(180deg, #1b2238 0%, #0f1424 100%)'
                    }
                },
                createElement(
                    'div',
                    {
                        style: {
                            minWidth: 164,
                            padding: '10px 18px',
                            borderRadius: 14,
                            background: 'rgba(50, 54, 159, 0.72)',
                            border: '2px solid rgb(255, 204, 0)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 8
                        }
                    },
                    ...props.allEntries.map((item, idx) => {
                        const active = idx === props.selectedIndex;
                        return createElement(
                            'button',
                            {
                                key: `${item.name}-${idx}`,
                                type: 'button',
                                onClick: () => props.onSelectIndex(idx),
                                style: {
                                    border: 'none',
                                    background: active
                                        ? 'rgba(255, 255, 255, 0.14)'
                                        : 'transparent',
                                    borderRadius: 6,
                                    padding: '4px 16px',
                                    cursor: 'pointer',
                                    fontSize: 18,
                                    fontWeight: 700,
                                    color: active ? item.color : '#ffffff',
                                    textShadow: '0 1px 3px rgba(0, 0, 0, 0.65)',
                                    transition: 'color 150ms ease'
                                }
                            },
                            item.title.length > 0 ? item.title : '(未命名)'
                        );
                    }),
                    createElement(
                        'span',
                        {
                            style: {
                                fontSize: 15,
                                fontWeight: 600,
                                color: '#bbbbbb',
                                padding: '2px 0'
                            }
                        },
                        '返回'
                    )
                )
            )
        )
    );
}

//#endregion

//#region Tab 4: 经验升级编辑视图

interface ILevelUpEditorProps {
    readonly entry: ILevelUpDraft;
    readonly index: number;
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (next: ILevelUpDraft) => void;
    readonly onOpenEvent: (eventId: string) => void;
}

function LevelUpEditor(props: ILevelUpEditorProps): ReactElement {
    const updateAttr = (key: string, val: number | null): void => {
        const nextAdd: Record<string, number> = { ...props.entry.add };
        if (val === null || !Number.isFinite(val) || val === 0) {
            delete nextAdd[key];
        } else {
            nextAdd[key] = val;
        }
        props.onChange({ ...props.entry, add: nextAdd });
    };

    const activeAttrCount = Object.keys(props.entry.add).length;

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                padding: 16,
                paddingBottom: 160,
                maxWidth: 720
            }
        },
        createElement(
            'div',
            { style: SECTION_CARD_STYLE },
            createElement(
                'div',
                { style: { fontWeight: 600, fontSize: 14 } },
                `第 ${props.index + 1} 级升级条件`
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 12
                    }
                },
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '所需经验值 (need)'
                    ),
                    createElement(InputNumber, {
                        size: 'small',
                        min: 0,
                        style: { width: '100%' },
                        value: props.entry.need,
                        onChange: val =>
                            props.onChange({
                                ...props.entry,
                                need: toFiniteNumber(val, 0)
                            })
                    })
                ),
                createElement(
                    'div',
                    null,
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '等级称号 (title，可选)'
                    ),
                    createElement(Input, {
                        size: 'small',
                        value: props.entry.title,
                        placeholder: '例如：见习剑士',
                        onChange: e =>
                            props.onChange({
                                ...props.entry,
                                title: e.target.value
                            })
                    })
                ),
                createElement(
                    'div',
                    { style: { gridColumn: '1 / span 2' } },
                    createElement(
                        'div',
                        { style: FIELD_LABEL_STYLE },
                        '升级时是否扣除经验 (clear)'
                    ),
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8
                            }
                        },
                        createElement(Switch, {
                            size: 'small',
                            checked: props.entry.clear,
                            onChange: checked =>
                                props.onChange({
                                    ...props.entry,
                                    clear: checked
                                })
                        }),
                        createElement(
                            'span',
                            { style: { fontSize: 12, color: '#666' } },
                            props.entry.clear
                                ? '升级时扣除所需经验值'
                                : '不扣除经验值（累计经验达标即升级）'
                        )
                    )
                )
            ),
            createElement(
                'div',
                null,
                createElement(
                    'div',
                    { style: FIELD_LABEL_STYLE },
                    '升级时触发的事件 (event，可选)'
                ),
                createElement(EventSelectCell, {
                    value: props.entry.event,
                    nullable: false,
                    disabled: false,
                    catalog: props.catalog,
                    placeholder: '留空则升级不额外触发事件',
                    onOpenEvent: props.onOpenEvent,
                    onChange: val =>
                        props.onChange({
                            ...props.entry,
                            event: typeof val === 'string' ? val : ''
                        })
                })
            )
        ),
        createElement(
            'div',
            { style: SECTION_CARD_STYLE },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                    }
                },
                createElement(
                    'span',
                    { style: { fontWeight: 600, fontSize: 14 } },
                    `升级属性增量 (${activeAttrCount} 项生效)`
                ),
                createElement(
                    'span',
                    { style: { fontSize: 12, color: '#888' } },
                    '填写非 0 数值即生效，留空或填 0 不写入配置'
                )
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 10
                    }
                },
                ...LEVEL_UP_ATTR_FIELDS.map(field => {
                    const current = props.entry.add[field.key];
                    const active = current !== undefined && current !== 0;
                    return createElement(
                        'div',
                        {
                            key: field.key,
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '6px 8px',
                                borderRadius: 4,
                                border: active
                                    ? '1px solid #91caff'
                                    : '1px solid #f0f0f0',
                                background: active ? '#f0f7ff' : '#fafafa'
                            }
                        },
                        createElement(
                            'span',
                            {
                                style: {
                                    fontSize: 12,
                                    fontWeight: active ? 600 : 400,
                                    color: active
                                        ? '#1677ff'
                                        : 'rgba(0, 0, 0, 0.72)'
                                }
                            },
                            field.label
                        ),
                        createElement(InputNumber, {
                            size: 'small',
                            style: { width: 110 },
                            placeholder: '0',
                            value: current ?? null,
                            onChange: val =>
                                updateAttr(
                                    field.key,
                                    typeof val === 'number' ? val : null
                                )
                        })
                    );
                })
            )
        )
    );
}

//#endregion

//#region 主面板视图

interface IGameConfigPanelViewProps {
    readonly store: SimpleStore<IGameConfigViewState>;
    readonly catalog: IEditorResourceCatalog;
    readonly onSwitchTab: (tab: GameConfigTab) => void;
    readonly onSearch: (search: string) => void;
    readonly onSelectIndex: (index: number) => void;
    readonly onUpdateShop: (index: number, next: IShopDraft) => void;
    readonly onUpdateQuick: (index: number, next: IQuickShopDraft) => void;
    readonly onUpdateLevelChoose: (
        index: number,
        next: ILevelChooseDraft
    ) => void;
    readonly onUpdateLevelUp: (index: number, next: ILevelUpDraft) => void;
    readonly onAdd: () => void;
    readonly onDuplicateCurrent: () => void;
    readonly onSortLevelUpByNeed: () => void;
    readonly onDeleteCurrent: () => void;
    readonly onMoveEntry: (from: number, to: number) => void;
    readonly onSave: () => void;
    readonly onOpenEvent: (eventId: string) => void;
}

function summarizeLevelUpAdd(add: Readonly<Record<string, number>>): string[] {
    const tags: string[] = [];
    for (const [key, val] of Object.entries(add)) {
        if (val === 0) continue;
        const label = LEVEL_UP_SHORT_LABELS[key] ?? key;
        const sign = val > 0 ? '+' : '';
        tags.push(`${label}${sign}${val}`);
    }
    return tags;
}

function GameConfigPanelView(props: IGameConfigPanelViewProps): ReactElement {
    const state = useSimpleStore(props.store);
    const keyword = state.search.trim().toLowerCase();

    const filteredShops = useMemo(() => {
        return state.shops
            .map((shop, index) => ({ shop, index }))
            .filter(
                ({ shop }) =>
                    keyword.length === 0 ||
                    shop.id.toLowerCase().includes(keyword) ||
                    shop.name.toLowerCase().includes(keyword)
            );
    }, [state.shops, keyword]);

    const filteredQuick = useMemo(() => {
        return state.quickShops
            .map((quick, index) => ({ quick, index }))
            .filter(
                ({ quick }) =>
                    keyword.length === 0 ||
                    quick.id.toLowerCase().includes(keyword) ||
                    quick.title.toLowerCase().includes(keyword) ||
                    quick.target.toLowerCase().includes(keyword)
            );
    }, [state.quickShops, keyword]);

    const filteredLevelChoose = useMemo(() => {
        return state.levelChoose
            .map((entry, index) => ({ entry, index }))
            .filter(
                ({ entry }) =>
                    keyword.length === 0 ||
                    entry.title.toLowerCase().includes(keyword) ||
                    entry.name.toLowerCase().includes(keyword)
            );
    }, [state.levelChoose, keyword]);

    const filteredLevelUp = useMemo(() => {
        return state.levelUp
            .map((entry, index) => ({ entry, index }))
            .filter(
                ({ entry, index }) =>
                    keyword.length === 0 ||
                    entry.title.toLowerCase().includes(keyword) ||
                    String(entry.need).includes(keyword) ||
                    `lv${index + 1}`.includes(keyword)
            );
    }, [state.levelUp, keyword]);

    const activeShop = state.shops[state.selectedShopIndex];
    const activeQuick = state.quickShops[state.selectedQuickIndex];
    const activeLevelChoose = state.levelChoose[state.selectedLevelChooseIndex];
    const activeLevelUp = state.levelUp[state.selectedLevelUpIndex];

    const hasCurrentSelection =
        (state.tab === 'shop' && activeShop !== undefined) ||
        (state.tab === 'quickShop' && activeQuick !== undefined) ||
        (state.tab === 'levelChoose' && activeLevelChoose !== undefined) ||
        (state.tab === 'levelUp' && activeLevelUp !== undefined);

    const addButtonLabel =
        state.tab === 'shop'
            ? '+ 新增道具商店'
            : state.tab === 'quickShop'
              ? '+ 新增快捷商店'
              : state.tab === 'levelChoose'
                ? '+ 新增难度'
                : '+ 新增等级';

    const jumpToShopById = (shopId: string): void => {
        const idx = state.shops.findIndex(s => s.id === shopId);
        if (idx >= 0) {
            props.onSwitchTab('shop');
            props.onSelectIndex(idx);
        }
    };

    const listCardStyle = (selected: boolean): CSSProperties => ({
        padding: '8px 10px',
        borderRadius: 6,
        cursor: 'pointer',
        border: selected ? '1px solid #1677ff' : '1px solid #f0f0f0',
        background: selected ? '#e6f4ff' : '#fff',
        display: 'flex',
        flexDirection: 'column',
        gap: 4
    });

    const renderSidebarItems = (): ReactElement[] => {
        if (state.tab === 'shop') {
            return filteredShops.map(({ shop, index }) =>
                createElement(
                    'div',
                    {
                        key: `${shop.id}-${index}`,
                        onClick: () => props.onSelectIndex(index),
                        style: listCardStyle(index === state.selectedShopIndex)
                    },
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 4
                            }
                        },
                        createElement(
                            'span',
                            {
                                style: {
                                    fontWeight: 600,
                                    fontSize: 13,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                }
                            },
                            shop.name.length > 0
                                ? shop.name
                                : shop.id || '(未命名)'
                        ),
                        renderReorderButtons(
                            index,
                            state.shops.length,
                            props.onMoveEntry
                        )
                    ),
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 11,
                                color: '#888'
                            }
                        },
                        createElement('span', null, shop.id),
                        createElement(
                            Tag,
                            {
                                color:
                                    shop.currency === 'exp' ? 'purple' : 'gold',
                                style: {
                                    margin: 0,
                                    fontSize: 11,
                                    lineHeight: '16px',
                                    paddingInline: 4
                                }
                            },
                            shop.currency === 'exp' ? '经验' : '金币'
                        ),
                        !shop.enabled
                            ? createElement(
                                  Tag,
                                  {
                                      style: {
                                          margin: 0,
                                          fontSize: 11,
                                          lineHeight: '16px',
                                          paddingInline: 4
                                      }
                                  },
                                  '停用'
                              )
                            : null,
                        createElement(
                            'span',
                            { style: { marginLeft: 'auto' } },
                            `${shop.goods.length} 项`
                        )
                    )
                )
            );
        }

        if (state.tab === 'quickShop') {
            return filteredQuick.map(({ quick, index }) =>
                createElement(
                    'div',
                    {
                        key: `${quick.id}-${index}`,
                        onClick: () => props.onSelectIndex(index),
                        style: listCardStyle(index === state.selectedQuickIndex)
                    },
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 4
                            }
                        },
                        createElement(
                            'span',
                            {
                                style: {
                                    fontWeight: 600,
                                    fontSize: 13,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                }
                            },
                            quick.title.length > 0
                                ? quick.title
                                : quick.id || '(未命名)'
                        ),
                        renderReorderButtons(
                            index,
                            state.quickShops.length,
                            props.onMoveEntry
                        )
                    ),
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 11,
                                color: '#888'
                            }
                        },
                        createElement(
                            Tag,
                            {
                                color: quick.type === 1 ? 'cyan' : 'blue',
                                style: {
                                    margin: 0,
                                    fontSize: 11,
                                    lineHeight: '16px',
                                    paddingInline: 4
                                }
                            },
                            quick.type === 1 ? '事件' : '道具'
                        ),
                        !quick.enabled
                            ? createElement(
                                  Tag,
                                  {
                                      style: {
                                          margin: 0,
                                          fontSize: 11,
                                          lineHeight: '16px',
                                          paddingInline: 4
                                      }
                                  },
                                  '停用'
                              )
                            : null,
                        createElement(
                            'span',
                            {
                                style: {
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                }
                            },
                            quick.target
                        )
                    )
                )
            );
        }

        if (state.tab === 'levelChoose') {
            return filteredLevelChoose.map(({ entry, index }) =>
                createElement(
                    'div',
                    {
                        key: `${entry.name}-${index}`,
                        onClick: () => props.onSelectIndex(index),
                        style: listCardStyle(
                            index === state.selectedLevelChooseIndex
                        )
                    },
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 6
                            }
                        },
                        createElement('span', {
                            style: {
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                flexShrink: 0,
                                background: entry.color,
                                border: '1px solid rgba(0, 0, 0, 0.2)'
                            }
                        }),
                        createElement(
                            'span',
                            {
                                style: {
                                    flex: 1,
                                    fontWeight: 600,
                                    fontSize: 13,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                }
                            },
                            entry.title.length > 0 ? entry.title : '(未命名)'
                        ),
                        renderReorderButtons(
                            index,
                            state.levelChoose.length,
                            props.onMoveEntry
                        )
                    ),
                    createElement(
                        'div',
                        {
                            style: {
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 11,
                                color: '#888'
                            }
                        },
                        createElement('span', null, entry.name || '未填标识'),
                        createElement(
                            Tag,
                            {
                                style: {
                                    margin: 0,
                                    fontSize: 11,
                                    lineHeight: '16px',
                                    paddingInline: 4
                                }
                            },
                            `hard: ${entry.hard}`
                        ),
                        entry.event.length > 0
                            ? createElement(
                                  Tag,
                                  {
                                      color: 'blue',
                                      style: {
                                          margin: 0,
                                          fontSize: 11,
                                          lineHeight: '16px',
                                          paddingInline: 4
                                      }
                                  },
                                  '含事件'
                              )
                            : null
                    )
                )
            );
        }

        return filteredLevelUp.map(({ entry, index }) => {
            const addTags = summarizeLevelUpAdd(entry.add);
            return createElement(
                'div',
                {
                    key: `lv-${index}`,
                    onClick: () => props.onSelectIndex(index),
                    style: listCardStyle(index === state.selectedLevelUpIndex)
                },
                createElement(
                    'div',
                    {
                        style: {
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4
                        }
                    },
                    createElement(
                        'span',
                        { style: { fontWeight: 600, fontSize: 13 } },
                        `Lv.${index + 1}${entry.title.length > 0 ? ` · ${entry.title}` : ''}`
                    ),
                    renderReorderButtons(
                        index,
                        state.levelUp.length,
                        props.onMoveEntry
                    )
                ),
                createElement(
                    'div',
                    {
                        style: {
                            display: 'flex',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 4,
                            fontSize: 11,
                            color: '#666'
                        }
                    },
                    createElement(
                        Tag,
                        {
                            color: 'gold',
                            style: {
                                margin: 0,
                                fontSize: 11,
                                lineHeight: '16px',
                                paddingInline: 4
                            }
                        },
                        `需 ${entry.need} 经验`
                    ),
                    entry.clear
                        ? createElement(
                              Tag,
                              {
                                  color: 'orange',
                                  style: {
                                      margin: 0,
                                      fontSize: 11,
                                      lineHeight: '16px',
                                      paddingInline: 4
                                  }
                              },
                              '扣经验'
                          )
                        : null,
                    ...addTags.slice(0, 3).map(t =>
                        createElement(
                            'span',
                            {
                                key: t,
                                style: { color: '#1677ff', fontSize: 11 }
                            },
                            t
                        )
                    ),
                    addTags.length > 3
                        ? createElement(
                              'span',
                              { style: { color: '#999', fontSize: 11 } },
                              `+${addTags.length - 3}`
                          )
                        : null
                )
            );
        });
    };

    const renderDetailPane = (): ReactElement => {
        if (state.tab === 'shop') {
            if (activeShop === undefined) {
                return createElement(
                    'div',
                    {
                        style: {
                            padding: 32,
                            color: '#888',
                            textAlign: 'center'
                        }
                    },
                    '请选择或新增一个道具商店'
                );
            }
            return createElement(ItemShopEditor, {
                shop: activeShop,
                items: state.items,
                tileUrls: state.tileUrls,
                tilePreviews: state.tilePreviews,
                onChange: next =>
                    props.onUpdateShop(state.selectedShopIndex, next)
            });
        }

        if (state.tab === 'quickShop') {
            if (activeQuick === undefined) {
                return createElement(
                    'div',
                    {
                        style: {
                            padding: 32,
                            color: '#888',
                            textAlign: 'center'
                        }
                    },
                    '请选择或新增一个快捷商店'
                );
            }
            return createElement(QuickShopEditor, {
                quickShop: activeQuick,
                shops: state.shops,
                catalog: props.catalog,
                onChange: next =>
                    props.onUpdateQuick(state.selectedQuickIndex, next),
                onJumpToShop: jumpToShopById,
                onOpenEvent: props.onOpenEvent
            });
        }

        if (state.tab === 'levelChoose') {
            if (activeLevelChoose === undefined) {
                return createElement(
                    'div',
                    {
                        style: {
                            padding: 32,
                            color: '#888',
                            textAlign: 'center'
                        }
                    },
                    '暂无难度配置，点击上方「+ 新增难度」创建'
                );
            }
            return createElement(LevelChooseEditor, {
                entry: activeLevelChoose,
                allEntries: state.levelChoose,
                selectedIndex: state.selectedLevelChooseIndex,
                catalog: props.catalog,
                onChange: next =>
                    props.onUpdateLevelChoose(
                        state.selectedLevelChooseIndex,
                        next
                    ),
                onSelectIndex: props.onSelectIndex,
                onOpenEvent: props.onOpenEvent
            });
        }

        if (activeLevelUp === undefined) {
            return createElement(
                'div',
                { style: { padding: 32, color: '#888', textAlign: 'center' } },
                '暂未配置经验升级阶梯，点击上方「+ 新增等级」添加'
            );
        }
        return createElement(LevelUpEditor, {
            entry: activeLevelUp,
            index: state.selectedLevelUpIndex,
            catalog: props.catalog,
            onChange: next =>
                props.onUpdateLevelUp(state.selectedLevelUpIndex, next),
            onOpenEvent: props.onOpenEvent
        });
    };

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                background: '#f5f5f5',
                overflow: 'hidden'
            }
        },
        // 顶部工具栏
        createElement(
            'div',
            {
                style: {
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '8px 12px',
                    background: '#fff',
                    borderBottom: '1px solid #e8e8e8',
                    flexShrink: 0
                }
            },
            createElement(Segmented, {
                size: 'small',
                value: state.tab,
                options: [
                    {
                        label: `道具商店 (${state.shops.length})`,
                        value: 'shop'
                    },
                    {
                        label: `快捷商店 (${state.quickShops.length})`,
                        value: 'quickShop'
                    },
                    {
                        label: `难度选择 (${state.levelChoose.length})`,
                        value: 'levelChoose'
                    },
                    {
                        label: `经验升级 (${state.levelUp.length})`,
                        value: 'levelUp'
                    }
                ],
                onChange: val => {
                    if (
                        val === 'shop' ||
                        val === 'quickShop' ||
                        val === 'levelChoose' ||
                        val === 'levelUp'
                    ) {
                        props.onSwitchTab(val);
                    }
                }
            }),
            createElement(
                Button,
                {
                    size: 'small',
                    type: 'primary',
                    ghost: true,
                    onClick: props.onAdd
                },
                addButtonLabel
            ),
            state.tab === 'levelUp'
                ? createElement(
                      Button,
                      {
                          size: 'small',
                          disabled: !hasCurrentSelection,
                          onClick: props.onDuplicateCurrent
                      },
                      '复制并递增'
                  )
                : null,
            state.tab === 'levelUp' && state.levelUp.length > 1
                ? createElement(
                      Button,
                      { size: 'small', onClick: props.onSortLevelUpByNeed },
                      '按经验排序'
                  )
                : null,
            createElement(
                Button,
                {
                    size: 'small',
                    danger: true,
                    disabled: !hasCurrentSelection,
                    onClick: props.onDeleteCurrent
                },
                '删除当前'
            ),
            createElement('div', { style: { flex: 1 } }),
            state.unsaved
                ? createElement(
                      Tag,
                      { color: 'orange', style: { margin: 0 } },
                      '未保存'
                  )
                : createElement(
                      Tag,
                      { color: 'green', style: { margin: 0 } },
                      '已保存'
                  ),
            createElement(
                Button,
                {
                    size: 'small',
                    type: 'primary',
                    loading: state.saving,
                    disabled: !state.unsaved,
                    onClick: props.onSave
                },
                '保存'
            )
        ),
        // 主体区
        state.loading
            ? createElement(
                  'div',
                  {
                      style: {
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                      }
                  },
                  createElement(Spin, { tip: '加载玩法配置中...' })
              )
            : state.error !== undefined
              ? createElement(
                    'div',
                    {
                        style: {
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#cf1322'
                        }
                    },
                    state.error
                )
              : createElement(
                    'div',
                    {
                        style: {
                            flex: 1,
                            minHeight: 0,
                            display: 'flex',
                            overflow: 'hidden'
                        }
                    },
                    createElement(
                        'div',
                        {
                            style: {
                                width: 268,
                                flexShrink: 0,
                                display: 'flex',
                                flexDirection: 'column',
                                borderRight: '1px solid #e8e8e8',
                                background: '#fff',
                                overflow: 'hidden'
                            }
                        },
                        createElement(
                            'div',
                            {
                                style: {
                                    padding: 8,
                                    borderBottom: '1px solid #f0f0f0'
                                }
                            },
                            createElement(Input, {
                                size: 'small',
                                allowClear: true,
                                placeholder: '搜索名称、标识或数值...',
                                value: state.search,
                                onChange: e => props.onSearch(e.target.value)
                            })
                        ),
                        createElement(
                            'div',
                            {
                                style: {
                                    flex: 1,
                                    minHeight: 0,
                                    overflow: 'auto',
                                    padding: 6,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 4
                                }
                            },
                            ...renderSidebarItems()
                        )
                    ),
                    createElement(
                        'div',
                        { style: { flex: 1, minWidth: 0, overflow: 'auto' } },
                        renderDetailPane()
                    )
                )
    );
}

//#endregion

//#region 面板类与注册入口

const TAB_TITLES: Readonly<Record<GameConfigTab, string>> = {
    shop: '玩法配置 - 道具商店',
    quickShop: '玩法配置 - 快捷商店',
    levelChoose: '玩法配置 - 难度选择',
    levelUp: '玩法配置 - 经验升级'
};

function parseGameConfigTab(raw: unknown): GameConfigTab | undefined {
    if (
        raw === 'shop' ||
        raw === 'quickShop' ||
        raw === 'levelChoose' ||
        raw === 'levelUp'
    ) {
        return raw;
    }
    return undefined;
}

class GameConfigPanel implements IEditorPanel {
    readonly id: string;
    private readonly context: IEditorPanelContext;
    private readonly options: IGameConfigPanelOptions;
    private readonly catalog: IEditorResourceCatalog;
    private readonly store: SimpleStore<IGameConfigViewState>;
    private readonly component: FC;
    private corePrefix: string = DEFAULT_CORE_PREFIX;
    private coreRoot: Record<string, unknown> = {};
    private objectUrls: string[] = [];

    constructor(
        param: IEditorPanelFactoryParam,
        options: IGameConfigPanelOptions,
        initialTab: GameConfigTab
    ) {
        this.id = param.instanceId;
        this.context = param.context;
        this.options = options;
        this.catalog = createEditorResourceCatalog(
            options.fs,
            options.getTileGroups
        );
        this.store = new SimpleStore<IGameConfigViewState>({
            tab: initialTab,
            loading: true,
            shops: [],
            quickShops: [],
            levelChoose: [],
            levelUp: [],
            selectedShopIndex: 0,
            selectedQuickIndex: 0,
            selectedLevelChooseIndex: 0,
            selectedLevelUpIndex: 0,
            search: '',
            unsaved: false,
            saving: false,
            items: [],
            tileUrls: {},
            tilePreviews: new Map()
        });

        this.component = () =>
            createElement(GameConfigPanelView, {
                store: this.store,
                catalog: this.catalog,
                onSwitchTab: tab => {
                    this.store.setState(prev => ({ ...prev, tab, search: '' }));
                },
                onSearch: search => {
                    this.store.setState(prev => ({ ...prev, search }));
                },
                onSelectIndex: index => this.selectIndex(index),
                onUpdateShop: (index, next) => {
                    this.store.setState(prev => ({
                        ...prev,
                        shops: prev.shops.map((s, i) =>
                            i === index ? next : s
                        ),
                        unsaved: true
                    }));
                },
                onUpdateQuick: (index, next) => {
                    this.store.setState(prev => ({
                        ...prev,
                        quickShops: prev.quickShops.map((q, i) =>
                            i === index ? next : q
                        ),
                        unsaved: true
                    }));
                },
                onUpdateLevelChoose: (index, next) => {
                    this.store.setState(prev => ({
                        ...prev,
                        levelChoose: prev.levelChoose.map((c, i) =>
                            i === index ? next : c
                        ),
                        unsaved: true
                    }));
                },
                onUpdateLevelUp: (index, next) => {
                    this.store.setState(prev => ({
                        ...prev,
                        levelUp: prev.levelUp.map((u, i) =>
                            i === index ? next : u
                        ),
                        unsaved: true
                    }));
                },
                onAdd: () => this.addEntry(),
                onDuplicateCurrent: () => this.duplicateCurrentLevelUp(),
                onSortLevelUpByNeed: () => this.sortLevelUpByNeed(),
                onDeleteCurrent: () => this.deleteCurrentEntry(),
                onMoveEntry: (from, to) => this.moveEntry(from, to),
                onSave: () => {
                    void this.save();
                },
                onOpenEvent: eventId => this.options.onOpenEvent(eventId)
            });
    }

    async initialize(): Promise<void> {
        await Promise.all([
            this.loadCoreConfig(),
            this.loadItems(),
            this.loadTilePreviews()
        ]);
    }

    async dispose(): Promise<void> {
        for (const url of this.objectUrls) {
            URL.revokeObjectURL(url);
        }
        this.objectUrls = [];
    }

    render(): FC {
        return this.component;
    }

    getTitle(): string {
        return TAB_TITLES[this.store.state.tab];
    }

    async onFocus(): Promise<void> {}

    async onBlur(): Promise<void> {}

    async onSwitchIn(param?: Record<string, unknown>): Promise<void> {
        const nextTab = parseGameConfigTab(param?.tab);
        if (nextTab !== undefined && nextTab !== this.store.state.tab) {
            this.store.setState(prev => ({
                ...prev,
                tab: nextTab,
                search: ''
            }));
        }
        if (!this.store.state.unsaved) {
            await this.loadCoreConfig();
        }
    }

    async onSwitchOut(): Promise<void> {
        if (this.store.state.unsaved) {
            await this.save();
        }
    }

    async onUpdateResource(): Promise<void> {}

    async onResourceChange(
        id: IResourceIdentifier,
        kind: EditorFileChangeKind
    ): Promise<void> {
        if (kind !== EditorFileChangeKind.Change) return;
        if (id === CORE_CONFIG_PATH && !this.store.state.unsaved) {
            await this.loadCoreConfig();
            return;
        }
        if (id === ITEM_CONFIG_PATH || id === TEMPLATE_TILE_TABLE_PATH) {
            await this.loadItems();
        }
    }

    async undo(): Promise<void> {}

    async redo(): Promise<void> {}

    private selectIndex(index: number): void {
        const tab = this.store.state.tab;
        if (tab === 'shop') {
            this.store.setState(prev => ({
                ...prev,
                selectedShopIndex: index
            }));
            return;
        }
        if (tab === 'quickShop') {
            this.store.setState(prev => ({
                ...prev,
                selectedQuickIndex: index
            }));
            return;
        }
        if (tab === 'levelChoose') {
            this.store.setState(prev => ({
                ...prev,
                selectedLevelChooseIndex: index
            }));
            return;
        }
        this.store.setState(prev => ({ ...prev, selectedLevelUpIndex: index }));
    }

    private async loadCoreConfig(): Promise<void> {
        this.context.reportResourcePaths([CORE_CONFIG_PATH]);
        try {
            const text = await this.options.fs.readFile(CORE_CONFIG_PATH);
            const parsed = parseTableText(text);
            this.corePrefix =
                parsed.prefix.length > 0 ? parsed.prefix : DEFAULT_CORE_PREFIX;
            const root = isPlainRecord(parsed.value) ? parsed.value : {};
            this.coreRoot = root;
            const init = isPlainRecord(root.init) ? root.init : {};
            const shops = parseShopsFromRaw(init.shop);
            const quickShops = parseQuickShopsFromRaw(init.quickShops);
            const levelChoose = parseLevelChooseFromRaw(root.levelChoose);
            const levelUp = parseLevelUpFromRaw(root.levelUp);
            this.store.setState(prev => ({
                ...prev,
                loading: false,
                error: undefined,
                shops,
                quickShops,
                levelChoose,
                levelUp,
                selectedShopIndex: Math.min(
                    prev.selectedShopIndex,
                    Math.max(0, shops.length - 1)
                ),
                selectedQuickIndex: Math.min(
                    prev.selectedQuickIndex,
                    Math.max(0, quickShops.length - 1)
                ),
                selectedLevelChooseIndex: Math.min(
                    prev.selectedLevelChooseIndex,
                    Math.max(0, levelChoose.length - 1)
                ),
                selectedLevelUpIndex: Math.min(
                    prev.selectedLevelUpIndex,
                    Math.max(0, levelUp.length - 1)
                ),
                unsaved: false
            }));
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            this.store.setState(prev => ({
                ...prev,
                loading: false,
                error: `读取 core.jsonc 失败: ${msg}`
            }));
        }
    }

    private async loadItems(): Promise<void> {
        try {
            const [itemText, tileText] = await Promise.all([
                this.options.fs.readFile(ITEM_CONFIG_PATH).catch(() => null),
                this.options.fs
                    .readFile(TEMPLATE_TILE_TABLE_PATH)
                    .catch(() => null)
            ]);
            const tileIdByNum = new Map<number, string>();
            if (tileText !== null) {
                const parsedTiles = parseTableText(tileText).value;
                if (Array.isArray(parsedTiles)) {
                    for (const row of parsedTiles) {
                        if (!isPlainRecord(row)) continue;
                        if (
                            typeof row.num === 'number' &&
                            typeof row.id === 'string'
                        ) {
                            tileIdByNum.set(row.num, row.id);
                        }
                    }
                }
            }
            const items: IItemOption[] = [];
            if (itemText !== null) {
                const parsedItems = parseTableText(itemText).value;
                if (Array.isArray(parsedItems)) {
                    for (const row of parsedItems) {
                        if (!isPlainRecord(row)) continue;
                        if (typeof row.num !== 'number') continue;
                        const num = Math.trunc(row.num);
                        const id = tileIdByNum.get(num) ?? '';
                        const name =
                            typeof row.name === 'string' && row.name.length > 0
                                ? row.name
                                : id.length > 0
                                  ? id
                                  : `#${num}`;
                        items.push({ num, id, name });
                    }
                }
            }
            items.sort((a, b) => a.num - b.num);
            this.store.setState(prev => ({ ...prev, items }));
        } catch {
            // 忽略辅助索引加载失败
        }
    }

    private async loadTilePreviews(): Promise<void> {
        try {
            const groups = await this.options.getTileGroups();
            const previews = new Map<number, ITileThumbInfo>();
            const imagePaths = new Set<string>();
            for (const group of groups) {
                imagePaths.add(group.imagePath);
                for (const tile of group.tiles) {
                    previews.set(tile.number, {
                        imagePath: group.imagePath,
                        x: tile.column * group.cellWidth,
                        y: tile.row * group.cellHeight,
                        cellWidth: group.cellWidth,
                        cellHeight: group.cellHeight
                    });
                }
            }
            const tileUrls: Record<string, string> = {};
            const createdUrls: string[] = [];
            await Promise.all(
                Array.from(imagePaths).map(async imagePath => {
                    const bytes = await this.options.fs
                        .readBinary(imagePath)
                        .catch(() => null);
                    if (bytes === null) return;
                    const copy = new Uint8Array(bytes.byteLength);
                    copy.set(bytes);
                    const url = URL.createObjectURL(new Blob([copy]));
                    createdUrls.push(url);
                    tileUrls[imagePath] = url;
                })
            );
            for (const oldUrl of this.objectUrls) {
                URL.revokeObjectURL(oldUrl);
            }
            this.objectUrls = createdUrls;
            this.store.setState(prev => ({
                ...prev,
                tilePreviews: previews,
                tileUrls
            }));
        } catch {
            // 忽略缩略图加载失败
        }
    }

    private addEntry(): void {
        const state = this.store.state;
        if (state.tab === 'shop') {
            const nextId = generateUniqueId(
                'shop',
                state.shops.map(s => s.id)
            );
            const nextList: IShopDraft[] = [
                ...state.shops,
                {
                    id: nextId,
                    name: `新商店 (${nextId})`,
                    enabled: true,
                    currency: 'money',
                    goods: []
                }
            ];
            this.store.setState(prev => ({
                ...prev,
                shops: nextList,
                selectedShopIndex: nextList.length - 1,
                unsaved: true
            }));
            return;
        }

        if (state.tab === 'quickShop') {
            const nextId = generateUniqueId(
                'quickShop',
                state.quickShops.map(q => q.id)
            );
            const nextList: IQuickShopDraft[] = [
                ...state.quickShops,
                {
                    id: nextId,
                    title: '新快捷商店',
                    type: 0,
                    target: state.shops[0]?.id ?? '',
                    enabled: true
                }
            ];
            this.store.setState(prev => ({
                ...prev,
                quickShops: nextList,
                selectedQuickIndex: nextList.length - 1,
                unsaved: true
            }));
            return;
        }

        if (state.tab === 'levelChoose') {
            const nextName = generateUniqueId(
                'mode',
                state.levelChoose.map(c => c.name)
            );
            const maxHard = state.levelChoose.reduce(
                (max, item) => Math.max(max, item.hard),
                0
            );
            const presetColor =
                LEVEL_COLOR_PRESETS[
                    state.levelChoose.length % LEVEL_COLOR_PRESETS.length
                ].color;
            const nextList: ILevelChooseDraft[] = [
                ...state.levelChoose,
                {
                    title: `新难度 ${state.levelChoose.length + 1}`,
                    name: nextName,
                    hard: maxHard + 1,
                    color: presetColor,
                    event: ''
                }
            ];
            this.store.setState(prev => ({
                ...prev,
                levelChoose: nextList,
                selectedLevelChooseIndex: nextList.length - 1,
                unsaved: true
            }));
            return;
        }

        const lastNeed =
            state.levelUp.length > 0
                ? state.levelUp[state.levelUp.length - 1].need
                : 0;
        const nextList: ILevelUpDraft[] = [
            ...state.levelUp,
            {
                need: lastNeed + 100,
                title: '',
                add: { hp: 100, atk: 5, def: 5 },
                event: '',
                clear: false
            }
        ];
        this.store.setState(prev => ({
            ...prev,
            levelUp: nextList,
            selectedLevelUpIndex: nextList.length - 1,
            unsaved: true
        }));
    }

    private duplicateCurrentLevelUp(): void {
        const state = this.store.state;
        const current = state.levelUp[state.selectedLevelUpIndex];
        if (current === undefined) return;
        const prevEntry = state.levelUp[state.selectedLevelUpIndex - 1];
        const step =
            prevEntry !== undefined && current.need > prevEntry.need
                ? current.need - prevEntry.need
                : Math.max(50, current.need);
        const cloned: ILevelUpDraft = {
            need: current.need + step,
            title: '',
            add: { ...current.add },
            event: current.event,
            clear: current.clear
        };
        const nextList = [...state.levelUp];
        nextList.splice(state.selectedLevelUpIndex + 1, 0, cloned);
        this.store.setState(prev => ({
            ...prev,
            levelUp: nextList,
            selectedLevelUpIndex: state.selectedLevelUpIndex + 1,
            unsaved: true
        }));
    }

    private sortLevelUpByNeed(): void {
        const state = this.store.state;
        const current = state.levelUp[state.selectedLevelUpIndex];
        const sorted = [...state.levelUp].sort((a, b) => a.need - b.need);
        const nextIndex = current !== undefined ? sorted.indexOf(current) : 0;
        this.store.setState(prev => ({
            ...prev,
            levelUp: sorted,
            selectedLevelUpIndex: Math.max(0, nextIndex),
            unsaved: true
        }));
    }

    private deleteCurrentEntry(): void {
        const state = this.store.state;
        if (state.tab === 'shop') {
            if (state.selectedShopIndex >= state.shops.length) return;
            const nextList = state.shops.filter(
                (_, idx) => idx !== state.selectedShopIndex
            );
            this.store.setState(prev => ({
                ...prev,
                shops: nextList,
                selectedShopIndex: Math.min(
                    prev.selectedShopIndex,
                    Math.max(0, nextList.length - 1)
                ),
                unsaved: true
            }));
            return;
        }

        if (state.tab === 'quickShop') {
            if (state.selectedQuickIndex >= state.quickShops.length) return;
            const nextList = state.quickShops.filter(
                (_, idx) => idx !== state.selectedQuickIndex
            );
            this.store.setState(prev => ({
                ...prev,
                quickShops: nextList,
                selectedQuickIndex: Math.min(
                    prev.selectedQuickIndex,
                    Math.max(0, nextList.length - 1)
                ),
                unsaved: true
            }));
            return;
        }

        if (state.tab === 'levelChoose') {
            if (state.selectedLevelChooseIndex >= state.levelChoose.length) {
                return;
            }
            const nextList = state.levelChoose.filter(
                (_, idx) => idx !== state.selectedLevelChooseIndex
            );
            this.store.setState(prev => ({
                ...prev,
                levelChoose: nextList,
                selectedLevelChooseIndex: Math.min(
                    prev.selectedLevelChooseIndex,
                    Math.max(0, nextList.length - 1)
                ),
                unsaved: true
            }));
            return;
        }

        if (state.selectedLevelUpIndex >= state.levelUp.length) return;
        const nextList = state.levelUp.filter(
            (_, idx) => idx !== state.selectedLevelUpIndex
        );
        this.store.setState(prev => ({
            ...prev,
            levelUp: nextList,
            selectedLevelUpIndex: Math.min(
                prev.selectedLevelUpIndex,
                Math.max(0, nextList.length - 1)
            ),
            unsaved: true
        }));
    }

    private moveEntry(from: number, to: number): void {
        const state = this.store.state;
        if (state.tab === 'shop') {
            const nextList = moveArrayItem(state.shops, from, to);
            this.store.setState(prev => ({
                ...prev,
                shops: nextList,
                selectedShopIndex:
                    prev.selectedShopIndex === from
                        ? to
                        : prev.selectedShopIndex,
                unsaved: true
            }));
            return;
        }
        if (state.tab === 'quickShop') {
            const nextList = moveArrayItem(state.quickShops, from, to);
            this.store.setState(prev => ({
                ...prev,
                quickShops: nextList,
                selectedQuickIndex:
                    prev.selectedQuickIndex === from
                        ? to
                        : prev.selectedQuickIndex,
                unsaved: true
            }));
            return;
        }
        if (state.tab === 'levelChoose') {
            const nextList = moveArrayItem(state.levelChoose, from, to);
            this.store.setState(prev => ({
                ...prev,
                levelChoose: nextList,
                selectedLevelChooseIndex:
                    prev.selectedLevelChooseIndex === from
                        ? to
                        : prev.selectedLevelChooseIndex,
                unsaved: true
            }));
            return;
        }
        const nextList = moveArrayItem(state.levelUp, from, to);
        this.store.setState(prev => ({
            ...prev,
            levelUp: nextList,
            selectedLevelUpIndex:
                prev.selectedLevelUpIndex === from
                    ? to
                    : prev.selectedLevelUpIndex,
            unsaved: true
        }));
    }

    private async save(): Promise<void> {
        const state = this.store.state;
        if (state.saving || !state.unsaved) return;
        this.store.setState(prev => ({ ...prev, saving: true }));

        try {
            // 落盘前重读一次 core.jsonc，保留用户在核心配置表或分区模式中修改的其他字段
            const latestText = await this.options.fs
                .readFile(CORE_CONFIG_PATH)
                .catch(() => null);
            let baseRoot = this.coreRoot;
            let prefix = this.corePrefix;
            if (latestText !== null) {
                const parsed = parseTableText(latestText);
                if (parsed.prefix.length > 0) prefix = parsed.prefix;
                if (isPlainRecord(parsed.value)) baseRoot = parsed.value;
            }
            const prevInit = isPlainRecord(baseRoot.init) ? baseRoot.init : {};
            const nextInit: Record<string, unknown> = {
                ...prevInit,
                shop: serializeShopsToRaw(state.shops),
                quickShops: serializeQuickShopsToRaw(state.quickShops)
            };
            const nextRoot: Record<string, unknown> = {
                ...baseRoot,
                levelChoose: serializeLevelChooseToRaw(state.levelChoose),
                init: nextInit
            };
            const serializedLevelUp = serializeLevelUpToRaw(state.levelUp);
            if (serializedLevelUp.length > 0) {
                nextRoot.levelUp = serializedLevelUp;
            } else {
                delete nextRoot.levelUp;
            }
            const serialized = serializeTableText(nextRoot, prefix);
            await this.options.fs.writeFile(CORE_CONFIG_PATH, serialized);
            this.coreRoot = nextRoot;
            this.corePrefix = prefix;
            this.store.setState(prev => ({
                ...prev,
                saving: false,
                unsaved: false
            }));
            message.success('已保存玩法配置');
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            this.store.setState(prev => ({ ...prev, saving: false }));
            message.error(`保存玩法配置失败: ${msg}`);
        }
    }
}

/** 创建统一的玩法配置面板类型（四合一编辑 core.jsonc 的道具商店、快捷商店、难度选择、经验升级） */
export function createGameConfigPanelType(
    options: IGameConfigPanelOptions
): IEditorPanelType {
    return Object.freeze({
        id: GAME_CONFIG_PANEL_TYPE_ID,
        name: '玩法配置',
        icon: createConfigIcon(),
        reuseTab: true,
        create: (param: IEditorPanelFactoryParam): IEditorPanel => {
            const initialTab =
                parseGameConfigTab(param.openParam?.tab) ?? 'shop';
            return new GameConfigPanel(param, options, initialTab);
        }
    });
}

//#endregion
