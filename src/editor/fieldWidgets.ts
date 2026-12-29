import { IEditorFileChange, IEditorFileSystem } from '@motajs/editor-core';
import {
    formatFloorAreaIntervals,
    IMapTileGroup,
    normalizeFloorAreas
} from '@motajs/editor-impl/map';
import {
    buildTableTree,
    ITableFieldValueRenderContext,
    ITableSchemaNode,
    parseTableText,
    serializeTableText,
    setByFieldPath,
    SYSTEM_PREFIX_END_MARKER,
    TableFieldValueRenderer,
    TableGrid,
    TablePanelStatus
} from '@motajs/editor-impl/shared';
import {
    Button,
    Checkbox,
    Input,
    InputNumber,
    message,
    Modal,
    Select,
    Tag
} from 'antd';
import {
    createElement,
    CSSProperties,
    ReactElement,
    ReactNode,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import { TEMPLATE_EVENTS_DIR, TEMPLATE_EVENTS_LIST_PATH } from './eventAdapter';
import { TEMPLATE_MAP_LIST_PATH } from './mapAdapter';
import {
    TEMPLATE_TEXTURE_LIST_PATH,
    TEMPLATE_TILE_TABLE_PATH
} from './tileCatalog';

//#region 常量与类型

const SPECIAL_SCHEMA_PATH = 'public/content/special.schema.jsonc';
const AUDIO_LIST_PATH = 'public/content/audio/.list.jsonc';
const ANIMATION_LIST_PATH = 'public/content/animation/.list.jsonc';
const CORE_CONFIG_PATH = 'public/content/core.jsonc';
const ITEM_CONFIG_PATH = 'public/content/item.jsonc';
const DEFAULT_EVENT_GROUP_PREFIX = `// Type: packages-user/data-common/src/event/types.ts GameEventGroupRaw\n${SYSTEM_PREFIX_END_MARKER}\n`;

const HERO_ATTR_LABELS: Readonly<Record<string, string>> = {
    level: '等级',
    hp: '生命',
    hpmax: '生命上限',
    atk: '攻击',
    def: '防御',
    mdef: '护盾',
    mana: '魔力',
    manamax: '魔力上限',
    money: '金币',
    exp: '经验',
    point: '加点'
};

const WEATHER_OPTIONS: readonly {
    readonly value: string;
    readonly label: string;
}[] = [
    { value: '', label: '无天气' },
    { value: 'rain', label: '雨 (rain)' },
    { value: 'snow', label: '雪 (snow)' },
    { value: 'fog', label: '雾 (fog)' },
    { value: 'cloud', label: '云 (cloud)' },
    { value: 'sun', label: '晴 (sun)' }
];

const FACE_DIR_OPTIONS: readonly {
    readonly value: number;
    readonly label: string;
}[] = [
    { value: 1, label: '左 (1)' },
    { value: 2, label: '上 (2)' },
    { value: 3, label: '右 (3)' },
    { value: 4, label: '下 (4)' },
    { value: 5, label: '左上 (5)' },
    { value: 6, label: '右上 (6)' },
    { value: 7, label: '左下 (7)' },
    { value: 8, label: '右下 (8)' }
];

export interface ISpecialSchemaEntry {
    readonly code: number;
    readonly name: string;
    readonly color: string;
    readonly desc: string;
    readonly paramKind: 'none' | 'number' | 'object';
    readonly defaultValue: unknown;
    readonly paramLabel?: string;
    readonly paramDesc?: string;
    readonly paramSchema?: ITableSchemaNode;
}

interface IEventCatalog {
    readonly commonIds: readonly string[];
    readonly mapGroups: readonly {
        readonly groupName: string;
        readonly ids: readonly string[];
    }[];
}

interface ITileChoice {
    readonly num: number;
    readonly id: string;
}

interface IAudioChoice {
    readonly source: string;
    readonly type: number;
}

interface IHeroAttrChoice {
    readonly key: string;
    readonly label: string;
}

interface IItemChoice {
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

interface ITileVisualCatalog {
    readonly previews: ReadonlyMap<number, ITileThumbInfo>;
    readonly urls: Readonly<Record<string, string>>;
}

const EMPTY_TILE_VISUALS: ITileVisualCatalog = {
    previews: new Map(),
    urls: {}
};

export interface IEditorResourceCatalog {
    getSpecials(): Promise<readonly ISpecialSchemaEntry[]>;
    getEvents(): Promise<IEventCatalog>;
    getAudios(): Promise<readonly IAudioChoice[]>;
    getTextures(): Promise<readonly string[]>;
    getAnimations(): Promise<readonly string[]>;
    getFloors(): Promise<readonly string[]>;
    getTiles(): Promise<readonly ITileChoice[]>;
    getEquipSlots(): Promise<readonly string[]>;
    getHeroAttributes(): Promise<readonly IHeroAttrChoice[]>;
    getItems(): Promise<readonly IItemChoice[]>;
    getTileVisuals(): Promise<ITileVisualCatalog>;
    createCommonEvent(eventId: string): Promise<void>;
}

export type GameConfigJumpTab =
    | 'shop'
    | 'quickShop'
    | 'levelChoose'
    | 'levelUp';

export interface ITemplateFieldWidgetOptions {
    readonly fs: IEditorFileSystem;
    readonly getTileGroups?: () => Promise<readonly IMapTileGroup[]>;
    readonly onOpenEvent: (eventId: string) => void;
    readonly onOpenGameConfig?: (tab: GameConfigJumpTab) => void;
    readonly onOpenFloorAreas?: () => void;
}

//#endregion

//#region 工具函数

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumberValue(val: string | number | null, fallback: number): number {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim().length > 0) {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
}

function toOptionalNumber(val: string | number | null): number | null {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim().length > 0) {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return parsed;
    }
    return null;
}

function cloneJson<T>(value: T): T {
    if (value === undefined || value === null) return value;
    return JSON.parse(JSON.stringify(value)) as T;
}

export function formatSpecialTagText(
    entry: ISpecialSchemaEntry | undefined,
    code: number,
    value: unknown
): string {
    const baseName = entry?.name ?? `属性#${code}`;
    if (entry?.paramKind === 'none' || value === null || value === undefined) {
        return baseName;
    }
    if (typeof value === 'number') {
        if (code === 4) return `${value}连击`;
        return `${baseName}(${value})`;
    }
    if (isPlainRecord(value)) {
        if (code === 9 && typeof value.vampire === 'number') {
            return `${baseName}(${value.vampire}%)`;
        }
        if (code === 13 && typeof value.zone === 'number') {
            return `${baseName}(${value.zone})`;
        }
        if (code === 23) {
            return `${baseName}(r=${String(value.range ?? 0)})`;
        }
        if (code === 26 && Array.isArray(value.specials)) {
            return `${baseName}(${value.specials.length}项)`;
        }
    }
    return baseName;
}

function normalizeSpecialRecord(value: unknown): Record<string, unknown> {
    if (!isPlainRecord(value)) return {};
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
        const num = Number(key);
        if (!Number.isInteger(num) || num <= 0) continue;
        result[String(num)] = cloneJson(value[key]);
    }
    return result;
}

export function tuplesToSpecialRecord(value: unknown): Record<string, unknown> {
    if (!Array.isArray(value)) return {};
    const result: Record<string, unknown> = {};
    for (const item of value) {
        if (!Array.isArray(item) || item.length < 1) continue;
        const code = Number(item[0]);
        if (!Number.isInteger(code) || code <= 0) continue;
        result[String(code)] = item.length >= 2 ? cloneJson(item[1]) : null;
    }
    return result;
}

export function specialRecordToTuples(
    record: Record<string, unknown>
): [number, unknown][] {
    const codes = Object.keys(record)
        .map(k => Number(k))
        .filter(n => Number.isInteger(n) && n > 0)
        .sort((a, b) => a - b);
    return codes.map(code => [code, cloneJson(record[String(code)])]);
}

function normalizePriorityEvents(value: unknown): Record<string, string> {
    if (!isPlainRecord(value)) return {};
    const result: Record<string, string> = {};
    for (const key of Object.keys(value)) {
        const id = value[key];
        if (typeof id === 'string' && id.length > 0) {
            result[key] = id;
        }
    }
    return result;
}

export function priorityEntriesToRecord(
    entries: readonly { readonly priority: number; readonly eventId: string }[]
): Record<string, string> {
    const result: Record<string, string> = {};
    for (const item of entries) {
        result[String(item.priority)] = item.eventId;
    }
    return result;
}

export function hasDuplicateFaceDirection(
    list: readonly (readonly [number, number])[]
): boolean {
    const seen = new Set<number>();
    for (const [dir] of list) {
        if (seen.has(dir)) return true;
        seen.add(dir);
    }
    return false;
}

export function findNextUnusedFaceDirection(
    usedDirs: ReadonlySet<number>
): number | null {
    for (const opt of FACE_DIR_OPTIONS) {
        if (!usedDirs.has(opt.value)) return opt.value;
    }
    return null;
}

function renderMiniTileThumb(
    tileNum: number | undefined,
    visuals: ITileVisualCatalog,
    size = 18
): ReactElement | null {
    if (tileNum === undefined || tileNum <= 0) return null;
    const info = visuals.previews.get(tileNum);
    const url = info === undefined ? undefined : visuals.urls[info.imagePath];
    if (info === undefined || url === undefined) return null;

    const scale = Math.min(size / info.cellWidth, size / info.cellHeight);
    const boxStyle: CSSProperties = {
        width: size,
        height: size,
        boxSizing: 'content-box',
        flexShrink: 0,
        borderRadius: 2,
        border: '1px solid #d0d7de',
        backgroundColor: '#f5f6f8',
        overflow: 'hidden',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center'
    };
    const innerStyle: CSSProperties = {
        width: info.cellWidth,
        height: info.cellHeight,
        flexShrink: 0,
        backgroundImage: `url(${url})`,
        backgroundPosition: `-${info.x}px -${info.y}px`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        transform: `scale(${scale})`,
        transformOrigin: 'center'
    };
    return createElement(
        'span',
        { style: boxStyle },
        createElement('span', { style: innerStyle })
    );
}

function renderLabeledThumbOption(
    tileNum: number | undefined,
    label: ReactNode,
    visuals: ITileVisualCatalog
): ReactElement {
    const thumb = renderMiniTileThumb(tileNum, visuals, 18);
    return createElement(
        'span',
        {
            style: {
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                minWidth: 0,
                maxWidth: '100%'
            }
        },
        thumb,
        createElement(
            'span',
            {
                style: {
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                }
            },
            label
        )
    );
}

