import { describe, expect, it, vi } from 'vitest';
import { SaveCompression } from '@user/data-common';
import { SaveSystem } from '../system';

/** 构造模拟 IndexedDB table，仅支持 get/put 供 SaveSystem 单元测试使用 */
function createMockDb(initialRecords: Map<number, unknown> = new Map()) {
    const store = new Map<number, unknown>(initialRecords);
    const get = vi.fn(async (id: number) => store.get(id));
    const put = vi.fn(async (record: { id: number }) => {
        store.set(record.id, record);
    });
    return {
        store,
        get,
        put,
        db: {
            table: () => ({ get, put })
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
});
