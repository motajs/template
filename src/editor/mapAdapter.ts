import { IEditorFileSystem } from '@motajs/editor-core';
import {
    collectBatchConflicts,
    IMapBatchCreateOutcome,
    IMapBatchCreateRequest,
    IMapCreateRequest,
    IMapDataSection,
    IMapDocument,
    IMapEditorCapabilities,
    IMapEventMark,
    IMapLayer,
    IMapListResult,
    IMapPointInspectorProps,
    IMapSummary,
    IMapTileGroup,
    MAP_CELL_SIZE,
    MapFloorArea,
    normalizeFloorAreas,
    resolveBatchEntries,
    validateMapId
} from '@motajs/editor-impl/map';
import {
    ITableSchemaNode,
    parseTableText,
    serializeTableText,
    SYSTEM_PREFIX_END_MARKER
} from '@motajs/editor-impl/shared';

//#region 常量与属性 Schema

export const TEMPLATE_MAP_DIR = 'public/content/maps';
export const TEMPLATE_MAP_LIST_PATH = 'public/content/maps/.list.jsonc';
const TEMPLATE_CORE_CONFIG_PATH = 'public/content/core.jsonc';

const DEFAULT_CORE_CONFIG_PREFIX = `// Type: packages-user/data-state/src/common.ts ICoreStateCoreConfig\n${SYSTEM_PREFIX_END_MARKER}\n`;

const DEFAULT_MAP_FILE_PREFIX = `// Type: packages-user/data-common/src/store/types IMapRawData\n${SYSTEM_PREFIX_END_MARKER}\n`;
const DEFAULT_MAP_LIST_PREFIX = `// Type: string[], without \`.jsonc\` suffix\n${SYSTEM_PREFIX_END_MARKER}\n`;

const DEFAULT_MAP_WIDTH = 13;
const DEFAULT_MAP_HEIGHT = 13;
const DEFAULT_MAX_MAP_SIZE = 256;

const LAYER_ID_PREFIX = 'layer-';

/** 可选字符串属性字段：编辑为空串时从楼层文件移除该键 */
const OPTIONAL_STRING_PROPERTY_KEYS: ReadonlySet<string> = new Set([
    'bgm',
    'color',
    'firstArrive',
    'eachArrive',
    'afterPushBox'
]);

/** 样板楼层属性表单 Schema */
export const TEMPLATE_MAP_PROPERTY_SCHEMA: ITableSchemaNode = {
    type: 'object',
    properties: {
        canFlyTo: { type: 'boolean', description: '允许传送到此楼层' },
        canFlyFrom: { type: 'boolean', description: '允许从本楼层传送出去' },
        canUseQuickShop: { type: 'boolean', description: '允许使用快捷商店' },
        cannotViewMap: { type: 'boolean', description: '禁止在浏览地图中查看' },
        cannotMoveDirectly: {
            type: 'boolean',
            description: '禁止在此楼层瞬移'
        },
        underGround: { type: 'boolean', description: '是否为地下层' },
        defaultGround: {
            type: 'string',
            'x-widget': 'tile',
            description: '默认地面图块 id'
        },
        ratio: { type: 'number', description: '宝石与血瓶显伤倍率' },
        bgm: {
            type: 'string',
            'x-widget': 'audio',
            description: '本层背景音乐'
        },
        color: {
            type: 'string',
            'x-control': 5,
            description: '楼层画面色调 RGBA'
        },
        weather: {
            type: ['array', 'null'],
            'x-widget': 'weather',
            description: '楼层默认天气 [类型, 强度]'
        },
        firstArrive: {
            type: 'string',
            'x-widget': 'event',
            description: '首次到达事件 id'
        },
        eachArrive: {
            type: 'string',
            'x-widget': 'event',
            description: '每次到达事件 id'
        },
        afterPushBox: {
            type: 'string',
            'x-widget': 'event',
            description: '推箱子完成事件 id'
        },
        images: {
            type: 'array',
            description: '楼层贴图列表',
            items: {
                type: 'object',
                properties: {
                    name: {
                        type: 'string',
                        'x-widget': 'texture',
                        description: '贴图文件名'
                    },
                    x: { type: 'number', description: '横坐标（像素）' },
                    y: { type: 'number', description: '纵坐标（像素）' },
                    disabled: { type: 'boolean', description: '是否初始隐藏' }
                },
                required: ['name', 'x', 'y'],
                'x-order': ['name', 'x', 'y', 'disabled']
            }
        }
    },
    'x-order': [
        'canFlyTo',
        'canFlyFrom',
        'canUseQuickShop',
        'cannotViewMap',
        'cannotMoveDirectly',
        'underGround',
        'defaultGround',
        'ratio',
        'bgm',
        'color',
        'weather',
        'firstArrive',
        'eachArrive',
        'afterPushBox',
        'images'
    ]
};