function renderSelectOptionWithThumb(
    oriOption: {
        readonly data: Record<string, unknown>;
        readonly label?: ReactNode;
    },
    visuals: ITileVisualCatalog
): ReactElement {
    const rawNum = oriOption.data.tileNum;
    const tileNum = typeof rawNum === 'number' ? rawNum : undefined;
    const label =
        oriOption.label ??
        (typeof oriOption.data.label === 'string' ? oriOption.data.label : '');
    return renderLabeledThumbOption(tileNum, label, visuals);
}

//#endregion

//#region 资源目录缓存

export function createEditorResourceCatalog(
    fs: IEditorFileSystem,
    getTileGroups?: () => Promise<readonly IMapTileGroup[]>
): IEditorResourceCatalog {
    let specialsCache: readonly ISpecialSchemaEntry[] | null = null;
    let eventsCache: IEventCatalog | null = null;
    let audiosCache: readonly IAudioChoice[] | null = null;
    let texturesCache: readonly string[] | null = null;
    let animationsCache: readonly string[] | null = null;
    let floorsCache: readonly string[] | null = null;
    let tilesCache: readonly ITileChoice[] | null = null;
    let equipSlotsCache: readonly string[] | null = null;
    let heroAttrsCache: readonly IHeroAttrChoice[] | null = null;
    let itemsCache: readonly IItemChoice[] | null = null;
    let tileVisualsCache: ITileVisualCatalog | null = null;
    let tileVisualsPending: Promise<ITileVisualCatalog> | null = null;
    const blobUrlsByPath = new Map<string, string>();

    fs.watch?.((change: IEditorFileChange) => {
        const p = change.path;
        if (p === SPECIAL_SCHEMA_PATH) specialsCache = null;
        if (
            p === TEMPLATE_EVENTS_LIST_PATH ||
            p.startsWith(`${TEMPLATE_EVENTS_DIR}/`)
        ) {
            eventsCache = null;
        }
        if (p === AUDIO_LIST_PATH) audiosCache = null;
        if (p === TEMPLATE_TEXTURE_LIST_PATH) {
            texturesCache = null;
            tileVisualsCache = null;
        }
        if (p === ANIMATION_LIST_PATH) animationsCache = null;
        if (p === TEMPLATE_MAP_LIST_PATH) floorsCache = null;
        if (p === TEMPLATE_TILE_TABLE_PATH) {
            tilesCache = null;
            itemsCache = null;
            tileVisualsCache = null;
        }
        if (p === ITEM_CONFIG_PATH) itemsCache = null;
        if (p === CORE_CONFIG_PATH) {
            equipSlotsCache = null;
            heroAttrsCache = null;
        }
    });

    const getSpecials = async (): Promise<readonly ISpecialSchemaEntry[]> => {
        if (specialsCache !== null) return specialsCache;
        const text = await fs.readFile(SPECIAL_SCHEMA_PATH).catch(() => null);
        if (text === null) {
            specialsCache = [];
            return specialsCache;
        }
        const parsed = parseTableText(text).value;
        const list =
            isPlainRecord(parsed) && Array.isArray(parsed.specials)
                ? parsed.specials
                : [];
        const entries: ISpecialSchemaEntry[] = [];
        for (const item of list) {
            if (!isPlainRecord(item) || typeof item.code !== 'number') continue;
            const kind =
                item.paramKind === 'number' || item.paramKind === 'object'
                    ? item.paramKind
                    : 'none';
            entries.push({
                code: Math.trunc(item.code),
                name:
                    typeof item.name === 'string'
                        ? item.name
                        : `属性#${item.code}`,
                color: typeof item.color === 'string' ? item.color : '#8c8c8c',
                desc: typeof item.desc === 'string' ? item.desc : '',
                paramKind: kind,
                defaultValue: item.defaultValue ?? null,
                paramLabel:
                    typeof item.paramLabel === 'string'
                        ? item.paramLabel
                        : undefined,
                paramDesc:
                    typeof item.paramDesc === 'string'
                        ? item.paramDesc
                        : undefined,
                paramSchema: isPlainRecord(item.paramSchema)
                    ? (item.paramSchema as ITableSchemaNode)
                    : undefined
            });
        }
        entries.sort((a, b) => a.code - b.code);
        specialsCache = entries;
        return entries;
    };

    const getEvents = async (): Promise<IEventCatalog> => {
        if (eventsCache !== null) return eventsCache;
        const listText = await fs
            .readFile(TEMPLATE_EVENTS_LIST_PATH)
            .catch(() => null);
        const groupNames: string[] = [];
        if (listText !== null) {
            const parsed = parseTableText(listText).value;
            if (Array.isArray(parsed)) {
                for (const item of parsed) {
                    if (typeof item === 'string' && item.length > 0) {
                        groupNames.push(item);
                    }
                }
            }
        }
        if (groupNames.length === 0) groupNames.push('common');

        const commonIds: string[] = [];
        const mapGroups: {
            readonly groupName: string;
            readonly ids: string[];
        }[] = [];

        await Promise.all(
            groupNames.map(async groupName => {
                const text = await fs
                    .readFile(`${TEMPLATE_EVENTS_DIR}/${groupName}.jsonc`)
                    .catch(() => null);
                if (text === null) return;
                const parsed = parseTableText(text).value;
                if (!isPlainRecord(parsed)) return;
                const ids = Object.keys(parsed).sort();
                if (groupName === 'common') {
                    commonIds.push(...ids);
                } else if (ids.length > 0) {
                    mapGroups.push({ groupName, ids });
                }
            })
        );

        commonIds.sort();
        mapGroups.sort((a, b) => a.groupName.localeCompare(b.groupName));
        eventsCache = { commonIds, mapGroups };
        return eventsCache;
    };

    const getAudios = async (): Promise<readonly IAudioChoice[]> => {
        if (audiosCache !== null) return audiosCache;
        const text = await fs.readFile(AUDIO_LIST_PATH).catch(() => null);
        if (text === null) return [];
        const parsed = parseTableText(text).value;
        const list = Array.isArray(parsed) ? parsed : [];
        const result: IAudioChoice[] = [];
        for (const item of list) {
            if (isPlainRecord(item) && typeof item.source === 'string') {
                result.push({
                    source: item.source,
                    type: typeof item.type === 'number' ? item.type : 1
                });
            }
        }
        audiosCache = result;
        return result;
    };

    const getTextures = async (): Promise<readonly string[]> => {
        if (texturesCache !== null) return texturesCache;
        const text = await fs
            .readFile(TEMPLATE_TEXTURE_LIST_PATH)
            .catch(() => null);
        if (text === null) return [];
        const parsed = parseTableText(text).value;
        const rawList =
            isPlainRecord(parsed) && Array.isArray(parsed.textures)
                ? parsed.textures
                : Array.isArray(parsed)
                  ? parsed
                  : [];
        const set = new Set<string>();
        for (const item of rawList) {
            if (isPlainRecord(item) && typeof item.source === 'string') {
                set.add(item.source);
            }
        }
        texturesCache = Array.from(set).sort();
        return texturesCache;
    };

    const getAnimations = async (): Promise<readonly string[]> => {
        if (animationsCache !== null) return animationsCache;
        const text = await fs.readFile(ANIMATION_LIST_PATH).catch(() => null);
        if (text === null) return [];
        const parsed = parseTableText(text).value;
        const list = Array.isArray(parsed)
            ? parsed.filter((v): v is string => typeof v === 'string')
            : [];
        animationsCache = list;
        return list;
    };

    const getFloors = async (): Promise<readonly string[]> => {
        if (floorsCache !== null) return floorsCache;
        const text = await fs
            .readFile(TEMPLATE_MAP_LIST_PATH)
            .catch(() => null);
        if (text === null) return [];
        const parsed = parseTableText(text).value;
        const list = Array.isArray(parsed)
            ? parsed.filter((v): v is string => typeof v === 'string')
            : [];
        floorsCache = list;
        return list;
    };

    const getTiles = async (): Promise<readonly ITileChoice[]> => {
        if (tilesCache !== null) return tilesCache;
        const text = await fs
            .readFile(TEMPLATE_TILE_TABLE_PATH)
            .catch(() => null);
        if (text === null) return [];
        const parsed = parseTableText(text).value;
        const list = Array.isArray(parsed) ? parsed : [];
        const result: ITileChoice[] = [];
        for (const item of list) {
            if (
                isPlainRecord(item) &&
                typeof item.num === 'number' &&
                typeof item.id === 'string'
            ) {
                result.push({ num: Math.trunc(item.num), id: item.id });
            }
        }
        result.sort((a, b) => a.num - b.num);
        tilesCache = result;
        return result;
    };

    const getEquipSlots = async (): Promise<readonly string[]> => {
        if (equipSlotsCache !== null) return equipSlotsCache;
        const text = await fs.readFile(CORE_CONFIG_PATH).catch(() => null);
        if (text === null) return [];
        const parsed = parseTableText(text).value;
        const init = isPlainRecord(parsed) ? parsed.init : undefined;
        const hero = isPlainRecord(init) ? init.hero : undefined;
        const rawSlots = isPlainRecord(hero) ? hero.equipSlots : undefined;
        const list = Array.isArray(rawSlots)
            ? rawSlots.filter((v): v is string => typeof v === 'string')
            : [];
        equipSlotsCache = list;
        return list;
    };

    const getHeroAttributes = async (): Promise<readonly IHeroAttrChoice[]> => {
        if (heroAttrsCache !== null) return heroAttrsCache;
        const text = await fs.readFile(CORE_CONFIG_PATH).catch(() => null);
        const result: IHeroAttrChoice[] = [];
        if (text !== null) {
            const parsed = parseTableText(text).value;
            const init = isPlainRecord(parsed) ? parsed.init : undefined;
            const hero = isPlainRecord(init) ? init.hero : undefined;
            const attr = isPlainRecord(hero) ? hero.attribute : undefined;
            if (isPlainRecord(attr)) {
                for (const key of Object.keys(attr)) {
                    if (typeof attr[key] !== 'number') continue;
                    const cn = HERO_ATTR_LABELS[key];
                    result.push({
                        key,
                        label: cn !== undefined ? `${key} (${cn})` : key
                    });
                }
            }
        }
        if (result.length === 0) {
            for (const key of Object.keys(HERO_ATTR_LABELS)) {
                result.push({
                    key,
                    label: `${key} (${HERO_ATTR_LABELS[key]})`
                });
            }
        }
        heroAttrsCache = result;
        return result;
    };

    const getItems = async (): Promise<readonly IItemChoice[]> => {
        if (itemsCache !== null) return itemsCache;
        const [itemText, tiles] = await Promise.all([
            fs.readFile(ITEM_CONFIG_PATH).catch(() => null),
            getTiles()
        ]);
        if (itemText === null) return [];
        const tileIdByNum = new Map<number, string>();
        for (const tile of tiles) {
            tileIdByNum.set(tile.num, tile.id);
        }
        const parsed = parseTableText(itemText).value;
        const list = Array.isArray(parsed) ? parsed : [];
        const result: IItemChoice[] = [];
        for (const entry of list) {
            if (!isPlainRecord(entry) || typeof entry.num !== 'number') {
                continue;
            }
            const num = Math.trunc(entry.num);
            const id = tileIdByNum.get(num);
            if (id === undefined || id.length === 0) continue;
            const name =
                typeof entry.name === 'string' && entry.name.length > 0
                    ? entry.name
                    : id;
            result.push({ num, id, name });
        }
        result.sort((a, b) => a.num - b.num);
        itemsCache = result;
        return result;
    };

    const getTileVisuals = async (): Promise<ITileVisualCatalog> => {
        if (tileVisualsCache !== null) return tileVisualsCache;
        if (getTileGroups === undefined) return EMPTY_TILE_VISUALS;
        if (tileVisualsPending !== null) return tileVisualsPending;

        tileVisualsPending = (async () => {
            const groups = await getTileGroups().catch(() => []);
            const previews = new Map<number, ITileThumbInfo>();
            const imagePaths = new Set<string>();
            for (const group of groups) {
                if (group.imagePath.length > 0) {
                    imagePaths.add(group.imagePath);
                }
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

            await Promise.all(
                Array.from(imagePaths).map(async imagePath => {
                    if (blobUrlsByPath.has(imagePath)) return;
                    const bytes = await fs
                        .readBinary(imagePath)
                        .catch(() => null);
                    if (bytes === null) return;
                    const copy = new Uint8Array(bytes.byteLength);
                    copy.set(bytes);
                    const url = URL.createObjectURL(
                        new Blob([copy], { type: 'image/png' })
                    );
                    blobUrlsByPath.set(imagePath, url);
                })
            );

            const urls: Record<string, string> = {};
            for (const [imagePath, url] of blobUrlsByPath.entries()) {
                urls[imagePath] = url;
            }
            const built: ITileVisualCatalog = { previews, urls };
            tileVisualsCache = built;
            tileVisualsPending = null;
            return built;
        })().catch(() => {
            tileVisualsPending = null;
            return EMPTY_TILE_VISUALS;
        });

        return tileVisualsPending;
    };

    const createCommonEvent = async (eventId: string): Promise<void> => {
        const trimmed = eventId.trim();
        if (trimmed.length === 0) return;
        const filePath = `${TEMPLATE_EVENTS_DIR}/common.jsonc`;
        const text = await fs.readFile(filePath).catch(() => null);
        const parsed =
            text !== null
                ? parseTableText(text)
                : { prefix: DEFAULT_EVENT_GROUP_PREFIX, value: {} };
        const events = isPlainRecord(parsed.value) ? { ...parsed.value } : {};
        if (!Object.prototype.hasOwnProperty.call(events, trimmed)) {
            events[trimmed] = { trigger: 'None', statements: [] };
            await fs.makeDirectory(TEMPLATE_EVENTS_DIR);
            await fs.writeFile(
                filePath,
                serializeTableText(
                    events,
                    parsed.prefix.length > 0
                        ? parsed.prefix
                        : DEFAULT_EVENT_GROUP_PREFIX
                )
            );
            eventsCache = null;
        }
    };

    return {
        getSpecials,
        getEvents,
        getAudios,
        getTextures,
        getAnimations,
        getFloors,
        getTiles,
        getEquipSlots,
        getHeroAttributes,
        getItems,
        getTileVisuals,
        createCommonEvent
    };
}

//#endregion

//#region 怪物特殊属性弹窗

export interface ISpecialModalProps {
    readonly open: boolean;
    readonly title: string;
    readonly value: Record<string, unknown>;
    readonly catalog: IEditorResourceCatalog;
    readonly excludeCodes?: readonly number[];
    readonly renderFieldValue: TableFieldValueRenderer;
    readonly onCancel: () => void;
    readonly onConfirm: (next: Record<string, unknown>) => void;
}

export function EnemySpecialModal(props: ISpecialModalProps): ReactElement {
    const [defs, setDefs] = useState<readonly ISpecialSchemaEntry[]>([]);
    const [draft, setDraft] = useState<Record<string, unknown>>({});
    const [search, setSearch] = useState('');
    const [activeCode, setActiveCode] = useState<number>(1);
    const [customCodeInput, setCustomCodeInput] = useState<number | null>(null);
    const [rawJsonDraft, setRawJsonDraft] = useState('');

    useEffect(() => {
        if (!props.open) return;
        const nextDraft = normalizeSpecialRecord(props.value);
        setDraft(nextDraft);
        setSearch('');
        const firstEnabled = Object.keys(nextDraft)
            .map(Number)
            .sort((a, b) => a - b)[0];
        setActiveCode(firstEnabled ?? 1);
        void props.catalog.getSpecials().then(list => {
            const excluded = new Set(props.excludeCodes ?? []);
            const filtered = list.filter(item => !excluded.has(item.code));
            setDefs(filtered);
            if (firstEnabled === undefined && filtered.length > 0) {
                setActiveCode(filtered[0].code);
            }
        });
    }, [props.open, props.value, props.catalog, props.excludeCodes]);

    const defByCode = useMemo(() => {
        const map = new Map<number, ISpecialSchemaEntry>();
        for (const item of defs) map.set(item.code, item);
        return map;
    }, [defs]);

    const allCodes = useMemo(() => {
        const set = new Set<number>(defs.map(d => d.code));
        for (const key of Object.keys(draft)) {
            const num = Number(key);
            if (Number.isInteger(num) && num > 0) set.add(num);
        }
        return Array.from(set).sort((a, b) => a - b);
    }, [defs, draft]);

    const filteredCodes = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (q.length === 0) return allCodes;
        return allCodes.filter(code => {
            const def = defByCode.get(code);
            const name = def?.name.toLowerCase() ?? '';
            const desc = def?.desc.toLowerCase() ?? '';
            return (
                String(code).includes(q) || name.includes(q) || desc.includes(q)
            );
        });
    }, [allCodes, defByCode, search]);

    const activeKey = String(activeCode);
    const activeEnabled = Object.prototype.hasOwnProperty.call(
        draft,
        activeKey
    );
    const activeDef = defByCode.get(activeCode);
    const activeVal = draft[activeKey];

    useEffect(() => {
        if (!activeEnabled) {
            setRawJsonDraft('');
            return;
        }
        if (activeDef === undefined) {
            setRawJsonDraft(JSON.stringify(activeVal, null, 2) ?? 'null');
        }
    }, [activeCode, activeEnabled, activeDef, activeVal]);

    const toggleCode = (code: number, checked: boolean): void => {
        const key = String(code);
        const def = defByCode.get(code);
        setDraft(prev => {
            const next = { ...prev };
            if (checked) {
                next[key] = cloneJson(def?.defaultValue ?? null);
            } else {
                delete next[key];
            }
            return next;
        });
        setActiveCode(code);
    };

    const setCodeValue = (code: number, nextVal: unknown): void => {
        const key = String(code);
        setDraft(prev => ({ ...prev, [key]: nextVal }));
    };

    const handleAddCustomCode = (): void => {
        if (
            customCodeInput === null ||
            !Number.isInteger(customCodeInput) ||
            customCodeInput <= 0
        ) {
            return;
        }
        toggleCode(customCodeInput, true);
        setCustomCodeInput(null);
    };

    const paramRows = useMemo(() => {
        if (
            !activeEnabled ||
            activeDef?.paramKind !== 'object' ||
            activeDef.paramSchema === undefined
        ) {
            return [];
        }
        const safeObj = isPlainRecord(activeVal)
            ? activeVal
            : isPlainRecord(activeDef.defaultValue)
              ? cloneJson(activeDef.defaultValue)
              : {};
        return buildTableTree(activeDef.paramSchema, safeObj);
    }, [activeEnabled, activeDef, activeVal]);

    const renderRightEditor = (): ReactElement => {
        const title = activeDef
            ? `#${activeDef.code} ${activeDef.name}`
            : `#${activeCode} 自定义属性`;

        return createElement(
            'div',
            {
                style: {
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    paddingLeft: 12
                }
            },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        borderBottom: '1px solid #eef1f4',
                        paddingBottom: 8
                    }
                },
                createElement(
                    'div',
                    {
                        style: {
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8
                        }
                    },
                    createElement('span', {
                        style: {
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: activeDef?.color ?? '#8c8c8c',
                            border: '1px solid rgba(0,0,0,0.2)',
                            flexShrink: 0
                        }
                    }),
                    createElement(
                        'span',
                        { style: { fontWeight: 600, fontSize: 14 } },
                        title
                    )
                ),
                createElement(
                    Checkbox,
                    {
                        checked: activeEnabled,
                        onChange: (e: { target: { checked: boolean } }) =>
                            toggleCode(activeCode, e.target.checked)
                    },
                    activeEnabled ? '已启用' : '启用此属性'
                )
            ),
            activeDef?.desc
                ? createElement(
                      'div',
                      { style: { fontSize: 12, color: '#595959' } },
                      activeDef.desc
                  )
                : null,
            !activeEnabled
                ? createElement(
                      'div',
                      { style: { padding: '24px 0', color: '#8c8c8c' } },
                      '当前怪物未启用该属性，勾选左侧或右上角「启用此属性」后可配置参数。'
                  )
                : activeDef?.paramKind === 'none'
                  ? createElement(
                        'div',
                        { style: { padding: '16px 0', color: '#595959' } },
                        '此特殊属性为无参机制，勾选启用即可生效（保存为 null）。'
                    )
                  : activeDef?.paramKind === 'number'
                    ? createElement(
                          'div',
                          {
                              style: {
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6
                              }
                          },
                          createElement(
                              'div',
                              { style: { fontSize: 12, fontWeight: 600 } },
                              activeDef.paramLabel ?? '属性数值'
                          ),
                          createElement(InputNumber, {
                              style: { width: 180 },
                              value:
                                  typeof activeVal === 'number'
                                      ? activeVal
                                      : Number(activeDef.defaultValue ?? 0),
                              onChange: (val: string | number | null) =>
                                  setCodeValue(
                                      activeCode,
                                      toNumberValue(val, 0)
                                  )
                          }),
                          activeDef.paramDesc
                              ? createElement(
                                    'div',
                                    {
                                        style: {
                                            fontSize: 11,
                                            color: '#8c8c8c'
                                        }
                                    },
                                    activeDef.paramDesc
                                )
                              : null
                      )
                    : activeDef?.paramKind === 'object' &&
                        activeDef.paramSchema !== undefined
                      ? createElement(
                            'div',
                            {
                                style: {
                                    position: 'relative',
                                    flex: 1,
                                    minHeight: 260,
                                    border: '1px solid #e5e8ec',
                                    borderRadius: 4,
                                    overflow: 'hidden'
                                }
                            },
                            createElement(TableGrid, {
                                status: TablePanelStatus.Ready,
                                rows: paramRows,
                                formMode: true,
                                renderFieldValue: props.renderFieldValue,
                                onChange: (path: string, val: unknown) => {
                                    const baseObj = isPlainRecord(activeVal)
                                        ? activeVal
                                        : isPlainRecord(activeDef.defaultValue)
                                          ? cloneJson(activeDef.defaultValue)
                                          : {};
                                    const nextObj = setByFieldPath(
                                        baseObj,
                                        path,
                                        val
                                    );
                                    setCodeValue(activeCode, nextObj);
                                }
                            })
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
                            createElement(
                                'div',
                                { style: { fontSize: 12, color: '#595959' } },
                                '未在 special.schema.jsonc 中找到该编号的参数定义，可直接以 JSON 编辑：'
                            ),
                            createElement(Input.TextArea, {
                                rows: 6,
                                value: rawJsonDraft,
                                onChange: (e: {
                                    target: { value: string };
                                }) => {
                                    const text = e.target.value;
                                    setRawJsonDraft(text);
                                    try {
                                        setCodeValue(
                                            activeCode,
                                            JSON.parse(text)
                                        );
                                    } catch {
                                        // 等待用户输入完整 JSON
                                    }
                                }
                            })
                        )
        );
    };

    const enabledCount = Object.keys(draft).length;

    return createElement(
        Modal,
        {
            open: props.open,
            title: `${props.title}（已启用 ${enabledCount} 项）`,
            width: 820,
            destroyOnHidden: true,
            okText: '确定',
            cancelText: '取消',
            onCancel: props.onCancel,
            onOk: () => props.onConfirm(draft)
        },
        createElement(
            'div',
            {
                style: {
                    display: 'flex',
                    height: 440,
                    minHeight: 0
                }
            },
            createElement(
                'div',
                {
                    style: {
                        width: 240,
                        flexShrink: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        borderRight: '1px solid #e5e8ec',
                        paddingRight: 10,
                        gap: 8
                    }
                },
                createElement(Input, {
                    size: 'small',
                    allowClear: true,
                    placeholder: '搜索属性名或编号...',
                    value: search,
                    onChange: (e: { target: { value: string } }) =>
                        setSearch(e.target.value)
                }),
                createElement(
                    'div',
                    { style: { flex: 1, overflow: 'auto', minHeight: 0 } },
                    filteredCodes.map(code => {
                        const def = defByCode.get(code);
                        const enabled = Object.prototype.hasOwnProperty.call(
                            draft,
                            String(code)
                        );
                        const selected = code === activeCode;
                        return createElement(
                            'div',
                            {
                                key: code,
                                onClick: () => setActiveCode(code),
                                style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '5px 6px',
                                    borderRadius: 4,
                                    cursor: 'pointer',
                                    background: selected
                                        ? '#e6f4ff'
                                        : 'transparent'
                                }
                            },
                            createElement(Checkbox, {
                                checked: enabled,
                                onClick: (e: { stopPropagation: () => void }) =>
                                    e.stopPropagation(),
                                onChange: (e: {
                                    target: { checked: boolean };
                                }) => toggleCode(code, e.target.checked)
                            }),
                            createElement('span', {
                                style: {
                                    width: 8,
                                    height: 8,
                                    borderRadius: '50%',
                                    background: def?.color ?? '#8c8c8c',
                                    border: '1px solid rgba(0,0,0,0.18)',
                                    flexShrink: 0
                                }
                            }),
                            createElement(
                                'span',
                                {
                                    style: {
                                        flex: 1,
                                        minWidth: 0,
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        fontSize: 12,
                                        fontWeight: enabled ? 600 : 400
                                    }
                                },
                                def?.name ?? `自定义#${code}`
                            ),
                            createElement(
                                'span',
                                { style: { fontSize: 11, color: '#8c8c8c' } },
                                `#${code}`
                            )
                        );
                    })
                ),
                createElement(
                    'div',
                    {
                        style: {
                            display: 'flex',
                            gap: 4,
                            paddingTop: 6,
                            borderTop: '1px solid #eef1f4'
                        }
                    },
                    createElement(InputNumber, {
                        size: 'small',
                        min: 1,
                        precision: 0,
                        placeholder: '自定义编号',
                        style: { flex: 1 },
                        value: customCodeInput,
                        onChange: (val: string | number | null) =>
                            setCustomCodeInput(toOptionalNumber(val))
                    }),
                    createElement(
                        Button,
                        {
                            size: 'small',
                            disabled: customCodeInput === null,
                            onClick: handleAddCustomCode
                        },
                        '添加'
                    )
                )
            ),
            renderRightEditor()
        )
    );
}

