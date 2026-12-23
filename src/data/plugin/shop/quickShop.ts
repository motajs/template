import { ISaveableContent, ReplayCode, shouldReplay } from '@user/data-common';
import { ICoreState, QuickShopTargetType } from '@user/data-state';
import { IStateSystem } from '@user/data-system';
import { executeEventById } from '../../hero/floor';
import { getMapAttachedData } from '../../map';

export { QuickShopTargetType };

/** 快捷商店条目定义 */
export interface IQuickShopEntry {
    /** 快捷商店唯一 id */
    readonly id: string;
    /** 列表显示的标题 */
    readonly title: string;
    /** 触发类型 */
    readonly type: QuickShopTargetType;
    /** 目标 id（道具商店 id 或公共事件 id） */
    readonly target: string;
    /** 是否启用 */
    enabled: boolean;
}

/** 快捷商店注册表存档格式 */
export interface IQuickShopRegistrySave {
    readonly entries: readonly IQuickShopEntry[];
}

/** 快捷商店注册表接口 */
export interface IQuickShopRegistry extends ISaveableContent<IQuickShopRegistrySave> {
    /** 注册或更新快捷商店条目 */
    register(entry: IQuickShopEntry): void;
    /** 移除指定快捷商店条目 */
    remove(id: string): void;
    /** 清空所有快捷商店条目 */
    clear(): void;
    /** 查询指定快捷商店条目 */
    get(id: string): IQuickShopEntry | null;
    /** 启用指定快捷商店 */
    enable(id: string): void;
    /** 禁用指定快捷商店 */
    disable(id: string): void;
    /** 列出全部已启用的快捷商店条目 */
    listEnabled(): IQuickShopEntry[];
    /** 列出全部快捷商店条目 */
    listAll(): IQuickShopEntry[];
}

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
 * 通过快捷商店触发公共事件商店：校验当前楼层允许使用且目标事件存在，记录录像后执行事件
 * @param state 数据端系统状态
 * @param eventId 目标公共事件 id
 */
export async function triggerQuickShopEvent(
    state: IStateSystem,
    eventId: string
): Promise<boolean> {
    if (!canUseQuickShop(state as ICoreState)) {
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
