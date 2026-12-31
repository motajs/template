import { isNil } from 'lodash-es';
import { ITileRawData, ITileStore, TileType } from './types';
import { dataCommonLogger } from '../logger';

export class TileStore implements ITileStore {
    /** 以图块数字为键的原始图块定义表 */
    private readonly dataMap: Map<number, ITileRawData> = new Map();

    /** 由图块 id 反查图块数字的映射表 */
    private readonly idMap: Map<string, number> = new Map();

    /** 由图块数字反查图块 id 的映射表 */
    private readonly numMap: Map<number, string> = new Map();

    /** 由图块数字保存的默认事件映射 */
    private readonly eventMap: Map<number, Map<number, string>> = new Map();

    getData(num: number): ITileRawData | null {
        return this.dataMap.get(num) ?? null;
    }

    getEvent(num: number): ReadonlyMap<number, string> {
        const events = this.eventMap.get(num);
        return events ? new Map(events) : new Map();
    }

    getType(num: number): TileType {
        return this.dataMap.get(num)?.type ?? TileType.Unknown;
    }

    private writeTile(data: ITileRawData, warnOnConflict: boolean): void {
        const oldData = this.dataMap.get(data.num);
        const oldNum = this.idMap.get(data.id);
        if (oldData) {
            if (warnOnConflict) {
                dataCommonLogger.warn(1, data.num.toString(), oldData.id);
            }
            this.deleteBy(oldData.num, oldData.id);
        }
        if (!isNil(oldNum) && oldNum !== data.num) {
            if (warnOnConflict) {
                dataCommonLogger.warn(2, data.id, oldNum.toString());
            }
            const oldIdData = this.dataMap.get(oldNum);
            if (oldIdData) {
                this.deleteBy(oldIdData.num, oldIdData.id);
            } else {
                this.idMap.delete(data.id);
                this.numMap.delete(oldNum);
            }
        }
        this.dataMap.set(data.num, data);
        this.eventMap.set(data.num, this.createEventMap(data.events));
        this.idMap.set(data.id, data.num);
        this.numMap.set(data.num, data.id);
    }

    addTile(data: ITileRawData): void {
        this.writeTile(data, true);
    }

    setTile(data: ITileRawData): void {
        this.writeTile(data, false);
    }

    deleteTile(num: number): void {
        const oldData = this.dataMap.get(num);
        if (!oldData) return;
        this.deleteBy(oldData.num, oldData.id);
    }

    idToNumber(id: string): number | undefined {
        return this.idMap.get(id);
    }

    numberToId(num: number): string | undefined {
        return this.numMap.get(num);
    }

    num(token: number | string): number | undefined {
        if (typeof token === 'number') {
            return token;
        } else {
            return this.idMap.get(token);
        }
    }

    id(token: number | string): string | undefined {
        if (typeof token === 'number') {
            return this.numMap.get(token);
        } else {
            return token;
        }
    }

    identity(token: number | string): [number, string] | [] {
        if (typeof token === 'number') {
            const id = this.numMap.get(token);
            if (isNil(id)) return [];
            else return [token, id];
        } else {
            const num = this.idMap.get(token);
            if (isNil(num)) return [];
            else return [num, token];
        }
    }

    /** 删除一组旧的图块定义及其双向索引 */
    private deleteBy(num: number, id: string): void {
        this.dataMap.delete(num);
        this.eventMap.delete(num);
        this.idMap.delete(id);
        this.numMap.delete(num);
    }

    /** 将原始事件对象转换为运行时使用的数字键事件映射 */
    private createEventMap(
        events: Record<number, string>
    ): Map<number, string> {
        const eventMap = new Map<number, string>();
        for (const [priority, event] of Object.entries(events)) {
            eventMap.set(Number(priority), event);
        }
        return eventMap;
    }
}