interface ISpecialFieldCellProps {
    readonly value: unknown;
    readonly tupleMode: boolean;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly renderFieldValue: TableFieldValueRenderer;
    readonly onChange: (value: unknown) => void;
}

function EnemySpecialFieldCell(props: ISpecialFieldCellProps): ReactElement {
    const [open, setOpen] = useState(false);
    const [defs, setDefs] = useState<readonly ISpecialSchemaEntry[]>([]);

    useEffect(() => {
        void props.catalog.getSpecials().then(setDefs);
    }, [props.catalog]);

    const defByCode = useMemo(() => {
        const map = new Map<number, ISpecialSchemaEntry>();
        for (const item of defs) map.set(item.code, item);
        return map;
    }, [defs]);

    const record = props.tupleMode
        ? tuplesToSpecialRecord(props.value)
        : normalizeSpecialRecord(props.value);
    const codes = Object.keys(record)
        .map(Number)
        .sort((a, b) => a - b);

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 4,
                width: '100%'
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        codes.length === 0
            ? createElement(
                  'span',
                  { style: { fontSize: 12, color: '#8c8c8c' } },
                  '无特殊属性'
              )
            : codes.map(code => {
                  const entry = defByCode.get(code);
                  return createElement(
                      Tag,
                      {
                          key: code,
                          style: {
                              margin: 0,
                              fontSize: 11,
                              borderColor: entry?.color ?? '#d9d9d9',
                              background: '#fafafa'
                          }
                      },
                      formatSpecialTagText(entry, code, record[String(code)])
                  );
              }),
        createElement(
            Button,
            {
                size: 'small',
                disabled: props.disabled,
                onClick: () => setOpen(true)
            },
            props.tupleMode ? '编辑附加属性' : '编辑特殊属性'
        ),
        createElement(EnemySpecialModal, {
            open,
            title: props.tupleMode ? '特殊光环附加属性' : '怪物特殊属性编辑',
            value: record,
            catalog: props.catalog,
            excludeCodes: props.tupleMode ? [26] : undefined,
            renderFieldValue: props.renderFieldValue,
            onCancel: () => setOpen(false),
            onConfirm: next => {
                setOpen(false);
                props.onChange(
                    props.tupleMode ? specialRecordToTuples(next) : next
                );
            }
        })
    );
}

