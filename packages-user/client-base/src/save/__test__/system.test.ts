import { describe, expect, it, vi } from 'vitest';
import { SaveCompression } from '@user/data-common';
import { SaveSystem } from '../system';

/** 构造模拟 IndexedDB table，支持 saves 与 global 两张表供 SaveSystem 单元测试使用 */
function createMockDb(initialRecords: Map<number, unknown> = new Map()) {
    const store = new Map<number, unknown>(initialRecords);
    const globalStore = new Map<string, { key: string; value: unknown }>();
    const get = vi.fn(async (id: number) => store.get(id));
    const put = vi.fn(async (record: { id: number }) => {
        store.set(record.id, record);
    });
    const del = vi.fn(async (id: number) => {
        store.delete(id);
    });
    const globalGet = vi.fn(async (key: string) => globalStore.get(key));
    const globalPut = vi.fn(async (record: { key: string; value: unknown }) => {
        globalStore.set(record.key, record);
    });
    return {
        store,
        globalStore,
        get,
        put,
        del,
        db: {
            table: (name: string) =>
                name === 'global'
                    ? { get: globalGet, put: globalPut }
                    : { get, put, delete: del }
        }
    };
}

describe('SaveSystem autosave slot (-1)', () => {
    // 验证读取自动存档(-1)优先返回内存撤回栈顶，且清空撤回栈后回退至 IndexedDB 持久化记录
    it('loads latest in-memory autosave immediately and falls back to DB after clearing stack', async () => {
        const dbSnapshot = new Map<string, unknown>([['tag', 'from-db']]);
        const mock = createMockDb(
            new Map([
                [
                    -1,
                    {
                        id: -1,
                        compression: SaveCompression.LowCompression,
                        data: dbSnapshot
                    }
                ]
            ])
        );

        const system = new SaveSystem();
        system.db = mock.db as never;

        // 撤回栈为空时从 DB 读取
        const fromDb = await system.load(-1);
        expect(fromDb?.data.get('tag')).toBe('from-db');
        expect(mock.get).toHaveBeenCalledWith(-1);

        // 触发内存 autosave 后，无需落盘即可直接通过 load(-1) 读取到最新自动存档
        const memSnapshot = new Map<string, unknown>([['tag', 'from-memory']]);
        system.autosave({
            saveState: () => memSnapshot,
            loadState: () => {}
        });

        const fromMemory = await system.load(-1);
        expect(fromMemory?.data.get('tag')).toBe('from-memory');
        expect(fromMemory?.compression).toBe(SaveCompression.LowCompression);

        // 清空内存撤回栈不影响 DB，再次 load(-1) 回到 DB 中的自动存档
        system.clearAutosaveStack();
        expect(system.getUndoStack()).toHaveLength(0);
        expect(system.getRedoStack()).toHaveLength(0);

        const afterClear = await system.load(-1);
        expect(afterClear?.data.get('tag')).toBe('from-db');
    });

    // 验证 setLastSlot / getLastSlot 可正确更新并读取存读档共用的全局栏位指针（含自动存档 -1）
    it('updates and reads shared lastSlot pointer including autosave slot', async () => {
        const mock = createMockDb();
        const system = new SaveSystem();
        system.db = mock.db as never;

        expect(await system.getLastSlot()).toBe(0);

        await system.setLastSlot(4);
        expect(await system.getLastSlot()).toBe(4);

        await system.setLastSlot(-1);
        expect(await system.getLastSlot()).toBe(-1);
    });

    // 验证撤回栈耗尽后落盘自动存档会删除 DB 中的旧 -1 记录，避免读档界面展示过期预览
    it('deletes persisted -1 record when saveAutosaveToDB runs with an empty undo stack', async () => {
        const mock = createMockDb();
        const system = new SaveSystem();
        system.db = mock.db as never;

        const saveable = {
            saveState: () => new Map<string, unknown>([['step', 1]]),
            loadState: () => {}
        };
        system.autosave(saveable);
        await system.saveAutosaveToDB();
        expect(mock.store.has(-1)).toBe(true);

        system.undoAutosave(saveable);
        expect(system.getUndoStack()).toHaveLength(0);
        await system.saveAutosaveToDB();
        expect(mock.del).toHaveBeenCalledWith(-1);
        expect(mock.store.has(-1)).toBe(false);
    });
});
