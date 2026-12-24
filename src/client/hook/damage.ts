import { IHookController } from '@motajs/common';
import {
    IFlagCommonField,
    IFlagCommonFieldHooks,
    IGameMap,
    IMapLayer,
    IMapLayerHooks,
    IReadonlyEnemy
} from '@user/data-base';
import {
    IEnemyAttr,
    IHeroAttr,
    IItemRawData,
    ItemCategory,
    TileType
} from '@user/data-common';
import { IMapDamageInfo, IReadonlyEnemyContext } from '@user/data-system';
import { IClientBase, IMapRenderer, IMapTextManager } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { MapDamageType } from '@/data/enemy/types';
import {
    DEFAULT_DAMAGE_COLOR_CONFIG,
    DEFAULT_ITEM_DETAIL_COLOR_CONFIG,
    formatNumber,
    getDamageColor,
    getItemDetailColor,
    IDamageColorConfig,
    IItemDetailColorConfig,
    SETTING_DISPLAY_CRITICAL,
    SETTING_DISPLAY_ENEMY_DAMAGE,
    SETTING_DISPLAY_EXTRA_DAMAGE,
    SETTING_DISPLAY_ITEM_DETAIL
} from '../misc';
import { DAMAGE_FONT } from '../uiConstant';

/**
 * 怪物伤害显伤特殊后缀解析函数（便于作者按怪物特殊属性自定义附加符号，如 `+`/`-`/`^`）
 */
export type EnemyDamageSuffixResolver = (
    enemy: IReadonlyEnemy<IEnemyAttr>,
    state: IClientBase
) => string;

/**
 * 默认的怪物伤害后缀函数（与旧样板一致：自爆 `+`、退化 `-`、吸血 `^`）
 */
export function defaultEnemyDamageSuffixResolver(
    enemy: IReadonlyEnemy<IEnemyAttr>
): string {
    let suffix = '';
    if (enemy.hasSpecial(17)) suffix += '+';
    if (enemy.hasSpecial(19)) suffix += '-';
    if (enemy.hasSpecial(9)) suffix += '^';
    return suffix;
}

/**
 * 判断当前是否允许显示怪物手册与怪物显伤（持有 `book` 道具，或开启 `flags.alwaysShowBook` 豁免）
 */
export function hasBookOrExempt(state: IClientBase): boolean {
    if (state.flags.getFieldValueDefaults('alwaysShowBook', false)) return true;
    return state.hero.items.itemCount('book') > 0;
}

export interface IMapDamageColorConfig {
    /** 怪物战斗伤害颜色分档配置 */
    readonly enemy: IDamageColorConfig;
    /** 宝石/血瓶/装备属性显伤颜色配置 */
    readonly itemDetail: IItemDetailColorConfig;
    /** 怪物临界文字颜色 */
    readonly critical: string;
    /** 文字描边颜色 */
    readonly stroke: string;
    /** 正数地图伤害文字颜色 */
    readonly extraPositive: string;
    /** 负数地图伤害（回血）文字颜色 */
    readonly extraNegative: string;
    /** 捕捉（追猎）标记颜色 */
    readonly extraCatch: string;
    /** 阻击标记颜色 */
    readonly extraRepulse: string;
    /** 可自定义怪物伤害特殊后缀解析函数，默认使用 {@link defaultEnemyDamageSuffixResolver} */
    readonly suffixResolver?: EnemyDamageSuffixResolver;
}

/** 默认的地图显伤颜色配置 */
export const DEFAULT_MAP_DAMAGE_COLOR_CONFIG: IMapDamageColorConfig = {
    enemy: DEFAULT_DAMAGE_COLOR_CONFIG,
    itemDetail: DEFAULT_ITEM_DETAIL_COLOR_CONFIG,
    critical: '#ffffff',
    stroke: '#000000',
    extraPositive: '#ffaa33',
    extraNegative: '#6eff6a',
    extraCatch: '#ffdd44',
    extraRepulse: '#ffaa33'
};

/** 参与宝石/血瓶属性显伤统计的勇士数值属性顺序（由下到上堆叠显示） */
const ITEM_DETAIL_ATTR_KEYS: readonly SelectKey<IHeroAttr, number>[] = [
    'atk',
    'def',
    'mdef',
    'hp',
    'hpmax',
    'mana',
    'manamax',
    'money',
    'exp',
    'level'
];

interface IItemDetailEntry {
    /** 显示的加成文本 */
    readonly text: string;
    /** 显示颜色 */
    readonly color: string;
}

