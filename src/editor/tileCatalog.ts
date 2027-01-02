import { IEditorFileSystem } from '@motajs/editor-core';
import {
    IAssetImageDimensions,
    readImageDimensions
} from '@motajs/editor-impl/asset';
import {
    IMapAutotileRule,
    IMapDirections,
    IMapTileEntry,
    IMapTileGroup,
    IMapTilePass,
    IMapTilesetMeta,
    MAP_CELL_SIZE,
    MAP_FRAME_LIMIT,
    MapAutotileType,
    MapTextureReadType,
    MapTileCategory
} from '@motajs/editor-impl/map';
import { parseTableText } from '@motajs/editor-impl/shared';

//#region 常量与类型

export const TEMPLATE_TEXTURE_DIR = 'public/content/texture';
export const TEMPLATE_TEXTURE_LIST_PATH = 'public/content/texture/.list.jsonc';
export const TEMPLATE_TILE_TABLE_PATH = 'public/content/tile.jsonc';

const DEFAULT_TILESET_RESERVE = 100000;
const DEFAULT_TILESET_UNIT = 10000;

/** 与 `packages-user/data-common/src/store/types.ts` 中 `PassBit` 保持一致的位掩码 */
const PASS_BIT_UP = 0b0001;
const PASS_BIT_RIGHT = 0b0010;
const PASS_BIT_DOWN = 0b0100;
const PASS_BIT_LEFT = 0b1000;

const OPEN_DIRECTIONS: IMapDirections = {
    up: true,
    right: true,
    down: true,
    left: true
};

const DEFAULT_OPEN_PASS: IMapTilePass = {
    out: OPEN_DIRECTIONS,
    in: OPEN_DIRECTIONS,
    onlyEventLayer: false
};

export interface ITemplateTileCatalogInput {
    readonly textureText: string;
    readonly tileText: string;
    readonly dimensions: Readonly<Record<string, IAssetImageDimensions>>;
    readonly tilesetReserve?: number;
    readonly tilesetUnit?: number;
}

interface ITileRecord {
    readonly num: number;
    readonly id: string;
    readonly category: MapTileCategory;
    readonly pass: IMapTilePass;
}

interface ICategorizedTile {
    readonly category: MapTileCategory;
    readonly tile: IMapTileEntry;
}

interface IGroupSpec {
    readonly category: MapTileCategory;
    readonly imagePath: string;
    readonly read: MapTextureReadType;
    readonly cellWidth: number;
    readonly cellHeight: number;
    readonly columns: number;
    readonly rows: number;
    readonly frames: number;
    readonly tiles: readonly IMapTileEntry[];
    readonly autotile?: IMapAutotileRule;
    readonly tileset?: IMapTilesetMeta;
}

//#endregion

