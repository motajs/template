import { isNil } from 'lodash-es';
import { IItemRawData, IItemStore, ItemCategory, ITileStore } from './types';
import { dataCommonLogger } from '../logger';

export class ItemStore<THero> implements IItemStore<THero> {
    /** 以道具图块数字为键的原始道具定义表 */
    private readonly dataMap: Map<number, IItemRawData<THero>> = new Map();

    constructor(readonly tileStore: ITileStore) {}

    addItem(data: IItemRawData<THero>): void {
        if (this.dataMap.has(data.num)) {
            dataCommonLogger.warn(20, data.num.toString(), 'item');
        }
        this.dataMap.set(data.num, data);
    }

    setItem(data: IItemRawData<THero>): void {
        this.dataMap.set(data.num, data);
    }

    deleteItem(num: number): void {
        this.dataMap.delete(num);
    }

    getData(token: number | string): IItemRawData<THero> | null {
        const num = this.tileStore.num(token);
        if (isNil(num)) return null;
        return this.dataMap.get(num) ?? null;
    }

    getCategory(num: number): ItemCategory {
        return this.dataMap.get(num)?.category ?? ItemCategory.Unknown;
    }
}