//#endregion

//#region 优先级事件映射弹窗

interface IPriorityEventsFieldProps {
    readonly value: unknown;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly onOpenEvent: (eventId: string) => void;
    readonly onChange: (value: Record<string, string>) => void;
}

function PriorityEventsFieldCell(
    props: IPriorityEventsFieldProps
): ReactElement {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<
        readonly { readonly priority: number; readonly eventId: string }[]
    >([]);
    const [events, setEvents] = useState<IEventCatalog>({
        commonIds: [],
        mapGroups: []
    });
    const [includeMapEvents, setIncludeMapEvents] = useState(false);
    const [newPriority, setNewPriority] = useState<number>(0);
    const [selectedEventId, setSelectedEventId] = useState<string | undefined>(
        undefined
    );
    const [newEventName, setNewEventName] = useState('');

    const prevOpenRef = useRef(false);

    const currentMap = normalizePriorityEvents(props.value);
    const currentEntries = Object.entries(currentMap)
        .map(([p, id]) => ({ priority: Number(p) || 0, eventId: id }))
        .sort((a, b) => a.priority - b.priority);

    useEffect(() => {
        const wasOpen = prevOpenRef.current;
        prevOpenRef.current = open;
        if (!open || wasOpen) return;
        const list = Object.entries(normalizePriorityEvents(props.value))
            .map(([p, id]) => ({ priority: Number(p) || 0, eventId: id }))
            .sort((a, b) => a.priority - b.priority);
        setDraft(list);
        const used = new Set(list.map(i => i.priority));
        let nextP = 0;
        while (used.has(nextP)) nextP += 1;
        setNewPriority(nextP);
        setSelectedEventId(undefined);
        setNewEventName('');
        void props.catalog.getEvents().then(setEvents);
    }, [open, props.value, props.catalog]);

    const selectOptions = useMemo(() => {
        const commonOpts = events.commonIds.map(id => ({
            value: id,
            label: id
        }));
        if (!includeMapEvents) return commonOpts;
        return [
            ...(commonOpts.length > 0
                ? [{ label: '公共事件 (common)', options: commonOpts }]
                : []),
            ...events.mapGroups.map(group => ({
                label: `地图事件 (${group.groupName})`,
                options: group.ids.map(id => ({ value: id, label: id }))
            }))
        ];
    }, [events, includeMapEvents]);

    const computeNextDraft = (
        base: readonly {
            readonly priority: number;
            readonly eventId: string;
        }[],
        priority: number,
        eventId: string
    ): readonly { readonly priority: number; readonly eventId: string }[] => {
        const filtered = base.filter(item => item.priority !== priority);
        return [...filtered, { priority, eventId }].sort(
            (a, b) => a.priority - b.priority
        );
    };

    const advanceNextPriority = (
        entries: readonly { readonly priority: number }[]
    ): void => {
        const used = new Set(entries.map(i => i.priority));
        let nextP = 0;
        while (used.has(nextP)) nextP += 1;
        setNewPriority(nextP);
    };

    const addBinding = (priority: number, eventId: string): void => {
        const next = computeNextDraft(draft, priority, eventId);
        setDraft(next);
        advanceNextPriority(next);
    };

    const handleCreateAndBind = async (): Promise<void> => {
        const trimmed = newEventName.trim();
        if (trimmed.length === 0) return;
        await props.catalog.createCommonEvent(trimmed);
        const updatedEvents = await props.catalog.getEvents();
        setEvents(updatedEvents);
        const next = computeNextDraft(draft, newPriority, trimmed);
        setDraft(next);
        advanceNextPriority(next);
        // 立刻写回表单，防止不点确定直接切去编辑事件时丢失绑定
        props.onChange(priorityEntriesToRecord(next));
        setNewEventName('');
        message.success(`已在 common.jsonc 创建并绑定事件 ${trimmed}`);
    };

    const handleConfirm = (): void => {
        setOpen(false);
        props.onChange(priorityEntriesToRecord(draft));
    };

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 4,
                width: '100%'
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        currentEntries.length === 0
            ? createElement(
                  'span',
                  { style: { fontSize: 12, color: '#8c8c8c' } },
                  '无默认事件'
              )
            : currentEntries.map(item =>
                  createElement(
                      Tag,
                      {
                          key: `${item.priority}-${item.eventId}`,
                          style: { margin: 0, fontSize: 11 }
                      },
                      `${item.priority}: ${item.eventId}`
                  )
              ),
        createElement(
            Button,
            {
                size: 'small',
                disabled: props.disabled,
                onClick: () => setOpen(true)
            },
            '编辑事件映射'
        ),
        createElement(
            Modal,
            {
                open,
                title: '图块默认事件映射（按优先级执行）',
                width: 620,
                destroyOnHidden: true,
                okText: '确定',
                cancelText: '取消',
                onCancel: () => setOpen(false),
                onOk: handleConfirm
            },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12
                    }
                },
                createElement(
                    'div',
                    { style: { fontSize: 12, color: '#656d76' } },
                    '优先级数字越小的事件越先执行。点击「编辑事件」可直接跳转到事件编辑器。'
                ),
                draft.length === 0
                    ? createElement(
                          'div',
                          {
                              style: {
                                  padding: 16,
                                  textAlign: 'center',
                                  color: '#8c8c8c',
                                  background: '#fafbfc',
                                  borderRadius: 4,
                                  border: '1px dashed #d0d7de'
                              }
                          },
                          '当前未绑定任何默认事件'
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
                          draft.map((item, idx) =>
                              createElement(
                                  'div',
                                  {
                                      key: `${item.priority}-${idx}`,
                                      style: {
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          padding: '6px 8px',
                                          border: '1px solid #d0d7de',
                                          borderRadius: 4,
                                          background: '#fafbfc'
                                      }
                                  },
                                  createElement(
                                      'span',
                                      {
                                          style: {
                                              fontSize: 12,
                                              color: '#656d76'
                                          }
                                      },
                                      '优先级'
                                  ),
                                  createElement(InputNumber, {
                                      size: 'small',
                                      precision: 0,
                                      style: { width: 70 },
                                      value: item.priority,
                                      onChange: (
                                          val: string | number | null
                                      ) => {
                                          const p = toNumberValue(val, 0);
                                          setDraft(prev =>
                                              prev
                                                  .map((entry, i) =>
                                                      i === idx
                                                          ? {
                                                                ...entry,
                                                                priority: p
                                                            }
                                                          : entry
                                                  )
                                                  .sort(
                                                      (a, b) =>
                                                          a.priority -
                                                          b.priority
                                                  )
                                          );
                                      }
                                  }),
                                  createElement(
                                      'span',
                                      {
                                          style: {
                                              flex: 1,
                                              minWidth: 0,
                                              overflow: 'hidden',
                                              textOverflow: 'ellipsis',
                                              whiteSpace: 'nowrap',
                                              fontWeight: 600,
                                              fontSize: 12
                                          },
                                          title: item.eventId
                                      },
                                      item.eventId
                                  ),
                                  createElement(
                                      Button,
                                      {
                                          size: 'small',
                                          type: 'link',
                                          onClick: () => {
                                              props.onChange(
                                                  priorityEntriesToRecord(draft)
                                              );
                                              setOpen(false);
                                              props.onOpenEvent(item.eventId);
                                          }
                                      },
                                      '编辑事件'
                                  ),
                                  createElement(
                                      Button,
                                      {
                                          size: 'small',
                                          danger: true,
                                          onClick: () =>
                                              setDraft(prev =>
                                                  prev.filter(
                                                      (_, i) => i !== idx
                                                  )
                                              )
                                      },
                                      '删除'
                                  )
                              )
                          )
                      ),
                createElement(
                    'div',
                    {
                        style: {
                            padding: 10,
                            border: '1px solid #e5e8ec',
                            borderRadius: 4,
                            background: '#fafbfc',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8
                        }
                    },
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
                            { style: { fontSize: 12, fontWeight: 600 } },
                            '绑定已有事件'
                        ),
                        createElement(
                            Checkbox,
                            {
                                checked: includeMapEvents,
                                onChange: (e: {
                                    target: { checked: boolean };
                                }) => setIncludeMapEvents(e.target.checked)
                            },
                            createElement(
                                'span',
                                { style: { fontSize: 11, color: '#656d76' } },
                                '包含地图事件'
                            )
                        )
                    ),
                    createElement(
                        'div',
                        { style: { display: 'flex', gap: 6 } },
                        createElement(InputNumber, {
                            size: 'small',
                            precision: 0,
                            style: { width: 82 },
                            prefix: 'P',
                            value: newPriority,
                            onChange: (val: string | number | null) =>
                                setNewPriority(toNumberValue(val, 0))
                        }),
                        createElement(Select, {
                            size: 'small',
                            showSearch: true,
                            allowClear: true,
                            style: { flex: 1, minWidth: 0 },
                            placeholder: includeMapEvents
                                ? '搜索公共或地图事件...'
                                : '搜索公共事件 (common)...',
                            value: selectedEventId,
                            options: selectOptions,
                            onChange: (val: unknown) =>
                                setSelectedEventId(
                                    typeof val === 'string' ? val : undefined
                                )
                        }),
                        createElement(
                            Button,
                            {
                                size: 'small',
                                type: 'primary',
                                disabled: selectedEventId === undefined,
                                onClick: () => {
                                    if (selectedEventId === undefined) return;
                                    addBinding(newPriority, selectedEventId);
                                    setSelectedEventId(undefined);
                                }
                            },
                            '添加'
                        )
                    ),
                    createElement(
                        'div',
                        { style: { display: 'flex', gap: 6 } },
                        createElement(Input, {
                            size: 'small',
                            placeholder: '或输入新事件 ID（创建到 common）',
                            value: newEventName,
                            onChange: (e: { target: { value: string } }) =>
                                setNewEventName(e.target.value)
                        }),
                        createElement(
                            Button,
                            {
                                size: 'small',
                                disabled: newEventName.trim().length === 0,
                                onClick: () => {
                                    void handleCreateAndBind();
                                }
                            },
                            '新建并绑定'
                        )
                    )
                )
            )
        )
    );
}

