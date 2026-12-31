import { tupleToLocatorNullable } from '@motajs/common';
import {
    Enemy,
    IGameMap,
    IHeroAttribute,
    IMapLayer,
    IReadonlyEnemy,
    MapArea
} from '@user/data-base';
import {
    FunctionGameEvent,
    GameEvent,
    GameEventGroupRaw,
    IEnemyAttr,
    IEnemyRawData,
    IHeroAttr,
    IItemEffect,
    IItemRawData,
    IMapRawData,
    ITileRawData,
    parseEventTrigger
} from '@user/data-common';
import { ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import { IFunctionEventDefinition } from '@/content/event';
import { EventExpressionHandler, hydrateEventStatements } from '@/data/event';
import { attachMapData, setMapAttachedField } from '@/data/map';
import { IShopPlugin } from '@/data/plugin/shop';
import { isNil } from 'lodash-es';

const JSONC_PREFIX_SPLIT = '// --- SYSTEM PREFIX END --- //';

export type ItemEffectMap = Readonly<
    Record<
        string,
        | IItemEffect<IHeroAttr, ICoreState, IHeroAttribute<IHeroAttr>>
        | undefined
    >
>;

export interface IMapHotReloadResult {
    /** 变更的图块格子数量 */
    readonly changedBlocks: number;
    /** 变更的点事件坐标数量 */
    readonly changedPointEvents: number;
    /** 变更的图块事件坐标数量 */
    readonly changedTileEvents: number;
    /** 是否因尺寸变化或新楼层触发了整层重建 */
    readonly rebuilt: boolean;
}

//#region 通用辅助

export function isSameSerialized(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * 解析带系统注释前缀的 JSONC 文本，语法错误时返回 null 而不抛出
 * @param text JSONC 文本
 */
export async function parsePrefixedJsonc<T>(text: string): Promise<T | null> {
    const split = text.split(JSONC_PREFIX_SPLIT);
    const body = split.length === 2 ? split[1] : text;
    const cleaned = body
        .split(/\r?\n/)
        .filter(line => !line.trim().startsWith('//'))
        .join('\n');
    return Promise.resolve()
        .then(() => JSON.parse(cleaned) as T)
        .catch(() => null);
}

export function runWithoutReplay<T>(state: ICoreState, fn: () => T): T {
    state.replaySystem.disable();
    const result = fn();
    state.replaySystem.revert();
    return result;
}

function buildEnemyFromRaw(
    state: ICoreState,
    raw: IEnemyRawData<IEnemyAttr>
): Enemy<IEnemyAttr> {
    const id = state.tileStore.numberToId(raw.num) ?? String(raw.num);
    const enemy = new Enemy<IEnemyAttr>(id, raw.num, {
        ...raw.attribute,
        guard: new Set()
    });
    for (const [codeStr, value] of Object.entries(raw.special)) {
        const creator = state.enemyManager.getSpecial(Number(codeStr));
        if (!creator) continue;
        const special = creator();
        if (!isNil(value)) {
            special.setValue(value);
        }
        enemy.addSpecial(special);
    }
    return enemy;
}

/**
 * 重建当前楼层的怪物上下文并触发显伤与地图伤害刷新
 * @param state 数据端或渲染端主对象
 */
export function refreshCurrentFloorContext(state: ICoreState): void {
    const map = state.hero.location.map;
    const ctx = state.enemyContext;
    if (!map) return;

    const layer = map.eventLayer;
    ctx.setFloor(map.floorId);
    ctx.resize(map.width, map.height);
    ctx.clear();

    if (layer) {
        const data = layer.getMapData();
        const width = layer.width;
        const height = layer.height;
        for (let y = 0; y < height; y++) {
            const rowOffset = y * width;
            for (let x = 0; x < width; x++) {
                const block = data[rowOffset + x];
                if (block <= 0) continue;
                const enemy = state.enemyManager.createEnemy(block);
                if (enemy) {
                    ctx.setEnemyAt({ x, y }, enemy);
                }
            }
        }
    }

    ctx.getDamageSystem()?.markAllDirty();
    ctx.buildup();
}

//#endregion

//#region 地图差异热重载

function patchLayerPointEvents(
    layer: IMapLayer,
    width: number,
    oldLayerEvents: Record<number, Record<number, string>> | undefined,
    newLayerEvents: Record<number, Record<number, string>> | undefined
): number {
    const allIndices = new Set<string>([
        ...Object.keys(oldLayerEvents ?? {}),
        ...Object.keys(newLayerEvents ?? {})
    ]);
    let changed = 0;
    for (const indexKey of allIndices) {
        const indexNum = Number(indexKey);
        const oldSlot = oldLayerEvents?.[indexNum];
        const newSlot = newLayerEvents?.[indexNum];
        if (isSameSerialized(oldSlot, newSlot)) continue;

        const x = indexNum % width;
        const y = Math.floor(indexNum / width);
        const view = layer.event(x, y);
        if (!view) continue;
        view.clear();
        if (newSlot) {
            for (const [priority, id] of Object.entries(newSlot)) {
                view.set(Number(priority), id);
            }
        }
        view.markPure();
        changed++;
    }
    return changed;
}

function patchLayerTileEvents(
    layer: IMapLayer,
    width: number,
    oldLayerTileEvents: Record<number, Record<number, string>> | undefined,
    newLayerTileEvents: Record<number, Record<number, string>> | undefined
): number {
    const allIndices = new Set<string>([
        ...Object.keys(oldLayerTileEvents ?? {}),
        ...Object.keys(newLayerTileEvents ?? {})
    ]);
    let changed = 0;
    for (const indexKey of allIndices) {
        const indexNum = Number(indexKey);
        const oldSlot = oldLayerTileEvents?.[indexNum];
        const newSlot = newLayerTileEvents?.[indexNum];
        if (isSameSerialized(oldSlot, newSlot)) continue;

        const x = indexNum % width;
        const y = Math.floor(indexNum / width);
        const parsed = new Map<number, string>();
        if (newSlot) {
            for (const [priority, id] of Object.entries(newSlot)) {
                parsed.set(Number(priority), id);
            }
        }
        layer.setInitialTileEvents(x, y, parsed);
        const staticTile = layer.getTile(x, y);
        if (staticTile) {
            const tileView = staticTile.tileEvent();
            tileView.clear();
            for (const [priority, id] of parsed) {
                tileView.set(priority, id);
            }
            tileView.markPure();
        }
        changed++;
    }
    return changed;
}

function populateNewLayer(
    gameMap: IGameMap,
    raw: IMapRawData,
    z: number,
    data: number[]
): IMapLayer {
    const alias = raw.layerAlias[z] ?? `layer_${z}`;
    const layer = gameMap.addLayer(alias);
    layer.setMapRef(new Uint32Array(data));
    layer.setZIndex(z);
    layer.replaceReference(new Uint32Array(data), raw.width, gameMap.height);
    patchLayerPointEvents(layer, raw.width, undefined, raw.events[z]);
    patchLayerTileEvents(layer, raw.width, undefined, raw.tileEvents?.[z]);
    if (alias === 'event') {
        gameMap.setEventLayer(layer);
    }
    return layer;
}

function patchMapMetadata(
    state: ICoreState,
    gameMap: IGameMap,
    oldRaw: IMapRawData | null,
    newRaw: IMapRawData
): void {
    if (!oldRaw || oldRaw.title !== newRaw.title) {
        gameMap.setTitle(newRaw.title);
    }
    if (!oldRaw || oldRaw.defaultGround !== newRaw.defaultGround) {
        const bg = state.tileStore.num(newRaw.defaultGround);
        if (!isNil(bg)) {
            gameMap.setBackground(bg);
        }
    }
    if (!oldRaw || !isSameSerialized(oldRaw.images, newRaw.images)) {
        gameMap.setImages(newRaw.images ?? []);
    }
    if (!oldRaw || oldRaw.ratio !== newRaw.ratio) {
        gameMap.setRatio(newRaw.ratio);
    }

    if (!oldRaw) {
        attachMapData(gameMap, newRaw);
        return;
    }

    if (oldRaw.canFlyTo !== newRaw.canFlyTo) {
        setMapAttachedField(gameMap, 'canFlyTo', newRaw.canFlyTo);
    }
    if (oldRaw.canFlyFrom !== newRaw.canFlyFrom) {
        setMapAttachedField(gameMap, 'canFlyFrom', newRaw.canFlyFrom);
    }
    if (oldRaw.canUseQuickShop !== newRaw.canUseQuickShop) {
        setMapAttachedField(gameMap, 'canUseQuickShop', newRaw.canUseQuickShop);
    }
    if (oldRaw.cannotViewMap !== newRaw.cannotViewMap) {
        setMapAttachedField(gameMap, 'cannotViewMap', newRaw.cannotViewMap);
    }
    if (
        (oldRaw.cannotMoveDirectly ?? false) !==
        (newRaw.cannotMoveDirectly ?? false)
    ) {
        setMapAttachedField(
            gameMap,
            'cannotMoveDirectly',
            newRaw.cannotMoveDirectly ?? false
        );
    }
    if ((oldRaw.underGround ?? false) !== (newRaw.underGround ?? false)) {
        setMapAttachedField(
            gameMap,
            'underGround',
            newRaw.underGround ?? false
        );
    }
    if (!isSameSerialized(oldRaw.upFloor, newRaw.upFloor)) {
        setMapAttachedField(
            gameMap,
            'upFloor',
            tupleToLocatorNullable(newRaw.upFloor)
        );
    }
    if (!isSameSerialized(oldRaw.downFloor, newRaw.downFloor)) {
        setMapAttachedField(
            gameMap,
            'downFloor',
            tupleToLocatorNullable(newRaw.downFloor)
        );
    }
    if (!isSameSerialized(oldRaw.flyPoint, newRaw.flyPoint)) {
        setMapAttachedField(
            gameMap,
            'flyPoint',
            tupleToLocatorNullable(newRaw.flyPoint)
        );
    }
    if (oldRaw.color !== newRaw.color) {
        setMapAttachedField(gameMap, 'color', newRaw.color);
    }
    if (!isSameSerialized(oldRaw.weather, newRaw.weather)) {
        setMapAttachedField(gameMap, 'weather', newRaw.weather);
    }
    if (oldRaw.bgm !== newRaw.bgm) {
        setMapAttachedField(gameMap, 'bgm', newRaw.bgm);
    }
    if (!isSameSerialized(oldRaw.cannotMove, newRaw.cannotMove)) {
        setMapAttachedField(
            gameMap,
            'cannotMove',
            newRaw.cannotMove ? structuredClone(newRaw.cannotMove) : undefined
        );
    }
    if (!isSameSerialized(oldRaw.cannotMoveIn, newRaw.cannotMoveIn)) {
        setMapAttachedField(
            gameMap,
            'cannotMoveIn',
            newRaw.cannotMoveIn
                ? structuredClone(newRaw.cannotMoveIn)
                : undefined
        );
    }
}

/**
 * 以参考基准差异（oldRaw 对比 + 更新图层参考基准）将新地图热补丁到运行中楼层：
 * 仅覆盖在编辑器中发生改动的格子、点事件、图块事件与楼层属性，保留玩家局内已打怪/已拾取进度，
 * 同时更新图层参考基准以保持后续存读档增量压缩一致。
 * @param state 数据端或渲染端主对象
 * @param oldRaw 上一次加载的楼层原始配置（新楼层可传 null）
 * @param newRaw 本次重新读取并合并默认值后的楼层原始配置
 */
export function applyMapHotReload(
    state: ICoreState,
    oldRaw: IMapRawData | null,
    newRaw: IMapRawData
): IMapHotReloadResult {
    return runWithoutReplay(state, () => {
        state.mapStore.addMap(newRaw);
        const existing = state.maps.getMap(newRaw.floorId);
        const firstLayerData = Object.values(newRaw.map)[0];
        if (!firstLayerData || newRaw.width <= 0) {
            return {
                changedBlocks: 0,
                changedPointEvents: 0,
                changedTileEvents: 0,
                rebuilt: false
            };
        }
        const newHeight = Math.floor(firstLayerData.length / newRaw.width);
        if (newHeight <= 0 || firstLayerData.length % newRaw.width !== 0) {
            return {
                changedBlocks: 0,
                changedPointEvents: 0,
                changedTileEvents: 0,
                rebuilt: false
            };
        }

        if (!existing) {
            const created = state.maps.fromRaw(newRaw);
            if (!created) {
                return {
                    changedBlocks: 0,
                    changedPointEvents: 0,
                    changedTileEvents: 0,
                    rebuilt: false
                };
            }
            attachMapData(created, newRaw);
            for (const layer of created.layerList) {
                const rawArr = newRaw.map[layer.zIndex];
                if (rawArr) {
                    layer.replaceReference(
                        new Uint32Array(rawArr),
                        newRaw.width,
                        newHeight
                    );
                }
            }
            created.setActiveStatus(true);
            return {
                changedBlocks: firstLayerData.length,
                changedPointEvents: 0,
                changedTileEvents: 0,
                rebuilt: true
            };
        }

        const sameSize =
            existing.width === newRaw.width && existing.height === newHeight;
        const layerByZ = new Map<number, IMapLayer>();
        for (const layer of existing.layerList) {
            layerByZ.set(layer.zIndex, layer);
        }

        let changedBlocks = 0;
        let changedPointEvents = 0;
        let changedTileEvents = 0;

        if (!sameSize) {
            existing.resizeLayer(newRaw.width, newHeight, false);
        }

        const nextZSet = new Set<number>();
        for (const [zStr, newArr] of Object.entries(newRaw.map)) {
            const z = Number(zStr);
            nextZSet.add(z);
            const layer = layerByZ.get(z);
            if (!layer) {
                populateNewLayer(existing, newRaw, z, newArr);
                changedBlocks += newArr.length;
                continue;
            }

            if (sameSize && oldRaw && oldRaw.map[z]?.length === newArr.length) {
                const oldArr = oldRaw.map[z];
                for (let i = 0; i < newArr.length; i++) {
                    if (newArr[i] === oldArr[i]) continue;
                    const x = i % newRaw.width;
                    const y = Math.floor(i / newRaw.width);
                    layer.setBlock(newArr[i], x, y);
                    changedBlocks++;
                }
            } else {
                layer.setMapRef(new Uint32Array(newArr));
                changedBlocks += newArr.length;
            }

            layer.replaceReference(
                new Uint32Array(newArr),
                newRaw.width,
                newHeight
            );

            changedPointEvents += patchLayerPointEvents(
                layer,
                newRaw.width,
                sameSize ? oldRaw?.events[z] : undefined,
                newRaw.events[z]
            );
            changedTileEvents += patchLayerTileEvents(
                layer,
                newRaw.width,
                sameSize ? oldRaw?.tileEvents?.[z] : undefined,
                newRaw.tileEvents?.[z]
            );
        }

        for (const [z, layer] of layerByZ) {
            if (nextZSet.has(z) || layer === existing.eventLayer) continue;
            existing.removeLayer(layer);
        }

        patchMapMetadata(state, existing, oldRaw, newRaw);

        return {
            changedBlocks,
            changedPointEvents,
            changedTileEvents,
            rebuilt: !sameSize
        };
    });
}

//#endregion

//#region 实体与事件热重载

/**
 * 热重载怪物配置：按原始定义差异更新被修改或新增的怪物模板，保留局内未改配置怪物的动态改动
 * @param state 数据端或渲染端主对象
 * @param oldRawList 旧怪物配置列表
 * @param newRawList 新怪物配置列表（已合并默认值）
 */
export function applyEnemyHotReload(
    state: ICoreState,
    oldRawList: readonly IEnemyRawData<IEnemyAttr>[],
    newRawList: readonly IEnemyRawData<IEnemyAttr>[]
): number {
    return runWithoutReplay(state, () => {
        const oldByNum = new Map<number, IEnemyRawData<IEnemyAttr>>();
        for (const item of oldRawList) {
            oldByNum.set(item.num, item);
        }

        const newNums = new Set<number>();
        const newRef = new Map<number, IReadonlyEnemy<IEnemyAttr>>();
        let changed = 0;

        for (const raw of newRawList) {
            newNums.add(raw.num);
            state.enemyStore.setEnemy(raw);
            const built = buildEnemyFromRaw(state, raw);
            newRef.set(raw.num, built);

            const prev = oldByNum.get(raw.num);
            if (!prev) {
                state.enemyManager.addPrefab(built);
                changed++;
            } else if (!isSameSerialized(prev, raw)) {
                state.enemyManager.changePrefab(raw.num, built);
                changed++;
            }
        }

        for (const oldNum of oldByNum.keys()) {
            if (newNums.has(oldNum)) continue;
            state.enemyStore.deleteEnemy(oldNum);
            state.enemyManager.deletePrefab(oldNum);
            changed++;
        }

        state.enemyManager.replaceReference(newRef);
        refreshCurrentFloorContext(state);
        return changed;
    });
}

/**
 * 热重载道具原始配置与脚本效果映射
 * @param state 数据端或渲染端主对象
 * @param oldRawList 旧道具配置列表
 * @param newRawList 新道具配置列表（已合并默认值）
 * @param effectMap 当前生效的 src/content/item.ts 道具效果映射
 */
export function applyItemHotReload(
    state: ICoreState,
    oldRawList: readonly IItemRawData<IHeroAttr>[],
    newRawList: readonly IItemRawData<IHeroAttr>[],
    effectMap: ItemEffectMap
): number {
    const newNums = new Set<number>();
    for (const item of newRawList) {
        newNums.add(item.num);
        const key = `item${item.num.toString().padStart(3, '0')}`;
        const effect = effectMap[key];
        if (effect) {
            state.itemStore.setItem({ ...item, effect });
        } else {
            state.itemStore.setItem(item);
        }
    }
    for (const oldItem of oldRawList) {
        if (newNums.has(oldItem.num)) continue;
        state.itemStore.deleteItem(oldItem.num);
    }
    refreshCurrentFloorContext(state);
    return newRawList.length;
}

/**
 * 热重载图块定义配置
 * @param state 数据端或渲染端主对象
 * @param oldRawList 旧图块配置列表
 * @param newRawList 新图块配置列表（已合并默认值）
 */
export function applyTileHotReload(
    state: ICoreState,
    oldRawList: readonly ITileRawData[],
    newRawList: readonly ITileRawData[]
): number {
    const newNums = new Set<number>();
    for (const tile of newRawList) {
        newNums.add(tile.num);
        state.tileStore.setTile(tile);
    }
    for (const oldTile of oldRawList) {
        if (newNums.has(oldTile.num)) continue;
        state.tileStore.deleteTile(oldTile.num);
    }
    refreshCurrentFloorContext(state);
    return newRawList.length;
}

/**
 * 热重载单个 JSONC 事件分组文件
 * @param state 数据端或渲染端主对象
 * @param oldGroup 上一次加载的事件分组对象
 * @param newGroup 本次重新读取的事件分组对象
 * @param expressions 当前生效的事件表达式表
 * @param customEventIds 由 src/content/event.ts 静态注册的事件 id 集合
 */
export function applyEventGroupHotReload(
    state: ICoreState,
    oldGroup: GameEventGroupRaw | null,
    newGroup: GameEventGroupRaw,
    expressions: Readonly<Record<string, EventExpressionHandler>>,
    customEventIds: ReadonlySet<string>
): number {
    const interpreter = state.eventSystem.executor.interpreter;
    const nextIds = new Set<string>();
    let updated = 0;

    for (const [id, raw] of Object.entries(newGroup)) {
        nextIds.add(id);
        if (customEventIds.has(id)) continue;
        const statements = hydrateEventStatements(raw.statements, expressions);
        const event = new GameEvent(interpreter, statements);
        event.setTrigger(parseEventTrigger(raw.trigger));
        state.eventStore.setEvent(id, event);
        updated++;
    }

    if (oldGroup) {
        for (const oldId of Object.keys(oldGroup)) {
            if (nextIds.has(oldId) || customEventIds.has(oldId)) continue;
            state.eventStore.deleteEvent(oldId);
        }
    }

    return updated;
}

/**
 * 热重载 src/content/event.ts 中的函数型自定义事件与事件表达式，并同步重水合已缓存的 JSONC 事件
 * @param state 数据端或渲染端主对象
 * @param prevCustomIds 上一次注册的自定义事件 id 集合
 * @param nextCustom 最新的自定义事件定义表
 * @param nextExpressions 最新的事件表达式表
 * @param loadedGroups 已缓存的 JSONC 事件分组映射
 */
export function applyCustomEventsHotReload(
    state: ICoreState,
    prevCustomIds: ReadonlySet<string>,
    nextCustom: Readonly<Record<string, IFunctionEventDefinition>>,
    nextExpressions: Readonly<Record<string, EventExpressionHandler>>,
    loadedGroups: ReadonlyMap<string, GameEventGroupRaw>
): Set<string> {
    const interpreter = state.eventSystem.executor.interpreter;
    const nextCustomIds = new Set<string>(Object.keys(nextCustom));

    for (const oldId of prevCustomIds) {
        if (!nextCustomIds.has(oldId)) {
            state.eventStore.deleteEvent(oldId);
        }
    }

    for (const group of loadedGroups.values()) {
        for (const [id, raw] of Object.entries(group)) {
            if (nextCustomIds.has(id)) continue;
            const statements = hydrateEventStatements(
                raw.statements,
                nextExpressions
            );
            const event = new GameEvent(interpreter, statements);
            event.setTrigger(parseEventTrigger(raw.trigger));
            state.eventStore.setEvent(id, event);
        }
    }

    for (const [id, def] of Object.entries(nextCustom)) {
        const event = new FunctionGameEvent(
            interpreter,
            def.handler,
            parseEventTrigger(def.trigger)
        );
        state.eventStore.setEvent(id, event);
    }

    return nextCustomIds;
}

/**
 * 热重载 core.jsonc 中的运行期可即时同步配置（标题、楼层分区、商店与快捷商店）
 * @param state 数据端或渲染端主对象
 * @param oldCore 旧核心配置
 * @param newCore 新核心配置
 */
export function applyCoreConfigHotReload(
    state: ICoreState,
    oldCore: ICoreStateCoreConfig | null,
    newCore: ICoreStateCoreConfig
): void {
    state.loader.setConfig('core', newCore);

    if (typeof document !== 'undefined') {
        document.title = newCore.title || newCore.name;
    }

    if (!oldCore || !isSameSerialized(oldCore.floorAreas, newCore.floorAreas)) {
        const areas = new Set<MapArea>();
        if (newCore.floorAreas.length > 0) {
            if (Array.isArray(newCore.floorAreas[0])) {
                for (const entry of newCore.floorAreas) {
                    if (Array.isArray(entry) && entry.length > 0) {
                        areas.add(entry);
                    }
                }
            } else {
                areas.add(newCore.floorAreas as MapArea);
            }
        }
        if (areas.size > 0) {
            state.maps.setArea(areas);
            state.maps.useAutoActivitor(true);
            const currentFloor = state.hero.location.map?.floorId;
            if (currentFloor) {
                state.maps.activeArea(currentFloor);
            }
        } else {
            state.maps.setArea(new Set());
            state.maps.useAutoActivitor(false);
            for (const [, gameMap] of state.maps.iterateAllMaps()) {
                gameMap.setActiveStatus(true);
            }
        }
    }

    const shopPlugin = state.getDataPlugin<IShopPlugin>('data-shop-plugin');
    if (!shopPlugin) return;

    const oldQuick = oldCore?.init.quickShops ?? [];
    const newQuick = newCore.init.quickShops ?? [];
    if (!oldCore || !isSameSerialized(oldQuick, newQuick)) {
        const quickShop = shopPlugin.plugin.quickShop;
        quickShop.clear();
        for (const entry of newQuick) {
            quickShop.register(entry);
        }
    }

    const oldShops = oldCore?.init.shop ?? [];
    const newShops = newCore.init.shop ?? [];
    if (!oldCore || !isSameSerialized(oldShops, newShops)) {
        const manager = shopPlugin.plugin.manager;
        const oldById = new Map(oldShops.map(item => [item.id, item]));
        const newIds = new Set<string>();
        for (const conf of newShops) {
            newIds.add(conf.id);
            const prev = oldById.get(conf.id);
            if (prev && isSameSerialized(prev, conf)) continue;
            if (manager.getShop(conf.id)) {
                manager.removeShop(conf.id);
            }
            const shop = shopPlugin.plugin.createShopState(conf.id);
            if (conf.currency) {
                shop.setCurrency(conf.currency);
            }
            if (conf.enabled) {
                shop.enable();
            } else {
                shop.disable();
            }
            for (const [itemNum, count] of conf.items) {
                shop.addItem(itemNum, count);
            }
            if (conf.prices) {
                for (const [itemNum, buyPrice, sellPrice] of conf.prices) {
                    shop.setPrice(itemNum, buyPrice, sellPrice);
                }
            }
            manager.addShop(shop);
        }
        for (const oldId of oldById.keys()) {
            if (!newIds.has(oldId)) {
                manager.removeShop(oldId);
            }
        }
    }
}

//#endregion
