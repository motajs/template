import {
    IMapLayer,
    IMapLayerHookController,
    IMapLayerHooks
} from '@user/data-base';
import { IMapDoorRenderer } from './types';
import { IMapRenderer } from '../types';
import { sleep } from '@motajs/common';
import { DOOR_ANIMATE_INTERVAL } from '../../shared';

export class MapDoorRenderer implements IMapDoorRenderer {
    /** 当前绑定的地图图层 */
    layer: IMapLayer | null = null;
    /** 钩子控制器 */
    private controller: IMapLayerHookController | null = null;
    /** 动画间隔 */
    private interval: number = DOOR_ANIMATE_INTERVAL;

    constructor(
        readonly renderer: IMapRenderer,
        layer: IMapLayer | null = null
    ) {
        if (layer) {
            this.bindLayer(layer);
        }
    }

    bindLayer(layer: IMapLayer | null): void {
        if (this.layer === layer) return;
        if (this.controller) {
            this.controller.unload();
            this.controller = null;
        }
        this.layer = layer;
        if (layer) {
            this.controller = layer.addHook(new MapDoorHook(this));
        }
    }

    setAnimateInterval(interval: number): void {
        this.interval = interval;
    }

    async openDoor(x: number, y: number): Promise<void> {
        const layer = this.layer;
        if (!layer) return;
        const status = this.renderer.getBlockStatus(layer, x, y);
        if (!status) return;
        const array = layer.getMapRef().array;
        const index = y * layer.width + x;
        const num = array[index];
        const data = this.renderer.manager.getTile(num);
        if (!data) return;
        const customTime = layer.state.tileStore.getData(num)?.doorInfo?.time;
        const interval =
            customTime !== undefined && customTime >= 0
                ? customTime
                : this.interval;
        const frames = data.frames;
        for (let i = 0; i < frames; i++) {
            status.useSpecifiedFrame(i);
            await sleep(interval);
        }
    }

    async closeDoor(num: number, x: number, y: number): Promise<void> {
        const layer = this.layer;
        if (!layer) return;
        const data = this.renderer.manager.getTile(num);
        if (!data) return;
        const customTime = layer.state.tileStore.getData(num)?.doorInfo?.time;
        const interval =
            customTime !== undefined && customTime >= 0
                ? customTime
                : this.interval;
        const overlay = this.renderer.addOverlayBlock(layer, num, x, y);
        const frames = data.frames;

        for (let i = frames - 1; i >= 0; i--) {
            overlay.useSpecifiedFrame(i);
            await sleep(interval);
        }
        overlay.destroy();
    }

    destroy(): void {
        if (this.controller) {
            this.controller.unload();
            this.controller = null;
        }
        this.layer = null;
    }
}

class MapDoorHook implements Partial<IMapLayerHooks> {
    constructor(readonly renderer: MapDoorRenderer) {}

    onOpenDoor(x: number, y: number): Promise<void> {
        return this.renderer.openDoor(x, y);
    }

    onCloseDoor(num: number, x: number, y: number): Promise<void> {
        return this.renderer.closeDoor(num, x, y);
    }
}
