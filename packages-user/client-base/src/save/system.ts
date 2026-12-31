import Dexie, { Table } from 'dexie';
import { IGlobalTrasaction, ISaveSystem, ISaveSystemConfig } from './types';
import { isNil } from 'lodash-es';
import {
    SaveCompression,
    ISaveableContent,
    ISaveRead
} from '@user/data-common';
import { clientBaseLogger } from '../logger';

interface ISaveRecord {
    /** 存档 id */
    readonly id: number;
    /** 存档压缩级别 */
    readonly compression: SaveCompression;
    /** 存档内容 */
    readonly data: ReadonlyMap<string, unknown>;
}

interface IGlobalRecord {
    /** 全局存储的键名 */
    readonly key: string;
    /** 全局存储的内容 */
    readonly value: unknown;
}

export class GlobalTransaction implements IGlobalTrasaction {
    constructor(readonly table: Table<IGlobalRecord, string>) {}

    async get<T>(key: string): Promise<T> {
        const record = await this.table.get(key);
        return record!.value as T;
    }

    async set(key: string, value: unknown): Promise<void> {
        await this.table.put({ key, value });
    }
}

export class SaveSystem implements ISaveSystem {
    db!: Dexie;

    /** 当前的撤回栈 */
    private readonly undoStack: ISaveRead<ReadonlyMap<string, unknown>>[] = [];
    /** 当前的重做栈 */
    private readonly redoStack: ISaveRead<ReadonlyMap<string, unknown>>[] = [];

    /** 撤回栈与重做栈的最大长度 */
    private stackSize: number = 20;
    /** 自动存档压缩级别 */
    private autosaveLevel: SaveCompression = SaveCompression.LowCompression;
    /** 普通存档压缩级别 */
    private commonSaveLevel: SaveCompression = SaveCompression.HighCompression;
    /** 普通存档容忍时长 */
    private saveTimeTolerance: number = 100;
    /** 自动存档容忍时长 */
    private autosaveTimeTolerance: number = 50;

    init(name: string) {
        this.db = new Dexie(name);
        this.db.version(1).stores({
            saves: 'id',
            global: 'key'
        });
    }

    config(config: Readonly<Partial<ISaveSystemConfig>>): void {
        if (!isNil(config.autosaveLevel)) {
            this.autosaveLevel = config.autosaveLevel;
        }
        if (!isNil(config.commonSaveLevel)) {
            this.commonSaveLevel = config.commonSaveLevel;
        }
        if (!isNil(config.saveTimeTolerance)) {
            this.saveTimeTolerance = config.saveTimeTolerance;
        }
        if (!isNil(config.autosaveTimeTolerance)) {
            this.autosaveTimeTolerance = config.autosaveTimeTolerance;
        }
        if (!isNil(config.autosaveStackSize)) {
            const size = config.autosaveStackSize;
            this.stackSize = size;
            if (this.undoStack.length > size) {
                this.undoStack.splice(0, this.undoStack.length - size);
            }
            if (this.redoStack.length > size) {
                this.redoStack.splice(0, this.redoStack.length - size);
            }
        }
    }

    undoAutosave(
        current: ISaveableContent<ReadonlyMap<string, unknown>>
    ): ISaveRead<ReadonlyMap<string, unknown>> | null {
        if (this.undoStack.length === 0) return null;
        const data = current.saveState(this.autosaveLevel);
        this.redoStack.push({ compression: this.autosaveLevel, data });
        if (this.redoStack.length > this.stackSize) {
            this.redoStack.splice(0, this.redoStack.length - this.stackSize);
        }
        return this.undoStack.pop()!;
    }

    redoAutosave(
        current: ISaveableContent<ReadonlyMap<string, unknown>>
    ): ISaveRead<ReadonlyMap<string, unknown>> | null {
        if (this.redoStack.length === 0) return null;
        const data = current.saveState(this.autosaveLevel);
        this.undoStack.push({ compression: this.autosaveLevel, data });
        if (this.undoStack.length > this.stackSize) {
            this.undoStack.splice(0, this.undoStack.length - this.stackSize);
        }
        return this.redoStack.pop()!;
    }

    getUndoStack(): ISaveRead<ReadonlyMap<string, unknown>>[] {
        return this.undoStack.slice();
    }

    getRedoStack(): ISaveRead<ReadonlyMap<string, unknown>>[] {
        return this.redoStack.slice();
    }

    autosave(state: ISaveableContent<ReadonlyMap<string, unknown>>): void {
        const data = state.saveState(this.autosaveLevel);
        this.undoStack.push({ compression: this.autosaveLevel, data });
        this.redoStack.length = 0;
        if (this.undoStack.length > this.stackSize) {
            this.undoStack.splice(0, this.undoStack.length - this.stackSize);
        }
    }

