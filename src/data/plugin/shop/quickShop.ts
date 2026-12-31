import { ReplayCode, shouldReplay } from '@user/data-common';
import { ICoreState, QuickShopTargetType } from '@user/data-state';
import { IStateSystem } from '@user/data-system';
import { executeEventById } from '../../hero/floor';
import { getMapAttachedData } from '../../map';
import {
    IQuickShopEntry,
    IQuickShopRegistry,
    IQuickShopRegistrySave,
    IShopPlugin,
    IShopState
} from './types';

export { QuickShopTargetType };
export type { IQuickShopEntry, IQuickShopRegistry, IQuickShopRegistrySave };

/**
 * 判断当前楼层是否允许使用快捷商店
 * @param state 数据端主对象
 */
export function canUseQuickShop(state: ICoreState): boolean {
    const map = state.hero.location.map;
    if (!map) return false;
    const attached = getMapAttachedData(map);
    if (attached && !attached.canUseQuickShop) {
        return false;
    }
    if (state.flags.getFieldValueDefaults('disableShopOnDamage', false)) {
        const reduced = state.enemyContext
            .getMapDamage()
            ?.getReducedDamage(state.hero.location);
        if (reduced && reduced.damage > 0) {
            return false;
        }
    }
    return true;
}

/**
 * 判断指定公共事件 id 是否已作为启用态的事件快捷商店注册
 * @param state 数据端主对象
 * @param eventId 目标公共事件 id
 */
export function isQuickShopEventEnabled(
    state: ICoreState,
    eventId: string
): boolean {
    const core = state as Partial<ICoreState>;
    const shopPlugin = core.getDataPlugin?.<IShopPlugin>('data-shop-plugin');
    if (!shopPlugin) return false;
    const entries = shopPlugin.plugin.quickShop.listEnabled();
    return entries.some(
        entry =>
            entry.type === QuickShopTargetType.Event && entry.target === eventId
    );
}

/**
 * 通过 `openShop` 事件解锁指定道具商店与对应的快捷商店条目
 * @param state 数据端主对象
 * @param shopId 商店 id
 */
export function unlockShopByEvent(
    state: ICoreState,
    shopId: string
): IShopState | null {
    const core = state as Partial<ICoreState>;
    const shopPlugin = core.getDataPlugin?.<IShopPlugin>('data-shop-plugin');
    if (!shopPlugin) return null;
    const shopState = shopPlugin.plugin.manager.getShop(shopId);
    if (shopState && !shopState.enabled) {
        shopState.enable();
    }
    shopPlugin.plugin.quickShop?.enable(shopId);
    return shopState;
}

/**
 * 判断当前状态下是否允许对指定道具商店执行交易：
 * 商店必须已启用，且要么正处于由事件打开的会话中，要么当前楼层允许使用快捷商店
 * @param state 数据端主对象
 * @param shopState 目标商店状态对象
 * @param shopPlugin 商店插件实例
 */
export function canAccessShopForTrade(
    state: ICoreState,
    shopState: IShopState,
    shopPlugin: IShopPlugin
): boolean {
    if (!shopState.enabled) return false;
    const current = shopPlugin.shop.getCurrentShop();
    if (current && current.id === shopState.id) {
        return true;
    }
    return canUseQuickShop(state);
}

/**
 * 通过快捷商店触发公共事件商店：校验当前楼层允许使用且目标事件存在，记录录像后执行事件
 * @param state 数据端系统状态
 * @param eventId 目标公共事件 id
 */
export async function triggerQuickShopEvent(
    state: IStateSystem,
    eventId: string
): Promise<boolean> {
    const core = state as ICoreState;
    if (!canUseQuickShop(core)) {
        return false;
    }
    if (!isQuickShopEventEnabled(core, eventId)) {
        return false;
    }
    if (!state.eventStore.getEvent(eventId)) {
        return false;
    }
    state.replaySystem.record(ReplayCode.QuickShop, eventId);
    return executeEventById(state, eventId);
}

export class QuickShopRegistry implements IQuickShopRegistry {
    private readonly entries: Map<string, IQuickShopEntry> = new Map();

    @shouldReplay('Registering quick shop entry should be replayed.')
    register(entry: IQuickShopEntry): void {
        this.entries.set(entry.id, { ...entry });
    }

    @shouldReplay('Removing quick shop entry should be replayed.')
    remove(id: string): void {
        this.entries.delete(id);
    }

    @shouldReplay('Clearing quick shop registry should be replayed.')
    clear(): void {
        this.entries.clear();
    }

    get(id: string): IQuickShopEntry | null {
        return this.entries.get(id) ?? null;
    }

    @shouldReplay('Enabling quick shop entry should be replayed.')
    enable(id: string): void {
        const entry = this.entries.get(id);
        if (entry) entry.enabled = true;
    }

    @shouldReplay('Disabling quick shop entry should be replayed.')
    disable(id: string): void {
        const entry = this.entries.get(id);
        if (entry) entry.enabled = false;
    }

    listEnabled(): IQuickShopEntry[] {
        const result: IQuickShopEntry[] = [];
        for (const entry of this.entries.values()) {
            if (entry.enabled) result.push(entry);
        }
        return result;
    }

    listAll(): IQuickShopEntry[] {
        return [...this.entries.values()];
    }

    saveState(): IQuickShopRegistrySave {
        const entries: IQuickShopEntry[] = [];
        for (const entry of this.entries.values()) {
            entries.push({ ...entry });
        }
        return { entries };
    }

    loadState(state: IQuickShopRegistrySave): void {
        this.entries.clear();
        for (const entry of state.entries) {
            this.entries.set(entry.id, { ...entry });
        }
    }
}