/** 额外地图伤害显伤模式（0 隐藏 / 1 仅显示数值 / 2 显示类型简标与数值） */
export const enum ExtraDamageDisplayMode {
    Off = 0,
    NumberOnly = 1,
    WithTypeLabel = 2
}

/** 影响伤害与地图伤害计算的标志位集合 */
const DAMAGE_AFFECTING_FLAGS: ReadonlySet<PropertyKey> = new Set([
    'enableNegativeDamage',
    'betweenDamageMax',
    'currHatred',
    'curse',
    'lavaDamage',
    'alwaysShowBook',
    'zoneSquare',
    'skill'
]);

function getMapDamageTypeLabel(type: number): string {
    switch (type) {
        case MapDamageType.Zone:
            return '域';
        case MapDamageType.Layer:
            return '激';
        case MapDamageType.Repulse:
            return '阻';
        case MapDamageType.Between:
            return '夹';
        case MapDamageType.LavaNet:
            return '血';
        default:
            return '';
    }
}

/**
 * 解析地图伤害（领域/激光/夹击/阻击/捕捉）的居中显示文本与颜色
 * @param info 合并后的地图伤害信息
 * @param colors 显伤颜色配置
 * @param mode 额外地图伤害三态显示模式
 */
function resolveMapDamageDisplay(
    info: Readonly<IMapDamageInfo>,
    colors: IMapDamageColorConfig,
    mode: ExtraDamageDisplayMode
): { text: string; color: string } | null {
    if (mode === ExtraDamageDisplayMode.Off) return null;
    const prefix =
        mode === ExtraDamageDisplayMode.WithTypeLabel
            ? getMapDamageTypeLabel(info.type)
            : '';
    if (info.damage > 0) {
        return {
            text: `${prefix}${formatNumber(info.damage, 4)}`,
            color: colors.extraPositive
        };
    }
    if (info.damage < 0) {
        return {
            text: `${prefix}${formatNumber(info.damage, 4)}`,
            color: colors.extraNegative
        };
    }
    if (info.extra.catch.size > 0) {
        return {
            text: mode === ExtraDamageDisplayMode.WithTypeLabel ? '捕' : '!',
            color: colors.extraCatch
        };
    }
    if (info.extra.repulse.size > 0) {
        return { text: '阻', color: colors.extraRepulse };
    }
    return null;
}

/**
 * 计算单个道具在当前楼层倍率下应显示的属性加成列表（支持即捡即用的 attrEffect 与装备的数值/百分比加成）
 * @param state 客户端核心状态
 * @param item 道具原始数据
 * @param ratio 当前楼层倍率
 * @param colorConfig 道具显伤颜色配置
 */
function resolveItemEntries(
    state: IClientBase,
    item: IItemRawData<IHeroAttr>,
    ratio: number,
    colorConfig: IItemDetailColorConfig
): IItemDetailEntry[] | null {
    const entries: IItemDetailEntry[] = [];

    if (item.category === ItemCategory.Equipment && item.equip) {
        for (const [key, value] of Object.entries(item.equip.value ?? {})) {
            if (!value) continue;
            entries.push({
                text: formatNumber(value, 4),
                color: getItemDetailColor(key, false, colorConfig)
            });
        }
        for (const [key, value] of Object.entries(
            item.equip.percentage ?? {}
        )) {
            if (!value) continue;
            entries.push({
                text: `${formatNumber(value, 4)}%`,
                color: getItemDetailColor(key, true, colorConfig)
            });
        }
        return entries.length > 0 ? entries : null;
    }

    if (item.category !== ItemCategory.Pick || !item.effect?.attrEffect) {
        return null;
    }

    const isolated = state.hero.getIsolatedAttribute();
    const baseBefore = new Map<SelectKey<IHeroAttr, number>, number>();
    const finalBefore = new Map<SelectKey<IHeroAttr, number>, number>();
    for (const key of ITEM_DETAIL_ATTR_KEYS) {
        baseBefore.set(key, isolated.getBaseAttribute(key));
        finalBefore.set(key, isolated.getFinalAttribute(key));
    }

    item.effect.attrEffect(isolated, ratio, item);

    for (const key of ITEM_DETAIL_ATTR_KEYS) {
        const baseDiff =
            isolated.getBaseAttribute(key) - (baseBefore.get(key) ?? 0);
        const finalDiff =
            isolated.getFinalAttribute(key) - (finalBefore.get(key) ?? 0);
        // 优先取基础属性差值，避免虚弱等临时修饰器导致宝石/血瓶数值失真
        const diff = baseDiff !== 0 ? baseDiff : finalDiff;
        if (diff === 0) continue;
        entries.push({
            text: formatNumber(diff, 4),
            color: getItemDetailColor(key, false, colorConfig)
        });
    }

    return entries.length > 0 ? entries : null;
}