//#endregion

//#region 行内资源选择与结构体控件

export interface IEventSelectCellProps {
    readonly value: unknown;
    readonly nullable: boolean;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly placeholder?: string;
    readonly onOpenEvent: (eventId: string) => void;
    readonly onChange: (value: unknown) => void;
}

export function EventSelectCell(props: IEventSelectCellProps): ReactElement {
    const [events, setEvents] = useState<IEventCatalog>({
        commonIds: [],
        mapGroups: []
    });
    const [includeMapEvents, setIncludeMapEvents] = useState(false);

    useEffect(() => {
        void props.catalog.getEvents().then(setEvents);
    }, [props.catalog]);

    const strVal =
        typeof props.value === 'string' && props.value.length > 0
            ? props.value
            : undefined;

    const options = useMemo(() => {
        const commonOpts = events.commonIds.map(id => ({
            value: id,
            label: id
        }));
        if (!includeMapEvents) {
            if (strVal !== undefined && !events.commonIds.includes(strVal)) {
                return [{ value: strVal, label: strVal }, ...commonOpts];
            }
            return commonOpts;
        }
        return [
            ...(commonOpts.length > 0
                ? [{ label: '公共事件 (common)', options: commonOpts }]
                : []),
            ...events.mapGroups.map(group => ({
                label: `地图事件 (${group.groupName})`,
                options: group.ids.map(id => ({ value: id, label: id }))
            }))
        ];
    }, [events, includeMapEvents, strVal]);

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                width: '100%'
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        createElement(Select, {
            size: 'small',
            showSearch: true,
            allowClear: true,
            disabled: props.disabled,
            style: { flex: 1, minWidth: 0 },
            placeholder: includeMapEvents
                ? '搜索公共或地图事件...'
                : (props.placeholder ?? '搜索公共事件 (common)...'),
            value: strVal,
            options,
            onChange: (val: unknown) => {
                if (typeof val === 'string' && val.length > 0) {
                    props.onChange(val);
                } else {
                    props.onChange(props.nullable ? null : '');
                }
            }
        }),
        createElement(
            Button,
            {
                size: 'small',
                type: includeMapEvents ? 'primary' : 'default',
                title: '切换是否显示地图事件分组',
                onClick: () => setIncludeMapEvents(prev => !prev)
            },
            '地图'
        ),
        strVal !== undefined
            ? createElement(
                  Button,
                  {
                      size: 'small',
                      onClick: () => props.onOpenEvent(strVal)
                  },
                  '编辑'
              )
            : null
    );
}

interface IResourceSelectCellProps {
    readonly kind: 'audio' | 'texture' | 'animation' | 'floor' | 'tile';
    readonly value: unknown;
    readonly nullable: boolean;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (value: unknown) => void;
}

