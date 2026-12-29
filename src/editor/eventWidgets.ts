import { IEditorFileSystem } from '@motajs/editor-core';
import {
    EventCustomParamRenderer,
    IEventCustomParamRenderProps
} from '@motajs/editor-impl/event';
import { IMapTileGroup } from '@motajs/editor-impl/map';
import {
    IPointSelectOpener,
    IPointSelectOpenRequest,
    IPointSelectResult
} from '@motajs/editor-impl/react';
import { parseTableText } from '@motajs/editor-impl/shared';
import { Button, Checkbox, Input, InputNumber, Modal, Select } from 'antd';
import {
    createElement,
    CSSProperties,
    ReactElement,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import { createRoot } from 'react-dom/client';

import {
    ChoicesListControl,
    EnemyPatchControl,
    IEventModalTileSource,
    IEventTileOption
} from './eventModals';

//#region 常量与类型

const EVENT_EXPR_FILE_PATH = 'src/content/event.ts';
const CORE_CONFIG_PATH = 'public/content/core.jsonc';
const CLIENT_CONFIG_PATH = 'public/content/client.jsonc';
const ENEMY_TABLE_PATH = 'public/content/enemy.jsonc';
const ITEM_TABLE_PATH = 'public/content/item.jsonc';
const TILE_TABLE_PATH = 'public/content/tile.jsonc';
const MAP_LIST_PATH = 'public/content/maps/.list.jsonc';
const MAP_DIR = 'public/content/maps';
const AUDIO_LIST_PATH = 'public/content/audio/.list.jsonc';
const TEXTURE_LIST_PATH = 'public/content/texture/.list.jsonc';
const ANIMATION_LIST_PATH = 'public/content/animation/.list.jsonc';
const FONT_LIST_PATH = 'public/content/font/.list.jsonc';
const EVENTS_LIST_PATH = 'public/content/events/.list.jsonc';
const EVENTS_DIR = 'public/content/events';

const HERO_ATTR_LABELS: Readonly<Record<string, string>> = {
    name: '名称',
    level: '等级',
    lv: '等级',
    hp: '生命',
    hpmax: '生命上限',
    atk: '攻击',
    def: '防御',
    mdef: '护盾',
    mana: '魔力',
    manamax: '魔力上限',
    money: '金币',
    exp: '经验',
    point: '加点',
    x: '横坐标 X',
    y: '纵坐标 Y',
    floorId: '当前楼层 ID'
};

const LAYER_OPTIONS: readonly {
    readonly value: string;
    readonly label: string;
}[] = [
    { value: 'event', label: '事件层 (event)' },
    { value: 'bg', label: '背景层 (bg)' },
    { value: 'bg2', label: '背景层2 (bg2)' },
    { value: 'fg', label: '前景层 (fg)' },
    { value: 'fg2', label: '前景层2 (fg2)' }
];

const FLOOR_FIELD_OPTIONS: readonly {
    readonly value: string;
    readonly label: string;
}[] = [
    { value: 'title', label: '楼层标题 (title)' },
    { value: 'ratio', label: '宝石血瓶倍率 (ratio)' },
    { value: 'background', label: '默认地面图块 (background)' },
    { value: 'bgm', label: '背景音乐 (bgm)' },
    { value: 'color', label: '楼层色调 (color)' },
    { value: 'weather', label: '楼层天气 (weather)' },
    { value: 'canFlyTo', label: '允许传到此层 (canFlyTo)' },
    { value: 'canFlyFrom', label: '允许从此层传出 (canFlyFrom)' },
    { value: 'canUseQuickShop', label: '允许快捷商店 (canUseQuickShop)' },
    { value: 'cannotViewMap', label: '禁止浏览地图 (cannotViewMap)' },
    { value: 'cannotMoveDirectly', label: '禁止瞬移 (cannotMoveDirectly)' },
    { value: 'underGround', label: '是否为地下层 (underGround)' },
    { value: 'firstArrive', label: '首次到达事件 (firstArrive)' },
    { value: 'eachArrive', label: '每次到达事件 (eachArrive)' },
    { value: 'afterPushBox', label: '推箱子完成事件 (afterPushBox)' }
];

export type ResourceSelectSource =
    | 'tile'
    | 'enemy'
    | 'item'
    | 'floor'
    | 'layer'
    | 'bgm'
    | 'sound'
    | 'image'
    | 'animation'
    | 'font'
    | 'shop'
    | 'event'
    | 'heroIcon'
    | 'equipSlot'
    | 'floorField';

export type TypedTargetMode = 'status' | 'item' | 'flag' | 'expr' | 'raw';
export type ExprValueMode = 'literal' | 'status' | 'item' | 'flag' | 'expr';

export interface ITypedTargetParsed {
    readonly mode: TypedTargetMode;
    readonly body: string;
}

export interface IExprValueParsed {
    readonly mode: ExprValueMode;
    readonly body: string;
}

export interface IFloorTargetValue {
    readonly floorId?: string;
    readonly x?: number;
    readonly y?: number;
}

export interface IEventItemOption {
    readonly id: string;
    readonly name: string;
    readonly num: number;
}

export interface IEventCatalogSnapshot {
    readonly expressions: readonly string[];
    readonly heroAttrs: readonly {
        readonly key: string;
        readonly label: string;
    }[];
    readonly tiles: readonly IEventTileOption[];
    readonly enemies: readonly IEventItemOption[];
    readonly items: readonly IEventItemOption[];
    readonly floors: readonly {
        readonly id: string;
        readonly title: string;
    }[];
    readonly bgmList: readonly string[];
    readonly soundList: readonly string[];
    readonly images: readonly string[];
    readonly animations: readonly string[];
    readonly fonts: readonly string[];
    readonly shops: readonly {
        readonly id: string;
        readonly name: string;
    }[];
    readonly events: readonly {
        readonly id: string;
        readonly group: string;
    }[];
    readonly heroIcons: readonly string[];
    readonly equipSlots: readonly {
        readonly index: number;
        readonly name: string;
    }[];
    readonly tileNumById: ReadonlyMap<string, number>;
    readonly tileThumbByNum: ReadonlyMap<number, ITileSpriteInfo>;
}

interface ITileSpriteInfo {
    readonly imagePath: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

interface IMapFloorPreviewData {
    readonly id: string;
    readonly title: string;
    readonly width: number;
    readonly height: number;
    readonly defaultGround: number;
    readonly layers: readonly {
        readonly name: string;
        readonly data: readonly number[];
    }[];
}

export interface ITemplateEventWidgetsResult {
    readonly pointSelect: IPointSelectOpener;
    readonly renderCustomParam: EventCustomParamRenderer;
}

//#endregion

//#region 纯逻辑解析与格式化（可单测）

/**
 * 从 `src/content/event.ts` 源码中提取 `eventExpressions` 注册的表达式键列表
 */
export function parseEventExpressionKeys(source: string): string[] {
    const startMatch = /export\s+const\s+eventExpressions[\s\S]*?=\s*\{/.exec(
        source
    );
    if (!startMatch) return [];
    let index = startMatch.index + startMatch[0].length;
    let depth = 1;
    let end = source.length;
    while (index < source.length && depth > 0) {
        const ch = source[index];
        if (ch === '{') depth += 1;
        else if (ch === '}') depth -= 1;
        if (depth === 0) {
            end = index;
            break;
        }
        index += 1;
    }
    const body = source.slice(startMatch.index + startMatch[0].length, end);
    const keys: string[] = [];
    const seen = new Set<string>();
    let braceDepth = 0;
    const lines = body.split(/\r?\n/);
    for (const line of lines) {
        if (braceDepth === 0) {
            const quoted = /^\s*['"]([^'"]+)['"]\s*:/.exec(line);
            const ident = /^\s*([A-Za-z_$][\w$]*)\s*:/.exec(line);
            const matched = quoted?.[1] ?? ident?.[1];
            if (matched && !seen.has(matched)) {
                seen.add(matched);
                keys.push(matched);
            }
        }
        for (const ch of line) {
            if (ch === '{') braceDepth += 1;
            else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
        }
    }
    return keys;
}

/**
 * 解析复合目标字符串（`status:` / `item:` / `flag:` / `$expr:` / 原始文本）
 */
export function parseTypedTargetValue(raw: unknown): ITypedTargetParsed {
    const text = typeof raw === 'string' ? raw : '';
    if (text.startsWith('status:')) {
        return { mode: 'status', body: text.slice('status:'.length) };
    }
    if (text.startsWith('item:')) {
        return { mode: 'item', body: text.slice('item:'.length) };
    }
    if (text.startsWith('flag:')) {
        return { mode: 'flag', body: text.slice('flag:'.length) };
    }
    if (text.startsWith('$expr:')) {
        return { mode: 'expr', body: text.slice('$expr:'.length) };
    }
    return { mode: 'raw', body: text };
}

/**
 * 将模式与主体拼回单个目标字符串参数
 */
export function formatTypedTargetValue(
    mode: TypedTargetMode,
    body: string
): string {
    if (mode === 'status') return `status:${body}`;
    if (mode === 'item') return `item:${body}`;
    if (mode === 'flag') return `flag:${body}`;
    if (mode === 'expr') return `$expr:${body}`;
    return body;
}

/**
 * 解析表达式/固定值字符串（支持 `status:` / `item:` / `flag:` 内建前缀与 `$expr:`）
 */
export function parseExprValue(raw: unknown): IExprValueParsed {
    const text = typeof raw === 'string' ? raw : '';
    if (text.startsWith('$expr:status:')) {
        return { mode: 'status', body: text.slice('$expr:status:'.length) };
    }
    if (text.startsWith('$expr:item:')) {
        return { mode: 'item', body: text.slice('$expr:item:'.length) };
    }
    if (text.startsWith('$expr:flag:')) {
        return { mode: 'flag', body: text.slice('$expr:flag:'.length) };
    }
    if (text.startsWith('$expr:')) {
        return { mode: 'expr', body: text.slice('$expr:'.length) };
    }
    return { mode: 'literal', body: text };
}

/**
 * 将表达式/固定值拼回单个字符串参数
 */
export function formatExprValue(mode: ExprValueMode, body: string): string {
    if (mode === 'status') return `$expr:status:${body}`;
    if (mode === 'item') return `$expr:item:${body}`;
    if (mode === 'flag') return `$expr:flag:${body}`;
    if (mode === 'expr') return `$expr:${body}`;
    return body;
}

/** `ObjectMoveType` 常量（与 `packages-user/data-common/src/common/mover.ts` 保持一致） */
const MOVE_TYPE_DIR = 0;
const MOVE_TYPE_DIR_FACE = 1;
const MOVE_TYPE_SPEED = 2;
const MOVE_TYPE_FACE = 3;
const MOVE_TYPE_SPECIAL = 4;
const MOVE_TYPE_ANIM_DIR = 5;
const MOVE_TYPE_TELEPORT = 6;
const MOVE_TYPE_JUMP = 7;

/** `FaceDirection` 数值常量 */
const DIR_UP = 2;
const DIR_RIGHT = 6;
const DIR_DOWN = 4;
const DIR_LEFT = 8;

const DIR_ARROW: Readonly<Record<number, string>> = {
    [DIR_UP]: '↑',
    [DIR_RIGHT]: '→',
    [DIR_DOWN]: '↓',
    [DIR_LEFT]: '←'
};

const DIR_OPTIONS = [
    { value: DIR_UP, label: '上 (↑)' },
    { value: DIR_DOWN, label: '下 (↓)' },
    { value: DIR_LEFT, label: '左 (←)' },
    { value: DIR_RIGHT, label: '右 (→)' }
];

const SPECIAL_STEP_OPTIONS = [
    { value: 0, label: '前进' },
    { value: 1, label: '后退' },
    { value: 2, label: '左转' },
    { value: 3, label: '右转' },
    { value: 4, label: '反转' }
];

const ANIM_DIR_OPTIONS = [
    { value: 0, label: '跟随移动' },
    { value: 1, label: '固定当前' }
];

interface IEditableMoveStep {
    readonly type: number;
    readonly move?: number;
    readonly face?: number;
    readonly value?: number;
    readonly direction?: number;
    readonly dir?: number;
    readonly x?: number;
    readonly y?: number;
    readonly rel?: boolean;
}

function toFiniteNumber(val: string | number | null, fallback: number): number {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim().length > 0) {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStepsArray(raw: unknown): readonly IEditableMoveStep[] | null {
    if (typeof raw !== 'string') return [];
    const trimmed = raw.trim();
    if (trimmed.length === 0) return [];
    if (trimmed.startsWith('$expr:')) return null;
    const parsed = parseTableText(trimmed).value;
    if (!Array.isArray(parsed)) return null;
    const steps: IEditableMoveStep[] = [];
    for (const item of parsed) {
        if (!isRecord(item) || typeof item.type !== 'number') return null;
        steps.push(item as unknown as IEditableMoveStep);
    }
    return steps;
}

function formatSingleMoveStep(step: IEditableMoveStep): string {
    switch (step.type) {
        case MOVE_TYPE_DIR:
            return DIR_ARROW[step.move ?? DIR_DOWN] ?? '?';
        case MOVE_TYPE_DIR_FACE:
            return `${DIR_ARROW[step.move ?? DIR_DOWN] ?? '?'}(面${DIR_ARROW[step.face ?? DIR_DOWN] ?? '?'})`;
        case MOVE_TYPE_SPEED:
            return `速${step.value ?? 100}`;
        case MOVE_TYPE_FACE:
            return `朝${DIR_ARROW[step.value ?? DIR_DOWN] ?? '?'}`;
        case MOVE_TYPE_SPECIAL: {
            const label =
                SPECIAL_STEP_OPTIONS.find(o => o.value === step.direction)
                    ?.label ?? '特';
            return label;
        }
        case MOVE_TYPE_ANIM_DIR:
            return step.dir === 1 ? '锁动画' : '跟动画';
        case MOVE_TYPE_TELEPORT:
            return `瞬(${step.x ?? 0},${step.y ?? 0})`;
        case MOVE_TYPE_JUMP:
            return `跳(${step.x ?? 0},${step.y ?? 0})`;
        default:
            return '步';
    }
}

/**
 * 将移动步 JSON 字符串摘要为易读短文案
 */
export function summarizeMoveSteps(raw: unknown): string {
    if (typeof raw === 'string' && raw.trim().startsWith('$expr:')) {
        return raw.trim();
    }
    const steps = parseStepsArray(raw);
    if (steps === null) return '自定义 JSON (点击编辑)';
    if (steps.length === 0) return '空路径 (点击编辑)';
    const tokens = steps.slice(0, 8).map(formatSingleMoveStep);
    const suffix =
        steps.length > 8
            ? ` ... 共 ${steps.length} 步`
            : ` (${steps.length} 步)`;
    return `${tokens.join(' ')}${suffix}`;
}

//#endregion

//#region 目录数据加载与缓存

function toPublicAssetUrl(filePath: string): string {
    const normalized = filePath.replace(/\\/g, '/');
    if (normalized.startsWith('public/')) {
        return `/${normalized.slice('public/'.length)}`;
    }
    return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

async function loadEventCatalog(
    fs: IEditorFileSystem,
    getTileGroups: () => Promise<readonly IMapTileGroup[]>
): Promise<IEventCatalogSnapshot> {
    const [
        exprText,
        coreText,
        clientText,
        enemyText,
        itemText,
        tileText,
        audioText,
        textureText,
        animText,
        fontText,
        eventsListText,
        floors,
        tileGroups
    ] = await Promise.all([
        fs.readFile(EVENT_EXPR_FILE_PATH).catch(() => ''),
        fs.readFile(CORE_CONFIG_PATH).catch(() => ''),
        fs.readFile(CLIENT_CONFIG_PATH).catch(() => ''),
        fs.readFile(ENEMY_TABLE_PATH).catch(() => ''),
        fs.readFile(ITEM_TABLE_PATH).catch(() => ''),
        fs.readFile(TILE_TABLE_PATH).catch(() => ''),
        fs.readFile(AUDIO_LIST_PATH).catch(() => ''),
        fs.readFile(TEXTURE_LIST_PATH).catch(() => ''),
        fs.readFile(ANIMATION_LIST_PATH).catch(() => ''),
        fs.readFile(FONT_LIST_PATH).catch(() => ''),
        fs.readFile(EVENTS_LIST_PATH).catch(() => ''),
        loadFloorList(fs).catch(() => []),
        getTileGroups().catch(() => [] as readonly IMapTileGroup[])
    ]);

    const expressions = parseEventExpressionKeys(exprText);

    const heroAttrs: { key: string; label: string }[] = [];
    const seenAttrKeys = new Set<string>();
    const equipSlots: { index: number; name: string }[] = [];
    const shops: { id: string; name: string }[] = [];
    const coreParsed = parseTableText(coreText).value;
    if (isRecord(coreParsed) && isRecord(coreParsed.init)) {
        const hero = coreParsed.init.hero;
        if (isRecord(hero)) {
            const attrSource = isRecord(hero.attribute)
                ? hero.attribute
                : isRecord(hero.attr)
                  ? hero.attr
                  : null;
            if (attrSource) {
                for (const key of Object.keys(attrSource)) {
                    if (seenAttrKeys.has(key)) continue;
                    seenAttrKeys.add(key);
                    const cn = HERO_ATTR_LABELS[key];
                    heroAttrs.push({
                        key,
                        label: cn ? `${cn} (${key})` : key
                    });
                }
            }
            if (Array.isArray(hero.equipSlots)) {
                hero.equipSlots.forEach((slotName, idx) => {
                    if (typeof slotName === 'string') {
                        equipSlots.push({ index: idx, name: slotName });
                    }
                });
            }
        }
        if (Array.isArray(coreParsed.init.shop)) {
            for (const row of coreParsed.init.shop) {
                if (!isRecord(row) || typeof row.id !== 'string') continue;
                const name =
                    typeof row.name === 'string' && row.name.length > 0
                        ? row.name
                        : row.id;
                shops.push({ id: row.id, name });
            }
        }
    }
    if (heroAttrs.length === 0) {
        for (const [key, cn] of Object.entries(HERO_ATTR_LABELS)) {
            if (key === 'x' || key === 'y' || key === 'floorId') continue;
            seenAttrKeys.add(key);
            heroAttrs.push({ key, label: `${cn} (${key})` });
        }
    }

    const tileIdByNum = new Map<number, string>();
    const tileNumById = new Map<string, number>();
    const rawTiles: { num: number; id: string }[] = [];
    const tileParsed = parseTableText(tileText).value;
    if (Array.isArray(tileParsed)) {
        for (const row of tileParsed) {
            if (
                isRecord(row) &&
                typeof row.num === 'number' &&
                typeof row.id === 'string'
            ) {
                tileIdByNum.set(row.num, row.id);
                if (!tileNumById.has(row.id)) {
                    tileNumById.set(row.id, row.num);
                }
                rawTiles.push({ num: row.num, id: row.id });
            }
        }
    }

    const nameByNum = new Map<number, string>();
    const enemies: IEventItemOption[] = [];
    const enemyParsed = parseTableText(enemyText).value;
    if (Array.isArray(enemyParsed)) {
        for (const row of enemyParsed) {
            if (!isRecord(row) || typeof row.num !== 'number') continue;
            const id = tileIdByNum.get(row.num) ?? String(row.num);
            const attrObj = isRecord(row.attribute) ? row.attribute : null;
            const name =
                attrObj &&
                typeof attrObj.name === 'string' &&
                attrObj.name.length > 0
                    ? attrObj.name
                    : id;
            nameByNum.set(row.num, name);
            enemies.push({ id, name, num: row.num });
        }
    }

    const items: IEventItemOption[] = [];
    const itemParsed = parseTableText(itemText).value;
    if (Array.isArray(itemParsed)) {
        for (const row of itemParsed) {
            if (!isRecord(row) || typeof row.num !== 'number') continue;
            const id = tileIdByNum.get(row.num) ?? String(row.num);
            const name =
                typeof row.name === 'string' && row.name.length > 0
                    ? row.name
                    : id;
            nameByNum.set(row.num, name);
            items.push({ id, name, num: row.num });
        }
    }

    const tiles: IEventTileOption[] = rawTiles.map(t => ({
        id: t.id,
        num: t.num,
        name: nameByNum.get(t.num) ?? t.id
    }));

    const bgmList: string[] = [];
    const soundList: string[] = [];
    const audioParsed = parseTableText(audioText).value;
    if (Array.isArray(audioParsed)) {
        for (const row of audioParsed) {
            if (!isRecord(row) || typeof row.source !== 'string') continue;
            if (row.type === 0) {
                bgmList.push(row.source);
            } else {
                soundList.push(row.source);
            }
        }
    }

    const images: string[] = [];
    const seenImages = new Set<string>();
    const textureParsed = parseTableText(textureText).value;
    if (isRecord(textureParsed) && Array.isArray(textureParsed.textures)) {
        for (const row of textureParsed.textures) {
            if (
                isRecord(row) &&
                row.type === 'image' &&
                typeof row.source === 'string' &&
                !seenImages.has(row.source)
            ) {
                seenImages.add(row.source);
                images.push(row.source);
            }
        }
        for (const row of textureParsed.textures) {
            if (
                isRecord(row) &&
                typeof row.source === 'string' &&
                !seenImages.has(row.source)
            ) {
                seenImages.add(row.source);
                images.push(row.source);
            }
        }
    }

    const animationsParsed = parseTableText(animText).value;
    const animations = Array.isArray(animationsParsed)
        ? animationsParsed.filter((s): s is string => typeof s === 'string')
        : [];

    const fontsParsed = parseTableText(fontText).value;
    const fonts = Array.isArray(fontsParsed)
        ? fontsParsed.filter((s): s is string => typeof s === 'string')
        : [];

    const heroIcons: string[] = [];
    const seenHeroIcons = new Set<string>();
    const clientParsed = parseTableText(clientText).value;
    if (isRecord(clientParsed)) {
        if (
            typeof clientParsed.heroImage === 'string' &&
            clientParsed.heroImage.length > 0
        ) {
            seenHeroIcons.add(clientParsed.heroImage);
            heroIcons.push(clientParsed.heroImage);
        }
        if (Array.isArray(clientParsed.heroImages)) {
            for (const item of clientParsed.heroImages) {
                if (
                    typeof item === 'string' &&
                    item.length > 0 &&
                    !seenHeroIcons.has(item)
                ) {
                    seenHeroIcons.add(item);
                    heroIcons.push(item);
                }
            }
        }
    }

    const events: { id: string; group: string }[] = [];
    const eventGroupsParsed = parseTableText(eventsListText).value;
    const eventGroupNames = Array.isArray(eventGroupsParsed)
        ? eventGroupsParsed.filter((s): s is string => typeof s === 'string')
        : ['common'];
    const sortedGroupNames = [
        ...eventGroupNames.filter(g => g === 'common'),
        ...eventGroupNames.filter(g => g !== 'common')
    ];
    const eventGroupContents = await Promise.all(
        sortedGroupNames.map(async group => {
            const raw = await fs
                .readFile(`${EVENTS_DIR}/${group}.jsonc`)
                .catch(() => '');
            const parsed = parseTableText(raw).value;
            const ids = isRecord(parsed) ? Object.keys(parsed) : [];
            return { group, ids };
        })
    );
    for (const item of eventGroupContents) {
        for (const id of item.ids) {
            events.push({ id, group: item.group });
        }
    }

    const tileThumbByNum = new Map<number, ITileSpriteInfo>();
    for (const group of tileGroups) {
        const cellW = group.cellWidth;
        const cellH = group.cellHeight;
        for (const tile of group.tiles) {
            if (tileThumbByNum.has(tile.number)) continue;
            tileThumbByNum.set(tile.number, {
                imagePath: group.imagePath,
                x: tile.column * cellW,
                y: tile.row * cellH,
                width: cellW,
                height: cellH
            });
        }
    }

    return {
        expressions,
        heroAttrs,
        tiles,
        enemies,
        items,
        floors,
        bgmList,
        soundList,
        images,
        animations,
        fonts,
        shops,
        events,
        heroIcons,
        equipSlots,
        tileNumById,
        tileThumbByNum
    };
}

function renderSmallTileIcon(
    sprite: ITileSpriteInfo | undefined
): ReactElement | null {
    if (!sprite) return null;
    const size = 16;
    const scale = Math.min(size / sprite.width, size / sprite.height);
    const outerStyle: CSSProperties = {
        display: 'inline-flex',
        width: size,
        height: size,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        verticalAlign: 'middle'
    };
    const innerStyle: CSSProperties = {
        width: sprite.width,
        height: sprite.height,
        flexShrink: 0,
        backgroundImage: `url(${toPublicAssetUrl(sprite.imagePath)})`,
        backgroundPosition: `-${sprite.x}px -${sprite.y}px`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        transform: `scale(${scale})`,
        transformOrigin: 'center center'
    };
    return createElement(
        'span',
        { style: outerStyle },
        createElement('span', { style: innerStyle })
    );
}

//#endregion

//#region 真实地图可视化选点弹窗

interface IMapPickerOpenOptions extends IPointSelectOpenRequest {
    readonly allowFloorOnly?: boolean;
}

interface IMapPickerResult extends IPointSelectResult {
    readonly floorOnly?: boolean;
}

async function loadFloorList(
    fs: IEditorFileSystem
): Promise<readonly { readonly id: string; readonly title: string }[]> {
    const listText = await fs.readFile(MAP_LIST_PATH).catch(() => '[]');
    const parsed = parseTableText(listText).value;
    const ids = Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    const results: { id: string; title: string }[] = [];
    for (const id of ids) {
        const rawText = await fs
            .readFile(`${MAP_DIR}/${id}.jsonc`)
            .catch(() => '');
        const mapObj = parseTableText(rawText).value;
        const title =
            isRecord(mapObj) &&
            typeof mapObj.title === 'string' &&
            mapObj.title.length > 0
                ? mapObj.title
                : id;
        results.push({ id, title });
    }
    return results;
}

async function loadTileNumById(
    fs: IEditorFileSystem
): Promise<ReadonlyMap<string, number>> {
    const raw = await fs.readFile(TILE_TABLE_PATH).catch(() => '');
    const parsed = parseTableText(raw).value;
    const map = new Map<string, number>();
    if (Array.isArray(parsed)) {
        for (const row of parsed) {
            if (
                isRecord(row) &&
                typeof row.num === 'number' &&
                typeof row.id === 'string' &&
                !map.has(row.id)
            ) {
                map.set(row.id, row.num);
            }
        }
    }
    return map;
}

async function loadFloorPreview(
    fs: IEditorFileSystem,
    floorId: string,
    tileNumById: ReadonlyMap<string, number>
): Promise<IMapFloorPreviewData | null> {
    const rawText = await fs
        .readFile(`${MAP_DIR}/${floorId}.jsonc`)
        .catch(() => '');
    const mapObj = parseTableText(rawText).value;
    if (!isRecord(mapObj)) return null;
    const width =
        typeof mapObj.width === 'number' && mapObj.width > 0
            ? Math.floor(mapObj.width)
            : 13;
    const title =
        typeof mapObj.title === 'string' && mapObj.title.length > 0
            ? mapObj.title
            : floorId;

    let defaultGround = 0;
    if (typeof mapObj.defaultGround === 'number') {
        defaultGround = mapObj.defaultGround;
    } else if (typeof mapObj.defaultGround === 'string') {
        defaultGround = tileNumById.get(mapObj.defaultGround) ?? 0;
    }

    const layers: { name: string; data: number[] }[] = [];
    let maxLayerLen = 0;
    const aliasMap = isRecord(mapObj.layerAlias) ? mapObj.layerAlias : null;

    if (isRecord(mapObj.map)) {
        const numericKeys = Object.keys(mapObj.map)
            .map(k => ({ raw: k, z: Number(k) }))
            .filter(item => Number.isFinite(item.z))
            .sort((a, b) => a.z - b.z);
        for (const item of numericKeys) {
            const rawLayer = mapObj.map[item.raw];
            if (!Array.isArray(rawLayer)) continue;
            const flat: number[] = [];
            for (const cell of rawLayer) {
                if (Array.isArray(cell)) {
                    for (const sub of cell) {
                        flat.push(typeof sub === 'number' ? sub : 0);
                    }
                } else {
                    flat.push(typeof cell === 'number' ? cell : 0);
                }
            }
            if (flat.length > maxLayerLen) maxLayerLen = flat.length;
            const alias = aliasMap?.[item.raw];
            const name =
                typeof alias === 'string' && alias.length > 0
                    ? alias
                    : item.z === 0
                      ? 'event'
                      : `z${item.raw}`;
            layers.push({ name, data: flat });
        }
    } else if (isRecord(mapObj.layers)) {
        const orderedNames = ['bg', 'bg2', 'event', 'fg', 'fg2'];
        const seen = new Set<string>();
        for (const name of [...orderedNames, ...Object.keys(mapObj.layers)]) {
            if (seen.has(name)) continue;
            seen.add(name);
            const rawLayer = mapObj.layers[name];
            if (!Array.isArray(rawLayer)) continue;
            const flat: number[] = [];
            for (const row of rawLayer) {
                if (Array.isArray(row)) {
                    for (const cell of row) {
                        flat.push(typeof cell === 'number' ? cell : 0);
                    }
                } else if (typeof row === 'number') {
                    flat.push(row);
                }
            }
            if (flat.length > maxLayerLen) maxLayerLen = flat.length;
            layers.push({ name, data: flat });
        }
    }

    const height =
        typeof mapObj.height === 'number' && mapObj.height > 0
            ? Math.floor(mapObj.height)
            : maxLayerLen > 0
              ? Math.max(1, Math.ceil(maxLayerLen / width))
              : 13;

    return { id: floorId, title, width, height, defaultGround, layers };
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

interface IRealMapPointModalProps {
    readonly fs: IEditorFileSystem;
    readonly getTileGroups: () => Promise<readonly IMapTileGroup[]>;
    readonly request: IMapPickerOpenOptions;
    readonly onResolve: (result: IMapPickerResult | null) => void;
}

function RealMapPointModal(props: IRealMapPointModalProps): ReactElement {
    const { fs, getTileGroups, request, onResolve } = props;
    const [floors, setFloors] = useState<
        readonly { readonly id: string; readonly title: string }[]
    >([]);
    const [selectedFloor, setSelectedFloor] = useState<string>(
        request.floorId ?? ''
    );
    const [floorData, setFloorData] = useState<IMapFloorPreviewData | null>(
        null
    );
    const [tileMap, setTileMap] = useState<
        ReadonlyMap<number, ITileSpriteInfo>
    >(new Map());
    const [tileIdMap, setTileIdMap] = useState<ReadonlyMap<number, string>>(
        new Map()
    );
    const [tileNumById, setTileNumById] = useState<ReadonlyMap<string, number>>(
        new Map()
    );
    const [pickedX, setPickedX] = useState<number>(request.x ?? 0);
    const [pickedY, setPickedY] = useState<number>(request.y ?? 0);
    const [hasCoord, setHasCoord] = useState<boolean>(
        request.x !== undefined && request.y !== undefined
    );
    const [floorOnly, setFloorOnly] = useState<boolean>(
        request.allowFloorOnly === true &&
            request.x === undefined &&
            request.y === undefined
    );
    const [hoverCell, setHoverCell] = useState<{
        readonly x: number;
        readonly y: number;
        readonly tileNum: number;
    } | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const imageCacheRef = useRef<Map<string, HTMLImageElement | null>>(
        new Map()
    );

    useEffect(() => {
        let disposed = false;
        void (async () => {
            const [list, groups, numById] = await Promise.all([
                loadFloorList(fs),
                getTileGroups().catch(() => [] as readonly IMapTileGroup[]),
                loadTileNumById(fs)
            ]);
            if (disposed) return;
            setFloors(list);
            setTileNumById(numById);
            if (!request.floorId && list.length > 0) {
                setSelectedFloor(list[0].id);
            }
            const spriteMap = new Map<number, ITileSpriteInfo>();
            const idMap = new Map<number, string>();
            for (const group of groups) {
                const cellW = group.cellWidth;
                const cellH = group.cellHeight;
                for (const tile of group.tiles) {
                    if (!spriteMap.has(tile.number)) {
                        spriteMap.set(tile.number, {
                            imagePath: group.imagePath,
                            x: tile.column * cellW,
                            y: tile.row * cellH,
                            width: cellW,
                            height: cellH
                        });
                        idMap.set(tile.number, tile.name ?? `#${tile.number}`);
                    }
                }
            }
            setTileMap(spriteMap);
            setTileIdMap(idMap);
        })();
        return () => {
            disposed = true;
        };
    }, [fs, getTileGroups, request.floorId]);

    useEffect(() => {
        if (!selectedFloor) {
            setFloorData(null);
            return;
        }
        let disposed = false;
        void loadFloorPreview(fs, selectedFloor, tileNumById).then(data => {
            if (!disposed) setFloorData(data);
        });
        return () => {
            disposed = true;
        };
    }, [fs, selectedFloor, tileNumById]);

    const cellSize = useMemo(() => {
        if (!floorData) return 32;
        const maxSide = Math.max(floorData.width, floorData.height);
        if (maxSide <= 13) return 32;
        if (maxSide <= 20) return 26;
        return Math.max(16, Math.floor(480 / maxSide));
    }, [floorData]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !floorData) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let cancelled = false;
        const draw = async (): Promise<void> => {
            const w = floorData.width;
            const h = floorData.height;
            canvas.width = w * cellSize;
            canvas.height = h * cellSize;
            ctx.imageSmoothingEnabled = false;
            ctx.fillStyle = '#181818';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // 预加载本层用到的所有贴图
            const neededUrls = new Set<string>();
            const collectSprite = (num: number): void => {
                if (num <= 0) return;
                const info = tileMap.get(num);
                if (info) neededUrls.add(toPublicAssetUrl(info.imagePath));
            };
            collectSprite(floorData.defaultGround);
            for (const layer of floorData.layers) {
                for (const num of layer.data) collectSprite(num);
            }
            const missing = [...neededUrls].filter(
                url => !imageCacheRef.current.has(url)
            );
            if (missing.length > 0) {
                const loaded = await Promise.all(
                    missing.map(
                        async url => [url, await loadHtmlImage(url)] as const
                    )
                );
                for (const [url, img] of loaded) {
                    imageCacheRef.current.set(url, img);
                }
            }
            if (cancelled) return;

            const drawTile = (num: number, gx: number, gy: number): void => {
                if (num <= 0) return;
                const info = tileMap.get(num);
                if (!info) return;
                const img = imageCacheRef.current.get(
                    toPublicAssetUrl(info.imagePath)
                );
                if (!img) return;
                ctx.drawImage(
                    img,
                    info.x,
                    info.y,
                    info.width,
                    info.height,
                    gx * cellSize,
                    gy * cellSize,
                    cellSize,
                    cellSize
                );
            };

            if (floorData.defaultGround > 0) {
                for (let gy = 0; gy < h; gy += 1) {
                    for (let gx = 0; gx < w; gx += 1) {
                        drawTile(floorData.defaultGround, gx, gy);
                    }
                }
            }

            for (const layer of floorData.layers) {
                for (let gy = 0; gy < h; gy += 1) {
                    for (let gx = 0; gx < w; gx += 1) {
                        const num = layer.data[gy * w + gx] ?? 0;
                        if (num > 0) drawTile(num, gx, gy);
                    }
                }
            }

            // 网格线
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.lineWidth = 1;
            for (let gx = 0; gx <= w; gx += 1) {
                ctx.beginPath();
                ctx.moveTo(gx * cellSize + 0.5, 0);
                ctx.lineTo(gx * cellSize + 0.5, h * cellSize);
                ctx.stroke();
            }
            for (let gy = 0; gy <= h; gy += 1) {
                ctx.beginPath();
                ctx.moveTo(0, gy * cellSize + 0.5);
                ctx.lineTo(w * cellSize, gy * cellSize + 0.5);
                ctx.stroke();
            }

            // 悬停高亮
            if (hoverCell) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
                ctx.lineWidth = 2;
                ctx.strokeRect(
                    hoverCell.x * cellSize + 1,
                    hoverCell.y * cellSize + 1,
                    cellSize - 2,
                    cellSize - 2
                );
            }

            // 选中高亮
            if (hasCoord && !floorOnly) {
                ctx.strokeStyle = '#faad14';
                ctx.lineWidth = 2.5;
                ctx.strokeRect(
                    pickedX * cellSize + 1.5,
                    pickedY * cellSize + 1.5,
                    cellSize - 3,
                    cellSize - 3
                );
                ctx.fillStyle = 'rgba(250, 173, 20, 0.22)';
                ctx.fillRect(
                    pickedX * cellSize,
                    pickedY * cellSize,
                    cellSize,
                    cellSize
                );
            }
        };

        void draw();
        return () => {
            cancelled = true;
        };
    }, [
        floorData,
        tileMap,
        cellSize,
        pickedX,
        pickedY,
        hasCoord,
        floorOnly,
        hoverCell
    ]);

    const readEventTileAt = (gx: number, gy: number): number => {
        if (!floorData) return 0;
        const idx = gy * floorData.width + gx;
        const eventLayer = floorData.layers.find(l => l.name === 'event');
        if (eventLayer && (eventLayer.data[idx] ?? 0) > 0) {
            return eventLayer.data[idx] ?? 0;
        }
        for (let i = floorData.layers.length - 1; i >= 0; i -= 1) {
            const tileNum = floorData.layers[i].data[idx] ?? 0;
            if (tileNum > 0) return tileNum;
        }
        return 0;
    };

    const resolveCellFromMouse = (
        event: React.MouseEvent<HTMLCanvasElement>
    ): { x: number; y: number } | null => {
        if (!floorData) return null;
        const rect = event.currentTarget.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        const gx = Math.floor(
            ((event.clientX - rect.left) / rect.width) * floorData.width
        );
        const gy = Math.floor(
            ((event.clientY - rect.top) / rect.height) * floorData.height
        );
        if (
            gx < 0 ||
            gy < 0 ||
            gx >= floorData.width ||
            gy >= floorData.height
        ) {
            return null;
        }
        return { x: gx, y: gy };
    };

    const handleConfirm = (): void => {
        if (request.allowFloorOnly && floorOnly) {
            onResolve({
                x: 0,
                y: 0,
                floorId: selectedFloor,
                floorOnly: true
            });
            return;
        }
        onResolve({
            x: pickedX,
            y: pickedY,
            ...(request.requiresFloorId ? { floorId: selectedFloor } : {})
        });
    };

    const hoverTileText = hoverCell
        ? `悬停: (${hoverCell.x}, ${hoverCell.y})${hoverCell.tileNum > 0 ? ` [${tileIdMap.get(hoverCell.tileNum) ?? `#${hoverCell.tileNum}`}]` : ''}`
        : '点击地图格子选择坐标';

    const footerButtons: ReactElement[] = [
        createElement(
            Button,
            { key: 'cancel', onClick: () => onResolve(null) },
            '取消'
        )
    ];
    if (request.allowClear) {
        footerButtons.unshift(
            createElement(
                Button,
                {
                    key: 'clear',
                    danger: true,
                    onClick: () => onResolve({ x: 0, y: 0, cleared: true })
                },
                '清空坐标'
            )
        );
    }
    footerButtons.push(
        createElement(
            Button,
            {
                key: 'ok',
                type: 'primary',
                disabled:
                    request.requiresFloorId === true &&
                    request.allowFloorOnly === true &&
                    selectedFloor.length === 0,
                onClick: handleConfirm
            },
            '确定'
        )
    );

    return createElement(
        Modal,
        {
            open: true,
            title: request.title,
            width: 560,
            maskClosable: false,
            onCancel: () => onResolve(null),
            footer: footerButtons
        },
        createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap'
                    }
                },
                createElement('span', { style: { fontSize: 12 } }, '参考楼层:'),
                createElement(Select, {
                    size: 'small',
                    showSearch: true,
                    style: { width: 220 },
                    value: selectedFloor || undefined,
                    placeholder: '选择楼层',
                    options: floors.map(f => ({
                        value: f.id,
                        label: `${f.id} - ${f.title}`
                    })),
                    onChange: (val: unknown) => {
                        if (typeof val === 'string') setSelectedFloor(val);
                    }
                }),
                request.requiresFloorId
                    ? createElement(
                          'span',
                          { style: { fontSize: 11, color: '#8c8c8c' } },
                          '确认后将同步写入所选楼层 ID'
                      )
                    : createElement(
                          'span',
                          { style: { fontSize: 11, color: '#8c8c8c' } },
                          '仅回填 (X, Y) 坐标'
                      )
            ),
            createElement(
                'div',
                {
                    style: {
                        maxHeight: 420,
                        overflow: 'auto',
                        display: 'flex',
                        justifyContent: 'center',
                        background: '#111',
                        padding: 8,
                        borderRadius: 6
                    }
                },
                createElement('canvas', {
                    ref: canvasRef,
                    style: { cursor: 'crosshair', display: 'block' },
                    onMouseMove: (e: React.MouseEvent<HTMLCanvasElement>) => {
                        const cell = resolveCellFromMouse(e);
                        if (!cell) {
                            setHoverCell(null);
                            return;
                        }
                        setHoverCell({
                            x: cell.x,
                            y: cell.y,
                            tileNum: readEventTileAt(cell.x, cell.y)
                        });
                    },
                    onMouseLeave: () => setHoverCell(null),
                    onClick: (e: React.MouseEvent<HTMLCanvasElement>) => {
                        const cell = resolveCellFromMouse(e);
                        if (!cell) return;
                        setPickedX(cell.x);
                        setPickedY(cell.y);
                        setHasCoord(true);
                        setFloorOnly(false);
                    }
                })
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap'
                    }
                },
                createElement(
                    'div',
                    {
                        style: { display: 'flex', alignItems: 'center', gap: 6 }
                    },
                    createElement('span', { style: { fontSize: 12 } }, 'X:'),
                    createElement(InputNumber, {
                        size: 'small',
                        style: { width: 68 },
                        value: pickedX,
                        disabled: floorOnly,
                        onChange: (v: string | number | null) => {
                            const num = toFiniteNumber(v, Number.NaN);
                            if (Number.isFinite(num)) {
                                setPickedX(Math.floor(num));
                                setHasCoord(true);
                            }
                        }
                    }),
                    createElement('span', { style: { fontSize: 12 } }, 'Y:'),
                    createElement(InputNumber, {
                        size: 'small',
                        style: { width: 68 },
                        value: pickedY,
                        disabled: floorOnly,
                        onChange: (v: string | number | null) => {
                            const num = toFiniteNumber(v, Number.NaN);
                            if (Number.isFinite(num)) {
                                setPickedY(Math.floor(num));
                                setHasCoord(true);
                            }
                        }
                    }),
                    request.allowFloorOnly
                        ? createElement(
                              Checkbox,
                              {
                                  checked: floorOnly,
                                  onChange: e => setFloorOnly(e.target.checked)
                              },
                              '仅指定楼层(按楼梯自动落点)'
                          )
                        : null
                ),
                createElement(
                    'span',
                    { style: { fontSize: 12, color: '#595959' } },
                    hoverTileText
                )
            )
        )
    );
}