const PROPERTY_SCHEMA_KEYS: readonly string[] = Object.keys(
    TEMPLATE_MAP_PROPERTY_SCHEMA.properties ?? {}
);

export interface ITemplateMapFile {
    readonly prefix: string;
    readonly raw: Record<string, unknown>;
}

export interface ITemplateMapCapabilitiesOptions {
    /** 异步或同步提供当前图块目录 */
    readonly getTileGroups: () =>
        | readonly IMapTileGroup[]
        | Promise<readonly IMapTileGroup[]>;
    /** 可选读取地图事件与点位角标 */
    readonly readEventMarks?: (
        mapId: string,
        document: IMapDocument
    ) => Promise<readonly IMapEventMark[]> | readonly IMapEventMark[];
    /** 可选渲染地图选点检查器 */
    readonly renderPointInspector?: (
        props: IMapPointInspectorProps
    ) => import('react').ReactElement;
    /** 可选从素材区右键跳转到实体编辑器 */
    readonly onEditTileEntity?: (
        tileNumber: number,
        mode?: 'entity' | 'tile'
    ) => void;
}

//#endregion

//#region 基础校验与转换工具

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneUnknown(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map((item: unknown) => cloneUnknown(item));
    }
    if (!isPlainRecord(value)) return value;
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
        copy[key] = cloneUnknown(value[key]);
    }
    return copy;
}