//#region 基础解析工具

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readText(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readPositiveInt(value: unknown): number | undefined {
    if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
    const truncated = Math.trunc(value);
    return truncated > 0 ? truncated : undefined;
}

function readNonNegativeInt(value: unknown): number | undefined {
    if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
    const truncated = Math.trunc(value);
    return truncated >= 0 ? truncated : undefined;
}

function clampFrames(count: number): number {
    if (!Number.isFinite(count) || count < 1) return 1;
    return Math.min(MAP_FRAME_LIMIT, Math.trunc(count));
}

function toTextureAssetPath(source: string): string {
    if (source.startsWith(`${TEMPLATE_TEXTURE_DIR}/`)) return source;
    return `${TEMPLATE_TEXTURE_DIR}/${source}`;
}

function sourceBaseName(imagePath: string): string {
    const last = imagePath.slice(imagePath.lastIndexOf('/') + 1);
    const dot = last.lastIndexOf('.');
    return dot > 0 ? last.slice(0, dot) : last;
}

function readNumberArray(value: unknown): readonly number[] {
    if (!Array.isArray(value)) return [];
    const result: number[] = [];
    for (const item of value) {
        const num = readPositiveInt(item);
        if (num !== undefined) result.push(num);
    }
    return result;
}

//#endregion

//#region 通行性与图块表解析

/**
 * 将引擎四方向位掩码转换为编辑器四方向通行对象
 * @param mask 4 位通行掩码（Up=1, Right=2, Down=4, Left=8）
 */
export function decodePassMask(mask: number): IMapDirections {
    return {
        up: (mask & PASS_BIT_UP) !== 0,
        right: (mask & PASS_BIT_RIGHT) !== 0,
        down: (mask & PASS_BIT_DOWN) !== 0,
        left: (mask & PASS_BIT_LEFT) !== 0
    };
}

function readBoolDirections(value: unknown): IMapDirections {
    if (!isPlainRecord(value)) return OPEN_DIRECTIONS;
    return {
        up: typeof value.up === 'boolean' ? value.up : true,
        right: typeof value.right === 'boolean' ? value.right : true,
        down: typeof value.down === 'boolean' ? value.down : true,
        left: typeof value.left === 'boolean' ? value.left : true
    };
}

/**
 * 解析样板 `tile.jsonc` 的 `pass` 字段，兼容位掩码格式与布尔对象格式
 * @param value 原始 `pass` 对象
 */
export function parseTemplateTilePass(value: unknown): IMapTilePass {
    if (!isPlainRecord(value)) return DEFAULT_OPEN_PASS;

    if (typeof value.outPass === 'number' || typeof value.inPass === 'number') {
        const outMask = typeof value.outPass === 'number' ? value.outPass : 15;
        const inMask = typeof value.inPass === 'number' ? value.inPass : 15;
        return {
            out: decodePassMask(outMask),
            in: decodePassMask(inMask),
            onlyEventLayer: value.onlyEvents === true
        };
    }

    return {
        out: readBoolDirections(value.out),
        in: readBoolDirections(value.in),
        onlyEventLayer:
            value.onlyEventLayer === true || value.onlyEvents === true
    };
}

function resolveTileCategory(type: unknown): MapTileCategory | undefined {
    if (typeof type !== 'number') return undefined;
    switch (type) {
        case 2:
            return MapTileCategory.Terrain;
        case 3:
            return MapTileCategory.Item;
        case 4:
            return MapTileCategory.Enemy;
        case 5:
            return MapTileCategory.Npc;
        case 6:
            return MapTileCategory.Autotile;
        case 7:
            return MapTileCategory.Tileset;
        default:
            return undefined;
    }
}

function buildTileLookup(tileText: string): {
    byNum: Map<number, ITileRecord>;
    idToNum: Map<string, number>;
} {
    const byNum = new Map<number, ITileRecord>();
    const idToNum = new Map<string, number>();
    const parsed = parseTableText(tileText);
    const list = Array.isArray(parsed.value) ? parsed.value : [];

    for (const item of list) {
        if (!isPlainRecord(item)) continue;
        const num =
            readPositiveInt(item.num) ?? readPositiveInt(item.identifier);
        const category = resolveTileCategory(item.type);
        if (num === undefined || category === undefined) continue;

        const id = readText(item.id) ?? readText(item.name) ?? `#${num}`;
        byNum.set(num, {
            num,
            id,
            category,
            pass: parseTemplateTilePass(item.pass)
        });
        idToNum.set(id, num);
    }

    return { byNum, idToNum };
}

function parseTextureListDocument(textureText: string): {
    entries: Record<string, unknown>[];
    defaultFrames: Map<number, number>;
} {
    const parsed = parseTableText(textureText);
    const value = parsed.value;
    const defaultFrames = new Map<number, number>();

    if (Array.isArray(value)) {
        return { entries: value.filter(isPlainRecord), defaultFrames };
    }

    if (!isPlainRecord(value)) {
        return { entries: [], defaultFrames };
    }

    if (isPlainRecord(value.defaultFrames)) {
        for (const key of Object.keys(value.defaultFrames)) {
            const tileNum = readPositiveInt(Number(key));
            const frame = readNonNegativeInt(value.defaultFrames[key]);
            if (tileNum !== undefined && frame !== undefined) {
                defaultFrames.set(tileNum, frame);
            }
        }
    }

    const rawTextures = Array.isArray(value.textures) ? value.textures : [];
    return { entries: rawTextures.filter(isPlainRecord), defaultFrames };
}

//#endregion

//#region 素材组构建

function categorySlug(category: MapTileCategory): string {
    switch (category) {
        case MapTileCategory.Terrain:
            return 'terrain';
        case MapTileCategory.Enemy:
            return 'enemy';
        case MapTileCategory.Npc:
            return 'npc';
        case MapTileCategory.Item:
            return 'item';
        case MapTileCategory.Autotile:
            return 'autotile';
        case MapTileCategory.Tileset:
            return 'tileset';
        default:
            return 'tile';
    }
}

function categoryLabel(category: MapTileCategory): string {
    switch (category) {
        case MapTileCategory.Terrain:
            return '地形';
        case MapTileCategory.Enemy:
            return '敌人';
        case MapTileCategory.Npc:
            return '人物';
        case MapTileCategory.Item:
            return '物品';
        case MapTileCategory.Autotile:
            return '自动元件';
        case MapTileCategory.Tileset:
            return 'Tileset';
        default:
            return '图块';
    }
}

function createUniqueGroupId(
    category: MapTileCategory,
    imagePath: string,
    usedIds: Set<string>
): string {
    const base = `${categorySlug(category)}-${sourceBaseName(imagePath)}`;
    let id = base;
    let suffix = 2;
    while (usedIds.has(id)) {
        id = `${base}-${suffix}`;
        suffix += 1;
    }
    usedIds.add(id);
    return id;
}

function createGroup(spec: IGroupSpec, usedIds: Set<string>): IMapTileGroup {
    const base: IMapTileGroup = {
        id: createUniqueGroupId(spec.category, spec.imagePath, usedIds),
        name: `${categoryLabel(spec.category)} ${sourceBaseName(spec.imagePath)}`,
        imagePath: spec.imagePath,
        columns: spec.columns,
        rows: spec.rows,
        tiles: spec.tiles,
        category: spec.category,
        read: spec.read,
        cellWidth: spec.cellWidth,
        cellHeight: spec.cellHeight,
        frames: spec.frames
    };

    if (spec.autotile !== undefined) {
        return { ...base, autotile: spec.autotile };
    }
    if (spec.tileset !== undefined) {
        return { ...base, tileset: spec.tileset };
    }
    return base;
}

function createTileEntry(
    num: number,
    column: number,
    row: number,
    record: ITileRecord,
    defaultFrames: ReadonlyMap<number, number>
): IMapTileEntry {
    const defaultFrame = defaultFrames.get(num);
    if (defaultFrame !== undefined) {
        return {
            number: num,
            column,
            row,
            name: record.id,
            pass: record.pass,
            defaultFrame
        };
    }
    return {
        number: num,
        column,
        row,
        name: record.id,
        pass: record.pass
    };
}

function bucketByCategory(
    items: readonly ICategorizedTile[]
): Map<MapTileCategory, IMapTileEntry[]> {
    const buckets = new Map<MapTileCategory, IMapTileEntry[]>();
    for (const item of items) {
        const list = buckets.get(item.category);
        if (list === undefined) {
            buckets.set(item.category, [item.tile]);
        } else {
            list.push(item.tile);
        }
    }
    return buckets;
}

function resolveAutotileType(value: unknown): MapAutotileType {
    if (value === 0 || value === 'Small2x3') return MapAutotileType.Small2x3;
    return MapAutotileType.Big3x4;
}

function resolveAutotileConnections(
    rawConnections: unknown,
    idToNum: ReadonlyMap<string, number>
): readonly number[] {
    if (!Array.isArray(rawConnections)) return [];
    const numbers: number[] = [];
    for (const item of rawConnections) {
        if (typeof item === 'number') {
            const num = readPositiveInt(item);
            if (num !== undefined) numbers.push(num);
            continue;
        }
        if (typeof item === 'string') {
            const num = idToNum.get(item);
            if (num !== undefined) numbers.push(num);
        }
    }
    return numbers;
}

function resolveReadType(kind: string | undefined): MapTextureReadType {
    if (kind === 'rowAnimate') return MapTextureReadType.RowAnimate;
    if (kind === 'columnAnimate') return MapTextureReadType.ColumnAnimate;
    if (kind === 'scanAnimate') return MapTextureReadType.ScanAnimate;
    if (kind === 'full') return MapTextureReadType.Full;
    return MapTextureReadType.Grid;
}

function resolveFrames(
    kind: string | undefined,
    image: IAssetImageDimensions,
    cellWidth: number,
    cellHeight: number,
    autotileType: MapAutotileType
): number {
    if (kind === 'rowAnimate') {
        return clampFrames(Math.floor(image.width / cellWidth));
    }
    if (kind === 'columnAnimate') {
        return clampFrames(Math.floor(image.height / cellHeight));
    }
    if (kind === 'scanAnimate') {
        const cols = Math.floor(image.width / cellWidth);
        const rows = Math.floor(image.height / cellHeight);
        return clampFrames(cols * rows);
    }
    if (kind === 'autotile') {
        const blockCols = autotileType === MapAutotileType.Big3x4 ? 3 : 2;
        return clampFrames(Math.floor(image.width / (cellWidth * blockCols)));
    }
    return 1;
}

function buildAutotileGroup(
    entry: Record<string, unknown>,
    imagePath: string,
    image: IAssetImageDimensions,
    cellWidth: number,
    cellHeight: number,
    columns: number,
    imageRows: number,
    byNum: ReadonlyMap<number, ITileRecord>,
    idToNum: ReadonlyMap<string, number>,
    defaultFrames: ReadonlyMap<number, number>,
    usedIds: Set<string>
): IMapTileGroup | null {
    const identifier = readPositiveInt(entry.identifier);
    if (identifier === undefined) return null;

    const record = byNum.get(identifier) ?? {
        num: identifier,
        id: `autotile_${identifier}`,
        category: MapTileCategory.Autotile,
        pass: DEFAULT_OPEN_PASS
    };
    const autotileType = resolveAutotileType(entry.autotileType);
    const connections = resolveAutotileConnections(entry.connections, idToNum);
    const frames = resolveFrames(
        'autotile',
        image,
        cellWidth,
        cellHeight,
        autotileType
    );

    return createGroup(
        {
            category: record.category,
            imagePath,
            read: MapTextureReadType.Grid,
            cellWidth,
            cellHeight,
            columns,
            rows: imageRows,
            frames,
            tiles: [createTileEntry(identifier, 0, 0, record, defaultFrames)],
            autotile: { type: autotileType, connections }
        },
        usedIds
    );
}

function buildTilesetGroups(
    entry: Record<string, unknown>,
    imagePath: string,
    image: IAssetImageDimensions,
    cellWidth: number,
    cellHeight: number,
    columns: number,
    imageRows: number,
    segmentBase: number,
    byNum: ReadonlyMap<number, ITileRecord>,
    defaultFrames: ReadonlyMap<number, number>,
    usedIds: Set<string>
): IMapTileGroup[] {
    const rows = Math.floor(image.height / cellHeight);
    if (rows <= 0) return [];

    const alias =
        isPlainRecord(entry.identifier) &&
        typeof entry.identifier.alias === 'string'
            ? entry.identifier.alias
            : sourceBaseName(imagePath);
    const tileset: IMapTilesetMeta = { cellWidth, cellHeight, columns, rows };
    const collected: ICategorizedTile[] = [];

    for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
            const offset = row * columns + column;
            const num = segmentBase + offset;
            const record = byNum.get(num) ?? {
                num,
                id: `${alias}#${offset}`,
                category: MapTileCategory.Tileset,
                pass: DEFAULT_OPEN_PASS
            };
            collected.push({
                category: record.category,
                tile: createTileEntry(num, column, row, record, defaultFrames)
            });
        }
    }

    const groups: IMapTileGroup[] = [];
    for (const [category, tiles] of bucketByCategory(collected)) {
        groups.push(
            createGroup(
                {
                    category,
                    imagePath,
                    read: MapTextureReadType.Grid,
                    cellWidth,
                    cellHeight,
                    columns,
                    rows: imageRows,
                    frames: 1,
                    tiles,
                    tileset:
                        category === MapTileCategory.Tileset
                            ? tileset
                            : undefined
                },
                usedIds
            )
        );
    }

    return groups;
}

