import { IEditorFileSystem } from '@motajs/editor-core';
import {
    IMapCellPosition,
    IMapDocument,
    IMapEventMark,
    IMapPointInspectorProps
} from '@motajs/editor-impl/map';
import {
    parseTableText,
    serializeTableText,
    SYSTEM_PREFIX_END_MARKER
} from '@motajs/editor-impl/shared';
import {
    Button,
    Checkbox,
    Input,
    message,
    Segmented,
    Select,
    Spin,
    Tag
} from 'antd';
import {
    createElement,
    ReactElement,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import {
    TEMPLATE_EVENT_TRIGGERS,
    TEMPLATE_EVENTS_DIR,
    TEMPLATE_EVENTS_LIST_PATH
} from './eventAdapter';
import { resolveTemplateMapFilePath } from './mapAdapter';

//#region 常量与配色映射

const CORE_CONFIG_PATH = 'public/content/core.jsonc';
const TILE_CONFIG_PATH = 'public/content/tile.jsonc';
const DEFAULT_EVENT_GROUP_PREFIX = `// Type: packages-user/data-common/src/event/types.ts GameEventGroupRaw\n${SYSTEM_PREFIX_END_MARKER}\n`;

const FACE_LIST: readonly { readonly value: string; readonly label: string }[] =
    [
        { value: 'up', label: '上' },
        { value: 'right', label: '右' },
        { value: 'down', label: '下' },
        { value: 'left', label: '左' }
    ];

const TRIGGER_COLOR_MAP: Readonly<Record<string, number>> = {
    OnTouch: 0xff3b30,
    OnEnter: 0xff3b30,
    OnLeave: 0xff3b30,
    OnBeforeBattle: 0x2f6fed,
    OnAfterBattle: 0xfadb14,
    OnBeforeChangeFloor: 0x52c41a,
    OnAfterChangeFloor: 0x52c41a,
    OnAfterGetItem: 0x13c2c2,
    OnBeforeOpenDoor: 0xeb2f96,
    OnAfterOpenDoor: 0xeb2f96,
    None: 0xfa8c16
};

const TRIGGER_NAME_PREFIX: Readonly<Record<string, string>> = {
    OnTouch: 'npc',
    OnEnter: 'enter',
    OnLeave: 'leave',
    OnBeforeBattle: 'beforeBattle',
    OnAfterBattle: 'afterBattle',
    OnBeforeOpenDoor: 'beforeOpenDoor',
    OnAfterOpenDoor: 'afterOpenDoor',
    OnAfterGetItem: 'afterGetItem',
    OnBeforeChangeFloor: 'changeFloor',
    OnAfterChangeFloor: 'afterChangeFloor',
    None: 'event'
};

interface IPointEventEntry {
    readonly layerDepth: number;
    readonly priority: number;
    readonly eventId: string;
    readonly trigger: string;
    readonly changeFloorTarget?: {
        readonly floorId: string;
        readonly x?: number;
        readonly y?: number;
    };
}

interface ITileDefaultEventEntry {
    readonly priority: number;
    readonly eventId: string;
}

interface IPointInspectorData {
    readonly rawMap: Record<string, unknown>;
    readonly mapPrefix: string;
    readonly layerDepth: number;
    readonly tileIndex: number;
    readonly tileNum: number;
    readonly tileName: string;
    readonly tileType: number;
    readonly boundEvents: readonly IPointEventEntry[];
    readonly boundTileEvents: readonly IPointEventEntry[];
    readonly tileDefaultEvents: readonly ITileDefaultEventEntry[];
    readonly commonEventIds: readonly string[];
    readonly mapEventGroups: readonly {
        readonly groupName: string;
        readonly ids: readonly string[];
    }[];
    readonly cannotMove: readonly string[];
    readonly cannotMoveIn: readonly string[];
    readonly isUpFloor: boolean;
    readonly isDownFloor: boolean;
    readonly isFlyPoint: boolean;
    readonly isStartPoint: boolean;
}

export interface ITemplatePointInspectorOptions {
    readonly fs: IEditorFileSystem;
    readonly onOpenEvent: (eventId: string) => void;
    readonly onOpenTileEntity?: (tileNum: number, tileType: number) => void;
}

//#endregion

//#region 数据读写辅助

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeTrigger(value: unknown): string {
    if (typeof value === 'string' && value.length > 0) return value;
    if (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 0 &&
        value < TEMPLATE_EVENT_TRIGGERS.length
    ) {
        return TEMPLATE_EVENT_TRIGGERS[value].id;
    }
    return 'None';
}

function readCoordTuple(value: unknown): readonly [number, number] | null {
    if (
        Array.isArray(value) &&
        value.length >= 2 &&
        typeof value[0] === 'number' &&
        typeof value[1] === 'number'
    ) {
        return [value[0], value[1]];
    }
    return null;
}

function coordsEqual(
    coord: readonly [number, number] | null,
    pos: IMapCellPosition
): boolean {
    return coord !== null && coord[0] === pos.x && coord[1] === pos.y;
}

function extractChangeFloorTarget(
    rawEvent: unknown
):
    | { readonly floorId: string; readonly x?: number; readonly y?: number }
    | undefined {
    if (!isPlainRecord(rawEvent) || !Array.isArray(rawEvent.statements)) {
        return undefined;
    }
    for (const stmt of rawEvent.statements) {
        if (!isPlainRecord(stmt)) continue;
        if (stmt.functionName !== 'changeFloor') continue;
        const params = isPlainRecord(stmt.parameters) ? stmt.parameters : null;
        if (params === null || typeof params.floorId !== 'string') continue;
        if (params.floorId.startsWith(':')) continue;
        return {
            floorId: params.floorId,
            x: typeof params.x === 'number' ? params.x : undefined,
            y: typeof params.y === 'number' ? params.y : undefined
        };
    }
    return undefined;
}

async function readEventIndex(fs: IEditorFileSystem): Promise<{
    readonly triggers: ReadonlyMap<string, string>;
    readonly rawEvents: ReadonlyMap<string, unknown>;
    readonly commonIds: readonly string[];
    readonly mapGroups: readonly {
        readonly groupName: string;
        readonly ids: readonly string[];
    }[];
}> {
    const triggers = new Map<string, string>();
    const rawEvents = new Map<string, unknown>();
    const commonIds: string[] = [];
    const mapGroups: { readonly groupName: string; readonly ids: string[] }[] =
        [];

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

    await Promise.all(
        groupNames.map(async groupName => {
            const text = await fs
                .readFile(`${TEMPLATE_EVENTS_DIR}/${groupName}.jsonc`)
                .catch(() => null);
            if (text === null) return;
            const parsed = parseTableText(text).value;
            if (!isPlainRecord(parsed)) return;
            const groupIds: string[] = [];
            for (const eventId of Object.keys(parsed)) {
                const raw = parsed[eventId];
                rawEvents.set(eventId, raw);
                triggers.set(
                    eventId,
                    isPlainRecord(raw) ? normalizeTrigger(raw.trigger) : 'None'
                );
                groupIds.push(eventId);
            }
            groupIds.sort();
            if (groupName === 'common') {
                commonIds.push(...groupIds);
            } else if (groupIds.length > 0) {
                mapGroups.push({ groupName, ids: groupIds });
            }
        })
    );

    commonIds.sort();
    mapGroups.sort((a, b) => a.groupName.localeCompare(b.groupName));
    return { triggers, rawEvents, commonIds, mapGroups };
}

async function readStartPoint(fs: IEditorFileSystem): Promise<{
    readonly floorId: string;
    readonly x: number;
    readonly y: number;
} | null> {
    const text = await fs.readFile(CORE_CONFIG_PATH).catch(() => null);
    if (text === null) return null;
    const parsed = parseTableText(text).value;
    if (!isPlainRecord(parsed)) return null;
    const hero =
        isPlainRecord(parsed.init) && isPlainRecord(parsed.init.hero)
            ? parsed.init.hero
            : null;
    if (hero === null) return null;
    const floorId = hero.floorId;
    const x = hero.x;
    const y = hero.y;
    if (
        typeof floorId !== 'string' ||
        typeof x !== 'number' ||
        typeof y !== 'number'
    ) {
        return null;
    }
    return { floorId, x, y };
}

function resolveLayerDepth(document: IMapDocument, layerId: string): number {
    if (layerId.startsWith('layer-')) {
        const parsed = Number(layerId.slice('layer-'.length));
        if (Number.isInteger(parsed)) return parsed;
    }
    const eventPos = document.layers.findIndex(item => item.isEventLayer);
    const index = document.layers.findIndex(item => item.id === layerId);
    if (index < 0) return 0;
    return eventPos >= 0 ? index - eventPos : index;
}

function resolveTileName(document: IMapDocument, tileNum: number): string {
    if (tileNum === 0) return '空地 (0)';
    for (const group of document.tileGroups) {
        for (const tile of group.tiles) {
            if (tile.number === tileNum) return tile.name;
        }
    }
    return `图块 #${tileNum}`;
}

/**
 * 读取指定地图的事件与特殊点位角标（用于地图画布叠加渲染）
 */
export async function loadTemplateMapEventMarks(
    fs: IEditorFileSystem,
    mapId: string,
    document: IMapDocument
): Promise<readonly IMapEventMark[]> {
    const mapText = await fs
        .readFile(resolveTemplateMapFilePath(mapId))
        .catch(() => null);
    if (mapText === null) return [];

    const rawMap = parseTableText(mapText).value;
    if (!isPlainRecord(rawMap)) return [];

    const width =
        typeof rawMap.width === 'number' && rawMap.width > 0
            ? rawMap.width
            : document.width;
    if (width <= 0) return [];

    const [eventIndex, startPoint] = await Promise.all([
        readEventIndex(fs),
        readStartPoint(fs)
    ]);

    const colorBuckets = new Map<string, number[]>();
    const badges = new Map<string, { badge: string; badgeColor: number }>();

    const pushColor = (x: number, y: number, color: number): void => {
        const key = `${x},${y}`;
        const list = colorBuckets.get(key) ?? [];
        if (!list.includes(color)) list.push(color);
        colorBuckets.set(key, list);
    };

    const setBadge = (
        x: number,
        y: number,
        badge: string,
        badgeColor: number
    ): void => {
        const key = `${x},${y}`;
        if (!badges.has(key)) badges.set(key, { badge, badgeColor });
    };

    const collectEventMarks = (source: unknown): void => {
        if (!isPlainRecord(source)) return;
        for (const layerKey of Object.keys(source)) {
            const layerEvents = source[layerKey];
            if (!isPlainRecord(layerEvents)) continue;
            for (const indexKey of Object.keys(layerEvents)) {
                const posIdx = Number(indexKey);
                if (!Number.isInteger(posIdx) || posIdx < 0) continue;
                const x = posIdx % width;
                const y = Math.floor(posIdx / width);
                const priorityMap = layerEvents[indexKey];
                if (!isPlainRecord(priorityMap)) continue;
                for (const pKey of Object.keys(priorityMap)) {
                    const eventId = priorityMap[pKey];
                    if (typeof eventId !== 'string') continue;
                    const trigger = eventIndex.triggers.get(eventId) ?? 'None';
                    const color =
                        TRIGGER_COLOR_MAP[trigger] ?? TRIGGER_COLOR_MAP.None;
                    pushColor(x, y, color);
                }
            }
        }
    };

    collectEventMarks(rawMap.events);
    collectEventMarks(rawMap.tileEvents);

    if (startPoint !== null && startPoint.floorId === mapId) {
        setBadge(startPoint.x, startPoint.y, 'S', 0xffffff);
    }
    const upCoord = readCoordTuple(rawMap.upFloor);
    if (upCoord !== null) setBadge(upCoord[0], upCoord[1], '▲', 0x52c41a);
    const downCoord = readCoordTuple(rawMap.downFloor);
    if (downCoord !== null) setBadge(downCoord[0], downCoord[1], '▼', 0x4096ff);
    const flyCoord = readCoordTuple(rawMap.flyPoint);
    if (flyCoord !== null) setBadge(flyCoord[0], flyCoord[1], '◎', 0xfadb14);

    const allKeys = new Set<string>([...colorBuckets.keys(), ...badges.keys()]);
    const marks: IMapEventMark[] = [];
    for (const key of allKeys) {
        const parts = key.split(',');
        const x = Number(parts[0]);
        const y = Number(parts[1]);
        const colors = colorBuckets.get(key);
        const badgeInfo = badges.get(key);
        marks.push({
            x,
            y,
            colors,
            badge: badgeInfo?.badge,
            badgeColor: badgeInfo?.badgeColor
        });
    }
    return marks;
}

//#endregion

//#region 选点配置表视图

async function loadPointInspectorData(
    fs: IEditorFileSystem,
    props: IMapPointInspectorProps
): Promise<IPointInspectorData> {
    const mapPath = resolveTemplateMapFilePath(props.mapId);
    const [mapText, tileText, eventIndex, startPoint] = await Promise.all([
        fs.readFile(mapPath),
        fs.readFile(TILE_CONFIG_PATH).catch(() => null),
        readEventIndex(fs),
        readStartPoint(fs)
    ]);

    const parsedMap = parseTableText(mapText);
    const rawMap = isPlainRecord(parsedMap.value) ? { ...parsedMap.value } : {};
    const width =
        typeof rawMap.width === 'number' && rawMap.width > 0
            ? rawMap.width
            : props.document.width;
    const layerDepth = resolveLayerDepth(props.document, props.currentLayerId);
    const tileIndex = props.position.y * width + props.position.x;

    const currentLayer = props.document.layers.find(
        item => item.id === props.currentLayerId
    );
    const tileNum =
        currentLayer?.cells[props.position.y]?.[props.position.x] ?? 0;
    const tileName = resolveTileName(props.document, tileNum);

    const readBoundEntries = (source: unknown): IPointEventEntry[] => {
        const list: IPointEventEntry[] = [];
        if (!isPlainRecord(source)) return list;
        for (const layerKey of Object.keys(source)) {
            const depth = Number(layerKey);
            const layerMap = source[layerKey];
            if (!isPlainRecord(layerMap)) continue;
            const slot = layerMap[String(tileIndex)];
            if (!isPlainRecord(slot)) continue;
            for (const pKey of Object.keys(slot)) {
                const eventId = slot[pKey];
                if (typeof eventId !== 'string') continue;
                list.push({
                    layerDepth: depth,
                    priority: Number(pKey) || 0,
                    eventId,
                    trigger: eventIndex.triggers.get(eventId) ?? 'None',
                    changeFloorTarget: extractChangeFloorTarget(
                        eventIndex.rawEvents.get(eventId)
                    )
                });
            }
        }
        list.sort(
            (a, b) => a.layerDepth - b.layerDepth || a.priority - b.priority
        );
        return list;
    };

    const boundEvents = readBoundEntries(rawMap.events);
    const boundTileEvents = readBoundEntries(rawMap.tileEvents);

    let tileType = 0;
    const tileDefaultEvents: ITileDefaultEventEntry[] = [];
    if (tileText !== null && tileNum > 0) {
        const parsedTiles = parseTableText(tileText).value;
        if (Array.isArray(parsedTiles)) {
            const found = parsedTiles.find(
                item => isPlainRecord(item) && item.num === tileNum
            );
            if (isPlainRecord(found)) {
                tileType = typeof found.type === 'number' ? found.type : 0;
                if (isPlainRecord(found.events)) {
                    for (const pKey of Object.keys(found.events)) {
                        const ev = found.events[pKey];
                        if (typeof ev === 'string') {
                            tileDefaultEvents.push({
                                priority: Number(pKey) || 0,
                                eventId: ev
                            });
                        }
                    }
                }
            }
        }
    }

    const locKey = `${props.position.x},${props.position.y}`;
    const rawCannotMove = isPlainRecord(rawMap.cannotMove)
        ? rawMap.cannotMove[locKey]
        : undefined;
    const rawCannotMoveIn = isPlainRecord(rawMap.cannotMoveIn)
        ? rawMap.cannotMoveIn[locKey]
        : undefined;

    return {
        rawMap,
        mapPrefix: parsedMap.prefix,
        layerDepth,
        tileIndex,
        tileNum,
        tileName,
        tileType,
        boundEvents,
        boundTileEvents,
        tileDefaultEvents,
        commonEventIds: eventIndex.commonIds,
        mapEventGroups: eventIndex.mapGroups,
        cannotMove: Array.isArray(rawCannotMove)
            ? rawCannotMove.filter((v): v is string => typeof v === 'string')
            : [],
        cannotMoveIn: Array.isArray(rawCannotMoveIn)
            ? rawCannotMoveIn.filter((v): v is string => typeof v === 'string')
            : [],
        isUpFloor: coordsEqual(readCoordTuple(rawMap.upFloor), props.position),
        isDownFloor: coordsEqual(
            readCoordTuple(rawMap.downFloor),
            props.position
        ),
        isFlyPoint: coordsEqual(
            readCoordTuple(rawMap.flyPoint),
            props.position
        ),
        isStartPoint:
            startPoint !== null &&
            startPoint.floorId === props.mapId &&
            startPoint.x === props.position.x &&
            startPoint.y === props.position.y
    };
}

export function collectExistingEventIds(
    data: Pick<
        IPointInspectorData,
        'commonEventIds' | 'mapEventGroups' | 'boundEvents' | 'boundTileEvents'
    >
): ReadonlySet<string> {
    const ids = new Set<string>();
    for (const id of data.commonEventIds) ids.add(id);
    for (const group of data.mapEventGroups) {
        for (const id of group.ids) ids.add(id);
    }
    for (const entry of data.boundEvents) ids.add(entry.eventId);
    for (const entry of data.boundTileEvents) ids.add(entry.eventId);
    return ids;
}

export function resolveUniqueEventId(
    baseId: string,
    existingIds: ReadonlySet<string>
): string {
    if (!existingIds.has(baseId)) return baseId;
    let index = 2;
    while (existingIds.has(`${baseId}_${index}`)) {
        index += 1;
    }
    return `${baseId}_${index}`;
}

async function ensureMapEventRecord(
    fs: IEditorFileSystem,
    mapId: string,
    eventId: string,
    trigger: string,
    extraExistingIds?: ReadonlySet<string>
): Promise<string> {
    const colon = eventId.indexOf(':');
    const groupName = colon > 0 ? eventId.slice(0, colon) : mapId;
    const listText = await fs
        .readFile(TEMPLATE_EVENTS_LIST_PATH)
        .catch(() => null);
    const listParsed =
        listText !== null
            ? parseTableText(listText)
            : { prefix: '', value: [] };
    const names = Array.isArray(listParsed.value)
        ? listParsed.value.filter((v): v is string => typeof v === 'string')
        : [];
    if (!names.includes(groupName)) {
        await fs.makeDirectory(TEMPLATE_EVENTS_DIR);
        await fs.writeFile(
            TEMPLATE_EVENTS_LIST_PATH,
            serializeTableText([...names, groupName], listParsed.prefix)
        );
    }

    const filePath = `${TEMPLATE_EVENTS_DIR}/${groupName}.jsonc`;
    const fileText = await fs.readFile(filePath).catch(() => null);
    const parsed =
        fileText !== null
            ? parseTableText(fileText)
            : { prefix: DEFAULT_EVENT_GROUP_PREFIX, value: {} };
    const events = isPlainRecord(parsed.value) ? { ...parsed.value } : {};
    const usedIds = new Set<string>(Object.keys(events));
    if (extraExistingIds !== undefined) {
        for (const id of extraExistingIds) usedIds.add(id);
    }
    const finalId = resolveUniqueEventId(eventId, usedIds);
    events[finalId] = { trigger, statements: [] };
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
    return finalId;
}

interface IPointInspectorViewProps {
    readonly inspectorProps: IMapPointInspectorProps;
    readonly options: ITemplatePointInspectorOptions;
}

function PointInspectorView(props: IPointInspectorViewProps): ReactElement {
    const { inspectorProps, options } = props;
    const { fs } = options;
    const [data, setData] = useState<IPointInspectorData | null>(null);
    const [newTrigger, setNewTrigger] = useState('OnTouch');
    const [newEventId, setNewEventId] = useState('');
    const [eventIdEdited, setEventIdEdited] = useState(false);
    const [bindExistingId, setBindExistingId] = useState<string | undefined>(
        undefined
    );
    const [includeMapEvents, setIncludeMapEvents] = useState(false);
    const [eventScope, setEventScope] = useState<'events' | 'tileEvents'>(
        'events'
    );

    const inspectorPropsRef = useRef(inspectorProps);
    inspectorPropsRef.current = inspectorProps;
    const loadSeqRef = useRef(0);

    const mapId = inspectorProps.mapId;
    const currentLayerId = inspectorProps.currentLayerId;
    const posX = inspectorProps.position.x;
    const posY = inspectorProps.position.y;
    const currentLayer = inspectorProps.document.layers.find(
        item => item.id === currentLayerId
    );
    const currentTileNum = currentLayer?.cells[posY]?.[posX] ?? 0;

    const buildSuggestedId = useCallback(
        (trigger: string): string => {
            const prefix = TRIGGER_NAME_PREFIX[trigger] ?? 'event';
            return `${mapId}:${prefix}_${posX}_${posY}`;
        },
        [mapId, posX, posY]
    );

    const existingEventIds = useMemo(
        () =>
            data === null ? new Set<string>() : collectExistingEventIds(data),
        [data]
    );

    const suggestedEventId = useMemo(
        () =>
            resolveUniqueEventId(
                buildSuggestedId(newTrigger),
                existingEventIds
            ),
        [buildSuggestedId, newTrigger, existingEventIds]
    );

    const reload = useCallback(async () => {
        const seq = ++loadSeqRef.current;
        const loaded = await loadPointInspectorData(
            fs,
            inspectorPropsRef.current
        ).catch(() => null);
        if (seq !== loadSeqRef.current) return;
        setData(loaded);
    }, [fs]);

    useEffect(() => {
        setEventIdEdited(false);
        setBindExistingId(undefined);
    }, [mapId, posX, posY]);

    useEffect(() => {
        setEventIdEdited(false);
    }, [newTrigger]);

    useEffect(() => {
        if (!eventIdEdited) {
            setNewEventId(suggestedEventId);
        }
    }, [eventIdEdited, suggestedEventId]);

    useEffect(() => {
        void reload();
    }, [reload, mapId, currentLayerId, posX, posY, currentTileNum]);

    const saveRawMap = async (
        nextRaw: Record<string, unknown>,
        prefix: string
    ): Promise<void> => {
        const mapPath = resolveTemplateMapFilePath(inspectorProps.mapId);
        await fs.writeFile(mapPath, serializeTableText(nextRaw, prefix));
        inspectorProps.onRefreshEventMarks();
        await reload();
    };

    const bindEventToPoint = async (
        scope: 'events' | 'tileEvents',
        eventId: string,
        layerDepth: number
    ): Promise<void> => {
        if (data === null) return;
        const nextRaw = { ...data.rawMap };
        const eventsRoot = isPlainRecord(nextRaw[scope])
            ? { ...nextRaw[scope] }
            : {};
        const layerKey = String(layerDepth);
        const layerEvents = isPlainRecord(eventsRoot[layerKey])
            ? { ...eventsRoot[layerKey] }
            : {};
        const idxKey = String(data.tileIndex);
        const slot = isPlainRecord(layerEvents[idxKey])
            ? { ...layerEvents[idxKey] }
            : {};

        let priority = 0;
        while (Object.prototype.hasOwnProperty.call(slot, String(priority))) {
            priority += 1;
        }
        slot[String(priority)] = eventId;
        layerEvents[idxKey] = slot;
        eventsRoot[layerKey] = layerEvents;
        nextRaw[scope] = eventsRoot;

        await saveRawMap(nextRaw, data.mapPrefix);
    };

    const unbindEventFromPoint = async (
        scope: 'events' | 'tileEvents',
        entry: IPointEventEntry
    ): Promise<void> => {
        if (data === null) return;
        const nextRaw = { ...data.rawMap };
        if (!isPlainRecord(nextRaw[scope])) return;
        const eventsRoot = { ...nextRaw[scope] };
        const layerKey = String(entry.layerDepth);
        if (!isPlainRecord(eventsRoot[layerKey])) return;
        const layerEvents = { ...eventsRoot[layerKey] };
        const idxKey = String(data.tileIndex);
        if (!isPlainRecord(layerEvents[idxKey])) return;
        const slot = { ...layerEvents[idxKey] };
        delete slot[String(entry.priority)];
        if (Object.keys(slot).length === 0) {
            delete layerEvents[idxKey];
        } else {
            layerEvents[idxKey] = slot;
        }
        if (Object.keys(layerEvents).length === 0) {
            delete eventsRoot[layerKey];
        } else {
            eventsRoot[layerKey] = layerEvents;
        }
        if (scope === 'tileEvents' && Object.keys(eventsRoot).length === 0) {
            delete nextRaw.tileEvents;
        } else {
            nextRaw[scope] = eventsRoot;
        }
        await saveRawMap(nextRaw, data.mapPrefix);
        message.success(`已解绑事件 ${entry.eventId}`);
    };

    const handleCreateAndEdit = async (): Promise<void> => {
        if (data === null) return;
        const rawId = newEventId.trim() || suggestedEventId;
        const createdId = await ensureMapEventRecord(
            fs,
            inspectorProps.mapId,
            rawId,
            newTrigger,
            existingEventIds
        );
        await bindEventToPoint(eventScope, createdId, data.layerDepth);
        setEventIdEdited(false);
        message.success(`已创建并绑定 ${createdId}`);
        options.onOpenEvent(createdId);
    };

    const handleBindExisting = async (): Promise<void> => {
        if (data === null || bindExistingId === undefined) return;
        await bindEventToPoint(eventScope, bindExistingId, data.layerDepth);
        setBindExistingId(undefined);
        message.success(`已绑定事件 ${bindExistingId}`);
    };

    const updateCannotMove = async (
        field: 'cannotMove' | 'cannotMoveIn',
        dirs: readonly string[]
    ): Promise<void> => {
        if (data === null) return;
        const nextRaw = { ...data.rawMap };
        const locKey = `${inspectorProps.position.x},${inspectorProps.position.y}`;
        const existing = isPlainRecord(nextRaw[field])
            ? { ...nextRaw[field] }
            : {};
        if (dirs.length === 0) {
            delete existing[locKey];
        } else {
            existing[locKey] = [...dirs];
        }
        if (Object.keys(existing).length === 0) {
            delete nextRaw[field];
        } else {
            nextRaw[field] = existing;
        }
        await saveRawMap(nextRaw, data.mapPrefix);
    };

    const setFloorMarker = async (
        key: 'upFloor' | 'downFloor' | 'flyPoint',
        active: boolean
    ): Promise<void> => {
        if (data === null) return;
        const nextRaw = { ...data.rawMap };
        if (active) {
            delete nextRaw[key];
        } else {
            nextRaw[key] = [
                inspectorProps.position.x,
                inspectorProps.position.y
            ];
        }
        await saveRawMap(nextRaw, data.mapPrefix);
    };

    const setGlobalStartPoint = async (): Promise<void> => {
        const text = await fs.readFile(CORE_CONFIG_PATH).catch(() => null);
        if (text === null) return;
        const parsed = parseTableText(text);
        if (
            !isPlainRecord(parsed.value) ||
            !isPlainRecord(parsed.value.init) ||
            !isPlainRecord(parsed.value.init.hero)
        ) {
            return;
        }
        const nextCore = {
            ...parsed.value,
            init: {
                ...parsed.value.init,
                hero: {
                    ...parsed.value.init.hero,
                    floorId: inspectorProps.mapId,
                    x: inspectorProps.position.x,
                    y: inspectorProps.position.y
                }
            }
        };
        await fs.writeFile(
            CORE_CONFIG_PATH,
            serializeTableText(nextCore, parsed.prefix)
        );
        inspectorProps.onRefreshEventMarks();
        await reload();
        message.success(
            `已设出生点为 ${inspectorProps.mapId} (${inspectorProps.position.x}, ${inspectorProps.position.y})`
        );
    };

    if (data === null) {
        return createElement(
            'div',
            {
                style: {
                    padding: 16,
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center'
                }
            },
            createElement(Spin, { size: 'small' }),
            createElement('span', null, '读取点位配置...')
        );
    }

    const sectionStyle = {
        padding: '10px 12px',
        borderBottom: '1px solid #e8ecf0'
    };

    const titleStyle = {
        fontSize: 12,
        fontWeight: 600,
        color: '#24292f',
        marginBottom: 8
    };

    const helperStyle = {
        fontSize: 11,
        color: '#656d76',
        lineHeight: 1.45,
        marginBottom: 8
    };

    const subCardStyle = {
        padding: '8px',
        border: '1px solid #e5e8ec',
        borderRadius: 4,
        background: '#fafbfc',
        display: 'flex',
        flexDirection: 'column' as const,
        gap: 6
    };

    const subTitleStyle = {
        fontSize: 11,
        fontWeight: 600,
        color: '#24292f'
    };

    const fieldLabelStyle = {
        fontSize: 11,
        color: '#656d76'
    };

    const commonOptions = data.commonEventIds.map(id => ({
        value: id,
        label: id
    }));
    const sortedMapGroups = [...data.mapEventGroups].sort((a, b) => {
        if (a.groupName === inspectorProps.mapId) return -1;
        if (b.groupName === inspectorProps.mapId) return 1;
        return a.groupName.localeCompare(b.groupName);
    });
    const bindSelectOptions = includeMapEvents
        ? [
              ...(commonOptions.length > 0
                  ? [{ label: '公共事件 (common)', options: commonOptions }]
                  : []),
              ...sortedMapGroups.map(group => ({
                  label:
                      group.groupName === inspectorProps.mapId
                          ? `当前楼层 (${group.groupName})`
                          : `地图事件 (${group.groupName})`,
                  options: group.ids.map(id => ({ value: id, label: id }))
              }))
          ]
        : commonOptions;

    const activeEvents =
        eventScope === 'events' ? data.boundEvents : data.boundTileEvents;
    const scopeLabel = eventScope === 'events' ? '点事件' : '单格图块事件';
    const scopeHelper =
        eventScope === 'events'
            ? '点事件绑定在当前坐标格上（写入地图 events），即使该格图块被消除或移动，点事件仍留在原坐标。'
            : '单格图块事件绑定在该格初始图块实例上（写入地图 tileEvents），会随该图块移动（如阻击/推箱子）或消除。';

    return createElement(
        'div',
        { style: { fontSize: 12 } },
        createElement(
            'div',
            { style: sectionStyle },
            createElement('div', { style: titleStyle }, '当前格子'),
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8
                    }
                },
                createElement(
                    'span',
                    null,
                    `${data.tileName} (#${data.tileNum})`
                ),
                data.tileNum > 0 && options.onOpenTileEntity !== undefined
                    ? createElement(
                          Button,
                          {
                              size: 'small',
                              onClick: () =>
                                  options.onOpenTileEntity?.(
                                      data.tileNum,
                                      data.tileType
                                  )
                          },
                          '编辑实体'
                      )
                    : null
            )
        ),
        createElement(
            'div',
            { style: sectionStyle },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 8,
                        gap: 6
                    }
                },
                createElement(
                    'div',
                    { style: { ...titleStyle, marginBottom: 0 } },
                    '格子事件配置'
                ),
                createElement(Segmented, {
                    size: 'small',
                    value: eventScope,
                    options: [
                        {
                            label: `点事件 (${data.boundEvents.length})`,
                            value: 'events'
                        },
                        {
                            label: `图块事件 (${data.boundTileEvents.length})`,
                            value: 'tileEvents'
                        }
                    ],
                    onChange: (val: unknown) => {
                        if (val === 'events' || val === 'tileEvents') {
                            setEventScope(val);
                        }
                    }
                })
            ),
            createElement('div', { style: helperStyle }, scopeHelper),
            activeEvents.length === 0
                ? createElement(
                      'div',
                      { style: { color: '#8c8c8c', marginBottom: 8 } },
                      `该格暂未绑定${scopeLabel}，可在下方新建或复用已有事件。`
                  )
                : createElement(
                      'div',
                      {
                          style: {
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                              marginBottom: 10
                          }
                      },
                      activeEvents.map(entry =>
                          createElement(
                              'div',
                              {
                                  key: `${entry.layerDepth}-${entry.priority}-${entry.eventId}`,
                                  style: {
                                      padding: '6px 8px',
                                      border: '1px solid #d0d7de',
                                      borderRadius: 4,
                                      background: '#fafbfc',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 4
                                  }
                              },
                              createElement(
                                  'div',
                                  {
                                      style: {
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 6
                                      }
                                  },
                                  createElement(
                                      Tag,
                                      { style: { margin: 0, fontSize: 11 } },
                                      entry.trigger
                                  ),
                                  createElement(
                                      'span',
                                      {
                                          style: {
                                              flex: 1,
                                              minWidth: 0,
                                              overflow: 'hidden',
                                              textOverflow: 'ellipsis',
                                              whiteSpace: 'nowrap',
                                              fontWeight: 600
                                          },
                                          title: entry.eventId
                                      },
                                      entry.eventId
                                  )
                              ),
                              createElement(
                                  'div',
                                  {
                                      style: {
                                          fontSize: 11,
                                          color: '#656d76'
                                      }
                                  },
                                  `图层 #${entry.layerDepth} | 优先级 ${entry.priority}`
                              ),
                              createElement(
                                  'div',
                                  {
                                      style: {
                                          display: 'flex',
                                          gap: 6,
                                          flexWrap: 'wrap'
                                      }
                                  },
                                  createElement(
                                      Button,
                                      {
                                          size: 'small',
                                          type: 'primary',
                                          onClick: () =>
                                              options.onOpenEvent(entry.eventId)
                                      },
                                      '编辑事件'
                                  ),
                                  entry.changeFloorTarget !== undefined
                                      ? createElement(
                                            Button,
                                            {
                                                size: 'small',
                                                onClick: () => {
                                                    const t =
                                                        entry.changeFloorTarget!;
                                                    const pos =
                                                        t.x !== undefined &&
                                                        t.y !== undefined
                                                            ? { x: t.x, y: t.y }
                                                            : undefined;
                                                    inspectorProps.onNavigateMap(
                                                        t.floorId,
                                                        pos
                                                    );
                                                }
                                            },
                                            `跳至 ${entry.changeFloorTarget.floorId}`
                                        )
                                      : null,
                                  createElement(
                                      Button,
                                      {
                                          size: 'small',
                                          danger: true,
                                          onClick: () => {
                                              void unbindEventFromPoint(
                                                  eventScope,
                                                  entry
                                              );
                                          }
                                      },
                                      '解绑'
                                  )
                              )
                          )
                      )
                  ),
            createElement(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
                createElement(
                    'div',
                    { style: subCardStyle },
                    createElement(
                        'div',
                        { style: subTitleStyle },
                        '方式一：新建事件并绑定到此格'
                    ),
                    createElement(
                        'div',
                        { style: fieldLabelStyle },
                        '触发时机'
                    ),
                    createElement(Select, {
                        size: 'small',
                        value: newTrigger,
                        options: TEMPLATE_EVENT_TRIGGERS.map(item => ({
                            value: item.id,
                            label: item.label
                        })),
                        onChange: (value: unknown) => {
                            if (typeof value === 'string') setNewTrigger(value);
                        }
                    }),
                    createElement(
                        'div',
                        { style: fieldLabelStyle },
                        '新事件 ID（默认按楼层与坐标生成，可自定义）'
                    ),
                    createElement(
                        'div',
                        { style: { display: 'flex', gap: 6 } },
                        createElement(Input, {
                            size: 'small',
                            value: newEventId,
                            placeholder: '新事件 ID',
                            onChange: (e: { target: { value: string } }) => {
                                setEventIdEdited(true);
                                setNewEventId(e.target.value);
                            }
                        }),
                        createElement(
                            Button,
                            {
                                size: 'small',
                                type: 'primary',
                                onClick: () => {
                                    void handleCreateAndEdit();
                                }
                            },
                            '新建并编辑'
                        )
                    ),
                    createElement(
                        'div',
                        { style: { fontSize: 11, color: '#656d76' } },
                        '点击后会创建空事件、绑定到当前格，并直接打开事件编辑器。'
                    )
                ),
                createElement(
                    'div',
                    { style: subCardStyle },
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
                        createElement(
                            'div',
                            { style: subTitleStyle },
                            '方式二：复用已有事件'
                        ),
                        createElement(
                            Checkbox,
                            {
                                checked: includeMapEvents,
                                onChange: (e: {
                                    target: { checked: boolean };
                                }) => {
                                    setIncludeMapEvents(e.target.checked);
                                    setBindExistingId(undefined);
                                }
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
                        createElement(Select, {
                            size: 'small',
                            showSearch: true,
                            allowClear: true,
                            style: { flex: 1, minWidth: 0 },
                            placeholder: includeMapEvents
                                ? '搜索公共事件或地图事件...'
                                : '搜索公共事件 (common)...',
                            value: bindExistingId,
                            options: bindSelectOptions,
                            onChange: (value: unknown) =>
                                setBindExistingId(
                                    typeof value === 'string'
                                        ? value
                                        : undefined
                                )
                        }),
                        createElement(
                            Button,
                            {
                                size: 'small',
                                disabled: bindExistingId === undefined,
                                onClick: () => {
                                    void handleBindExisting();
                                }
                            },
                            '绑定'
                        )
                    ),
                    createElement(
                        'div',
                        { style: { fontSize: 11, color: '#656d76' } },
                        '默认只列出公共事件（common），避免被大量地图点事件干扰；需要复用某层事件时可勾选右上角「包含地图事件」。'
                    )
                )
            )
        ),
        data.tileDefaultEvents.length > 0
            ? createElement(
                  'div',
                  { style: sectionStyle },
                  createElement(
                      'div',
                      { style: titleStyle },
                      '图块默认事件（来自 tile.jsonc）'
                  ),
                  createElement(
                      'div',
                      { style: helperStyle },
                      '来自该图块编号的全局默认配置，影响所有使用该图块的格子。'
                  ),
                  data.tileDefaultEvents.map(item =>
                      createElement(
                          'div',
                          {
                              key: `${item.priority}-${item.eventId}`,
                              style: {
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  marginBottom: 4
                              }
                          },
                          createElement('span', null, item.eventId),
                          createElement(
                              Button,
                              {
                                  size: 'small',
                                  onClick: () =>
                                      options.onOpenEvent(item.eventId)
                              },
                              '查看'
                          )
                      )
                  )
              )
            : null,
        createElement(
            'div',
            { style: sectionStyle },
            createElement('div', { style: titleStyle }, '坐标级通行度覆写'),
            createElement(
                'div',
                { style: { marginBottom: 6 } },
                createElement(
                    'div',
                    { style: { color: '#656d76', marginBottom: 4 } },
                    '禁止离开 (cannotMove)'
                ),
                createElement(Checkbox.Group, {
                    value: [...data.cannotMove],
                    options: [...FACE_LIST],
                    onChange: (vals: unknown[]) => {
                        void updateCannotMove(
                            'cannotMove',
                            vals.filter(
                                (v): v is string => typeof v === 'string'
                            )
                        );
                    }
                })
            ),
            createElement(
                'div',
                null,
                createElement(
                    'div',
                    { style: { color: '#656d76', marginBottom: 4 } },
                    '禁止进入 (cannotMoveIn)'
                ),
                createElement(Checkbox.Group, {
                    value: [...data.cannotMoveIn],
                    options: [...FACE_LIST],
                    onChange: (vals: unknown[]) => {
                        void updateCannotMove(
                            'cannotMoveIn',
                            vals.filter(
                                (v): v is string => typeof v === 'string'
                            )
                        );
                    }
                })
            )
        ),
        createElement(
            'div',
            { style: sectionStyle },
            createElement('div', { style: titleStyle }, '楼层特殊坐标标记'),
            createElement(
                'div',
                { style: { display: 'flex', flexWrap: 'wrap', gap: 6 } },
                createElement(
                    Button,
                    {
                        size: 'small',
                        type: data.isUpFloor ? 'primary' : 'default',
                        onClick: () => {
                            void setFloorMarker('upFloor', data.isUpFloor);
                        }
                    },
                    data.isUpFloor ? '取消上楼点 ▲' : '设为上楼点 ▲'
                ),
                createElement(
                    Button,
                    {
                        size: 'small',
                        type: data.isDownFloor ? 'primary' : 'default',
                        onClick: () => {
                            void setFloorMarker('downFloor', data.isDownFloor);
                        }
                    },
                    data.isDownFloor ? '取消下楼点 ▼' : '设为下楼点 ▼'
                ),
                createElement(
                    Button,
                    {
                        size: 'small',
                        type: data.isFlyPoint ? 'primary' : 'default',
                        onClick: () => {
                            void setFloorMarker('flyPoint', data.isFlyPoint);
                        }
                    },
                    data.isFlyPoint ? '取消楼传落点 ◎' : '设为楼传落点 ◎'
                ),
                createElement(
                    Button,
                    {
                        size: 'small',
                        type: data.isStartPoint ? 'primary' : 'default',
                        onClick: () => {
                            void setGlobalStartPoint();
                        }
                    },
                    data.isStartPoint ? '当前出生点 (S)' : '设为出生点 (S)'
                )
            )
        )
    );
}

/**
 * 创建地图选点侧栏检查器渲染函数
 */
export function createTemplatePointInspectorRenderer(
    options: ITemplatePointInspectorOptions
): (props: IMapPointInspectorProps) => ReactElement {
    return (inspectorProps: IMapPointInspectorProps): ReactElement =>
        createElement(PointInspectorView, {
            inspectorProps,
            options
        });
}

//#endregion