function readText(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function normalizeCell(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    return Math.trunc(value);
}

function toErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function isMissingFileError(error: unknown): boolean {
    if (!(error instanceof Error)) return false;
    return /not found|no such file|ENOENT|不存在/i.test(error.message);
}

/**
 * 将楼层 id 转换为相对项目根的地图文件路径
 * @param mapId 楼层 id
 */
export function resolveTemplateMapFilePath(mapId: string): string {
    const invalid = validateMapId(mapId, []);
    if (invalid !== null) throw new Error(invalid);
    return `${TEMPLATE_MAP_DIR}/${mapId}.jsonc`;
}

/**
 * 将项目内相对路径解析为楼层 id，不匹配时返回 null
 * @param filePath 项目内相对路径
 */
export function resolveTemplateMapPath(filePath: string): string | null {
    const prefix = `${TEMPLATE_MAP_DIR}/`;
    if (!filePath.startsWith(prefix)) return null;
    if (!filePath.endsWith('.jsonc')) return null;

    const mapId = filePath.slice(
        prefix.length,
        filePath.length - '.jsonc'.length
    );
    if (mapId.length === 0 || mapId.startsWith('.')) return null;
    if (mapId.includes('/') || mapId.includes('\\')) return null;
    return mapId;
}

function readLayersRecord(
    value: unknown,
    filePath: string
): Record<number, number[]> {
    if (!isPlainRecord(value)) {
        throw new Error(`地图文件缺少 map 图层字段: ${filePath}`);
    }

    const result: Record<number, number[]> = {};
    let count = 0;

    for (const key of Object.keys(value)) {
        const index = Number(key);
        const flat = value[key];
        if (!Number.isInteger(index) || !Array.isArray(flat)) {
            continue;
        }
        result[index] = flat.map((cell: unknown) => normalizeCell(cell));
        count += 1;
    }

    if (count === 0) {
        throw new Error(`地图文件不包含有效图层: ${filePath}`);
    }
    return result;
}

function readLayerAliasRecord(value: unknown): Record<number, string> {
    if (!isPlainRecord(value)) return {};
    const result: Record<number, string> = {};
    for (const key of Object.keys(value)) {
        const index = Number(key);
        const alias = value[key];
        if (!Number.isInteger(index) || typeof alias !== 'string') {
            continue;
        }
        result[index] = alias;
    }
    return result;
}

function sortedLayerIndices(layers: Record<number, number[]>): number[] {
    return Object.keys(layers)
        .map((key: string) => Number(key))
        .filter((index: number) => Number.isInteger(index))
        .sort((left: number, right: number) => left - right);
}

function deriveMapHeight(
    layers: Record<number, number[]>,
    indices: readonly number[],
    width: number
): number {
    if (width <= 0) return 0;
    const heights: number[] = [];
    for (const index of indices) {
        const flat = layers[index];
        const rows = flat === undefined ? 0 : Math.floor(flat.length / width);
        if (rows > 0) heights.push(rows);
    }
    if (heights.length === 0) return 0;
    return Math.min(...heights);
}

function toCellRows(
    flat: readonly number[],
    width: number,
    height: number
): number[][] {
    const rows: number[][] = [];
    for (let y = 0; y < height; y += 1) {
        const row: number[] = [];
        for (let x = 0; x < width; x += 1) {
            row.push(normalizeCell(flat[y * width + x]));
        }
        rows.push(row);
    }
    return rows;
}

function toFlatLayer(
    cells: readonly (readonly number[])[],
    width: number,
    height: number
): number[] {
    const flat: number[] = [];
    for (let y = 0; y < height; y += 1) {
        const row = cells[y];
        for (let x = 0; x < width; x += 1) {
            flat.push(row === undefined ? 0 : normalizeCell(row[x]));
        }
    }
    return flat;
}

function parseOriginalLayerIndex(layerId: string): number | null {
    if (!layerId.startsWith(LAYER_ID_PREFIX)) return null;
    const index = Number(layerId.slice(LAYER_ID_PREFIX.length));
    if (!Number.isInteger(index)) return null;
    return index;
}

//#endregion

//#region 文档与原始记录双向转换

function resolveDefaultGroundTile(
    rawGround: unknown,
    tileGroups: readonly IMapTileGroup[]
): number | undefined {
    if (
        typeof rawGround === 'number' &&
        Number.isInteger(rawGround) &&
        rawGround > 0
    ) {
        return rawGround;
    }

    const token = readText(rawGround);
    if (token === undefined) return undefined;

    for (const group of tileGroups) {
        for (const tile of group.tiles) {
            if (tile.name === token) return tile.number;
        }
    }

    const numeric = Number(token);
    if (Number.isInteger(numeric) && numeric > 0) return numeric;
    return undefined;
}

/**
 * 将样板原始地图对象转换为编辑器中立文档
 * @param raw 样板楼层 JSON 对象
 * @param tileGroups 图块目录
 */
export function toTemplateMapDocument(
    raw: Record<string, unknown>,
    tileGroups: readonly IMapTileGroup[]
): IMapDocument {
    const id = readText(raw.floorId);
    if (id === undefined) {
        throw new Error('地图文件缺少 floorId 字段');
    }

    const title = readText(raw.title) ?? id;
    const width =
        typeof raw.width === 'number' &&
        Number.isInteger(raw.width) &&
        raw.width > 0
            ? raw.width
            : DEFAULT_MAP_WIDTH;
    const mapLayers = readLayersRecord(raw.map, id);
    const aliases = readLayerAliasRecord(raw.layerAlias);
    const indices = sortedLayerIndices(mapLayers);
    const height = deriveMapHeight(mapLayers, indices, width);

    let eventLayerMatched = false;
    const layers: IMapLayer[] = indices.map((index: number, pos: number) => {
        const flat = mapLayers[index] ?? [];
        const alias = aliases[index];
        const name =
            alias !== undefined && alias.trim().length > 0
                ? alias
                : `layer_${index}`;
        const isEventLayer = !eventLayerMatched && alias === 'event';
        if (isEventLayer) eventLayerMatched = true;

        return {
            id: `${LAYER_ID_PREFIX}${index}`,
            name,
            zIndex: pos * 10,
            isEventLayer,
            cells: toCellRows(flat, width, height)
        };
    });

    const defaultGround = resolveDefaultGroundTile(
        raw.defaultGround,
        tileGroups
    );

    return {
        id,
        title,
        width,
        height,
        layers,
        tileGroups,
        cellWidth: MAP_CELL_SIZE,
        cellHeight: MAP_CELL_SIZE,
        defaultGround
    };
}

/**
 * 将编辑器保存的数据域合并回样板原始楼层对象，保留其余字段与事件映射
 * @param raw 原楼层 JSON 对象
 * @param section 编辑器提交的数据域
 */
export function applyTemplateMapDataSection(
    raw: Record<string, unknown>,
    section: IMapDataSection
): Record<string, unknown> {
    if (section.width <= 0 || section.height <= 0) {
        throw new Error(`地图尺寸必须为正整数: ${section.id}`);
    }

    const title = section.title.trim();
    if (title.length === 0) {
        throw new Error(`地图标题不能为空: ${section.id}`);
    }

    const next = cloneUnknown(raw) as Record<string, unknown>;
    const oldAliases = readLayerAliasRecord(raw.layerAlias);
    const oldEvents = isPlainRecord(raw.events) ? raw.events : {};
    const oldTileEvents = isPlainRecord(raw.tileEvents) ? raw.tileEvents : {};

    const nextMap: Record<string, number[]> = {};
    const nextAlias: Record<string, string> = {};
    const nextEvents: Record<string, unknown> = {};
    const nextTileEvents: Record<string, unknown> = {};

    const eventPos = section.layers.findIndex(
        (layer: IMapLayer) => layer.isEventLayer
    );

    section.layers.forEach((layer: IMapLayer, newIndex: number) => {
        const depth = eventPos >= 0 ? newIndex - eventPos : newIndex;
        const key = String(depth);
        nextMap[key] = toFlatLayer(layer.cells, section.width, section.height);

        const trimmedName = layer.name.trim();
        let aliasName: string;
        if (layer.isEventLayer) {
            aliasName = 'event';
        } else if (trimmedName.length > 0 && trimmedName !== 'event') {
            aliasName = trimmedName;
        } else {
            const oldIndex = parseOriginalLayerIndex(layer.id);
            const fallback =
                oldIndex !== null ? oldAliases[oldIndex] : undefined;
            aliasName =
                fallback !== undefined && fallback !== 'event'
                    ? fallback
                    : `layer_${depth}`;
        }
        nextAlias[key] = aliasName;

        const oldIndex = parseOriginalLayerIndex(layer.id);
        if (oldIndex !== null) {
            const oldLayerEvents = oldEvents[String(oldIndex)];
            if (oldLayerEvents !== undefined) {
                nextEvents[key] = cloneUnknown(oldLayerEvents);
            }
            const oldLayerTileEvents = oldTileEvents[String(oldIndex)];
            if (oldLayerTileEvents !== undefined) {
                nextTileEvents[key] = cloneUnknown(oldLayerTileEvents);
            }
        }
    });

    next.floorId = section.id;
    next.title = title;
    next.width = section.width;
    next.map = nextMap;
    next.layerAlias = nextAlias;
    next.events = nextEvents;
    if (Object.keys(nextTileEvents).length > 0) {
        next.tileEvents = nextTileEvents;
    } else {
        delete next.tileEvents;
    }

    return next;
}

/**
 * 从样板原始楼层对象中提取属性表单展示的字段
 * @param raw 楼层 JSON 对象
 */
export function extractTemplateMapProperties(
    raw: Record<string, unknown>
): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const key of PROPERTY_SCHEMA_KEYS) {
        if (raw[key] !== undefined) {
            result[key] = cloneUnknown(raw[key]);
        }
    }
    return result;
}