function openRealMapPointPicker(
    fs: IEditorFileSystem,
    getTileGroups: () => Promise<readonly IMapTileGroup[]>,
    request: IMapPickerOpenOptions
): Promise<IMapPickerResult | null> {
    return new Promise(resolve => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);
        let settled = false;
        const cleanup = (result: IMapPickerResult | null): void => {
            if (settled) return;
            settled = true;
            root.unmount();
            host.remove();
            resolve(result);
        };
        root.render(
            createElement(RealMapPointModal, {
                fs,
                getTileGroups,
                request,
                onResolve: cleanup
            })
        );
    });
}

//#endregion

//#region 复合类型目标与表达式控件

function TypedTargetControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
    readonly loadCatalog: () => Promise<IEventCatalogSnapshot>;
}): ReactElement {
    const { renderProps, loadCatalog } = props;
    const parsed = parseTypedTargetValue(renderProps.value);
    const [catalog, setCatalog] = useState<IEventCatalogSnapshot | null>(null);
    const [exprSearch, setExprSearch] = useState('');

    useEffect(() => {
        let disposed = false;
        void loadCatalog().then(snap => {
            if (!disposed) setCatalog(snap);
        });
        return () => {
            disposed = true;
        };
    }, [loadCatalog]);

    const handleModeChange = (nextMode: TypedTargetMode): void => {
        let nextBody = parsed.body;
        if (nextMode === 'status') {
            const firstAttr = catalog?.heroAttrs[0]?.key ?? 'hp';
            if (parsed.mode !== 'status') nextBody = firstAttr;
        } else if (nextMode === 'item') {
            const firstItem = catalog?.items[0]?.id ?? 'yellowKey';
            if (parsed.mode !== 'item') nextBody = firstItem;
        } else if (nextMode === 'expr') {
            const firstExpr = catalog?.expressions[0] ?? '';
            if (parsed.mode !== 'expr') nextBody = firstExpr;
        }
        renderProps.onChange(formatTypedTargetValue(nextMode, nextBody));
    };

    const handleBodyChange = (nextBody: string): void => {
        renderProps.onChange(formatTypedTargetValue(parsed.mode, nextBody));
    };

    let rightControl: ReactElement;
    if (parsed.mode === 'status') {
        const attrOptions = (catalog?.heroAttrs ?? []).map(a => ({
            value: a.key,
            label: a.label
        }));
        rightControl = createElement(Select, {
            size: 'small',
            showSearch: true,
            style: { flex: 1, minWidth: 0 },
            value: parsed.body || undefined,
            placeholder: '选择属性',
            options: attrOptions,
            onChange: (val: unknown) =>
                handleBodyChange(typeof val === 'string' ? val : '')
        });
    } else if (parsed.mode === 'item') {
        const itemOptions = (catalog?.items ?? []).map(item => ({
            value: item.id,
            label: createElement(
                'span',
                {
                    style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5
                    }
                },
                renderSmallTileIcon(catalog?.tileThumbByNum.get(item.num)),
                createElement('span', null, `${item.name} (${item.id})`)
            ),
            searchText: `${item.name} ${item.id} ${item.num}`.toLowerCase()
        }));
        rightControl = createElement(Select, {
            size: 'small',
            showSearch: true,
            optionFilterProp: 'searchText',
            style: { flex: 1, minWidth: 0 },
            value: parsed.body || undefined,
            placeholder: '选择道具',
            options: itemOptions,
            onChange: (val: unknown) =>
                handleBodyChange(typeof val === 'string' ? val : '')
        });
    } else if (parsed.mode === 'expr') {
        const exprs = catalog?.expressions ?? [];
        const trimmed = exprSearch.trim();
        const opts = exprs.map(key => ({ value: key, label: key }));
        if (trimmed.length > 0 && !exprs.includes(trimmed)) {
            opts.push({ value: trimmed, label: `使用「${trimmed}」` });
        }
        rightControl = createElement(Select, {
            size: 'small',
            showSearch: true,
            style: { flex: 1, minWidth: 0 },
            value: parsed.body || undefined,
            placeholder: '选择表达式',
            options: opts,
            onSearch: (val: string) => setExprSearch(val),
            onChange: (val: unknown) =>
                handleBodyChange(typeof val === 'string' ? val : '')
        });
    } else {
        rightControl = createElement(Input, {
            size: 'small',
            style: { flex: 1, minWidth: 0 },
            value: parsed.body,
            placeholder:
                parsed.mode === 'flag' ? '输入 Flag 键名' : '原始目标键名',
            onChange: e => handleBodyChange(e.target.value)
        });
    }

    return createElement(
        'span',
        {
            style: {
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                width: '100%'
            }
        },
        createElement(Select, {
            size: 'small',
            style: { width: 104, flexShrink: 0 },
            value: parsed.mode,
            options: [
                { value: 'status', label: '勇士状态' },
                { value: 'item', label: '道具数量' },
                { value: 'flag', label: '变量' },
                { value: 'expr', label: '表达式' },
                { value: 'raw', label: '原始' }
            ],
            onChange: (val: unknown) => {
                if (typeof val === 'string') {
                    handleModeChange(val as TypedTargetMode);
                }
            }
        }),
        rightControl
    );
}

function ExprValueControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
    readonly loadCatalog: () => Promise<IEventCatalogSnapshot>;
}): ReactElement {
    const { renderProps, loadCatalog } = props;
    const parsed = parseExprValue(renderProps.value);
    const [catalog, setCatalog] = useState<IEventCatalogSnapshot | null>(null);
    const [searchText, setSearchText] = useState('');

    useEffect(() => {
        let disposed = false;
        void loadCatalog().then(snap => {
            if (!disposed) setCatalog(snap);
        });
        return () => {
            disposed = true;
        };
    }, [loadCatalog]);

    const handleModeChange = (nextMode: ExprValueMode): void => {
        if (nextMode === 'status') {
            const first = catalog?.heroAttrs[0]?.key ?? 'hp';
            const nextBody = parsed.mode === 'status' ? parsed.body : first;
            renderProps.onChange(formatExprValue('status', nextBody));
            return;
        }
        if (nextMode === 'item') {
            const first = catalog?.items[0]?.id ?? 'yellowKey';
            const nextBody = parsed.mode === 'item' ? parsed.body : first;
            renderProps.onChange(formatExprValue('item', nextBody));
            return;
        }
        if (nextMode === 'flag') {
            const nextBody = parsed.mode === 'flag' ? parsed.body : '';
            renderProps.onChange(formatExprValue('flag', nextBody));
            return;
        }
        if (nextMode === 'expr') {
            const first = catalog?.expressions[0] ?? '';
            const nextBody = parsed.mode === 'expr' ? parsed.body : first;
            renderProps.onChange(formatExprValue('expr', nextBody));
            return;
        }
        renderProps.onChange(
            formatExprValue(
                'literal',
                parsed.mode === 'literal' ? parsed.body : ''
            )
        );
    };

    let rightControl: ReactElement;
    if (parsed.mode === 'status') {
        const baseAttrs = catalog?.heroAttrs ?? [];
        const extraAttrs = [
            { key: 'x', label: '横坐标 X (x)' },
            { key: 'y', label: '纵坐标 Y (y)' },
            { key: 'floorId', label: '当前楼层 (floorId)' }
        ];
        const seen = new Set(baseAttrs.map(a => a.key));
        const attrOptions = [
            ...baseAttrs.map(a => ({ value: a.key, label: a.label })),
            ...extraAttrs
                .filter(a => !seen.has(a.key))
                .map(a => ({ value: a.key, label: a.label }))
        ];
        const trimmed = searchText.trim();
        if (trimmed.length > 0 && !attrOptions.some(o => o.value === trimmed)) {
            attrOptions.push({ value: trimmed, label: `使用「${trimmed}」` });
        }
        rightControl = createElement(Select, {
            size: 'small',
            showSearch: true,
            optionFilterProp: 'label',
            style: { flex: 1, minWidth: 0 },
            value: parsed.body || undefined,
            placeholder: '选择勇士状态',
            options: attrOptions,
            onSearch: (val: string) => setSearchText(val),
            onChange: (val: unknown) =>
                renderProps.onChange(
                    formatExprValue(
                        'status',
                        typeof val === 'string' ? val : ''
                    )
                )
        });
    } else if (parsed.mode === 'item') {
        const itemOptions = (catalog?.items ?? []).map(item => ({
            value: item.id,
            label: createElement(
                'span',
                {
                    style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5
                    }
                },
                renderSmallTileIcon(catalog?.tileThumbByNum.get(item.num)),
                createElement('span', null, `${item.name} (${item.id})`)
            ),
            searchText: `${item.name} ${item.id} ${item.num}`.toLowerCase()
        }));
        rightControl = createElement(Select, {
            size: 'small',
            showSearch: true,
            optionFilterProp: 'searchText',
            style: { flex: 1, minWidth: 0 },
            value: parsed.body || undefined,
            placeholder: '选择道具',
            options: itemOptions,
            onChange: (val: unknown) =>
                renderProps.onChange(
                    formatExprValue('item', typeof val === 'string' ? val : '')
                )
        });
    } else if (parsed.mode === 'flag') {
        rightControl = createElement(Input, {
            size: 'small',
            style: { flex: 1, minWidth: 0 },
            value: parsed.body,
            placeholder: '输入变量名 (Flag)',
            onChange: e =>
                renderProps.onChange(formatExprValue('flag', e.target.value))
        });
    } else if (parsed.mode === 'expr') {
        const exprs = catalog?.expressions ?? [];
        const trimmed = searchText.trim();
        const opts = exprs.map(key => ({ value: key, label: key }));
        if (trimmed.length > 0 && !exprs.includes(trimmed)) {
            opts.push({ value: trimmed, label: `使用「${trimmed}」` });
        }
        rightControl = createElement(Select, {
            size: 'small',
            showSearch: true,
            style: { flex: 1, minWidth: 0 },
            value: parsed.body || undefined,
            placeholder: '选择或输入表达式键',
            options: opts,
            onSearch: (val: string) => setSearchText(val),
            onChange: (val: unknown) =>
                renderProps.onChange(
                    formatExprValue('expr', typeof val === 'string' ? val : '')
                )
        });
    } else {
        rightControl = createElement(Input, {
            size: 'small',
            style: { flex: 1, minWidth: 0 },
            value: parsed.body,
            placeholder: renderProps.param.placeholder ?? '固定值',
            onChange: e =>
                renderProps.onChange(formatExprValue('literal', e.target.value))
        });
    }

    return createElement(
        'span',
        {
            style: {
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                width: '100%'
            }
        },
        createElement(Select, {
            size: 'small',
            style: { width: 104, flexShrink: 0 },
            value: parsed.mode,
            options: [
                { value: 'literal', label: '固定值' },
                { value: 'status', label: '勇士状态' },
                { value: 'item', label: '道具数量' },
                { value: 'flag', label: '变量' },
                { value: 'expr', label: '表达式' }
            ],
            onChange: (val: unknown) => {
                if (typeof val === 'string') {
                    handleModeChange(val as ExprValueMode);
                }
            }
        }),
        rightControl
    );
}

