import { SelectKey } from '@motajs/common';
import { IHeroAttributeHooks } from '@user/data-base';
import { IHeroAttr } from '@user/data-common';
import {
    ICoreState,
    ICoreStateCoreConfig,
    ICoreStateLevelUpEntry
} from '@user/data-state';
import { executeEventById } from './floor';

/**
 * 读取核心配置中的升级表
 * @param state 数据端主对象
 */
export function getLevelUpConfig(
    state: ICoreState
): readonly ICoreStateLevelUpEntry[] {
    const config = state.loader.getConfig<ICoreStateCoreConfig>('core');
    return config?.levelUp ?? [];
}

/**
 * 根据当前等级定位升级表中的当前档位条目。
 * 兼容两种写法：首项 `need <= 0`（含 0 级初始称号）与首项 `need > 0`（仅列升级档位）。
 */
function getCurrentLevelEntry(
    list: readonly ICoreStateLevelUpEntry[],
    lv: number
): ICoreStateLevelUpEntry | null {
    if (list.length === 0) return null;
    if (list[0].need <= 0) {
        return list[lv] ?? null;
    }
    if (lv <= 0) return null;
    return list[lv - 1] ?? null;
}

/**
 * 根据当前等级定位升级表中的下一级目标条目
 */
function getNextLevelEntry(
    list: readonly ICoreStateLevelUpEntry[],
    lv: number
): ICoreStateLevelUpEntry | null {
    if (list.length === 0) return null;
    if (list[0].need <= 0) {
        return list[lv + 1] ?? null;
    }
    return list[lv] ?? null;
}

/**
 * 获取指定等级（默认当前等级）的显示称号；未配置称号时返回等级数字字符串
 * @param state 数据端主对象
 * @param level 可选等级，缺省时读取勇士当前最终等级
 */
export function getLevelName(state: ICoreState, level?: number): string {
    const lv = level ?? state.hero.attribute.getFinalAttribute('level');
    const list = getLevelUpConfig(state);
    const entry = getCurrentLevelEntry(list, lv);
    if (entry && entry.title) {
        return entry.title;
    }
    return String(lv);
}

/**
 * 获取距离下一次升级还需要的经验值；已满级或未配置升级表时返回 0
 * @param state 数据端主对象
 */
export function getNextLevelUpNeed(state: ICoreState): number {
    const list = getLevelUpConfig(state);
    if (list.length === 0) return 0;
    const lv = state.hero.attribute.getFinalAttribute('level');
    const exp = state.hero.attribute.getFinalAttribute('exp');
    const next = getNextLevelEntry(list, lv);
    if (!next) return 0;
    return Math.max(0, next.need - exp);
}

/**
 * 立刻检查并执行满足条件的自动升级（可连续升级多级）
 * @param state 数据端主对象
 * @returns 本次共升了多少级
 */
export function checkLevelUp(state: ICoreState): number {
    const list = getLevelUpConfig(state);
    if (list.length === 0) return 0;

    const attr = state.hero.getModifiableAttribute();
    let upgraded = 0;

    while (true) {
        const lv = attr.getFinalAttribute('level');
        const next = getNextLevelEntry(list, lv);
        if (!next) break;
        const exp = attr.getFinalAttribute('exp');
        if (exp < next.need) break;

        attr.add('level', 1);
        if (next.clear) {
            attr.add('exp', -next.need);
        }
        if (next.add) {
            for (const [key, delta] of Object.entries(next.add)) {
                if (typeof delta === 'number' && delta !== 0) {
                    attr.add(key as SelectKey<IHeroAttr, number>, delta);
                }
            }
        }
        upgraded++;

        if (!state.replaySystem.replaying) {
            const title = next.title ? `：${next.title}` : '';
            state.emitTip(`升级成功${title}`);
        }

        if (next.event) {
            void executeEventById(state, next.event, {
                level: attr.getFinalAttribute('level')
            });
        }
    }

    return upgraded;
}

/**
 * 勇士属性上限钳制与自动升级钩子：
 * 1. `hpmax > 0` 时将 `hp` 钳制至不超过 `hpmax`；`hpmax <= 0` 不限上限
 * 2. `manamax > 0` 时将 `mana` 钳制至 `[0, manamax]`；`manamax <= 0` 不限上限
 * 3. `exp` 变化时按 `core.levelUp` 自动检查升级
 */
export class HeroAttributeClampAndLevelHooks implements IHeroAttributeHooks<IHeroAttr> {
    /** 是否正处于 `loadState` 读档期间 */
    private loading: boolean = false;
    /** 防重入标记 */
    private processing: boolean = false;

    constructor(private readonly state: ICoreState) {}

    onBeforeLoadState(): void {
        this.loading = true;
    }

    onAfterLoadState(): void {
        this.loading = false;
    }

    /**
     * 钳制生命值不超过有效上限（`hpmax > 0` 时生效）
     */
    private clampHp(): void {
        const attr = this.state.hero.getModifiableAttribute();
        const hpmax = attr.getFinalAttribute('hpmax');
        if (hpmax <= 0) return;
        const hp = attr.getFinalAttribute('hp');
        if (hp > hpmax) {
            attr.add('hp', hpmax - hp);
        }
    }

    /**
     * 钳制魔力值在 `[0, manamax]` 范围内（`manamax > 0` 时生效）
     */
    private clampMana(): void {
        const attr = this.state.hero.getModifiableAttribute();
        const manamax = attr.getFinalAttribute('manamax');
        if (manamax <= 0) return;
        const mana = attr.getFinalAttribute('mana');
        if (mana > manamax) {
            attr.add('mana', manamax - mana);
        } else if (mana < 0) {
            attr.add('mana', -mana);
        }
    }

    onUpdateAttribute<K extends keyof IHeroAttr>(name: K): void {
        if (this.loading || this.processing) return;
        this.processing = true;

        if (name === 'hp' || name === 'hpmax') {
            this.clampHp();
        } else if (name === 'mana' || name === 'manamax') {
            this.clampMana();
        } else if (name === 'exp') {
            checkLevelUp(this.state);
            this.clampHp();
            this.clampMana();
        }

        this.processing = false;
    }
}