function ResourceSelectCell(props: IResourceSelectCellProps): ReactElement {
    const [options, setOptions] = useState<
        readonly {
            readonly value: string;
            readonly label: string;
            readonly tileNum?: number;
        }[]
    >([]);
    const [visuals, setVisuals] =
        useState<ITileVisualCatalog>(EMPTY_TILE_VISUALS);

    useEffect(() => {
        if (props.kind === 'audio') {
            void props.catalog.getAudios().then(list => {
                setOptions(
                    list.map(item => ({
                        value: item.source,
                        label: `${item.source} (${item.type === 0 ? 'BGM' : 'SE'})`
                    }))
                );
            });
            return;
        }
        if (props.kind === 'texture') {
            void props.catalog.getTextures().then(list => {
                setOptions(list.map(name => ({ value: name, label: name })));
            });
            return;
        }
        if (props.kind === 'animation') {
            void props.catalog.getAnimations().then(list => {
                setOptions(list.map(name => ({ value: name, label: name })));
            });
            return;
        }
        if (props.kind === 'floor') {
            void props.catalog.getFloors().then(list => {
                setOptions(list.map(id => ({ value: id, label: id })));
            });
            return;
        }
        void props.catalog.getTileVisuals().then(setVisuals);
        void props.catalog.getTiles().then(list => {
            setOptions(
                list.map(item => ({
                    value: item.id,
                    label: `${item.id} (#${item.num})`,
                    tileNum: item.num
                }))
            );
        });
    }, [props.kind, props.catalog]);

    const strVal =
        typeof props.value === 'string' && props.value.length > 0
            ? props.value
            : undefined;
    const mergedOptions =
        strVal !== undefined && !options.some(o => o.value === strVal)
            ? [{ value: strVal, label: strVal }, ...options]
            : options;
    const tileNumByValue = useMemo(() => {
        const map = new Map<string, number>();
        for (const opt of options) {
            if (opt.tileNum !== undefined) map.set(opt.value, opt.tileNum);
        }
        return map;
    }, [options]);

    return createElement(
        'div',
        {
            style: { width: '100%' },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        createElement(Select, {
            size: 'small',
            showSearch: true,
            allowClear: true,
            optionFilterProp: 'label',
            disabled: props.disabled,
            style: { width: '100%' },
            placeholder: '点击搜索选择...',
            value: strVal,
            options: [...mergedOptions],
            optionRender:
                props.kind === 'tile'
                    ? (oriOption: {
                          data: Record<string, unknown>;
                          label?: ReactNode;
                      }) => renderSelectOptionWithThumb(oriOption, visuals)
                    : undefined,
            labelRender:
                props.kind === 'tile'
                    ? (item: { label: ReactNode; value: string | number }) =>
                          renderLabeledThumbOption(
                              typeof item.value === 'string'
                                  ? tileNumByValue.get(item.value)
                                  : undefined,
                              item.label,
                              visuals
                          )
                    : undefined,
            onChange: (val: unknown) => {
                if (typeof val === 'string' && val.length > 0) {
                    props.onChange(val);
                } else {
                    props.onChange(props.nullable ? null : '');
                }
            }
        })
    );
}

interface ITextureMultiSelectCellProps {
    readonly value: unknown;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (value: unknown) => void;
}

function TextureMultiSelectCell(
    props: ITextureMultiSelectCellProps
): ReactElement {
    const [textures, setTextures] = useState<readonly string[]>([]);

    useEffect(() => {
        void props.catalog.getTextures().then(setTextures);
    }, [props.catalog]);

    const currentList = useMemo(() => {
        if (!Array.isArray(props.value)) return [];
        const list: string[] = [];
        const seen = new Set<string>();
        for (const item of props.value) {
            if (typeof item !== 'string' || item.length === 0) continue;
            if (seen.has(item)) continue;
            seen.add(item);
            list.push(item);
        }
        return list;
    }, [props.value]);

    const options = useMemo(() => {
        const seen = new Set<string>();
        const list: { value: string; label: string }[] = [];
        for (const name of textures) {
            if (seen.has(name)) continue;
            seen.add(name);
            list.push({ value: name, label: name });
        }
        for (const name of currentList) {
            if (seen.has(name)) continue;
            seen.add(name);
            list.push({ value: name, label: `${name} (未登记)` });
        }
        return list;
    }, [textures, currentList]);

    return createElement(
        'div',
        {
            style: { width: '100%' },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        createElement(Select, {
            mode: 'multiple',
            size: 'small',
            showSearch: true,
            allowClear: true,
            optionFilterProp: 'label',
            disabled: props.disabled,
            style: { width: '100%' },
            placeholder: '点击从贴图列表多选...',
            value: currentList,
            options,
            onChange: (val: unknown) => {
                if (!Array.isArray(val)) {
                    props.onChange([]);
                    return;
                }
                const next = val.filter(
                    (entry): entry is string =>
                        typeof entry === 'string' && entry.length > 0
                );
                props.onChange(next);
            }
        })
    );
}

interface IGameConfigSummaryCellProps {
    readonly tab: GameConfigJumpTab;
    readonly value: unknown;
    readonly onOpenGameConfig?: (tab: GameConfigJumpTab) => void;
}

function GameConfigSummaryCell(
    props: IGameConfigSummaryCellProps
): ReactElement {
    const entries = Array.isArray(props.value) ? props.value : [];
    const labels: string[] = [];
    for (let idx = 0; idx < entries.length; idx++) {
        const item = entries[idx];
        if (!isPlainRecord(item)) continue;
        let text = '';
        if (props.tab === 'shop') {
            text =
                typeof item.name === 'string' && item.name.length > 0
                    ? item.name
                    : typeof item.id === 'string'
                      ? item.id
                      : '';
        } else if (props.tab === 'quickShop') {
            text =
                typeof item.title === 'string' && item.title.length > 0
                    ? item.title
                    : typeof item.id === 'string'
                      ? item.id
                      : '';
        } else if (props.tab === 'levelChoose') {
            text =
                typeof item.title === 'string' && item.title.length > 0
                    ? item.title
                    : typeof item.name === 'string'
                      ? item.name
                      : '';
        } else {
            const need = typeof item.need === 'number' ? item.need : 0;
            const title =
                typeof item.title === 'string' && item.title.length > 0
                    ? ` ${item.title}`
                    : '';
            text = `Lv.${idx + 1}(${need}经验${title})`;
        }
        if (text.length > 0) labels.push(text);
    }

    const kindLabel =
        props.tab === 'shop'
            ? '个道具商店'
            : props.tab === 'quickShop'
              ? '个快捷商店'
              : props.tab === 'levelChoose'
                ? '个难度'
                : '个升级阶梯';
    const btnText =
        props.tab === 'shop'
            ? '编辑道具商店'
            : props.tab === 'quickShop'
              ? '编辑快捷商店'
              : props.tab === 'levelChoose'
                ? '编辑难度选择'
                : '编辑经验升级';
    const preview =
        labels.length > 0
            ? labels.slice(0, 4).join('、') + (labels.length > 4 ? ' 等' : '')
            : '暂无配置';

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                width: '100%',
                minWidth: 0
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        createElement(
            'span',
            {
                style: {
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontSize: 12,
                    color: 'rgba(0, 0, 0, 0.72)'
                },
                title: labels.join('、')
            },
            `${entries.length} ${kindLabel} (${preview})`
        ),
        props.onOpenGameConfig !== undefined
            ? createElement(
                  Button,
                  {
                      size: 'small',
                      type: 'primary',
                      ghost: true,
                      onClick: () => props.onOpenGameConfig?.(props.tab)
                  },
                  btnText
              )
            : null
    );
}

interface IFloorAreasSummaryCellProps {
    readonly value: unknown;
    readonly onOpenFloorAreas?: () => void;
}

function FloorAreasSummaryCell(
    props: IFloorAreasSummaryCellProps
): ReactElement {
    const areas = normalizeFloorAreas(props.value);
    const preview =
        areas.length === 0
            ? '未配置分区（所有楼层默认全局激活）'
            : `${areas.length} 个分区：` +
              areas
                  .slice(0, 4)
                  .map(
                      (area, idx) =>
                          `分区${idx + 1}[${formatFloorAreaIntervals(area)}]`
                  )
                  .join('、') +
              (areas.length > 4 ? ' 等' : '');

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                width: '100%',
                minWidth: 0
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        createElement(
            'span',
            {
                style: {
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontSize: 12,
                    color: 'rgba(0, 0, 0, 0.72)'
                },
                title: preview
            },
            preview
        ),
        props.onOpenFloorAreas !== undefined
            ? createElement(
                  Button,
                  {
                      size: 'small',
                      type: 'primary',
                      ghost: true,
                      onClick: () => props.onOpenFloorAreas?.()
                  },
                  '在地图列表中编辑分区'
              )
            : null
    );
}

interface IWeatherFieldCellProps {
    readonly value: unknown;
    readonly disabled: boolean;
    readonly onChange: (value: unknown) => void;
}

function WeatherFieldCell(props: IWeatherFieldCellProps): ReactElement {
    const arr = Array.isArray(props.value) ? props.value : null;
    const weatherType =
        arr !== null && typeof arr[0] === 'string' ? arr[0] : '';
    const level = arr !== null && typeof arr[1] === 'number' ? arr[1] : 5;

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                width: '100%'
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        createElement(Select, {
            size: 'small',
            disabled: props.disabled,
            style: { flex: 1, minWidth: 100 },
            value: weatherType,
            options: [...WEATHER_OPTIONS],
            onChange: (val: unknown) => {
                if (typeof val !== 'string' || val.length === 0) {
                    props.onChange(null);
                    return;
                }
                props.onChange([val, level]);
            }
        }),
        weatherType.length > 0
            ? createElement(InputNumber, {
                  size: 'small',
                  min: 1,
                  max: 10,
                  precision: 0,
                  disabled: props.disabled,
                  style: { width: 72 },
                  value: level,
                  onChange: (val: string | number | null) =>
                      props.onChange([weatherType, toNumberValue(val, 5)])
              })
            : null
    );
}

interface IFaceIdsFieldCellProps {
    readonly value: unknown;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (value: [number, number][]) => void;
}

