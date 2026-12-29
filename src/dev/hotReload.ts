import {
    GameEventGroupRaw,
    IEnemyAttr,
    IEnemyRawData,
    IHeroAttr,
    IItemRawData,
    IMapRawData,
    ITileRawData
} from '@user/data-common';
import { ICoreStateCoreConfig } from '@user/data-state';
import { IClientConfig, IClientCore } from '@user/client-modules';
import {
    customEvents as initialCustomEvents,
    eventExpressions as initialEventExpressions,
    IFunctionEventDefinition
} from '@/content/event';
import * as initialItemEffects from '@/content/item';
import { EventExpressionHandler } from '@/data/event';
import { mergeConfigDefaults } from '@/data/loader';
import { MAIN_CLIENT_PLUGIN_ID } from '@/client/constant';
import { IMainClientPlugin } from '@/client/initialize';
import { isEventBgmKeep } from '@/client/misc/audioVolume';
import {
    applyCoreConfigHotReload,
    applyCustomEventsHotReload,
    applyEnemyHotReload,
    applyEventGroupHotReload,
    applyItemHotReload,
    applyMapHotReload,
    applyTileHotReload,
    isSameSerialized,
    ItemEffectMap,
    parsePrefixedJsonc,
    refreshCurrentFloorContext,
    runWithoutReplay
} from './hotReloadCore';

const CONTENT_HMR_EVENT = 'mota:content-hmr';

export interface IContentHmrPayload {
    /** 相对 public/content 的变更文件列表 */
    readonly paths: readonly string[];
}

export interface IDevHotReloadController {
    /**
     * 按变更文件路径列表排队执行内容热重载
     * @param paths 相对 public/content 的 posix 文件路径
     */
    enqueueContentPaths(paths: readonly string[]): Promise<void>;

    /**
     * 热替换 src/content/item.ts 导出的道具效果映射
     * @param nextEffects 最新的道具效果模块导出表
     */
    reloadItemEffects(nextEffects: ItemEffectMap): void;

    /**
     * 热替换 src/content/event.ts 导出的自定义事件与表达式表
     * @param nextCustom 最新的函数型自定义事件映射
     * @param nextExpressions 最新的事件表达式映射
     */
    reloadCustomEvents(
        nextCustom: Readonly<Record<string, IFunctionEventDefinition>>,
        nextExpressions: Readonly<Record<string, EventExpressionHandler>>
    ): Promise<void>;
}

async function fetchContentJsonc<T>(relPath: string): Promise<T | null> {
    const base = import.meta.env.BASE_URL ?? '/';
    const url = `${base}content/${relPath}?t=${Date.now()}`;
    const response = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (!response || !response.ok) return null;
    const text = await response.text().catch(() => null);
    if (text === null) return null;
    return parsePrefixedJsonc<T>(text);
}

class DevHotReloadController implements IDevHotReloadController {
    private activeItemEffects: ItemEffectMap = initialItemEffects;
    private activeEventExpressions: Readonly<
        Record<string, EventExpressionHandler>
    > = initialEventExpressions;
    private customEventIds: Set<string> = new Set(
        Object.keys(initialCustomEvents)
    );
    private readonly loadedEventGroups: Map<string, GameEventGroupRaw> =
        new Map();
    private queue: Promise<void> = Promise.resolve();

    constructor(private readonly client: IClientCore) {}

    private canHotReload(): boolean {
        if (this.client.verifyMode) return false;
        if (this.client.replaySystem.replaying) return false;
        return true;
    }

