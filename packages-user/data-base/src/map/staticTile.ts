import { ITileRawData, shouldReplay } from '@user/data-common';
import {
    IDynamicTile,
    IMapLayer,
    IStaticBlockSave,
    IStaticTile
} from './types';
import { MapTileBase } from './tile';

export class StaticTile
    extends MapTileBase<IStaticBlockSave>
    implements IStaticTile
{
    constructor(x: number, y: number, layer: IMapLayer) {
        super(x, y, layer);
        this.restoreInitialEvents();
    }

    /**
     * 恢复当前静态图块的初始事件基准（图块默认事件叠加地图配置的该格初始图块事件）
     */
    restoreInitialEvents(): void {
        this.restoreDefaultEvents();
        const initial = this.layer.getInitialTileEvents(
            this.locator.x,
            this.locator.y,
            this.num()
        );
        if (!initial || initial.size === 0) return;
        const eventView = this.tileEvent();
        for (const [priority, id] of initial) {
            if (eventView.get().has(priority)) {
                eventView.delete(priority);
            }
            eventView.set(priority, id);
        }
        eventView.markPure();
    }

    num(): number {
        return this.layer.getBlock(this.locator.x, this.locator.y);
    }

    raw(): ITileRawData | null {
        return this.state.tileStore.getData(this.num());
    }

    @shouldReplay('Setting static tile num should be replayed.')
    set(num: number): void {
        this.layer.setBlock(num, this.locator.x, this.locator.y);
        this.restoreDefaultEvents();
    }

    @shouldReplay('Transfering static tile to dynamic should be replayed.')
    toDynamic(): IDynamicTile {
        return this.layer.transferToDynamic(this.locator.x, this.locator.y)!;
    }

    shouldSave(): boolean {
        const eventView = this.tileEvent();
        return eventView.dirty();
    }

    saveState(): Readonly<IStaticBlockSave> {
        const eventView = this.tileEvent();
        if (eventView.dirty()) {
            return {
                events: new Map(eventView.get())
            };
        } else {
            return {};
        }
    }

    loadState(save: Readonly<IStaticBlockSave>): void {
        this.restoreInitialEvents();
        if (save.events) {
            const eventView = this.tileEvent();
            eventView.clear();
            for (const [priority, id] of save.events) {
                eventView.set(priority, id);
            }
        }
    }
}
