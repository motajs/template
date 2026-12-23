import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import {
    IMapViewportEventController,
    IScreenEffectController,
    VibrateDirection
} from '../effect';
import {
    IDrawLightEventParam,
    IScreenFlashEventParam,
    ISetCurtainEventParam,
    ISetViewportEventParam,
    ISetWeatherEventParam,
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
            param.color ?? '',
            param.time ?? 0,
            param.keep ?? false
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
            param.pixel ?? false,
            param.curve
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

export class EventSetWeather implements BuiltInFunction<
    ISetWeatherEventParam,
    IBlockEventEnv
> {
    name: string = 'setWeather';

    constructor(private readonly state: IClientCore) {}

    func(param: ISetWeatherEventParam) {
        if (param.remove) {
            if (param.name) {
                this.state.weather.removeWeather(param.name);
            }
            return;
        }
        if (param.append && param.name) {
            this.state.weather.addWeather(
                param.name,
                param.level,
                param.keep,
                param.priority
            );
            return;
        }
        this.state.weather.setWeather(
            param.name,
            param.level,
            param.keep,
            param.priority
        );
    }
}

export class EventDrawLight implements BuiltInFunction<
    IDrawLightEventParam,
    IBlockEventEnv
> {
    name: string = 'drawLight';

    constructor(private readonly screenEffect: IScreenEffectController) {}

    func(param: IDrawLightEventParam) {
        if (param.clear || (param.radius !== undefined && param.radius <= 0)) {
            this.screenEffect.clearLight();
            return;
        }
        this.screenEffect.drawLight({
            color: param.color ?? 'rgba(0, 0, 0, 0.92)',
            radius: param.radius ?? 100,
            followHero: param.followHero ?? true,
            x: param.x,
            y: param.y,
            extraLights: param.extraLights
        });
    }
}