/**
 * 将属性表单写回样板原始楼层对象，仅更新 Schema 包含的属性键
 * @param raw 原楼层 JSON 对象
 * @param properties 属性表单键值对
 */
export function applyTemplateMapProperties(
    raw: Record<string, unknown>,
    properties: Record<string, unknown>
): Record<string, unknown> {
    const next = cloneUnknown(raw) as Record<string, unknown>;
    for (const key of PROPERTY_SCHEMA_KEYS) {
        const value = properties[key];
        const isEmptyOptional =
            OPTIONAL_STRING_PROPERTY_KEYS.has(key) &&
            typeof value === 'string' &&
            value.trim().length === 0;
        if (value === undefined || value === null || isEmptyOptional) {
            delete next[key];
        } else {
            next[key] = cloneUnknown(value);
        }
    }
    return next;
}

function createNewTemplateMapRaw(
    request: IMapCreateRequest
): Record<string, unknown> {
    if (request.width <= 0 || request.height <= 0) {
        throw new Error('新地图的宽高必须是正整数');
    }

    const count = request.width * request.height;

    return {
        floorId: request.id,
        title: request.title.trim() || request.id,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        defaultGround: 'ground',
        ratio: 1,
        images: [],
        width: request.width,
        map: {
            '-1': new Array<number>(count).fill(0),
            '0': new Array<number>(count).fill(0),
            '1': new Array<number>(count).fill(0)
        },
        layerAlias: {
            '-1': 'bg',
            '0': 'event',
            '1': 'fg'
        },
        events: {}
    };
}

