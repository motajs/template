import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IBlockEventEnv } from '@user/data-system';
import {
    IMapViewportEventController,
    IScreenEffectController,
    VibrateDirection
} from '../effect';
import {
    ILockViewportEventParam,
    IScreenFlashEventParam,
    ISetCurtainEventParam,
    ISetViewportEventParam,
    IVibrateEventParam
} from './types';

export class EventSetCurtain implements BuiltInFunction<
    ISetCurtainEventParam,
    IBlockEventEnv
> {
    name: string = 'setCurtain';

    constructor(private readonly screenEffect: IScreenEffectController) {}

    func(param: ISetCurtainEventParam, env: IBlockEventEnv) {
        const task = this.screenEffect.setCurtain(
            param.color ?? '#000000',
            param.alpha ?? 0,
            param.time ?? 0
        );
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.screenEffect.stopCurtain();
            });
            return;
        }
        return task;
    }
}

export class EventScreenFlash implements BuiltInFunction<
    IScreenFlashEventParam,
    IBlockEventEnv
> {
    name: string = 'screenFlash';

    constructor(private readonly screenEffect: IScreenEffectController) {}

    func(param: IScreenFlashEventParam, env: IBlockEventEnv) {
        const task = this.screenEffect.screenFlash(
            param.color ?? '#ffffff',
            param.alpha ?? 0.5,
            param.time ?? 500,
            param.times ?? 1
        );
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.screenEffect.stopFlash();
            });
            return;
        }
        return task;
    }
}

export class EventVibrate implements BuiltInFunction<
    IVibrateEventParam,
    IBlockEventEnv
> {
    name: string = 'vibrate';

    constructor(private readonly screenEffect: IScreenEffectController) {}

    func(param: IVibrateEventParam, env: IBlockEventEnv) {
        const task = this.screenEffect.vibrate(
            param.time ?? 500,
            param.intensity ?? 4,
            param.direction ?? VibrateDirection.Both
        );
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.screenEffect.stopVibrate();
            });
            return;
        }
        return task;
    }
}

export class EventSetViewport implements BuiltInFunction<
    ISetViewportEventParam,
    IBlockEventEnv
> {
    name: string = 'setViewport';

    constructor(
        private readonly viewportController: IMapViewportEventController
    ) {}

    func(param: ISetViewportEventParam, env: IBlockEventEnv) {
        const task = this.viewportController.setViewport(
            param.x,
            param.y,
            param.time ?? 0,
            param.relative ?? false,
            param.pixel ?? false
        );
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.viewportController.stopViewport();
            });
            return;
        }
        return task;
    }
}

export class EventLockViewport implements BuiltInFunction<
    ILockViewportEventParam,
    IBlockEventEnv
> {
    name: string = 'lockViewport';

    constructor(
        private readonly viewportController: IMapViewportEventController
    ) {}

    func(param: ILockViewportEventParam) {
        this.viewportController.setLocked(param.locked);
    }
}