    private syncCurrentFloorVisuals(
        floorId: string,
        oldRaw: IMapRawData | null,
        newRaw: IMapRawData,
        rebuilt: boolean
    ): void {
        const currentMap = this.client.hero.location.map;
        if (!currentMap || currentMap.floorId !== floorId) return;

        if (rebuilt) {
            const clampedX = Math.max(
                0,
                Math.min(currentMap.width - 1, this.client.hero.location.x)
            );
            const clampedY = Math.max(
                0,
                Math.min(currentMap.height - 1, this.client.hero.location.y)
            );
            runWithoutReplay(this.client, () => {
                this.client.hero.location.setPos(clampedX, clampedY);
            });
            this.client.mainMapRenderer.setGameMap(currentMap);
            this.client.doorRenderer.bindLayer(currentMap.eventLayer);
            this.client.dynamicTileRenderer.bindLayer(currentMap.eventLayer);
        }

        const clientPlugin = this.client.getClientPlugin<IMainClientPlugin>(
            MAIN_CLIENT_PLUGIN_ID
        );
        if (clientPlugin && (!oldRaw || oldRaw.color !== newRaw.color)) {
            const screenEffect = clientPlugin.plugin.screenEffect;
            if (!screenEffect.curtainKeep) {
                screenEffect.setCurtain(newRaw.color ?? '', 0, false);
            }
        }

        if (!oldRaw || !isSameSerialized(oldRaw.weather, newRaw.weather)) {
            if (newRaw.weather && newRaw.weather[0]) {
                this.client.weather.setWeather(
                    newRaw.weather[0],
                    newRaw.weather[1],
                    false
                );
            } else {
                this.client.weather.clearWeather();
            }
        }

        if (
            (!oldRaw || oldRaw.bgm !== newRaw.bgm) &&
            !isEventBgmKeep(this.client)
        ) {
            if (newRaw.bgm) {
                this.client.bgmPlayer.play(newRaw.bgm);
            } else {
                this.client.bgmPlayer.stop();
            }
        }

        refreshCurrentFloorContext(this.client);
    }

    private async ensureAllEventGroupsCached(): Promise<void> {
        const core = this.client.loader.getConfig<ICoreStateCoreConfig>('core');
        const eventList =
            this.client.loader.getConfig<string[]>('event-list') ?? [];
        const eventsDir = core?.content.eventsDir;
        if (!eventsDir || eventList.length === 0) return;

        for (const groupName of eventList) {
            if (this.loadedEventGroups.has(groupName)) continue;
            const parsed = await fetchContentJsonc<GameEventGroupRaw>(
                `${eventsDir}/${groupName}.jsonc`
            );
            if (parsed) {
                this.loadedEventGroups.set(groupName, parsed);
            }
        }
    }

    private async handleMapFile(
        floorId: string,
        mapsDir: string
    ): Promise<string | null> {
        const raw = await fetchContentJsonc<IMapRawData>(
            `${mapsDir}/${floorId}.jsonc`
        );
        if (!raw) {
            this.client.emitTip(`热重载失败: 地图 ${floorId} 解析错误`);
            return null;
        }
        const mapDefaults =
            this.client.loader.getConfig<Partial<IMapRawData>>('map-default');
        const merged = mergeConfigDefaults(raw, mapDefaults);
        const oldRaw = this.client.mapStore.getMap(merged.floorId);
        const result = applyMapHotReload(this.client, oldRaw, merged);
        this.syncCurrentFloorVisuals(
            merged.floorId,
            oldRaw,
            merged,
            result.rebuilt
        );
        return `地图 ${merged.floorId}`;
    }

    private async handleMapList(
        mapListPath: string,
        mapsDir: string
    ): Promise<string | null> {
        const nextList = await fetchContentJsonc<string[]>(mapListPath);
        if (!Array.isArray(nextList)) {
            this.client.emitTip('热重载失败: maps/.list.jsonc 解析错误');
            return null;
        }
        const prevList =
            this.client.loader.getConfig<string[]>('map-list') ?? [];
        this.client.loader.setConfig('map-list', nextList);
        runWithoutReplay(this.client, () => {
            this.client.maps.setMapList(nextList);
        });
        const prevSet = new Set(prevList);
        for (const floorId of nextList) {
            if (!prevSet.has(floorId) && !this.client.maps.getMap(floorId)) {
                await this.handleMapFile(floorId, mapsDir);
            }
        }
        return '楼层列表';
    }