//#endregion

//#region 通用资源可搜索下拉控件 (resourceSelect / eventList)

interface IResourceOptionItem {
    readonly value: string;
    readonly label: ReactElement | string;
    readonly searchText: string;
}

function buildResourceOptions(
    source: ResourceSelectSource,
    catalog: IEventCatalogSnapshot | null
): IResourceOptionItem[] {
    if (source === 'layer') {
        return LAYER_OPTIONS.map(o => ({
            value: o.value,
            label: o.label,
            searchText: `${o.value} ${o.label}`.toLowerCase()
        }));
    }
    if (source === 'floorField') {
        return FLOOR_FIELD_OPTIONS.map(o => ({
            value: o.value,
            label: o.label,
            searchText: `${o.value} ${o.label}`.toLowerCase()
        }));
    }
    if (!catalog) return [];

    if (source === 'tile') {
        return catalog.tiles.map(t => {
            const text =
                t.name && t.name !== t.id
                    ? `${t.name} (${t.id} #${t.num})`
                    : `${t.id} (#${t.num})`;
            return {
                value: t.id,
                label: createElement(
                    'span',
                    {
                        style: {
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5
                        }
                    },
                    renderSmallTileIcon(catalog.tileThumbByNum.get(t.num)),
                    createElement('span', null, text)
                ),
                searchText: `${t.name} ${t.id} ${t.num}`.toLowerCase()
            };
        });
    }
    if (source === 'enemy') {
        return catalog.enemies.map(e => ({
            value: e.id,
            label: createElement(
                'span',
                {
                    style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5
                    }
                },
                renderSmallTileIcon(catalog.tileThumbByNum.get(e.num)),
                createElement('span', null, `${e.name} (${e.id} #${e.num})`)
            ),
            searchText: `${e.name} ${e.id} ${e.num}`.toLowerCase()
        }));
    }
    if (source === 'item') {
        return catalog.items.map(item => ({
            value: item.id,
            label: createElement(
                'span',
                {
                    style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5
                    }
                },
                renderSmallTileIcon(catalog.tileThumbByNum.get(item.num)),
                createElement(
                    'span',
                    null,
                    `${item.name} (${item.id} #${item.num})`
                )
            ),
            searchText: `${item.name} ${item.id} ${item.num}`.toLowerCase()
        }));
    }
    if (source === 'floor') {
        return catalog.floors.map(f => ({
            value: f.id,
            label: f.title !== f.id ? `${f.id} - ${f.title}` : f.id,
            searchText: `${f.id} ${f.title}`.toLowerCase()
        }));
    }
    if (source === 'bgm') {
        return catalog.bgmList.map(name => ({
            value: name,
            label: name,
            searchText: name.toLowerCase()
        }));
    }
    if (source === 'sound') {
        return catalog.soundList.map(name => ({
            value: name,
            label: name,
            searchText: name.toLowerCase()
        }));
    }
    if (source === 'image') {
        return catalog.images.map(name => ({
            value: name,
            label: name,
            searchText: name.toLowerCase()
        }));
    }
    if (source === 'animation') {
        return catalog.animations.map(name => ({
            value: name,
            label: name,
            searchText: name.toLowerCase()
        }));
    }
    if (source === 'font') {
        return catalog.fonts.map(name => ({
            value: name,
            label: name,
            searchText: name.toLowerCase()
        }));
    }
    if (source === 'shop') {
        return catalog.shops.map(s => ({
            value: s.id,
            label: s.name !== s.id ? `${s.name} (${s.id})` : s.id,
            searchText: `${s.name} ${s.id}`.toLowerCase()
        }));
    }
    if (source === 'event') {
        return catalog.events.map(ev => ({
            value: ev.id,
            label: ev.group === 'common' ? ev.id : `[${ev.group}] ${ev.id}`,
            searchText: `${ev.group} ${ev.id}`.toLowerCase()
        }));
    }
    if (source === 'heroIcon') {
        return catalog.heroIcons.map(name => ({
            value: name,
            label: name,
            searchText: name.toLowerCase()
        }));
    }
    if (source === 'equipSlot') {
        return catalog.equipSlots.map(slot => ({
            value: String(slot.index),
            label: `${slot.index} - ${slot.name}`,
            searchText: `${slot.index} ${slot.name}`.toLowerCase()
        }));
    }
    return [];
}

function ResourceSelectControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
    readonly loadCatalog: () => Promise<IEventCatalogSnapshot>;
}): ReactElement {
    const { renderProps, loadCatalog } = props;
    const rawSource = renderProps.param.options?.source;
    const source: ResourceSelectSource =
        typeof rawSource === 'string'
            ? (rawSource as ResourceSelectSource)
            : 'tile';
    const allowClear = renderProps.param.options?.required !== true;
    const currentValue =
        typeof renderProps.value === 'string'
            ? renderProps.value
            : typeof renderProps.value === 'number'
              ? String(renderProps.value)
              : '';
    const [catalog, setCatalog] = useState<IEventCatalogSnapshot | null>(null);
    const [searchText, setSearchText] = useState('');

    useEffect(() => {
        let disposed = false;
        void loadCatalog().then(snap => {
            if (!disposed) setCatalog(snap);
        });
        return () => {
            disposed = true;
        };
    }, [loadCatalog]);

    const options = useMemo(() => {
        const list = buildResourceOptions(source, catalog);
        const existingValues = new Set(list.map(o => o.value));
        if (currentValue.length > 0 && !existingValues.has(currentValue)) {
            list.unshift({
                value: currentValue,
                label: currentValue,
                searchText: currentValue.toLowerCase()
            });
            existingValues.add(currentValue);
        }
        const trimmed = searchText.trim();
        if (trimmed.length > 0 && !existingValues.has(trimmed)) {
            list.push({
                value: trimmed,
                label: `使用「${trimmed}」`,
                searchText: trimmed.toLowerCase()
            });
        }
        return list;
    }, [source, catalog, currentValue, searchText]);

    return createElement(Select, {
        size: 'small',
        showSearch: true,
        allowClear,
        optionFilterProp: 'searchText',
        popupMatchSelectWidth: false,
        style: { width: '100%', minWidth: 0 },
        value: currentValue || undefined,
        placeholder: renderProps.param.placeholder ?? '请选择',
        options,
        onSearch: (val: string) => setSearchText(val),
        onChange: (val: unknown) => {
            const next = typeof val === 'string' ? val : '';
            renderProps.onChange(next);
        }
    });
}

function EventListControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
    readonly loadCatalog: () => Promise<IEventCatalogSnapshot>;
}): ReactElement {
    const { renderProps, loadCatalog } = props;
    const rawStr =
        typeof renderProps.value === 'string' ? renderProps.value : '[]';
    const isExpr = rawStr.trim().startsWith('$expr:');
    const [catalog, setCatalog] = useState<IEventCatalogSnapshot | null>(null);

    useEffect(() => {
        let disposed = false;
        void loadCatalog().then(snap => {
            if (!disposed) setCatalog(snap);
        });
        return () => {
            disposed = true;
        };
    }, [loadCatalog]);

    if (isExpr) {
        return createElement(Input, {
            size: 'small',
            style: { width: '100%' },
            value: rawStr,
            placeholder: '$expr:...',
            onChange: e => renderProps.onChange(e.target.value)
        });
    }

    const parsed = parseTableText(rawStr).value;
    const selectedIds: string[] = Array.isArray(parsed)
        ? parsed.filter((s): s is string => typeof s === 'string')
        : [];
    const eventOptions = (catalog?.events ?? []).map(ev => ({
        value: ev.id,
        label: ev.group === 'common' ? ev.id : `[${ev.group}] ${ev.id}`
    }));

    return createElement(Select, {
        mode: 'tags',
        size: 'small',
        showSearch: true,
        optionFilterProp: 'label',
        popupMatchSelectWidth: false,
        style: { width: '100%', minWidth: 0 },
        value: selectedIds,
        placeholder: renderProps.param.placeholder ?? '选择要调用的外部事件',
        options: eventOptions,
        onChange: (vals: unknown) => {
            if (Array.isArray(vals)) {
                const clean = vals.filter(
                    (v): v is string => typeof v === 'string' && v.length > 0
                );
                renderProps.onChange(JSON.stringify(clean));
            }
        }
    });
}

//#endregion

//#region 楼层目标选点控件 (changeFloor)

function FloorTargetControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
    readonly fs: IEditorFileSystem;
    readonly getTileGroups: () => Promise<readonly IMapTileGroup[]>;
}): ReactElement {
    const { renderProps, fs, getTileGroups } = props;
    const raw = isRecord(renderProps.value)
        ? (renderProps.value as IFloorTargetValue)
        : {};
    const floorRequired = renderProps.param.options?.floorRequired === true;

    const summary = useMemo(() => {
        const floor =
            typeof raw.floorId === 'string' && raw.floorId.length > 0
                ? raw.floorId
                : '';
        const hasXY =
            typeof raw.x === 'number' &&
            Number.isFinite(raw.x) &&
            typeof raw.y === 'number' &&
            Number.isFinite(raw.y);
        if (floor && hasXY) return `${floor} (${raw.x}, ${raw.y})`;
        if (floor) return `${floor} (自动落点)`;
        if (hasXY) return `当前层 (${raw.x}, ${raw.y})`;
        return renderProps.param.placeholder ?? '点击选楼层/坐标';
    }, [raw.floorId, raw.x, raw.y, renderProps.param.placeholder]);

    const handlePick = (): void => {
        void openRealMapPointPicker(fs, getTileGroups, {
            title: '选择目标楼层与坐标',
            floorId: typeof raw.floorId === 'string' ? raw.floorId : undefined,
            x: typeof raw.x === 'number' ? raw.x : undefined,
            y: typeof raw.y === 'number' ? raw.y : undefined,
            requiresFloorId: true,
            allowFloorOnly: true,
            allowClear: !floorRequired
        }).then(result => {
            if (result === null) return;
            if (result.cleared) {
                renderProps.onChange(undefined);
                return;
            }
            if (result.floorOnly) {
                renderProps.onChange({ floorId: result.floorId ?? '' });
                return;
            }
            renderProps.onChange({
                floorId: result.floorId ?? '',
                x: result.x,
                y: result.y
            });
        });
    };

    return createElement(
        Button,
        {
            size: 'small',
            style: {
                width: '100%',
                textAlign: 'left',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                fontSize: 12
            },
            onClick: handlePick
        },
        summary
    );
}