function buildSheetGroups(
    entry: Record<string, unknown>,
    kind: string | undefined,
    imagePath: string,
    image: IAssetImageDimensions,
    cellWidth: number,
    cellHeight: number,
    columns: number,
    imageRows: number,
    byNum: ReadonlyMap<number, ITileRecord>,
    defaultFrames: ReadonlyMap<number, number>,
    usedIds: Set<string>
): IMapTileGroup[] {
    const read = resolveReadType(kind);
    const frames = resolveFrames(
        kind,
        image,
        cellWidth,
        cellHeight,
        MapAutotileType.Big3x4
    );
    const tileNumbers = readNumberArray(entry.map ?? entry.tiles);
    const collected: ICategorizedTile[] = [];

    tileNumbers.forEach((num: number, index: number) => {
        const record = byNum.get(num);
        if (record === undefined) return;

        let column: number;
        let row: number;

        if (read === MapTextureReadType.RowAnimate) {
            column = 0;
            row = index;
        } else if (read === MapTextureReadType.ColumnAnimate) {
            column = index;
            row = 0;
        } else if (read === MapTextureReadType.ScanAnimate) {
            column = 0;
            row = 0;
        } else {
            column = index % columns;
            row = Math.floor(index / columns);
        }

        if (column * cellWidth + cellWidth > image.width) return;
        if (row * cellHeight + cellHeight > image.height) return;

        collected.push({
            category: record.category,
            tile: createTileEntry(num, column, row, record, defaultFrames)
        });
    });

    const groups: IMapTileGroup[] = [];
    for (const [category, tiles] of bucketByCategory(collected)) {
        groups.push(
            createGroup(
                {
                    category,
                    imagePath,
                    read,
                    cellWidth,
                    cellHeight,
                    columns,
                    rows: imageRows,
                    frames,
                    tiles
                },
                usedIds
            )
        );
    }

    return groups;
}