    private async handleEventFile(
        groupName: string,
        eventsDir: string
    ): Promise<string | null> {
        const parsed = await fetchContentJsonc<GameEventGroupRaw>(
            `${eventsDir}/${groupName}.jsonc`
        );
        if (!parsed) {
            this.client.emitTip(`热重载失败: 事件 ${groupName} 解析错误`);
            return null;
        }
        const oldGroup = this.loadedEventGroups.get(groupName) ?? null;
        applyEventGroupHotReload(
            this.client,
            oldGroup,
            parsed,
            this.activeEventExpressions,
            this.customEventIds
        );
        this.loadedEventGroups.set(groupName, parsed);
        return `事件 ${groupName}`;
    }

    private async handleEventList(
        eventListPath: string,
        eventsDir: string
    ): Promise<string | null> {
        const nextList = await fetchContentJsonc<string[]>(eventListPath);
        if (!Array.isArray(nextList)) {
            this.client.emitTip('热重载失败: events/.list.jsonc 解析错误');
            return null;
        }
        this.client.loader.setConfig('event-list', nextList);
        for (const groupName of nextList) {
            if (!this.loadedEventGroups.has(groupName)) {
                await this.handleEventFile(groupName, eventsDir);
            }
        }
        return '事件列表';
    }

    private async handleEnemyFile(
        enemyPath: string,
        enemyDefaultPath: string,
        refreshDefaults: boolean
    ): Promise<string | null> {
        if (refreshDefaults) {
            const nextDef =
                await fetchContentJsonc<Partial<IEnemyRawData<IEnemyAttr>>>(
                    enemyDefaultPath
                );
            if (nextDef) {
                this.client.loader.setConfig('enemy-default', nextDef);
            }
        }
        const rawList =
            await fetchContentJsonc<IEnemyRawData<IEnemyAttr>[]>(enemyPath);
        if (!Array.isArray(rawList)) {
            this.client.emitTip('热重载失败: enemy.jsonc 解析错误');
            return null;
        }
        const defaults =
            this.client.loader.getConfig<Partial<IEnemyRawData<IEnemyAttr>>>(
                'enemy-default'
            );
        const merged = rawList.map(item => mergeConfigDefaults(item, defaults));
        const prev =
            this.client.loader.getConfig<IEnemyRawData<IEnemyAttr>[]>(
                'enemy'
            ) ?? [];
        this.client.loader.setConfig('enemy', merged);
        applyEnemyHotReload(this.client, prev, merged);
        return '怪物配置';
    }

    private async handleItemFile(
        itemPath: string,
        itemDefaultPath: string,
        refreshDefaults: boolean
    ): Promise<string | null> {
        if (refreshDefaults) {
            const nextDef =
                await fetchContentJsonc<Partial<IItemRawData<IHeroAttr>>>(
                    itemDefaultPath
                );
            if (nextDef) {
                this.client.loader.setConfig('item-default', nextDef);
            }
        }
        const rawList =
            await fetchContentJsonc<IItemRawData<IHeroAttr>[]>(itemPath);
        if (!Array.isArray(rawList)) {
            this.client.emitTip('热重载失败: item.jsonc 解析错误');
            return null;
        }
        const defaults =
            this.client.loader.getConfig<Partial<IItemRawData<IHeroAttr>>>(
                'item-default'
            );
        const merged = rawList.map(item => mergeConfigDefaults(item, defaults));
        const prev =
            this.client.loader.getConfig<IItemRawData<IHeroAttr>[]>('item') ??
            [];
        this.client.loader.setConfig('item', merged);
        applyItemHotReload(this.client, prev, merged, this.activeItemEffects);
        return '道具配置';
    }

