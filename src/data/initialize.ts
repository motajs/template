import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    FunctionGameEvent,
    GameEvent,
    IEnemyAttr,
    IEnemyRawData,
    IFacedTileLocator,
    IHeroAttr,
    IItemEffect,
    IItemRawData,
    ITileRawData,
    TileType,
    parseEventTrigger
} from '@user/data-common';
import { TERMINAL_FLOOR_TILE_IDS } from './config';
import {
    IHeroAttribute,
    PercentageModifier,
    ValueModifier
} from '@user/data-base';
import { ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import { customEvents, eventExpressions } from '@/content/event';
import * as itemEffects from '@/content/item';
import {
    ICombatWeakHandler,
    IMapDamageTriggerHooks,
    initializeEnemy
} from './enemy';
import { initializeReplay } from './replay';
import { hydrateEventStatements, registerCoreDataEvents } from './event';
import { IHookable } from '@motajs/common';
import {
    areOnlyPureChangeFloorEvents,
    createPathCostFunction,
    DefaultHeroMoveTopImpl,
    PathPassPredicateImpl
} from './hero';
import {
    DefaultDataLoaderHook,
    IDefaultDataLoaderHook,
    mergeConfigDefaults
} from './loader';
import { IDataMainPlugin } from './types';
import { initializeHooks, initializeLoaderHooks } from './hook';
import { CoreStateReseter, getSeededRandom, ICoreStateReseter } from './misc';
import { getMapAttachedData } from './map';
import { MAIN_DATA_PLUGIN_ID } from './constant';
import { isNil } from 'lodash-es';
import { dataLogger } from './logger';

interface IFaceBindingEntry {
    /** 朝向方向 */
    readonly dir: FaceDirection;
    /** 绑定的目标图块数字 */
    readonly num: number;
    /** 声明该绑定的来源图块数字 */
    readonly source: number;
}

export class MainDataPlugin implements IDataMainPlugin {
    readonly id: string = MAIN_DATA_PLUGIN_ID;
    readonly dataDeps: string[] = [];

    weak!: ICombatWeakHandler;
    mapDamageTrigger!: IHookable<IMapDamageTriggerHooks>;
    reseter!: ICoreStateReseter;

    /** 加载器钩子 */
    private readonly loaderHook: IDefaultDataLoaderHook =
        new DefaultDataLoaderHook();

    constructor(readonly heroFace: FaceGroup) {}

    awake(state: ICoreState): void {
        // 朝向组初始化
        const dir4 = new Dir4FaceHandler();
        const dir8 = new Dir8FaceHandler();
        state.faceManager.register(FaceGroup.Dir4, dir4);
        state.faceManager.registerById('dir4', dir4);
        state.faceManager.register(FaceGroup.Dir8, dir8);
        state.faceManager.registerById('dir8', dir8);

        // 寻路初始化
        const predicate = new PathPassPredicateImpl(state);
        state.pathfinding.finder.usePassPredicate(predicate);
        state.pathfinding.finder.useCostFunction(
            createPathCostFunction(state, false)
        );
        // 瞬移回退策略：返回 true 时回退为逐步行走，返回 false 时执行瞬移
        state.pathfinding.useFallbackPolicy(steps => {
            if (steps.length <= 1) return true;
            const map = state.hero.location.map;
            const layer = map?.eventLayer;
            if (!map || !layer) return true;

            if (
                state.flags.getFieldValueDefaults('cannotMoveDirectly', false)
            ) {
                return true;
            }
            const attached = getMapAttachedData(map);
            if (attached && attached.cannotMoveDirectly) {
                return true;
            }

            // 防止中毒状态下瞬移直接致死
            const poison = state.flags.getFieldValueDefaults('poison', 0);
            if (poison > 0) {
                const hp = state.hero.attribute.getFinalAttribute('hp');
                if (steps.length * poison >= hp) return true;
            }

            const ignoreChangeFloor = Boolean(
                state.flags.getFieldValue<boolean>('ignoreChangeFLoor')
            );
            const specialTerrainIds = new Set([
                'lava',
                'blueLava',
                'lavaNet',
                'poisonNet',
                'weakNet',
                'curseNet',
                'ski'
            ]);
            const events = state.eventSystem;
            const mapDamage = state.enemyContext.getMapDamage();
            // 校验路径上的每个中间格与终点格：存在交互图块、事件、冰面或地图伤害时回退逐步行走，避免瞬移跳过交互
            for (let i = 0; i < steps.length; i++) {
                const { x, y } = steps[i].to;
                const isLast = i === steps.length - 1;
                const block = layer.getBlock(x, y);
                if (block !== 0) {
                    const tileRaw = state.tileStore.getData(block);
                    if (
                        !tileRaw ||
                        !tileRaw.eventPass ||
                        tileRaw.type === TileType.Item ||
                        specialTerrainIds.has(tileRaw.id)
                    ) {
                        return true;
                    }
                    if (TERMINAL_FLOOR_TILE_IDS.has(tileRaw.id)) {
                        if (isLast || !ignoreChangeFloor) return true;
                    }
                }

                // 不可通行图块已在上文提前回退，此处仅需检查踏入/离开事件
                if (
                    events.collectEvent(layer, EventTrigger.OnLeave, x, y)
                        .length > 0
                ) {
                    return true;
                }
                const enterInvocations = events.collectEvent(
                    layer,
                    EventTrigger.OnEnter,
                    x,
                    y
                );
                if (enterInvocations.length > 0) {
                    if (isLast || !ignoreChangeFloor) return true;
                    // 中间格仅挂载纯 changeFloor 事件时，允许在 ignoreChangeFLoor 下直接瞬移跨过
                    if (
                        !areOnlyPureChangeFloorEvents(state, enterInvocations)
                    ) {
                        return true;
                    }
                }
                const reduced = mapDamage?.getReducedDamage({ x, y });
                if (
                    reduced &&
                    (reduced.damage > 0 ||
                        reduced.extra.catch.size > 0 ||
                        reduced.extra.repulse.size > 0)
                ) {
                    return true;
                }
                for (const other of map.layerList) {
                    if (other === layer || !other.visible) continue;
                    const bgNum = other.getBlock(x, y);
                    if (bgNum <= 0) continue;
                    if (state.tileStore.numberToId(bgNum) === 'ski') {
                        return true;
                    }
                }
            }
            return false;
        });
        // 初始状态下勇士不在任何楼层，切换楼层后再具体设置
        state.pathfinding.finder.useMapLayer(null);

        // 加载
        state.loader.addHook(this.loaderHook);
        initializeLoaderHooks(state);

        // 录像与状态重置器初始化
        initializeReplay(state);
        registerCoreDataEvents(state);
        this.reseter = new CoreStateReseter(state);

        // 存档初始化：确保标志、地图与怪物原型先于勇士位置恢复，使切层钩子能看到完整状态
        state.addSaveableContent('@system/flags', state.flags);
        state.addSaveableContent('@system/random', getSeededRandom(state));
        state.addSaveableContent('@system/maps', state.maps);
        state.addSaveableContent('@system/enemy', state.enemyManager);
        state.addSaveableContent('@system/hero', state.hero);
        state.addSaveableContent('@system/replay', state.replaySystem);
        state.addSaveableContent('@system/metadata', state.meta);
    }

    async initialize(): Promise<void> {}

    async afterLoad(state: ICoreState): Promise<void> {
        // 进行勇士的加载后初始化
        const coreConfig = state.loader.getConfig<ICoreStateCoreConfig>('core');
        if (!coreConfig) {
            dataLogger.error(2, 'Data');
            return;
        }

        // 注册图块、怪物与道具原始数据（自动按 defaults/*.jsonc 递归补齐缺省字段）
        const tileDefaults =
            state.loader.getConfig<Partial<ITileRawData>>('tile-default');
        const rawTiles = state.loader.getConfig<ITileRawData[]>('tile') ?? [];
        const tiles: ITileRawData[] = [];
        for (const rawTile of rawTiles) {
            const tile = mergeConfigDefaults(rawTile, tileDefaults);
            tiles.push(tile);
            state.tileStore.addTile(tile);
        }
        this.registerRoleFaces(state, tiles);

        const enemyDefaults =
            state.loader.getConfig<Partial<IEnemyRawData<IEnemyAttr>>>(
                'enemy-default'
            );
        const enemies =
            state.loader.getConfig<IEnemyRawData<IEnemyAttr>[]>('enemy') ?? [];
        for (const rawEnemy of enemies) {
            state.enemyStore.addEnemy(
                mergeConfigDefaults(rawEnemy, enemyDefaults)
            );
        }

        const effectMap = itemEffects as Record<
            string,
            | IItemEffect<IHeroAttr, ICoreState, IHeroAttribute<IHeroAttr>>
            | undefined
        >;
        const itemDefaults =
            state.loader.getConfig<Partial<IItemRawData<IHeroAttr>>>(
                'item-default'
            );
        const items =
            state.loader.getConfig<IItemRawData<IHeroAttr>[]>('item') ?? [];
        for (const rawItem of items) {
            const item = mergeConfigDefaults(rawItem, itemDefaults);
            const key = `item${item.num.toString().padStart(3, '0')}`;
            const effect = effectMap[key];
            if (effect) {
                state.itemStore.addItem({ ...item, effect });
            } else {
                state.itemStore.addItem(item);
            }
        }

        // 注册并初始化所有楼层地图与事件
        await this.loaderHook.waitLoaded();
        const interpreter = state.eventSystem.executor.interpreter;
        for (const group of this.loaderHook.getLoadedEvents()) {
            for (const [id, raw] of Object.entries(group)) {
                const statements = hydrateEventStatements(
                    raw.statements,
                    eventExpressions
                );
                const event = new GameEvent(interpreter, statements);
                event.setTrigger(parseEventTrigger(raw.trigger));
                state.eventStore.addEvent(id, event);
            }
        }
        for (const [id, def] of Object.entries(customEvents)) {
            const event = new FunctionGameEvent(
                interpreter,
                def.handler,
                parseEventTrigger(def.trigger)
            );
            state.eventStore.addEvent(id, event);
        }

        for (const map of this.loaderHook.getLoadedMaps()) {
            state.mapStore.addMap(map);
        }

        const dir = state.faceManager.get(this.heroFace);
        if (!dir) {
            dataLogger.error(3);
            return;
        }
        state.hero.createAttribute(coreConfig.init.hero.attribute);
        state.hero.registerModifier(
            '@system/value',
            () => new ValueModifier(0) as never
        );
        state.hero.registerModifier(
            '@system/percentage',
            () => new PercentageModifier(0) as never
        );
        const location: IFacedTileLocator = {
            x: coreConfig.init.hero.x,
            y: coreConfig.init.hero.y,
            direction: coreConfig.init.hero.direction ?? FaceDirection.Down
        };
        state.hero.createLocation(location, dir);

        // 依赖勇士属性与位置的系统初始化（需在进入初始楼层前完成，以便切层钩子生效）
        state.pathfinding.finder.useFaceHandler(dir);
        state.pathfinding.useMover(state.hero.location.mover);
        const heroMoveTopImpl = new DefaultHeroMoveTopImpl(state);
        state.hero.location.mover.useTopImplementation(heroMoveTopImpl);
        const enemyReturns = initializeEnemy(state);
        this.weak = enemyReturns.weak;
        this.mapDamageTrigger = enemyReturns.mapDamageTrigger;
        initializeHooks(state);

        // 统一通过配置驱动的重置器计算初始楼层、怪物基准、标志位、商店与勇士状态
        this.reseter.reset();

        // 开发态阻断 item.ts / event.ts 冒泡触发整页刷新，由 src/dev/hotReload.ts 负责热替换注册表
        if (import.meta.hot) {
            import.meta.hot.accept(
                ['@/content/item', '@/content/event'],
                () => {}
            );
        }
    }

    /**
     * 注册朝向绑定信息
     * @param state 数据端主对象
     * @param tiles 需要初始化的图块列表
     */
    private registerRoleFaces(state: ICoreState, tiles: ITileRawData[]) {
        const groups: IFaceBindingEntry[][] = [];
        const numToGroup = new Map<number, number>();

        // 扫描朝向信息，生成朝向图
        for (const tile of tiles) {
            if (!tile.faceIds || tile.faceIds.length === 0) continue;
            let groupIndex = -1;
            for (const [, num] of tile.faceIds) {
                const existing = numToGroup.get(num);
                if (isNil(existing) || groupIndex === existing) continue;
                if (groupIndex === -1) {
                    groupIndex = existing;
                } else {
                    for (const entry of groups[existing]) {
                        numToGroup.set(entry.num, groupIndex);
                    }
                    groups[groupIndex].push(...groups[existing]);
                    groups[existing] = [];
                }
            }
            if (groupIndex === -1) {
                groupIndex = groups.length;
                groups.push([]);
            }
            for (const [dir, num] of tile.faceIds) {
                groups[groupIndex].push({ dir, num, source: tile.num });
                numToGroup.set(num, groupIndex);
            }
        }

        // 绑定朝向图并进行冲突检查
        for (const group of groups) {
            if (group.length === 0) continue;
            const dirToEntry = new Map<FaceDirection, IFaceBindingEntry>();
            const numToEntry = new Map<number, IFaceBindingEntry>();
            let conflict = false;

            for (const entry of group) {
                const prevByDir = dirToEntry.get(entry.dir);
                if (prevByDir && prevByDir.num !== entry.num) {
                    dataLogger.warn(
                        8,
                        prevByDir.source.toString(),
                        prevByDir.num.toString(),
                        entry.dir.toString(),
                        entry.source.toString(),
                        entry.num.toString()
                    );
                    conflict = true;
                    break;
                }
                const prevByNum = numToEntry.get(entry.num);
                if (prevByNum && prevByNum.dir !== entry.dir) {
                    dataLogger.warn(
                        8,
                        prevByNum.source.toString(),
                        prevByNum.num.toString(),
                        prevByNum.dir.toString(),
                        entry.source.toString(),
                        entry.num.toString()
                    );
                    conflict = true;
                    break;
                }
                dirToEntry.set(entry.dir, entry);
                numToEntry.set(entry.num, entry);
            }
            if (conflict) continue;

            const downEntry = dirToEntry.get(FaceDirection.Down);
            const firstEntry = group[0];
            const rootDir = downEntry ? FaceDirection.Down : firstEntry.dir;
            const rootNum = downEntry ? downEntry.num : firstEntry.num;

            state.roleFace.malloc(rootNum, rootDir);
            for (const [dir, entry] of dirToEntry) {
                if (entry.num === rootNum) continue;
                state.roleFace.bind(entry.num, rootNum, dir);
            }
        }
    }
}
