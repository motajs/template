import { ISaveableContent } from '@user/data-common';
import { ICoreState, QuickShopTargetType } from '@user/data-state';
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
    return true;
}

export class QuickShopRegistry implements IQuickShopRegistry {
    private readonly entries: Map<string, IQuickShopEntry> = new Map();

    register(entry: IQuickShopEntry): void {
        this.entries.set(entry.id, { ...entry });
    }

    remove(id: string): void {
        this.entries.delete(id);
    }

    clear(): void {
        this.entries.clear();
    }

    get(id: string): IQuickShopEntry | null {
        return this.entries.get(id) ?? null;
    }

    enable(id: string): void {
        const entry = this.entries.get(id);
        if (entry) entry.enabled = true;
    }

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