/**
 * 判断地图某格在静态通行属性上是否四方向均不可进入（墙体、门等障碍格不绘制地图伤害）
 * @param map 当前楼层地图
 * @param x 格横坐标
 * @param y 格纵坐标
 */
function isTileImpassable(map: IGameMap, x: number, y: number): boolean {
    const eventLayer = map.eventLayer;
    if (eventLayer) {
        const raw = eventLayer.getLocationData(x, y)?.static?.raw();
        if (raw && raw.pass.inPass === 0) {
            return true;
        }
    }
    for (const layer of map.layerList) {
        if (layer === eventLayer) continue;
        const raw = layer.getLocationData(x, y)?.static?.raw();
        if (raw && !raw.pass.onlyEvents && raw.pass.inPass === 0) {
            return true;
        }
    }
    return false;
}

export interface IFloorDamageRenderOptions {
    /** 客户端状态对象 */
    readonly state: IClientBase;
    /** 目标楼层地图 */
    readonly map: IGameMap;
    /** 目标楼层的怪物上下文 */
    readonly context: IReadonlyEnemyContext<IEnemyAttr, IHeroAttr>;
    /** 地图渲染器 */
    readonly renderer: IMapRenderer;
    /** 目标地图文字管理器 */
    readonly textManager: IMapTextManager;
    /** 显伤颜色与后缀配置 */
    readonly colors?: IMapDamageColorConfig;
    /** 是否显示怪物伤害 */
    readonly showEnemyDamage: boolean;
    /** 是否显示怪物临界 */
    readonly showCritical: boolean;
    /** 领域/激光/夹击/阻击/血网等额外地图伤害的三态显示模式 */
    readonly showExtraDamage: ExtraDamageDisplayMode;
    /** 是否显示宝石/血瓶/装备属性显伤 */
    readonly showItemDetail: boolean;
    /** 自定义怪物伤害后缀解析函数 */
    readonly suffixResolver?: EnemyDamageSuffixResolver;
}

/**
 * 统一的楼层显伤渲染工具（供主地图 `ClientMapDamageDisplay` 与 `ViewMap` 非当前层预览共用）
 */