function FaceIdsFieldCell(props: IFaceIdsFieldCellProps): ReactElement {
    const [tiles, setTiles] = useState<readonly ITileChoice[]>([]);
    const [visuals, setVisuals] =
        useState<ITileVisualCatalog>(EMPTY_TILE_VISUALS);
    const [newDir, setNewDir] = useState<number>(4);
    const [newNum, setNewNum] = useState<number | undefined>(undefined);

    useEffect(() => {
        void props.catalog.getTiles().then(setTiles);
        void props.catalog.getTileVisuals().then(setVisuals);
    }, [props.catalog]);

    const list: [number, number][] = useMemo(
        () =>
            Array.isArray(props.value)
                ? props.value.filter(
                      (item): item is [number, number] =>
                          Array.isArray(item) &&
                          item.length >= 2 &&
                          typeof item[0] === 'number' &&
                          typeof item[1] === 'number'
                  )
                : [],
        [props.value]
    );

    const usedDirs = useMemo(() => new Set(list.map(([dir]) => dir)), [list]);
    const hasDuplicate = useMemo(() => hasDuplicateFaceDirection(list), [list]);
    const nextUnusedDir = useMemo(
        () => findNextUnusedFaceDirection(usedDirs),
        [usedDirs]
    );

    useEffect(() => {
        if (usedDirs.has(newDir) && nextUnusedDir !== null) {
            setNewDir(nextUnusedDir);
        }
    }, [usedDirs, newDir, nextUnusedDir]);

    const tileOptions = useMemo(
        () =>
            tiles.map(item => ({
                value: item.num,
                label: `#${item.num} ${item.id}`,
                tileNum: item.num
            })),
        [tiles]
    );

    const renderTileOption = (oriOption: {
        data: Record<string, unknown>;
        label?: ReactNode;
    }): ReactElement => renderSelectOptionWithThumb(oriOption, visuals);

    const renderTileLabel = (item: {
        label: ReactNode;
        value: string | number;
    }): ReactElement =>
        renderLabeledThumbOption(
            typeof item.value === 'number' ? item.value : undefined,
            item.label,
            visuals
        );

    const addDirOptions = useMemo(
        () =>
            FACE_DIR_OPTIONS.map(opt => ({
                ...opt,
                disabled: usedDirs.has(opt.value)
            })),
        [usedDirs]
    );

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                width: '100%'
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        hasDuplicate
            ? createElement(
                  'div',
                  { style: { fontSize: 11, color: '#cf1322' } },
                  '存在重复朝向，请修改或删除重复条目以避免进游戏报错。'
              )
            : null,
        list.length === 0
            ? createElement(
                  'span',
                  { style: { fontSize: 12, color: '#8c8c8c' } },
                  '未配置朝向绑定'
              )
            : list.map(([dir, num], idx) => {
                  const rowDirOptions = FACE_DIR_OPTIONS.map(opt => ({
                      ...opt,
                      disabled: opt.value !== dir && usedDirs.has(opt.value)
                  }));
                  return createElement(
                      'div',
                      {
                          key: `${dir}-${num}-${idx}`,
                          style: {
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4
                          }
                      },
                      createElement(Select, {
                          size: 'small',
                          disabled: props.disabled,
                          style: { width: 92 },
                          value: dir,
                          options: rowDirOptions,
                          onChange: (val: unknown) => {
                              if (typeof val !== 'number') return;
                              if (val !== dir && usedDirs.has(val)) return;
                              props.onChange(
                                  list.map((entry, i) =>
                                      i === idx ? [val, entry[1]] : entry
                                  )
                              );
                          }
                      }),
                      createElement(Select, {
                          size: 'small',
                          showSearch: true,
                          optionFilterProp: 'label',
                          disabled: props.disabled,
                          style: { flex: 1, minWidth: 100 },
                          value: num,
                          options: tileOptions,
                          optionRender: renderTileOption,
                          labelRender: renderTileLabel,
                          onChange: (val: unknown) => {
                              if (typeof val !== 'number') return;
                              props.onChange(
                                  list.map((entry, i) =>
                                      i === idx ? [entry[0], val] : entry
                                  )
                              );
                          }
                      }),
                      createElement(
                          Button,
                          {
                              size: 'small',
                              type: 'text',
                              danger: true,
                              disabled: props.disabled,
                              onClick: () =>
                                  props.onChange(
                                      list.filter((_, i) => i !== idx)
                                  )
                          },
                          '删'
                      )
                  );
              }),
        props.disabled
            ? null
            : nextUnusedDir === null
              ? createElement(
                    'span',
                    { style: { fontSize: 11, color: '#8c8c8c' } },
                    '已配置全部 8 个朝向'
                )
              : createElement(
                    'div',
                    {
                        style: { display: 'flex', alignItems: 'center', gap: 4 }
                    },
                    createElement(Select, {
                        size: 'small',
                        style: { width: 92 },
                        value: newDir,
                        options: addDirOptions,
                        onChange: (val: unknown) => {
                            if (typeof val === 'number') setNewDir(val);
                        }
                    }),
                    createElement(Select, {
                        size: 'small',
                        showSearch: true,
                        allowClear: true,
                        optionFilterProp: 'label',
                        style: { flex: 1, minWidth: 100 },
                        placeholder: '选择目标图块...',
                        value: newNum,
                        options: tileOptions,
                        optionRender: renderTileOption,
                        labelRender: renderTileLabel,
                        onChange: (val: unknown) =>
                            setNewNum(typeof val === 'number' ? val : undefined)
                    }),
                    createElement(
                        Button,
                        {
                            size: 'small',
                            disabled:
                                newNum === undefined || usedDirs.has(newDir),
                            onClick: () => {
                                if (
                                    newNum === undefined ||
                                    usedDirs.has(newDir)
                                ) {
                                    return;
                                }
                                props.onChange([...list, [newDir, newNum]]);
                                setNewNum(undefined);
                            }
                        },
                        '添加'
                    )
                )
    );
}

//#endregion

//#region 装备槽选择弹窗与字典下拉控件

function normalizeSlotArray(value: unknown): (string | number)[] {
    if (!Array.isArray(value)) return [];
    const result: (string | number)[] = [];
    for (const item of value) {
        if (typeof item === 'string' && item.trim().length > 0) {
            result.push(item);
        } else if (typeof item === 'number' && Number.isInteger(item)) {
            result.push(item);
        }
    }
    return result;
}

interface IEquipSlotsFieldCellProps {
    readonly value: unknown;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (value: (string | number)[]) => void;
}

function EquipSlotsFieldCell(props: IEquipSlotsFieldCellProps): ReactElement {
    const [open, setOpen] = useState(false);
    const [configuredSlots, setConfiguredSlots] = useState<readonly string[]>(
        []
    );
    const [draft, setDraft] = useState<(string | number)[]>([]);
    const [customInput, setCustomInput] = useState('');

    useEffect(() => {
        void props.catalog.getEquipSlots().then(setConfiguredSlots);
    }, [props.catalog]);

    const currentSlots = useMemo(
        () => normalizeSlotArray(props.value),
        [props.value]
    );

    const openModal = (): void => {
        setDraft(normalizeSlotArray(props.value));
        setCustomInput('');
        void props.catalog.getEquipSlots().then(setConfiguredSlots);
        setOpen(true);
    };

    const isConfiguredSlotChecked = (
        slotName: string,
        slotIndex: number
    ): boolean => draft.some(item => item === slotName || item === slotIndex);

    const toggleConfiguredSlot = (
        slotName: string,
        slotIndex: number,
        checked: boolean
    ): void => {
        setDraft(prev => {
            const stripped = prev.filter(
                item => item !== slotName && item !== slotIndex
            );
            if (!checked) return stripped;
            return [...stripped, slotName];
        });
    };

    const customSlots = draft.filter(item => {
        if (typeof item === 'number') {
            return item < 0 || item >= configuredSlots.length;
        }
        return !configuredSlots.includes(item);
    });

    const handleAddCustomSlot = (): void => {
        const trimmed = customInput.trim();
        if (trimmed.length === 0) return;
        const asInt = /^-?\d+$/.test(trimmed) ? Number(trimmed) : trimmed;
        if (!draft.includes(asInt)) {
            setDraft(prev => [...prev, asInt]);
        }
        setCustomInput('');
    };

    const formatSlotChip = (slot: string | number): string => {
        if (typeof slot === 'number') {
            const name = configuredSlots[slot];
            return name !== undefined ? `#${slot} ${name}` : `#${slot}`;
        }
        return slot;
    };

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 4,
                width: '100%'
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        currentSlots.length === 0
            ? createElement(
                  'span',
                  { style: { fontSize: 12, color: '#8c8c8c' } },
                  '未配置槽位'
              )
            : currentSlots.map((slot, idx) =>
                  createElement(
                      Tag,
                      {
                          key: `${String(slot)}-${idx}`,
                          style: { margin: 0, fontSize: 11 }
                      },
                      formatSlotChip(slot)
                  )
              ),
        createElement(
            Button,
            {
                size: 'small',
                disabled: props.disabled,
                onClick: openModal
            },
            '选择装备槽'
        ),
        createElement(
            Modal,
            {
                open,
                title: '选择可装备的装备槽',
                width: 480,
                destroyOnHidden: true,
                okText: '确定',
                cancelText: '取消',
                onCancel: () => setOpen(false),
                onOk: () => {
                    setOpen(false);
                    props.onChange(draft);
                }
            },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12
                    }
                },
                createElement(
                    'div',
                    { style: { fontSize: 12, color: '#656d76' } },
                    '列表读取自 core.jsonc 的 init.hero.equipSlots，勾选后自动以槽位名称写入（无需手写引号）。'
                ),
                configuredSlots.length === 0
                    ? createElement(
                          'div',
                          {
                              style: {
                                  padding: 12,
                                  color: '#8c8c8c',
                                  background: '#fafbfc',
                                  borderRadius: 4,
                                  border: '1px dashed #d0d7de',
                                  textAlign: 'center'
                              }
                          },
                          'core.jsonc 中尚未配置任何装备槽'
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
                          configuredSlots.map((slotName, idx) => {
                              const checked = isConfiguredSlotChecked(
                                  slotName,
                                  idx
                              );
                              return createElement(
                                  'label',
                                  {
                                      key: `${idx}-${slotName}`,
                                      style: {
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          padding: '6px 10px',
                                          border: '1px solid #d0d7de',
                                          borderRadius: 4,
                                          background: checked
                                              ? '#e6f4ff'
                                              : '#fafbfc',
                                          cursor: 'pointer'
                                      }
                                  },
                                  createElement(Checkbox, {
                                      checked,
                                      onChange: (e: {
                                          target: { checked: boolean };
                                      }) =>
                                          toggleConfiguredSlot(
                                              slotName,
                                              idx,
                                              e.target.checked
                                          )
                                  }),
                                  createElement(
                                      'span',
                                      { style: { fontWeight: 600, flex: 1 } },
                                      slotName
                                  ),
                                  createElement(
                                      'span',
                                      {
                                          style: {
                                              fontSize: 11,
                                              color: '#656d76'
                                          }
                                      },
                                      `槽位 #${idx}`
                                  )
                              );
                          })
                      ),
                customSlots.length > 0
                    ? createElement(
                          'div',
                          {
                              style: {
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: 6,
                                  alignItems: 'center'
                              }
                          },
                          createElement(
                              'span',
                              { style: { fontSize: 12, color: '#656d76' } },
                              '其他自定义槽位：'
                          ),
                          customSlots.map((slot, idx) =>
                              createElement(
                                  Tag,
                                  {
                                      key: `custom-${String(slot)}-${idx}`,
                                      closable: true,
                                      onClose: () =>
                                          setDraft(prev =>
                                              prev.filter(item => item !== slot)
                                          )
                                  },
                                  String(slot)
                              )
                          )
                      )
                    : null,
                createElement(
                    'div',
                    { style: { display: 'flex', gap: 6 } },
                    createElement(Input, {
                        size: 'small',
                        placeholder: '可选：添加自定义槽位名或数字索引',
                        value: customInput,
                        onChange: (e: { target: { value: string } }) =>
                            setCustomInput(e.target.value),
                        onPressEnter: handleAddCustomSlot
                    }),
                    createElement(
                        Button,
                        {
                            size: 'small',
                            disabled: customInput.trim().length === 0,
                            onClick: handleAddCustomSlot
                        },
                        '添加'
                    )
                )
            )
        )
    );
}

interface IKeyedNumberRecordCellProps {
    readonly mode: 'heroAttr' | 'itemKey';
    readonly value: unknown;
    readonly disabled: boolean;
    readonly catalog: IEditorResourceCatalog;
    readonly onChange: (value: Record<string, number>) => void;
}

