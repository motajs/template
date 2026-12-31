import { SelectKey } from '@motajs/common';
import { IReadonlyEnemy } from '@user/data-base';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { IClientBase } from '@user/client-base';

// 本文件为渲染端业务配置文件，集中管理交互顺序、战斗/道具默认音效与动画、显伤配色及视觉表现常量，作者可按需修改。

//#region 交互与快捷道具

/** 快捷键 4 智能依次尝试使用的安全/面向类道具顺序（地震、上下楼、跳跃靴等强破坏或位移道具仍需通过道具栏主动触发） */
export const SMART_ITEM_LIST: readonly string[] = [
    'icePickaxe',
    'freezeBadge',
    'lifeWand',
    'poisonWine',
    'weakWine',
    'curseWine',
    'superWine'
];

//#endregion

//#region 战斗与道具默认表现

/** 默认战斗特效动画名称 */
export const DEFAULT_COMBAT_ANIMATION = 'hand';
/** 默认战斗音效文件名 */
export const DEFAULT_COMBAT_SOUND = 'attack.opus';
/** 默认地图伤害特效动画名称 */
export const DEFAULT_MAP_DAMAGE_ANIMATION = 'zone';
/** 默认地图伤害音效文件名 */
export const DEFAULT_MAP_DAMAGE_SOUND = 'zone.opus';

/** 宝石类道具 id 集合，用于匹配拾取音效 */
export const GEM_ITEM_IDS: ReadonlySet<string> = new Set([
    'redGem',
    'blueGem',
    'greenGem',
    'yellowGem'
]);

/** 血瓶类道具 id 集合，用于匹配拾取音效 */
export const POTION_ITEM_IDS: ReadonlySet<string> = new Set([
    'redPotion',
    'bluePotion',
    'greenPotion',
    'yellowPotion',
    'superPotion'
]);

/** 道具使用音效映射表 */
export const ITEM_USE_SOUNDS: Readonly<Record<string, string>> = {
    pickaxe: 'pickaxe.opus',
    icePickaxe: 'icePickaxe.opus',
    bomb: 'bomb.opus',
    centerFly: 'centerFly.opus',
    upFly: 'centerFly.opus',
    downFly: 'centerFly.opus',
    jumpShoes: 'jump.opus',
    bigKey: 'door.opus',
    earthquake: 'bomb.opus',
    freezeBadge: 'icePickaxe.opus',
    superPotion: 'recovery.opus',
    poisonWine: 'recovery.opus',
    weakWine: 'recovery.opus',
    curseWine: 'recovery.opus',
    superWine: 'recovery.opus',
    lifeWand: 'recovery.opus'
};

//#endregion

//#region 数值格式化与显伤配色

export interface INumberFormatPair {
    /** 进位数字，例如一万就应该写 1e4 */
    readonly start: number;
    /** 进位对应的缩写标记 */
    readonly flag: string;
}

/** 默认的数值缩写进位配置（要求 `start` 严格递增） */
export const DEFAULT_FORMAT_PAIR: readonly INumberFormatPair[] = [
    { start: 1e4, flag: 'w' },
    { start: 1e8, flag: 'e' },
    { start: 1e12, flag: 'z' },
    { start: 1e16, flag: 'j' },
    { start: 1e20, flag: 'g' }
];

export interface IDamageColorPair {
    /** 伤害占勇士当前生命值的比例阈值（例如 1/3 表示伤害低于 1/3 生命值时匹配），须按升序排列 */
    readonly ratio: number;
    /** 对应的显示颜色 */
    readonly color: string;
}

export interface IDamageColorConfig {
    /** 无法击杀或未破防（非有限数值）时的颜色 */
    readonly fatal: string;
    /** 负伤（伤害小于 0）时的颜色 */
    readonly negative: string;
    /** 无伤（伤害等于 0）时的颜色 */
    readonly zero: string;
    /** 正伤害按占勇士生命值比例升序匹配的颜色分档，命中第一个 `damage < heroHp * ratio` 的项 */
    readonly tiers: readonly IDamageColorPair[];
    /** 超过所有分档阈值（通常为致命伤害 `damage >= heroHp`）时的兜底颜色 */
    readonly overflow: string;
}

/** 默认的怪物伤害颜色分档配置 */
export const DEFAULT_DAMAGE_COLOR_CONFIG: IDamageColorConfig = {
    fatal: '#ff2222',
    negative: '#77ff77',
    zero: '#22ff22',
    tiers: [
        { ratio: 1 / 3, color: '#ffffff' },
        { ratio: 2 / 3, color: '#ffff44' },
        { ratio: 1, color: '#ff9933' }
    ],
    overflow: '#ff2222'
};

export interface IItemDetailColorConfig {
    /** 各数值属性名（如 hp / atk / def / mdef / hpmax / mana）对应的显伤文字颜色 */
    readonly attributes: Readonly<Record<string, string>>;
    /** 装备百分比加成（键为属性名）对应的显伤文字颜色，缺省回退到 attributes */
    readonly percentages: Readonly<Record<string, string>>;
    /** 未命中上述映射时的默认文字颜色 */
    readonly fallback: string;
}

/** 默认的宝石/血瓶/装备属性显伤颜色配置 */
export const DEFAULT_ITEM_DETAIL_COLOR_CONFIG: IItemDetailColorConfig = {
    attributes: {
        hp: '#A4FF00',
        hpmax: '#F9FF00',
        atk: '#FF7A7A',
        def: '#00E6F1',
        mdef: '#6EFF83',
        mana: '#CC66FF',
        manamax: '#CC66FF',
        money: '#FFD700',
        exp: '#B3FF66',
        level: '#FFFFFF'
    },
    percentages: {
        hp: '#A4FF00',
        hpmax: '#F9FF00',
        atk: '#FF7A7A',
        def: '#00E6F1',
        mdef: '#6EFF83',
        mana: '#CC66FF',
        manamax: '#CC66FF'
    },
    fallback: '#FFFFFF'
};

/** 参与宝石/血瓶属性显伤统计的勇士数值属性顺序（由下到上堆叠显示） */
export const ITEM_DETAIL_ATTR_KEYS: readonly SelectKey<IHeroAttr, number>[] = [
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

//#endregion

//#region 地图视觉表现

/** 勇士走入前景图块下方时的自动虚化不透明度 */
export const FG_BLUR_ALPHA = 0.35;
/** 事件层存在有效图块或事件时，同坐标前景图块的自动虚化不透明度（对齐旧版 `blurFg`） */
export const FG_EVENT_BLUR_ALPHA = 0.6;

//#endregion