export function renderFloorDamageToTextManager(
    options: IFloorDamageRenderOptions
): void {
    const {
        state,
        map,
        context,
        renderer,
        textManager,
        showEnemyDamage,
        showCritical,
        showExtraDamage,
        showItemDetail
    } = options;
    const colors = options.colors ?? DEFAULT_MAP_DAMAGE_COLOR_CONFIG;
    const suffixResolver =
        options.suffixResolver ??
        colors.suffixResolver ??
        defaultEnemyDamageSuffixResolver;

    textManager.clear();
    if (renderer.mapWidth <= 0 || renderer.mapHeight <= 0) return;

    const { mapWidth, mapHeight, cellWidth, cellHeight } = renderer;

    if ((showEnemyDamage || showCritical) && hasBookOrExempt(state)) {
        const damageSystem = context.getDamageSystem();
        if (damageSystem) {
            const heroHp = state.hero.getAttribute().getFinalAttribute('hp');
            for (const [locator, view] of context.iterateEnemy()) {
                const { x, y } = locator;
                if (x < 0 || y < 0 || x >= mapWidth || y >= mapHeight) continue;
                const area = textManager.requireBlockArea(x, y);
                if (!area) continue;

                const damageInfo = damageSystem.getDamageInfo(view);
                const damage = damageInfo?.damage ?? Infinity;
                const computedEnemy = view.getComputedEnemy();

                if (showEnemyDamage) {
                    const suffix = Number.isFinite(damage)
                        ? suffixResolver(computedEnemy, state)
                        : '';
                    const text = Number.isFinite(damage)
                        ? `${formatNumber(damage, 4)}${suffix}`
                        : '???';
                    const color = getDamageColor(damage, heroHp, colors.enemy);
                    area.addTextRenderable({
                        text,
                        font: DAMAGE_FONT,
                        fill: true,
                        stroke: true,
                        fillStyle: color,
                        strokeStyle: colors.stroke,
                        px: 1,
                        py: cellHeight,
                        textAlign: 'left',
                        textBaseline: 'bottom'
                    });
                }

                if (showCritical) {
                    const firstCritical = damageSystem
                        .calculateViewCritical(view, 'atk')
                        .next().value;
                    const criText = formatNumber(
                        firstCritical?.nextDiff ?? 0,
                        4
                    );
                    const criPy = cellHeight - 10;
                    area.addTextRenderable({
                        text: criText,
                        font: DAMAGE_FONT,
                        fill: true,
                        stroke: true,
                        fillStyle: colors.critical,
                        strokeStyle: colors.stroke,
                        px: 1,
                        py: criPy,
                        textAlign: 'left',
                        textBaseline: 'bottom'
                    });
                }
            }
        }
    }

    if (showExtraDamage !== ExtraDamageDisplayMode.Off) {
        const mapDamage = context.getMapDamage();
        if (mapDamage) {
            for (const locator of mapDamage.iterateDamagedLocations()) {
                const { x, y } = locator;
                if (x < 0 || y < 0 || x >= mapWidth || y >= mapHeight) continue;
                if (context.getEnemyByLoc(x, y)) continue;
                if (isTileImpassable(map, x, y)) continue;

                const reduced = mapDamage.getReducedDamage(locator);
                if (!reduced) continue;
                const display = resolveMapDamageDisplay(
                    reduced,
                    colors,
                    showExtraDamage
                );
                if (!display) continue;
                const area = textManager.requireBlockArea(x, y);
                if (!area) continue;

                area.addTextRenderable({
                    text: display.text,
                    font: DAMAGE_FONT,
                    fill: true,
                    stroke: true,
                    fillStyle: display.color,
                    strokeStyle: colors.stroke,
                    px: cellWidth / 2,
                    py: cellHeight / 2,
                    textAlign: 'center',
                    textBaseline: 'middle'
                });
            }
        }
    }

    if (showItemDetail && map.eventLayer) {
        const layer = map.eventLayer;
        const data = layer.getMapData();
        const layerWidth = layer.width;
        const layerHeight = layer.height;
        const ratio = map.ratio;
        const itemDetailCache = new Map<number, IItemDetailEntry[] | null>();

        for (let y = 0; y < layerHeight && y < mapHeight; y++) {
            const rowOffset = y * layerWidth;
            for (let x = 0; x < layerWidth && x < mapWidth; x++) {
                const tileNum = data[rowOffset + x];
                if (tileNum <= 0) continue;

                const entries = itemDetailCache.getOrInsertComputed(
                    tileNum,
                    () => {
                        if (state.tileStore.getType(tileNum) !== TileType.Item)
                            return null;
                        const item = state.itemStore.getData(tileNum);
                        if (!item) return null;
                        return resolveItemEntries(
                            state,
                            item,
                            ratio,
                            colors.itemDetail
                        );
                    }
                );
                if (!entries) continue;

                const area = textManager.requireBlockArea(x, y);
                if (!area) continue;

                const lineStep =
                    entries.length > 3
                        ? Math.floor((cellHeight - 8) / (entries.length - 1))
                        : 10;
                for (let i = 0; i < entries.length; i++) {
                    const entry = entries[i];
                    area.addTextRenderable({
                        text: entry.text,
                        font: DAMAGE_FONT,
                        fill: true,
                        stroke: true,
                        fillStyle: entry.color,
                        strokeStyle: colors.stroke,
                        px: 1,
                        py: cellHeight - 1 - i * lineStep,
                        textAlign: 'left',
                        textBaseline: 'bottom'
                    });
                }
            }
        }
    }
}

export interface IClientMapDamageDisplay {
    /**
     * 绑定全部监听钩子并触发首次地图显伤刷新
     */
    init(): void;

    /**
     * 卸载全部监听钩子
     */
    destroy(): void;

    /**
     * 替换怪物伤害特殊后缀解析函数并立即刷新显伤
     * @param resolver 自定义后缀函数，传 `null` 恢复默认规则
     */
    setDamageSuffixResolver(resolver: EnemyDamageSuffixResolver | null): void;
}

/**
 * 主地图显伤同步器：监听怪物上下文、地图伤害、楼层与事件层变更、标志位及显示开关，
 * 将怪物伤害、临界值与地图伤害写入 `state.mainMapTextManager`。
 */
