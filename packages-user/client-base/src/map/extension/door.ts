import { IExcitable, IExcitation } from '@motajs/animate';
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
    /** 是否跳过开关门帧动画等待 */
    private skipAnimate: boolean = false;
    /** 活跃的时钟等待清理回调集合 */
    private readonly pendingCleanups: Set<() => void> = new Set();

    constructor(
        readonly renderer: IMapRenderer,
        layer: IMapLayer | null = null,
        readonly excitation?: IExcitation<number>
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

    setSkipAnimate(skip: boolean): void {
        this.skipAnimate = skip;
        if (skip) {
            for (const cleanup of [...this.pendingCleanups]) {
                cleanup();
            }
        }
    }

    /**
     * 按绑定的游戏时钟等待一帧门动画间隔（自动跟随 `ExcitationVariator` 倍速），未绑定激励源时回退至 `sleep`
     */
    private waitInterval(interval: number): Promise<void> {
        if (this.skipAnimate || interval <= 0) {
            return Promise.resolve();
        }
        const excitation = this.excitation;
        if (!excitation) {
            return sleep(interval).then(() => {});
        }
        return new Promise<void>(resolve => {
            const start = excitation.payload();
            let done = false;
            let ctrl: ReturnType<IExcitation<number>['add']> = null;
            const finish = () => {
                if (done) return;
                done = true;
                this.pendingCleanups.delete(finish);
                ctrl?.revoke();
                resolve();
            };
            const listener: IExcitable<number> = {
                excited: timestamp => {
                    if (this.skipAnimate || timestamp - start >= interval) {
                        finish();
                    }
                }
            };
            this.pendingCleanups.add(finish);
            ctrl = excitation.add(listener);
            if (!ctrl) {
                finish();
            }
        });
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
        if (this.skipAnimate || interval <= 0) {
            status.useSpecifiedFrame(Math.max(0, frames - 1));
            return;
        }
        for (let i = 0; i < frames; i++) {
            status.useSpecifiedFrame(i);
            await this.waitInterval(interval);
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
        if (this.skipAnimate || interval <= 0) {
            return;
        }
        const overlay = this.renderer.addOverlayBlock(layer, num, x, y);
        const frames = data.frames;

        for (let i = frames - 1; i >= 0; i--) {
            overlay.useSpecifiedFrame(i);
            await this.waitInterval(interval);
        }
        overlay.destroy();
    }

    destroy(): void {
        for (const cleanup of [...this.pendingCleanups]) {
            cleanup();
        }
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