function KeyedNumberRecordCell(
    props: IKeyedNumberRecordCellProps
): ReactElement {
    const [options, setOptions] = useState<
        readonly {
            readonly value: string;
            readonly label: string;
            readonly tileNum?: number;
        }[]
    >([]);
    const [visuals, setVisuals] =
        useState<ITileVisualCatalog>(EMPTY_TILE_VISUALS);
    const [newKey, setNewKey] = useState<string | undefined>(undefined);
    const [newVal, setNewVal] = useState<number>(
        props.mode === 'itemKey' ? 1 : 0
    );

    useEffect(() => {
        if (props.mode === 'heroAttr') {
            void props.catalog.getHeroAttributes().then(list => {
                setOptions(
                    list.map(item => ({ value: item.key, label: item.label }))
                );
            });
            return;
        }
        void props.catalog.getTileVisuals().then(setVisuals);
        void props.catalog.getItems().then(list => {
            setOptions(
                list.map(item => ({
                    value: item.id,
                    label: `${item.name} (${item.id} #${item.num})`,
                    tileNum: item.num
                }))
            );
        });
    }, [props.mode, props.catalog]);

    const entries = useMemo(() => {
        if (!isPlainRecord(props.value)) return [];
        const list: { readonly key: string; readonly val: number }[] = [];
        for (const k of Object.keys(props.value)) {
            const raw = props.value[k];
            const num =
                typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
            list.push({ key: k, val: num });
        }
        return list;
    }, [props.value]);

    const usedKeys = useMemo(() => new Set(entries.map(e => e.key)), [entries]);

    const tileNumByKey = useMemo(() => {
        const map = new Map<string, number>();
        for (const opt of options) {
            if (opt.tileNum !== undefined) map.set(opt.value, opt.tileNum);
        }
        return map;
    }, [options]);

    const buildRecord = (
        nextList: readonly { readonly key: string; readonly val: number }[]
    ): Record<string, number> => {
        const out: Record<string, number> = {};
        for (const item of nextList) {
            out[item.key] = item.val;
        }
        return out;
    };

    const addSelectOptions = useMemo(
        () =>
            options.map(opt => ({
                ...opt,
                disabled: usedKeys.has(opt.value)
            })),
        [options, usedKeys]
    );

    const isItemMode = props.mode === 'itemKey';
    const renderItemOption = isItemMode
        ? (oriOption: { data: Record<string, unknown>; label?: ReactNode }) =>
              renderSelectOptionWithThumb(oriOption, visuals)
        : undefined;
    const renderItemLabel = isItemMode
        ? (item: { label: ReactNode; value: string | number }) =>
              renderLabeledThumbOption(
                  typeof item.value === 'string'
                      ? tileNumByKey.get(item.value)
                      : undefined,
                  item.label,
                  visuals
              )
        : undefined;

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                width: '100%'
            },
            onClick: (e: { stopPropagation: () => void }) => e.stopPropagation()
        },
        entries.length === 0
            ? createElement(
                  'span',
                  { style: { fontSize: 12, color: '#8c8c8c' } },
                  '暂无条目'
              )
            : entries.map((entry, idx) => {
                  const baseRowOptions = options.some(
                      o => o.value === entry.key
                  )
                      ? options
                      : [{ value: entry.key, label: entry.key }, ...options];
                  const rowOptions = baseRowOptions.map(opt => ({
                      ...opt,
                      disabled:
                          opt.value !== entry.key && usedKeys.has(opt.value)
                  }));
                  return createElement(
                      'div',
                      {
                          key: `${entry.key}-${idx}`,
                          style: {
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4
                          }
                      },
                      createElement(Select, {
                          size: 'small',
                          showSearch: true,
                          optionFilterProp: 'label',
                          disabled: props.disabled,
                          style: { flex: 1, minWidth: 120 },
                          value: entry.key,
                          options: rowOptions,
                          optionRender: renderItemOption,
                          labelRender: renderItemLabel,
                          onChange: (val: unknown) => {
                              if (typeof val !== 'string' || val.length === 0) {
                                  return;
                              }
                              if (val !== entry.key && usedKeys.has(val)) {
                                  return;
                              }
                              props.onChange(
                                  buildRecord(
                                      entries.map((item, i) =>
                                          i === idx
                                              ? { ...item, key: val }
                                              : item
                                      )
                                  )
                              );
                          }
                      }),
                      createElement(InputNumber, {
                          size: 'small',
                          precision: isItemMode ? 0 : undefined,
                          min: isItemMode ? 1 : undefined,
                          disabled: props.disabled,
                          style: { width: 84 },
                          value: entry.val,
                          onChange: (val: string | number | null) => {
                              const nextNum = toNumberValue(
                                  val,
                                  isItemMode ? 1 : 0
                              );
                              props.onChange(
                                  buildRecord(
                                      entries.map((item, i) =>
                                          i === idx
                                              ? { ...item, val: nextNum }
                                              : item
                                      )
                                  )
                              );
                          }
                      }),
                      createElement(
                          Button,
                          {
                              size: 'small',
                              type: 'text',
                              danger: true,
                              disabled: props.disabled,
                              onClick: () =>
                                  props.onChange(
                                      buildRecord(
                                          entries.filter((_, i) => i !== idx)
                                      )
                                  )
                          },
                          '删'
                      )
                  );
              }),
        props.disabled
            ? null
            : createElement(
                  'div',
                  { style: { display: 'flex', alignItems: 'center', gap: 4 } },
                  createElement(Select, {
                      size: 'small',
                      showSearch: true,
                      allowClear: true,
                      optionFilterProp: 'label',
                      style: { flex: 1, minWidth: 120 },
                      placeholder: isItemMode
                          ? '搜索选择道具/钥匙...'
                          : '搜索选择勇士属性...',
                      value: newKey,
                      options: addSelectOptions,
                      optionRender: renderItemOption,
                      labelRender: renderItemLabel,
                      onChange: (val: unknown) =>
                          setNewKey(typeof val === 'string' ? val : undefined)
                  }),
                  createElement(InputNumber, {
                      size: 'small',
                      precision: isItemMode ? 0 : undefined,
                      min: isItemMode ? 1 : undefined,
                      style: { width: 84 },
                      value: newVal,
                      onChange: (val: string | number | null) =>
                          setNewVal(toNumberValue(val, isItemMode ? 1 : 0))
                  }),
                  createElement(
                      Button,
                      {
                          size: 'small',
                          disabled:
                              newKey === undefined || usedKeys.has(newKey),
                          onClick: () => {
                              if (
                                  newKey === undefined ||
                                  usedKeys.has(newKey)
                              ) {
                                  return;
                              }
                              props.onChange(
                                  buildRecord([
                                      ...entries,
                                      { key: newKey, val: newVal }
                                  ])
                              );
                              setNewKey(undefined);
                              setNewVal(isItemMode ? 1 : 0);
                          }
                      },
                      '添加'
                  )
              )
    );
}

//#endregion

//#region 统一渲染器入口

function isNullableSchema(schema: ITableSchemaNode | undefined): boolean {
    if (schema === undefined) return false;
    return Array.isArray(schema.type) && schema.type.includes('null');
}

/**
 * 创建样板统一的表格自定义字段值控件渲染器，通过 `capabilities.renderFieldValue` 注入全部表格面板
 */
export function createTemplateFieldValueRenderer(
    options: ITemplateFieldWidgetOptions
): TableFieldValueRenderer {
    const catalog = createEditorResourceCatalog(
        options.fs,
        options.getTileGroups
    );

    const renderer: TableFieldValueRenderer = (
        context: ITableFieldValueRenderContext
    ): ReactNode | undefined => {
        const schema = context.row.config;
        const widget = schema?.['x-widget'];
        if (widget === undefined) return undefined;

        const nullable = isNullableSchema(schema);

        if (widget === 'enemySpecial') {
            return createElement(EnemySpecialFieldCell, {
                value: context.row.value,
                tupleMode: false,
                disabled: context.disabled,
                catalog,
                renderFieldValue: renderer,
                onChange: context.onChange
            });
        }

        if (widget === 'nestedSpecials') {
            return createElement(EnemySpecialFieldCell, {
                value: context.row.value,
                tupleMode: true,
                disabled: context.disabled,
                catalog,
                renderFieldValue: renderer,
                onChange: context.onChange
            });
        }

        if (widget === 'priorityEvents') {
            return createElement(PriorityEventsFieldCell, {
                value: context.row.value,
                disabled: context.disabled,
                catalog,
                onOpenEvent: options.onOpenEvent,
                onChange: context.onChange
            });
        }

        if (widget === 'event') {
            return createElement(EventSelectCell, {
                value: context.row.value,
                nullable,
                disabled: context.disabled,
                catalog,
                onOpenEvent: options.onOpenEvent,
                onChange: context.onChange
            });
        }

        if (
            widget === 'audio' ||
            widget === 'texture' ||
            widget === 'animation' ||
            widget === 'floor' ||
            widget === 'tile'
        ) {
            return createElement(ResourceSelectCell, {
                kind: widget,
                value: context.row.value,
                nullable,
                disabled: context.disabled,
                catalog,
                onChange: context.onChange
            });
        }

        if (widget === 'textureMulti') {
            return createElement(TextureMultiSelectCell, {
                value: context.row.value,
                disabled: context.disabled,
                catalog,
                onChange: context.onChange
            });
        }

        if (
            widget === 'shopSummary' ||
            widget === 'quickShopSummary' ||
            widget === 'levelChooseSummary' ||
            widget === 'levelUpSummary'
        ) {
            const tab: GameConfigJumpTab =
                widget === 'shopSummary'
                    ? 'shop'
                    : widget === 'quickShopSummary'
                      ? 'quickShop'
                      : widget === 'levelChooseSummary'
                        ? 'levelChoose'
                        : 'levelUp';
            return createElement(GameConfigSummaryCell, {
                tab,
                value: context.row.value,
                onOpenGameConfig: options.onOpenGameConfig
            });
        }

        if (widget === 'floorAreasSummary') {
            return createElement(FloorAreasSummaryCell, {
                value: context.row.value,
                onOpenFloorAreas: options.onOpenFloorAreas
            });
        }

        if (widget === 'weather') {
            return createElement(WeatherFieldCell, {
                value: context.row.value,
                disabled: context.disabled,
                onChange: context.onChange
            });
        }

        if (widget === 'faceIds') {
            return createElement(FaceIdsFieldCell, {
                value: context.row.value,
                disabled: context.disabled,
                catalog,
                onChange: context.onChange
            });
        }

        if (widget === 'equipSlots') {
            return createElement(EquipSlotsFieldCell, {
                value: context.row.value,
                disabled: context.disabled,
                catalog,
                onChange: context.onChange
            });
        }

        if (widget === 'heroAttrRecord' || widget === 'itemKeyRecord') {
            return createElement(KeyedNumberRecordCell, {
                mode: widget === 'heroAttrRecord' ? 'heroAttr' : 'itemKey',
                value: context.row.value,
                disabled: context.disabled,
                catalog,
                onChange: context.onChange
            });
        }

        return undefined;
    };

    return renderer;
}

//#endregion