//#endregion

//#region 移动步可视化编辑弹窗 (moveBlock / moveHero)

function MoveStepsPreviewCanvas(props: {
    readonly steps: readonly IEditableMoveStep[];
}): ReactElement {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // 追踪相对轨迹点序列
        const pts: { x: number; y: number; jump?: boolean }[] = [
            { x: 0, y: 0 }
        ];
        let cx = 0;
        let cy = 0;
        let face = DIR_DOWN;
        for (const step of props.steps) {
            if (
                step.type === MOVE_TYPE_DIR ||
                step.type === MOVE_TYPE_DIR_FACE
            ) {
                const mv = step.move ?? DIR_DOWN;
                if (mv === DIR_UP) cy -= 1;
                else if (mv === DIR_DOWN) cy += 1;
                else if (mv === DIR_LEFT) cx -= 1;
                else if (mv === DIR_RIGHT) cx += 1;
                face =
                    step.type === MOVE_TYPE_DIR_FACE ? (step.face ?? mv) : mv;
                pts.push({ x: cx, y: cy });
            } else if (step.type === MOVE_TYPE_FACE) {
                face = step.value ?? face;
            } else if (step.type === MOVE_TYPE_SPECIAL) {
                if (step.direction === 0) {
                    if (face === DIR_UP) cy -= 1;
                    else if (face === DIR_DOWN) cy += 1;
                    else if (face === DIR_LEFT) cx -= 1;
                    else if (face === DIR_RIGHT) cx += 1;
                    pts.push({ x: cx, y: cy });
                } else if (step.direction === 1) {
                    if (face === DIR_UP) cy += 1;
                    else if (face === DIR_DOWN) cy -= 1;
                    else if (face === DIR_LEFT) cx += 1;
                    else if (face === DIR_RIGHT) cx -= 1;
                    pts.push({ x: cx, y: cy });
                }
            } else if (
                step.type === MOVE_TYPE_TELEPORT ||
                step.type === MOVE_TYPE_JUMP
            ) {
                if (step.rel) {
                    cx += step.x ?? 0;
                    cy += step.y ?? 0;
                } else {
                    cx = step.x ?? cx;
                    cy = step.y ?? cy;
                }
                pts.push({ x: cx, y: cy, jump: true });
            }
        }

        let minX = -2;
        let maxX = 2;
        let minY = -2;
        let maxY = 2;
        for (const p of pts) {
            minX = Math.min(minX, p.x - 1);
            maxX = Math.max(maxX, p.x + 1);
            minY = Math.min(minY, p.y - 1);
            maxY = Math.max(maxY, p.y + 1);
        }

        const size = 200;
        canvas.width = size;
        canvas.height = size;
        const cols = maxX - minX + 1;
        const rows = maxY - minY + 1;
        const cell = Math.max(
            12,
            Math.min(32, Math.floor((size - 20) / Math.max(cols, rows)))
        );
        const ox = Math.floor((size - cols * cell) / 2);
        const oy = Math.floor((size - rows * cell) / 2);

        ctx.fillStyle = '#fafafa';
        ctx.fillRect(0, 0, size, size);

        // 网格
        ctx.strokeStyle = '#e8e8e8';
        ctx.lineWidth = 1;
        for (let i = 0; i <= cols; i += 1) {
            ctx.beginPath();
            ctx.moveTo(ox + i * cell + 0.5, oy);
            ctx.lineTo(ox + i * cell + 0.5, oy + rows * cell);
            ctx.stroke();
        }
        for (let j = 0; j <= rows; j += 1) {
            ctx.beginPath();
            ctx.moveTo(ox, oy + j * cell + 0.5);
            ctx.lineTo(ox + cols * cell, oy + j * cell + 0.5);
            ctx.stroke();
        }

        const toPx = (gx: number, gy: number): [number, number] => [
            ox + (gx - minX + 0.5) * cell,
            oy + (gy - minY + 0.5) * cell
        ];

        // 轨迹线
        for (let i = 1; i < pts.length; i += 1) {
            const [x1, y1] = toPx(pts[i - 1].x, pts[i - 1].y);
            const [x2, y2] = toPx(pts[i].x, pts[i].y);
            ctx.save();
            ctx.strokeStyle = pts[i].jump ? '#fa8c16' : '#1677ff';
            ctx.lineWidth = 2;
            if (pts[i].jump) ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.restore();
        }

        // 起点绿点、终点红点
        const [sx, sy] = toPx(pts[0].x, pts[0].y);
        ctx.fillStyle = '#52c41a';
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fill();

        const last = pts[pts.length - 1];
        const [ex, ey] = toPx(last.x, last.y);
        ctx.fillStyle = '#ff4d4f';
        ctx.beginPath();
        ctx.arc(ex, ey, 4, 0, Math.PI * 2);
        ctx.fill();
    }, [props.steps]);

    return createElement('canvas', {
        ref: canvasRef,
        style: {
            border: '1px solid #d9d9d9',
            borderRadius: 6,
            display: 'block'
        }
    });
}

function MoveStepsControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
}): ReactElement {
    const { renderProps } = props;
    const [open, setOpen] = useState(false);
    const [steps, setSteps] = useState<IEditableMoveStep[]>([]);
    const [rawMode, setRawMode] = useState(false);
    const [rawDraft, setRawDraft] = useState('[]');
    const [keyRecord, setKeyRecord] = useState(false);

    const openEditor = (): void => {
        const text =
            typeof renderProps.value === 'string' ? renderProps.value : '[]';
        const parsed = parseStepsArray(text);
        if (parsed === null) {
            setSteps([]);
            setRawDraft(text);
            setRawMode(true);
        } else {
            setSteps([...parsed]);
            setRawDraft(JSON.stringify(parsed));
            setRawMode(false);
        }
        setKeyRecord(false);
        setOpen(true);
    };

    useEffect(() => {
        if (!open || !keyRecord || rawMode) return;
        const onKeyDown = (e: KeyboardEvent): void => {
            let dir: number | null = null;
            if (e.key === 'ArrowUp') dir = DIR_UP;
            else if (e.key === 'ArrowDown') dir = DIR_DOWN;
            else if (e.key === 'ArrowLeft') dir = DIR_LEFT;
            else if (e.key === 'ArrowRight') dir = DIR_RIGHT;
            if (dir === null) return;
            e.preventDefault();
            setSteps(prev => [...prev, { type: MOVE_TYPE_DIR, move: dir }]);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, keyRecord, rawMode]);

    const addStep = (step: IEditableMoveStep): void => {
        setSteps(prev => [...prev, step]);
    };

    const updateStep = (
        index: number,
        patch: Partial<IEditableMoveStep>
    ): void => {
        setSteps(prev =>
            prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
        );
    };

    const moveStepOrder = (index: number, delta: number): void => {
        setSteps(prev => {
            const target = index + delta;
            if (target < 0 || target >= prev.length) return prev;
            const next = [...prev];
            const [picked] = next.splice(index, 1);
            next.splice(target, 0, picked);
            return next;
        });
    };

    const removeStep = (index: number): void => {
        setSteps(prev => prev.filter((_, i) => i !== index));
    };

    const handleConfirm = (): void => {
        if (rawMode) {
            renderProps.onChange(rawDraft.trim() || '[]');
        } else {
            renderProps.onChange(JSON.stringify(steps));
        }
        setOpen(false);
    };

    const renderStepEditorRow = (
        step: IEditableMoveStep,
        index: number
    ): ReactElement => {
        let editorBody: ReactElement;
        switch (step.type) {
            case MOVE_TYPE_DIR:
                editorBody = createElement(Select, {
                    size: 'small',
                    style: { width: 96 },
                    value: step.move ?? DIR_DOWN,
                    options: DIR_OPTIONS,
                    onChange: (val: unknown) =>
                        updateStep(index, {
                            move: toFiniteNumber(
                                val as string | number | null,
                                DIR_DOWN
                            )
                        })
                });
                break;
            case MOVE_TYPE_DIR_FACE:
                editorBody = createElement(
                    'span',
                    {
                        style: {
                            display: 'inline-flex',
                            gap: 4,
                            alignItems: 'center'
                        }
                    },
                    createElement('span', { style: { fontSize: 11 } }, '移'),
                    createElement(Select, {
                        size: 'small',
                        style: { width: 82 },
                        value: step.move ?? DIR_DOWN,
                        options: DIR_OPTIONS,
                        onChange: (val: unknown) =>
                            updateStep(index, {
                                move: toFiniteNumber(
                                    val as string | number | null,
                                    DIR_DOWN
                                )
                            })
                    }),
                    createElement('span', { style: { fontSize: 11 } }, '朝'),
                    createElement(Select, {
                        size: 'small',
                        style: { width: 82 },
                        value: step.face ?? DIR_DOWN,
                        options: DIR_OPTIONS,
                        onChange: (val: unknown) =>
                            updateStep(index, {
                                face: toFiniteNumber(
                                    val as string | number | null,
                                    DIR_DOWN
                                )
                            })
                    })
                );
                break;
            case MOVE_TYPE_SPEED:
                editorBody = createElement(
                    'span',
                    {
                        style: {
                            display: 'inline-flex',
                            gap: 4,
                            alignItems: 'center'
                        }
                    },
                    createElement(
                        'span',
                        { style: { fontSize: 11 } },
                        '步长ms'
                    ),
                    createElement(InputNumber, {
                        size: 'small',
                        style: { width: 84 },
                        min: 10,
                        value: step.value ?? 100,
                        onChange: (v: string | number | null) =>
                            updateStep(index, {
                                value: toFiniteNumber(v, 100)
                            })
                    })
                );
                break;
            case MOVE_TYPE_FACE:
                editorBody = createElement(
                    'span',
                    {
                        style: {
                            display: 'inline-flex',
                            gap: 4,
                            alignItems: 'center'
                        }
                    },
                    createElement('span', { style: { fontSize: 11 } }, '朝向'),
                    createElement(Select, {
                        size: 'small',
                        style: { width: 96 },
                        value: step.value ?? DIR_DOWN,
                        options: DIR_OPTIONS,
                        onChange: (val: unknown) =>
                            updateStep(index, {
                                value: toFiniteNumber(
                                    val as string | number | null,
                                    DIR_DOWN
                                )
                            })
                    })
                );
                break;
            case MOVE_TYPE_SPECIAL:
                editorBody = createElement(Select, {
                    size: 'small',
                    style: { width: 100 },
                    value: step.direction ?? 0,
                    options: SPECIAL_STEP_OPTIONS,
                    onChange: (val: unknown) =>
                        updateStep(index, {
                            direction: toFiniteNumber(
                                val as string | number | null,
                                0
                            )
                        })
                });
                break;
            case MOVE_TYPE_ANIM_DIR:
                editorBody = createElement(Select, {
                    size: 'small',
                    style: { width: 104 },
                    value: step.dir ?? 0,
                    options: ANIM_DIR_OPTIONS,
                    onChange: (val: unknown) =>
                        updateStep(index, {
                            dir: toFiniteNumber(
                                val as string | number | null,
                                0
                            )
                        })
                });
                break;
            case MOVE_TYPE_TELEPORT:
            case MOVE_TYPE_JUMP:
                editorBody = createElement(
                    'span',
                    {
                        style: {
                            display: 'inline-flex',
                            gap: 4,
                            alignItems: 'center'
                        }
                    },
                    createElement(
                        'span',
                        { style: { fontSize: 11 } },
                        step.type === MOVE_TYPE_TELEPORT ? '瞬移' : '跳跃'
                    ),
                    createElement(InputNumber, {
                        size: 'small',
                        style: { width: 58 },
                        value: step.x ?? 0,
                        onChange: (v: string | number | null) =>
                            updateStep(index, { x: toFiniteNumber(v, 0) })
                    }),
                    createElement(InputNumber, {
                        size: 'small',
                        style: { width: 58 },
                        value: step.y ?? 0,
                        onChange: (v: string | number | null) =>
                            updateStep(index, { y: toFiniteNumber(v, 0) })
                    }),
                    createElement(
                        Checkbox,
                        {
                            checked: step.rel === true,
                            onChange: e =>
                                updateStep(index, { rel: e.target.checked })
                        },
                        '相对'
                    )
                );
                break;
            default:
                editorBody = createElement('span', null, JSON.stringify(step));
        }

        return createElement(
            'div',
            {
                key: index,
                style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '4px 6px',
                    borderBottom: '1px solid #f0f0f0'
                }
            },
            createElement(
                'span',
                {
                    style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6
                    }
                },
                createElement(
                    'span',
                    {
                        style: {
                            fontSize: 11,
                            color: '#8c8c8c',
                            width: 22,
                            textAlign: 'right'
                        }
                    },
                    `${index + 1}.`
                ),
                editorBody
            ),
            createElement(
                'span',
                { style: { display: 'inline-flex', gap: 2 } },
                createElement(
                    Button,
                    {
                        size: 'small',
                        disabled: index === 0,
                        onClick: () => moveStepOrder(index, -1)
                    },
                    '↑'
                ),
                createElement(
                    Button,
                    {
                        size: 'small',
                        disabled: index === steps.length - 1,
                        onClick: () => moveStepOrder(index, 1)
                    },
                    '↓'
                ),
                createElement(
                    Button,
                    {
                        size: 'small',
                        danger: true,
                        onClick: () => removeStep(index)
                    },
                    '删'
                )
            )
        );
    };

    return createElement(
        'span',
        { style: { display: 'inline-flex', width: '100%' } },
        createElement(
            Button,
            {
                size: 'small',
                style: {
                    width: '100%',
                    textAlign: 'left',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    fontSize: 12
                },
                onClick: openEditor
            },
            summarizeMoveSteps(renderProps.value)
        ),
        open
            ? createElement(
                  Modal,
                  {
                      open: true,
                      title: '可视化编辑移动步骤',
                      width: 680,
                      maskClosable: false,
                      onCancel: () => setOpen(false),
                      onOk: handleConfirm,
                      okText: '确定',
                      cancelText: '取消'
                  },
                  createElement(
                      'div',
                      {
                          style: {
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10
                          }
                      },
                      createElement(
                          'div',
                          {
                              style: {
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  alignItems: 'center',
                                  gap: 6
                              }
                          },
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_DIR,
                                          move: DIR_UP
                                      })
                              },
                              '↑ 上'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_DIR,
                                          move: DIR_DOWN
                                      })
                              },
                              '↓ 下'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_DIR,
                                          move: DIR_LEFT
                                      })
                              },
                              '← 左'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_DIR,
                                          move: DIR_RIGHT
                                      })
                              },
                              '→ 右'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_FACE,
                                          value: DIR_DOWN
                                      })
                              },
                              '+ 改朝向'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_DIR_FACE,
                                          move: DIR_RIGHT,
                                          face: DIR_DOWN
                                      })
                              },
                              '+ 定向移'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_SPEED,
                                          value: 100
                                      })
                              },
                              '+ 改速度'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_SPECIAL,
                                          direction: 0
                                      })
                              },
                              '+ 特殊步'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_TELEPORT,
                                          x: 0,
                                          y: 0,
                                          rel: true
                                      })
                              },
                              '+ 瞬移'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_JUMP,
                                          x: 0,
                                          y: 0,
                                          rel: true
                                      })
                              },
                              '+ 跳跃'
                          ),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  disabled: rawMode,
                                  onClick: () =>
                                      addStep({
                                          type: MOVE_TYPE_ANIM_DIR,
                                          dir: 0
                                      })
                              },
                              '+ 动画方向'
                          ),
                          createElement(
                              Checkbox,
                              {
                                  checked: keyRecord,
                                  disabled: rawMode,
                                  onChange: e => setKeyRecord(e.target.checked)
                              },
                              '键盘方向键连录'
                          )
                      ),
                      rawMode
                          ? createElement(Input.TextArea, {
                                rows: 8,
                                value: rawDraft,
                                placeholder: 'JSON 步骤数组或 $expr:...',
                                onChange: e => setRawDraft(e.target.value)
                            })
                          : createElement(
                                'div',
                                {
                                    style: {
                                        display: 'flex',
                                        gap: 12,
                                        alignItems: 'flex-start'
                                    }
                                },
                                createElement(
                                    'div',
                                    {
                                        style: {
                                            flex: 1,
                                            minHeight: 200,
                                            maxHeight: 280,
                                            overflowY: 'auto',
                                            border: '1px solid #d9d9d9',
                                            borderRadius: 6
                                        }
                                    },
                                    steps.length === 0
                                        ? createElement(
                                              'div',
                                              {
                                                  style: {
                                                      padding: 24,
                                                      textAlign: 'center',
                                                      color: '#8c8c8c',
                                                      fontSize: 12
                                                  }
                                              },
                                              '暂无步骤，请点击上方按钮或勾选「键盘方向键连录」添加'
                                          )
                                        : steps.map(renderStepEditorRow)
                                ),
                                createElement(
                                    'div',
                                    {
                                        style: {
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            gap: 6
                                        }
                                    },
                                    createElement(MoveStepsPreviewCanvas, {
                                        steps
                                    }),
                                    createElement(
                                        'span',
                                        {
                                            style: {
                                                fontSize: 11,
                                                color: '#8c8c8c'
                                            }
                                        },
                                        '绿点起点 / 红点终点 / 虚线跳瞬'
                                    )
                                )
                            ),
                      createElement(
                          'div',
                          {
                              style: {
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center'
                              }
                          },
                          createElement(
                              Checkbox,
                              {
                                  checked: rawMode,
                                  onChange: e => {
                                      const nextRaw = e.target.checked;
                                      if (nextRaw) {
                                          setRawDraft(
                                              JSON.stringify(steps, null, 2)
                                          );
                                          setRawMode(true);
                                      } else {
                                          const parsed =
                                              parseStepsArray(rawDraft);
                                          if (parsed !== null) {
                                              setSteps([...parsed]);
                                              setRawMode(false);
                                          }
                                      }
                                  }
                              },
                              '切换到原始 JSON 编辑'
                          ),
                          !rawMode && steps.length > 0
                              ? createElement(
                                    Button,
                                    {
                                        size: 'small',
                                        danger: true,
                                        onClick: () => setSteps([])
                                    },
                                    '清空全部步骤'
                                )
                              : null
                      )
                  )
              )
            : null
    );
}

//#endregion

//#region 宿主装配入口

/**
 * 创建事件编辑器的真实地图选点器与自定义参数控件渲染器
 */
export function createTemplateEventWidgets(
    fs: IEditorFileSystem,
    getTileGroups: () => Promise<readonly IMapTileGroup[]>
): ITemplateEventWidgetsResult {
    let cachedCatalog: {
        readonly time: number;
        readonly promise: Promise<IEventCatalogSnapshot>;
    } | null = null;

    const loadCatalog = (): Promise<IEventCatalogSnapshot> => {
        const now = Date.now();
        if (cachedCatalog !== null && now - cachedCatalog.time < 2000) {
            return cachedCatalog.promise;
        }
        const promise = loadEventCatalog(fs, getTileGroups);
        cachedCatalog = { time: now, promise };
        return promise;
    };

    const pointSelect: IPointSelectOpener = {
        open: (request: IPointSelectOpenRequest) =>
            openRealMapPointPicker(fs, getTileGroups, request)
    };

    const loadTileSource = async (): Promise<IEventModalTileSource> => {
        const snap = await loadCatalog();
        return {
            tiles: snap.tiles,
            tileThumbByNum: snap.tileThumbByNum
        };
    };

    const renderCustomParam: EventCustomParamRenderer = renderProps => {
        switch (renderProps.param.widget) {
            case 'typedTarget':
                return createElement(TypedTargetControl, {
                    renderProps,
                    loadCatalog
                });
            case 'exprValue':
                return createElement(ExprValueControl, {
                    renderProps,
                    loadCatalog
                });
            case 'resourceSelect':
                return createElement(ResourceSelectControl, {
                    renderProps,
                    loadCatalog
                });
            case 'eventList':
                return createElement(EventListControl, {
                    renderProps,
                    loadCatalog
                });
            case 'floorTarget':
                return createElement(FloorTargetControl, {
                    renderProps,
                    fs,
                    getTileGroups
                });
            case 'moveSteps':
                return createElement(MoveStepsControl, {
                    renderProps
                });
            case 'choicesList':
                return createElement(ChoicesListControl, {
                    renderProps,
                    loadTiles: loadTileSource
                });
            case 'enemyPatch':
                return createElement(EnemyPatchControl, {
                    renderProps,
                    fs,
                    getTileGroups
                });
            default:
                return undefined;
        }
    };

    return {
        pointSelect,
        renderCustomParam
    };
}

//#endregion