/**
 * 从样板 `texture/.list.jsonc`、`tile.jsonc` 与图片尺寸映射构造编辑器中立图块目录
 * @param input 纹理列表原文、图块表原文与图片尺寸表
 */
export function buildTemplateTileCatalog(
    input: ITemplateTileCatalogInput
): readonly IMapTileGroup[] {
    const { entries, defaultFrames } = parseTextureListDocument(
        input.textureText
    );
    const { byNum, idToNum } = buildTileLookup(input.tileText);
    const reserve =
        readPositiveInt(input.tilesetReserve) ?? DEFAULT_TILESET_RESERVE;
    const unit = readPositiveInt(input.tilesetUnit) ?? DEFAULT_TILESET_UNIT;
    const usedIds = new Set<string>();
    const groups: IMapTileGroup[] = [];
    let nextTilesetSegment = 0;

    for (const entry of entries) {
        const kind = readText(entry.type);
        if (kind === 'image') continue;

        const rawSource = readText(entry.source);
        if (rawSource === undefined) continue;

        const imagePath = toTextureAssetPath(rawSource);
        const image =
            input.dimensions[imagePath] ?? input.dimensions[rawSource];
        if (image === undefined) continue;

        let defaultCellWidth = MAP_CELL_SIZE;
        let defaultCellHeight = MAP_CELL_SIZE;
        if (kind === 'autotile') {
            const autotileType = resolveAutotileType(entry.autotileType);
            const blockRows = autotileType === MapAutotileType.Big3x4 ? 4 : 3;
            if (image.height >= blockRows && image.height % blockRows === 0) {
                const inferredSize = image.height / blockRows;
                defaultCellWidth = inferredSize;
                defaultCellHeight = inferredSize;
            }
        }

        const cellWidth =
            readPositiveInt(entry.cellWidth) ??
            readPositiveInt(entry.width) ??
            defaultCellWidth;
        const cellHeight =
            readPositiveInt(entry.cellHeight) ??
            readPositiveInt(entry.height) ??
            defaultCellHeight;
        const columns = Math.floor(image.width / cellWidth);
        const imageRows = Math.max(1, Math.floor(image.height / cellHeight));
        if (columns <= 0) continue;

        if (kind === 'autotile') {
            const group = buildAutotileGroup(
                entry,
                imagePath,
                image,
                cellWidth,
                cellHeight,
                columns,
                imageRows,
                byNum,
                idToNum,
                defaultFrames,
                usedIds
            );
            if (group !== null) groups.push(group);
            continue;
        }

        if (kind === 'tileset') {
            const explicitSegment = isPlainRecord(entry.identifier)
                ? readNonNegativeInt(entry.identifier.index)
                : readNonNegativeInt(entry.identifier);
            const segmentIndex = explicitSegment ?? nextTilesetSegment;
            const segmentBase = reserve + segmentIndex * unit;
            const count = columns * Math.floor(image.height / cellHeight);
            const span = Math.max(1, Math.ceil(count / unit));
            nextTilesetSegment = Math.max(
                nextTilesetSegment,
                segmentIndex + span
            );

            const tilesetGroups = buildTilesetGroups(
                entry,
                imagePath,
                image,
                cellWidth,
                cellHeight,
                columns,
                imageRows,
                segmentBase,
                byNum,
                defaultFrames,
                usedIds
            );
            for (const group of tilesetGroups) groups.push(group);
            continue;
        }

        const sheetGroups = buildSheetGroups(
            entry,
            kind,
            imagePath,
            image,
            cellWidth,
            cellHeight,
            columns,
            imageRows,
            byNum,
            defaultFrames,
            usedIds
        );
        for (const group of sheetGroups) groups.push(group);
    }

    return groups;
}

/**
 * 通过编辑器文件系统异步读取样板素材与图块表并构建图块目录
 * @param fs 编辑器文件系统
 */
export async function loadTemplateTileCatalog(
    fs: IEditorFileSystem
): Promise<readonly IMapTileGroup[]> {
    const [textureText, tileText] = await Promise.all([
        fs.readFile(TEMPLATE_TEXTURE_LIST_PATH),
        fs.readFile(TEMPLATE_TILE_TABLE_PATH)
    ]);

    const { entries } = parseTextureListDocument(textureText);
    const imagePaths = new Set<string>();
    for (const entry of entries) {
        if (readText(entry.type) === 'image') continue;
        const source = readText(entry.source);
        if (source !== undefined) {
            imagePaths.add(toTextureAssetPath(source));
        }
    }

    const dimensions: Record<string, IAssetImageDimensions> = {};
    await Promise.all(
        Array.from(imagePaths).map(async imagePath => {
            const bytes = await fs.readBinary(imagePath).catch(() => null);
            if (bytes === null) return;
            const size = readImageDimensions(bytes);
            if (size !== undefined) {
                dimensions[imagePath] = size;
            }
        })
    );

    return buildTemplateTileCatalog({ textureText, tileText, dimensions });
}

//#endregion