//#endregion

//#region 文件读写

async function readMapFile(
    fs: IEditorFileSystem,
    mapId: string
): Promise<ITemplateMapFile> {
    const filePath = resolveTemplateMapFilePath(mapId);
    const text = await fs.readFile(filePath);
    const parsed = parseTableText(text);
    if (!isPlainRecord(parsed.value)) {
        throw new Error(`地图文件不是合法对象: ${filePath}`);
    }

    const prefix =
        parsed.prefix.length > 0 ? parsed.prefix : DEFAULT_MAP_FILE_PREFIX;
    return { prefix, raw: parsed.value };
}

async function writeMapFile(
    fs: IEditorFileSystem,
    mapId: string,
    file: ITemplateMapFile
): Promise<void> {
    const filePath = resolveTemplateMapFilePath(mapId);
    await fs.makeDirectory(TEMPLATE_MAP_DIR);
    await fs.writeFile(filePath, serializeTableText(file.raw, file.prefix));
}

async function readMapListFile(fs: IEditorFileSystem): Promise<{
    prefix: string;
    ids: string[];
}> {
    const text = await fs
        .readFile(TEMPLATE_MAP_LIST_PATH)
        .catch((err: unknown) => {
            if (isMissingFileError(err)) return null;
            throw err;
        });

    if (text === null) {
        return { prefix: DEFAULT_MAP_LIST_PREFIX, ids: [] };
    }

    const parsed = parseTableText(text);
    const prefix =
        parsed.prefix.length > 0 ? parsed.prefix : DEFAULT_MAP_LIST_PREFIX;
    const rawList = Array.isArray(parsed.value) ? parsed.value : [];
    const ids: string[] = [];

    for (const item of rawList) {
        const id = readText(item);
        if (id !== undefined) ids.push(id);
    }

    return { prefix, ids };
}

async function writeMapListFile(
    fs: IEditorFileSystem,
    ids: readonly string[],
    prefix?: string
): Promise<void> {
    const resolvedPrefix =
        prefix ?? (await readMapListFile(fs)).prefix ?? DEFAULT_MAP_LIST_PREFIX;
    await fs.makeDirectory(TEMPLATE_MAP_DIR);
    await fs.writeFile(
        TEMPLATE_MAP_LIST_PATH,
        serializeTableText([...ids], resolvedPrefix)
    );
}

async function readMapSummaries(
    fs: IEditorFileSystem
): Promise<IMapListResult> {
    const { ids } = await readMapListFile(fs);
    const summaries: IMapSummary[] = [];
    const missingIds: string[] = [];

    for (const id of ids) {
        const file = await readMapFile(fs, id).catch(() => null);
        if (file === null) {
            missingIds.push(id);
            continue;
        }
        const title = readText(file.raw.title) ?? id;
        summaries.push({ id, title });
    }

    return { summaries, missingIds };
}

//#endregion

//#region 地图能力装配

/**
 * 创建面向样板工程 `public/content/maps/` 的地图编辑器能力实现
 * @param fs 编辑器文件系统
 * @param options 图块目录获取器
 */