    async saveAutosaveToDB(): Promise<void> {
        if (!this.db) return;
        const table = this.db.table<ISaveRecord, number>('saves');
        if (this.undoStack.length === 0) {
            await table.delete(-1);
            return;
        }
        const t0 = performance.now();
        const top = this.undoStack[this.undoStack.length - 1];
        await table.put({
            id: -1,
            compression: top.compression,
            data: top.data
        });
        const t1 = performance.now();
        if (t1 - t0 > this.autosaveTimeTolerance) {
            clientBaseLogger.warn(
                16,
                (t1 - t0).toFixed(0),
                this.autosaveTimeTolerance.toString()
            );
        }
    }

    clearAutosaveStack(): void {
        this.undoStack.length = 0;
        this.redoStack.length = 0;
    }

    async save(
        id: number,
        state: ISaveableContent<ReadonlyMap<string, unknown>>
    ): Promise<void> {
        performance.mark('save-mark-start');
        const data = state.saveState(this.commonSaveLevel);
        const table = this.db.table<ISaveRecord, number>('saves');
        await table.put({ id, compression: this.commonSaveLevel, data });
        await this.setLastSlot(id);
        performance.mark('save-mark-end');
        const dt = performance.measure('save-mark', {
            start: 'save-mark-start',
            end: 'save-mark-end'
        }).duration;
        performance.clearMarks('save-mark-start');
        performance.clearMarks('save-mark-end');
        performance.clearMeasures('save-mark');
        if (dt > this.saveTimeTolerance) {
            clientBaseLogger.warn(
                15,
                dt.toFixed(0),
                this.saveTimeTolerance.toString()
            );
        }
    }

    async load(
        id: number
    ): Promise<ISaveRead<ReadonlyMap<string, unknown>> | null> {
        // 自动存档优先读取当前局内存撤回栈顶，确保未落盘或刚触发的自动存档在存档界面立即可见
        if (id === -1 && this.undoStack.length > 0) {
            const top = this.undoStack[this.undoStack.length - 1];
            return { compression: top.compression, data: top.data };
        }
        const table = this.db.table<ISaveRecord, number>('saves');
        const record = await table.get(id);
        if (!record) return null;
        return { compression: record.compression, data: record.data };
    }

    async deleteSave(id: number): Promise<void> {
        const table = this.db.table<ISaveRecord, number>('saves');
        await table.delete(id);
    }

    async deleteSaves(ids: Iterable<number>): Promise<void> {
        const table = this.db.table<ISaveRecord, number>('saves');
        await table.bulkDelete([...ids]);
    }

    async clearSaves(): Promise<void> {
        const table = this.db.table<ISaveRecord, number>('saves');
        await table.clear();
        this.undoStack.length = 0;
        this.redoStack.length = 0;
        await this.setLastSlot(0);
    }

    async *iterateSaves(
        offset: number = 0,
        batchSize: number = 50
    ): AsyncGenerator<
        [id: number, save: ISaveRead<ReadonlyMap<string, unknown>>],
        void
    > {
        const table = this.db.table<ISaveRecord, number>('saves');
        const size = Math.max(1, batchSize);
        let batch = await table
            .orderBy('id')
            .offset(Math.max(0, offset))
            .limit(size)
            .toArray();
        while (batch.length > 0) {
            for (const record of batch) {
                yield [
                    record.id,
                    { compression: record.compression, data: record.data }
                ];
            }
            if (batch.length < size) break;
            const lastId = batch[batch.length - 1].id;
            batch = await table.where('id').above(lastId).limit(size).toArray();
        }
    }

    async getLastSlot(): Promise<number> {
        const value = await this.getGlobal<number | undefined>('lastSlot');
        return value ?? 0;
    }

    async setLastSlot(id: number): Promise<void> {
        await this.setGlobal('lastSlot', id);
    }

    async getGlobal<T>(key: string): Promise<T | null> {
        const table = this.db.table<IGlobalRecord, string>('global');
        const record = await table.get(key);
        if (!record) return null;
        else return record.value as T;
    }

    async setGlobal(key: string, value: unknown): Promise<void> {
        const table = this.db.table<IGlobalRecord, string>('global');
        await table.put({ key, value });
    }

    async startGlobalTransaction<R>(
        handle: (transaction: IGlobalTrasaction) => PromiseLike<R>
    ): Promise<R> {
        const globalTable = this.db.table<IGlobalRecord, string>('global');
        return this.db.transaction('rw', globalTable, () => {
            return handle(new GlobalTransaction(globalTable));
        });
    }
}