    private async handleTileFile(
        tilePath: string,
        tileDefaultPath: string,
        refreshDefaults: boolean
    ): Promise<string | null> {
        if (refreshDefaults) {
            const nextDef =
                await fetchContentJsonc<Partial<ITileRawData>>(tileDefaultPath);
            if (nextDef) {
                this.client.loader.setConfig('tile-default', nextDef);
            }
        }
        const rawList = await fetchContentJsonc<ITileRawData[]>(tilePath);
        if (!Array.isArray(rawList)) {
            this.client.emitTip('热重载失败: tile.jsonc 解析错误');
            return null;
        }
        const defaults =
            this.client.loader.getConfig<Partial<ITileRawData>>('tile-default');
        const merged = rawList.map(item => mergeConfigDefaults(item, defaults));
        const prev = this.client.loader.getConfig<ITileRawData[]>('tile') ?? [];
        this.client.loader.setConfig('tile', merged);
        applyTileHotReload(this.client, prev, merged);
        return '图块配置';
    }

    private async handleCoreFile(): Promise<string | null> {
        const nextCore =
            await fetchContentJsonc<ICoreStateCoreConfig>('core.jsonc');
        if (!nextCore) {
            this.client.emitTip('热重载失败: core.jsonc 解析错误');
            return null;
        }
        const prevCore =
            this.client.loader.getConfig<ICoreStateCoreConfig>('core');
        applyCoreConfigHotReload(this.client, prevCore, nextCore);
        return '核心配置';
    }

    private async handleClientFile(): Promise<string | null> {
        const nextClient =
            await fetchContentJsonc<IClientConfig>('client.jsonc');
        if (!nextClient) {
            this.client.emitTip('热重载失败: client.jsonc 解析错误');
            return null;
        }
        this.client.loader.setConfig('client', nextClient);
        this.client.heroRenderer.setDefaultIcon(nextClient.heroImage);
        return '渲染配置';
    }

    private async processSinglePath(relPath: string): Promise<string | null> {
        const core = this.client.loader.getConfig<ICoreStateCoreConfig>('core');
        if (!core) return null;

        const content = core.content;
        const defaults = content.defaults;

        if (relPath === 'core.jsonc') {
            return this.handleCoreFile();
        } else if (relPath === 'client.jsonc') {
            return this.handleClientFile();
        } else if (relPath === content.enemyDir) {
            return this.handleEnemyFile(
                content.enemyDir,
                defaults.enemyDefault,
                false
            );
        } else if (relPath === defaults.enemyDefault) {
            return this.handleEnemyFile(
                content.enemyDir,
                defaults.enemyDefault,
                true
            );
        } else if (relPath === content.itemDir) {
            return this.handleItemFile(
                content.itemDir,
                defaults.itemDefault,
                false
            );
        } else if (relPath === defaults.itemDefault) {
            return this.handleItemFile(
                content.itemDir,
                defaults.itemDefault,
                true
            );
        } else if (relPath === content.tileDir) {
            return this.handleTileFile(
                content.tileDir,
                defaults.tileDefault,
                false
            );
        } else if (relPath === defaults.tileDefault) {
            return this.handleTileFile(
                content.tileDir,
                defaults.tileDefault,
                true
            );
        } else if (relPath === content.mapListDir) {
            return this.handleMapList(content.mapListDir, content.mapsDir);
        } else if (relPath === defaults.mapDefault) {
            const nextDef = await fetchContentJsonc<Partial<IMapRawData>>(
                defaults.mapDefault
            );
            if (!nextDef) return null;
            this.client.loader.setConfig('map-default', nextDef);
            const currentFloor = this.client.hero.location.map?.floorId;
            if (currentFloor) {
                await this.handleMapFile(currentFloor, content.mapsDir);
            }
            return '默认地图配置';
        } else if (
            relPath.startsWith(`${content.mapsDir}/`) &&
            relPath.endsWith('.jsonc')
        ) {
            const floorId = relPath
                .slice(content.mapsDir.length + 1)
                .replace(/\.jsonc$/, '');
            if (floorId === '.list') return null;
            return this.handleMapFile(floorId, content.mapsDir);
        } else if (
            content.eventListDir &&
            content.eventsDir &&
            relPath === content.eventListDir
        ) {
            return this.handleEventList(
                content.eventListDir,
                content.eventsDir
            );
        } else if (
            content.eventsDir &&
            relPath.startsWith(`${content.eventsDir}/`) &&
            relPath.endsWith('.jsonc')
        ) {
            const groupName = relPath
                .slice(content.eventsDir.length + 1)
                .replace(/\.jsonc$/, '');
            if (groupName === '.list') return null;
            return this.handleEventFile(groupName, content.eventsDir);
        }

        return null;
    }