export class ClientMapDamageDisplay implements IClientMapDamageDisplay {
    /** 当前事件层的图块变化钩子 */
    private layerHook: IHookController<IMapLayerHooks> | null = null;
    /** 各个伤害相关标志位字段的值变更钩子 */
    private readonly flagFieldHooks: Map<
        PropertyKey,
        IHookController<IFlagCommonFieldHooks<unknown>>
    > = new Map();
    /** 顶层监听钩子卸载回调列表 */
    private readonly cleanups: (() => void)[] = [];
    /** 是否已完成初始化绑定 */
    private initialized: boolean = false;
    /** 是否已排队等待微任务合并刷新 */
    private refreshScheduled: boolean = false;
    /** 本次排队刷新前是否需要先使伤害与地图伤害缓存失效 */
    private pendingInvalidate: boolean = false;
    /** 显伤颜色配置 */
    private readonly colors: IMapDamageColorConfig;
    /** 当前怪物伤害后缀解析函数 */
    private suffixResolver: EnemyDamageSuffixResolver;

    constructor(
        readonly state: IClientCore,
        colorConfig?: Partial<IMapDamageColorConfig>
    ) {
        this.colors = {
            ...DEFAULT_MAP_DAMAGE_COLOR_CONFIG,
            ...colorConfig
        };
        this.suffixResolver =
            this.colors.suffixResolver ?? defaultEnemyDamageSuffixResolver;
    }

    setDamageSuffixResolver(resolver: EnemyDamageSuffixResolver | null): void {
        this.suffixResolver = resolver ?? defaultEnemyDamageSuffixResolver;
        this.scheduleRefresh();
    }

    //#region 监听绑定

    private bindEnemyContext(): void {
        const ctrl = this.state.enemyContext.addHook({
            onBuildup: () => this.scheduleRefresh(),
            onRefreshEnemy: () => this.scheduleRefresh(),
            onSetEnemy: () => this.scheduleRefresh(),
            onDeleteEnemy: () => this.scheduleRefresh(),
            onClear: () => this.scheduleRefresh()
        });
        this.cleanups.push(() => ctrl.unload());
    }

    private bindMapDamage(): void {
        const mapDamage = this.state.enemyContext.getMapDamage();
        if (!mapDamage) return;
        const ctrl = mapDamage.addHook({
            onRefreshAll: () => this.scheduleRefresh(),
            onUpdateIndex: () => this.scheduleRefresh(),
            onUpdateEnemy: () => this.scheduleRefresh()
        });
        this.cleanups.push(() => ctrl.unload());
    }

    private bindEventLayer(layer: IMapLayer | null): void {
        if (this.layerHook) {
            this.layerHook.unload();
            this.layerHook = null;
        }
        if (!layer) return;
        // 删墙、开门等非怪物图块变动可能不触发 enemyContext.buildup，需要单独同步地图伤害显隐
        this.layerHook = layer.addHook({
            onUpdateBlock: () => this.scheduleRefresh(),
            onUpdateArea: () => this.scheduleRefresh(),
            onResize: () => this.scheduleRefresh()
        });
    }

    private bindFloorAndLayer(): void {
        const initialMap = this.state.hero.location.map;
        this.bindEventLayer(initialMap ? initialMap.eventLayer : null);

        const ctrl = this.state.hero.location.addHook({
            onSetFloor: map => {
                this.bindEventLayer(map ? map.eventLayer : null);
                this.scheduleRefresh();
            }
        });
        this.cleanups.push(() => ctrl.unload());
    }

    private bindFlagField(
        key: PropertyKey,
        field: IFlagCommonField<unknown>
    ): void {
        const prev = this.flagFieldHooks.get(key);
        if (prev) {
            prev.unload();
        }
        const controller = field.addHook({
            onSetValue: () => {
                this.invalidateDamageAndRefresh();
            }
        });
        this.flagFieldHooks.set(key, controller);
    }

    private bindDamageFlags(): void {
        const flags = this.state.flags;
        for (const key of DAMAGE_AFFECTING_FLAGS) {
            const field = flags.getField<unknown>(key);
            if (field) {
                this.bindFlagField(key, field);
            }
        }
        const ctrl = flags.addHook({
            onInsertField: (key, field) => {
                if (!DAMAGE_AFFECTING_FLAGS.has(key)) return;
                this.bindFlagField(key, field);
                this.invalidateDamageAndRefresh();
            },
            onDeleteField: key => {
                if (!DAMAGE_AFFECTING_FLAGS.has(key)) return;
                const prev = this.flagFieldHooks.get(key);
                if (prev) {
                    prev.unload();
                    this.flagFieldHooks.delete(key);
                }
                this.invalidateDamageAndRefresh();
            },
            onClearFields: () => {
                for (const controller of this.flagFieldHooks.values()) {
                    controller.unload();
                }
                this.flagFieldHooks.clear();
                this.invalidateDamageAndRefresh();
            }
        });
        this.cleanups.push(() => ctrl.unload());
    }