export function createTemplateMapCapabilities(
    fs: IEditorFileSystem,
    options: ITemplateMapCapabilitiesOptions
): IMapEditorCapabilities {
    return {
        listMaps: () => readMapSummaries(fs),

        resolveMapPath: resolveTemplateMapPath,

        resolveMapFilePath(mapId: string): string | null {
            if (validateMapId(mapId, []) !== null) return null;
            return `${TEMPLATE_MAP_DIR}/${mapId}.jsonc`;
        },

        async openMap(mapId: string): Promise<IMapDocument> {
            const [file, tileGroups] = await Promise.all([
                readMapFile(fs, mapId),
                options.getTileGroups()
            ]);
            return toTemplateMapDocument(file.raw, tileGroups);
        },

        async saveMapData(data: IMapDataSection): Promise<void> {
            const file = await readMapFile(fs, data.id);
            const nextRaw = applyTemplateMapDataSection(file.raw, data);
            await writeMapFile(fs, data.id, {
                prefix: file.prefix,
                raw: nextRaw
            });
        },

        async saveMapList(summaries: readonly IMapSummary[]): Promise<void> {
            await writeMapListFile(
                fs,
                summaries.map((item: IMapSummary) => item.id)
            );
        },

        async deleteMap(mapId: string): Promise<void> {
            const filePath = resolveTemplateMapFilePath(mapId);
            const listFile = await readMapListFile(fs);
            const nextIds = listFile.ids.filter((id: string) => id !== mapId);

            await writeMapListFile(fs, nextIds, listFile.prefix);

            await fs.deleteFile(filePath).catch(async (error: unknown) => {
                await writeMapListFile(fs, listFile.ids, listFile.prefix).catch(
                    () => {
                        throw new Error(
                            `删除地图失败且清单未能回滚: ${toErrorMessage(error)}`
                        );
                    }
                );
                throw error;
            });
        },

        async createMap(request: IMapCreateRequest): Promise<IMapDocument> {
            const listFile = await readMapListFile(fs);
            const idError = validateMapId(request.id, listFile.ids);
            if (idError !== null) throw new Error(idError);

            const raw = createNewTemplateMapRaw(request);
            await writeMapFile(fs, request.id, {
                prefix: DEFAULT_MAP_FILE_PREFIX,
                raw
            });
            await writeMapListFile(
                fs,
                [...listFile.ids, request.id],
                listFile.prefix
            );

            const tileGroups = await options.getTileGroups();
            return toTemplateMapDocument(raw, tileGroups);
        },

        async createMaps(
            request: IMapBatchCreateRequest
        ): Promise<IMapBatchCreateOutcome> {
            if (
                !Number.isInteger(request.min) ||
                !Number.isInteger(request.max) ||
                request.min >= request.max
            ) {
                throw new Error(
                    '批量新建的区间必须是整数，且最小值小于最大值。'
                );
            }
            if (!Number.isInteger(request.width) || request.width <= 0) {
                throw new Error('批量新建的宽度必须是正整数。');
            }
            if (!Number.isInteger(request.height) || request.height <= 0) {
                throw new Error('批量新建的高度必须是正整数。');
            }

            const listFile = await readMapListFile(fs);
            const entries = resolveBatchEntries(request);

            for (const entry of entries) {
                const idError = validateMapId(entry.id, []);
                if (idError !== null) {
                    throw new Error(`${entry.id}: ${idError}`);
                }
                if (entry.title.trim().length === 0) {
                    throw new Error(`地图标题不能为空: ${entry.id}`);
                }
            }

            const conflicts = collectBatchConflicts(entries, listFile.ids);
            if (conflicts.length > 0) {
                throw new Error(
                    `地图 id 已存在（不区分大小写）: ${conflicts.join('、')}`
                );
            }

            const createdIds: string[] = [];

            for (const entry of entries) {
                const raw = createNewTemplateMapRaw({
                    id: entry.id,
                    title: entry.title,
                    width: request.width,
                    height: request.height
                });

                const writeError = await writeMapFile(fs, entry.id, {
                    prefix: DEFAULT_MAP_FILE_PREFIX,
                    raw
                })
                    .then(() => null)
                    .catch((err: unknown) => toErrorMessage(err));

                if (writeError !== null) {
                    if (createdIds.length > 0) {
                        const listError = await writeMapListFile(
                            fs,
                            [...listFile.ids, ...createdIds],
                            listFile.prefix
                        )
                            .then(() => null)
                            .catch((err: unknown) => toErrorMessage(err));
                        if (listError !== null) {
                            return {
                                createdIds,
                                failedId: entry.id,
                                error: `${writeError}; 清单更新失败: ${listError}`
                            };
                        }
                    }
                    return {
                        createdIds,
                        failedId: entry.id,
                        error: writeError
                    };
                }

                createdIds.push(entry.id);
            }

            const finalListError = await writeMapListFile(
                fs,
                [...listFile.ids, ...createdIds],
                listFile.prefix
            )
                .then(() => null)
                .catch((err: unknown) => toErrorMessage(err));

            if (finalListError !== null) {
                return {
                    createdIds,
                    error: `地图文件已创建，但清单更新失败: ${finalListError}`
                };
            }

            return { createdIds };
        },

        async readProperties(mapId: string): Promise<Record<string, unknown>> {
            const file = await readMapFile(fs, mapId);
            return extractTemplateMapProperties(file.raw);
        },

        async saveMapProperties(
            mapId: string,
            properties: Record<string, unknown>
        ): Promise<void> {
            const file = await readMapFile(fs, mapId);
            const nextRaw = applyTemplateMapProperties(file.raw, properties);
            await writeMapFile(fs, mapId, {
                prefix: file.prefix,
                raw: nextRaw
            });
        },

        async saveMapTitle(mapId: string, title: string): Promise<void> {
            const trimmed = title.trim();
            if (trimmed.length === 0) {
                throw new Error(`地图标题不能为空: ${mapId}`);
            }
            const file = await readMapFile(fs, mapId);
            const nextRaw = { ...file.raw, title: trimmed };
            await writeMapFile(fs, mapId, {
                prefix: file.prefix,
                raw: nextRaw
            });
        },

        propertiesSchema: TEMPLATE_MAP_PROPERTY_SCHEMA,
        defaultMapSize: {
            width: DEFAULT_MAP_WIDTH,
            height: DEFAULT_MAP_HEIGHT,
            cellWidth: MAP_CELL_SIZE,
            cellHeight: MAP_CELL_SIZE
        },
        maxMapSize: {
            maxWidth: DEFAULT_MAX_MAP_SIZE,
            maxHeight: DEFAULT_MAX_MAP_SIZE
        },
        viewportColumns: DEFAULT_MAP_WIDTH,
        viewportRows: DEFAULT_MAP_HEIGHT,
        readEventMarks: options.readEventMarks,
        renderPointInspector: options.renderPointInspector,
        onEditTileEntity: options.onEditTileEntity,

        async readFloorAreas(): Promise<readonly MapFloorArea[]> {
            const text = await fs
                .readFile(TEMPLATE_CORE_CONFIG_PATH)
                .catch(() => null);
            if (text === null) return [];
            const parsed = parseTableText(text).value;
            if (!isPlainRecord(parsed)) return [];
            return normalizeFloorAreas(parsed.floorAreas);
        },

        async saveFloorAreas(areas: readonly MapFloorArea[]): Promise<void> {
            const text = await fs
                .readFile(TEMPLATE_CORE_CONFIG_PATH)
                .catch(() => null);
            const parsed =
                text !== null
                    ? parseTableText(text)
                    : { prefix: DEFAULT_CORE_CONFIG_PREFIX, value: {} };
            const prefix =
                parsed.prefix.length > 0
                    ? parsed.prefix
                    : DEFAULT_CORE_CONFIG_PREFIX;
            const root = isPlainRecord(parsed.value) ? parsed.value : {};
            const normalized = normalizeFloorAreas(areas).map(area =>
                area.map(interval => ({
                    start: interval.start,
                    end: interval.end
                }))
            );
            const nextRoot: Record<string, unknown> = {
                ...root,
                floorAreas: normalized
            };
            await fs.writeFile(
                TEMPLATE_CORE_CONFIG_PATH,
                serializeTableText(nextRoot, prefix)
            );
        }
    };
}

//#endregion
