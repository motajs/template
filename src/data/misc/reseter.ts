import { ISaveRead, IStateReseter, SaveCompression } from '@user/data-common';
import { ICoreState } from '@user/data-state';

export interface ICoreStateReseter extends IStateReseter {
    /**
     * 捕获当前游戏状态作为初始状态快照，在数据端加载初始化完成后调用
     */
    captureInitial(): void;

    /**
     * 将游戏状态重置为初始状态或指定存档数据
     * @param save 可选，存档数据映射；不传时重置为初始状态
     * @param compression 存档压缩等级，传入 `save` 时生效，默认为 `SaveCompression.HighCompression`
     */
    reset(
        save?: ReadonlyMap<string, unknown>,
        compression?: SaveCompression
    ): void;

    /**
     * 使用完整的 {@link ISaveRead} 对象重置游戏状态；不传时重置为初始状态
     * @param save 可选，包含数据与压缩等级的存档读取结果
     */
    resetFromSave(save?: ISaveRead<ReadonlyMap<string, unknown>> | null): void;
}

export class CoreStateReseter implements ICoreStateReseter {
    /** 初始状态快照，使用无压缩等级以加快重置速度 */
    private initialSave: ISaveRead<ReadonlyMap<string, unknown>> | null = null;

    constructor(private readonly state: ICoreState) {}

    captureInitial(): void {
        this.initialSave = {
            compression: SaveCompression.NoCompression,
            data: this.state.saveState(SaveCompression.NoCompression)
        };
    }

    reset(
        save?: ReadonlyMap<string, unknown>,
        compression: SaveCompression = SaveCompression.HighCompression
    ): void {
        if (save) {
            this.state.loadState(save, compression);
            return;
        }
        if (!this.initialSave) return;
        const cloned = structuredClone(this.initialSave.data);
        this.state.loadState(cloned, this.initialSave.compression);
    }

    resetFromSave(save?: ISaveRead<ReadonlyMap<string, unknown>> | null): void {
        if (save) {
            this.state.loadState(save.data, save.compression);
            return;
        }
        this.reset();
    }
}