    private bindDisplaySettings(): void {
        const ids = [
            SETTING_DISPLAY_ENEMY_DAMAGE,
            SETTING_DISPLAY_CRITICAL,
            SETTING_DISPLAY_EXTRA_DAMAGE,
            SETTING_DISPLAY_ITEM_DETAIL
        ];
        for (const id of ids) {
            const setting = this.state.mainSettings.getSetting(id);
            if (!setting) continue;
            const ctrl = setting.addHook({
                onUpdateValue: () => this.scheduleRefresh()
            });
            this.cleanups.push(() => ctrl.unload());
        }
    }

    private bindBookItem(): void {
        const ctrl = this.state.hero.items.addHook({
            onItemCountChange: item => {
                if (this.state.tileStore.numberToId(item) === 'book') {
                    this.scheduleRefresh();
                }
            }
        });
        this.cleanups.push(() => ctrl.unload());
    }

    init(): void {
        if (this.initialized) return;
        this.initialized = true;
        this.bindEnemyContext();
        this.bindMapDamage();
        this.bindFloorAndLayer();
        this.bindDamageFlags();
        this.bindDisplaySettings();
        this.bindBookItem();
        this.refresh();
    }

    destroy(): void {
        if (!this.initialized) return;
        this.initialized = false;
        for (const fn of this.cleanups) {
            fn();
        }
        this.cleanups.length = 0;
        if (this.layerHook) {
            this.layerHook.unload();
            this.layerHook = null;
        }
        for (const controller of this.flagFieldHooks.values()) {
            controller.unload();
        }
        this.flagFieldHooks.clear();
    }

    //#endregion

    //#region 显伤刷新

    /**
     * 伤害相关标志位变化时，标记缓存失效并排队在微任务中统一刷新，避免钩子重入递归
     */
    private invalidateDamageAndRefresh(): void {
        this.pendingInvalidate = true;
        this.scheduleRefresh();
    }

    /**
     * 合并同一同步批次内的多次状态变动，微任务末尾统一重绘一次地图显伤
     */
    scheduleRefresh(): void {
        if (this.refreshScheduled) return;
        this.refreshScheduled = true;
        queueMicrotask(() => {
            this.refreshScheduled = false;
            if (this.pendingInvalidate) {
                this.pendingInvalidate = false;
                const ctx = this.state.enemyContext;
                ctx.getDamageSystem()?.markAllDirty();
                ctx.getMapDamage()?.refreshAll();
            }
            this.refresh();
        });
    }

    /**
     * 立即全量重建主地图文字管理器中的显伤内容
     */
    refresh(): void {
        const state = this.state;
        const textManager = state.mainMapTextManager;
        const renderer = state.mainMapRenderer;
        const map = state.hero.location.map;

        textManager.clear();

        if (!map || renderer.map !== map) return;
        if (renderer.mapWidth <= 0 || renderer.mapHeight <= 0) return;

        const settings = state.mainSettings;
        const showEnemyDamage =
            settings.getSetting(SETTING_DISPLAY_ENEMY_DAMAGE)?.getValue() !==
            false;
        const showCritical =
            settings.getSetting(SETTING_DISPLAY_CRITICAL)?.getValue() !== false;
        const showExtraDamage: ExtraDamageDisplayMode =
            (settings.getSetting(SETTING_DISPLAY_EXTRA_DAMAGE)?.getValue() as
                | ExtraDamageDisplayMode
                | undefined) ?? ExtraDamageDisplayMode.WithTypeLabel;
        const showItemDetail =
            settings.getSetting(SETTING_DISPLAY_ITEM_DETAIL)?.getValue() !==
            false;

        renderFloorDamageToTextManager({
            state,
            map,
            context: state.enemyContext,
            renderer,
            textManager,
            colors: this.colors,
            showEnemyDamage,
            showCritical,
            showExtraDamage,
            showItemDetail,
            suffixResolver: this.suffixResolver
        });
    }

    //#endregion
}