    enqueueContentPaths(paths: readonly string[]): Promise<void> {
        this.queue = this.queue.then(async () => {
            await this.client.loader.loaded();
            if (!this.canHotReload()) return;

            const labels: string[] = [];
            for (const relPath of paths) {
                const label = await this.processSinglePath(relPath);
                if (label && !labels.includes(label)) {
                    labels.push(label);
                }
            }
            if (labels.length > 0) {
                this.client.emitTip(`已热重载: ${labels.join('、')}`);
            }
        });
        return this.queue;
    }

    reloadItemEffects(nextEffects: ItemEffectMap): void {
        if (!this.canHotReload()) return;
        this.activeItemEffects = nextEffects;
        const items =
            this.client.loader.getConfig<IItemRawData<IHeroAttr>[]>('item') ??
            [];
        const defaults =
            this.client.loader.getConfig<Partial<IItemRawData<IHeroAttr>>>(
                'item-default'
            );
        const merged = items.map(item => mergeConfigDefaults(item, defaults));
        applyItemHotReload(this.client, merged, merged, nextEffects);
        this.client.emitTip('已热重载: 道具脚本 (item.ts)');
    }

    reloadCustomEvents(
        nextCustom: Readonly<Record<string, IFunctionEventDefinition>>,
        nextExpressions: Readonly<Record<string, EventExpressionHandler>>
    ): Promise<void> {
        this.queue = this.queue.then(async () => {
            await this.client.loader.loaded();
            if (!this.canHotReload()) return;
            await this.ensureAllEventGroupsCached();
            this.activeEventExpressions = nextExpressions;
            this.customEventIds = applyCustomEventsHotReload(
                this.client,
                this.customEventIds,
                nextCustom,
                nextExpressions,
                this.loadedEventGroups
            );
            this.client.emitTip('已热重载: 自定义事件与表达式 (event.ts)');
        });
        return this.queue;
    }
}

/**
 * 为开发态客户端挂载内容与无副作用脚本热重载（仅在 DEV 模式下由 bootstrap 调用）
 * @param client 渲染端主对象
 */
export function attachDevHotReload(
    client: IClientCore
): IDevHotReloadController {
    const controller = new DevHotReloadController(client);
    if (!import.meta.hot) return controller;

    import.meta.hot.on(CONTENT_HMR_EVENT, (payload: IContentHmrPayload) => {
        if (!payload || !Array.isArray(payload.paths)) return;
        void controller.enqueueContentPaths(payload.paths);
    });

    import.meta.hot.accept('@/content/item', mod => {
        if (!mod) return;
        controller.reloadItemEffects(mod as ItemEffectMap);
    });

    import.meta.hot.accept('@/content/event', mod => {
        if (!mod) return;
        const nextCustom = mod.customEvents as Readonly<
            Record<string, IFunctionEventDefinition>
        >;
        const nextExpressions = mod.eventExpressions as Readonly<
            Record<string, EventExpressionHandler>
        >;
        if (!nextCustom || !nextExpressions) return;
        void controller.reloadCustomEvents(nextCustom, nextExpressions);
    });

    return controller;
}
