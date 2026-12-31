import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import { clamp, isNil } from 'lodash-es';
import { runEventTask } from '@/data/event';
import { resolveCurve } from '../effect';
import {
    IFollowEventParam,
    ISetHeroIconEventParam,
    ISetHeroOpacityEventParam,
    IShowHideHeroEventParam,
    IUnfollowEventParam
} from './types';
import { clientLogger } from '../logger';

export class EventFollow implements BuiltInFunction<
    IFollowEventParam,
    IBlockEventEnv
> {
    name: string = 'follow';

    constructor(private readonly state: IClientCore) {}

    func(param: IFollowEventParam) {
        const num = this.state.tileStore.num(param.tile);
        if (isNil(num)) {
            clientLogger.warn(2, String(param.tile));
            return;
        }
        this.state.heroRenderer.addFollower(num);
    }
}

export class EventUnfollow implements BuiltInFunction<
    IUnfollowEventParam,
    IBlockEventEnv
> {
    name: string = 'unfollow';

    constructor(private readonly state: IClientCore) {}

    async func(param: IUnfollowEventParam) {
        const renderer = this.state.heroRenderer;
        const animate = param.animate ?? true;

        if (param.all || (isNil(param.tile) && isNil(param.index))) {
            renderer.removeAllFollowers();
            return;
        }
        if (!isNil(param.index)) {
            await renderer.removeFollowerByIndex(param.index, animate);
            return;
        }
        if (!isNil(param.tile)) {
            const num = this.state.tileStore.num(param.tile);
            if (isNil(num)) {
                clientLogger.warn(2, String(param.tile));
                return;
            }
            await renderer.removeFollowersByTile(num, animate);
        }
    }
}

export class EventShowHero implements BuiltInFunction<
    IShowHideHeroEventParam,
    IBlockEventEnv
> {
    name: string = 'showHero';

    constructor(private readonly state: IClientCore) {}

    func() {
        this.state.heroRenderer.setVisible(true);
    }
}

export class EventHideHero implements BuiltInFunction<
    IShowHideHeroEventParam,
    IBlockEventEnv
> {
    name: string = 'hideHero';

    constructor(private readonly state: IClientCore) {}

    func() {
        this.state.heroRenderer.setVisible(false);
    }
}

export class EventSetHeroOpacity implements BuiltInFunction<
    ISetHeroOpacityEventParam,
    IBlockEventEnv
> {
    name: string = 'setHeroOpacity';

    constructor(private readonly state: IClientCore) {}

    func(param: ISetHeroOpacityEventParam, env?: IBlockEventEnv) {
        const targetAlpha = clamp(param.opacity, 0, 1);
        const replaying = Boolean(this.state.replaySystem.sandbox?.playing);
        const duration = replaying ? 0 : (param.time ?? 0);
        if (duration <= 0) {
            this.state.heroRenderer.setAlpha(targetAlpha);
            return;
        }

        const curve = resolveCurve(param.curve);
        const task = this.state.heroRenderer.transitionAlpha(
            targetAlpha,
            duration,
            curve
        );
        if (!env) return task;
        return runEventTask(env, task, param.async, () => {
            this.state.heroRenderer.stopAlphaTransition(true);
        });
    }
}

export class EventSetHeroIcon implements BuiltInFunction<
    ISetHeroIconEventParam,
    IBlockEventEnv
> {
    name: string = 'setHeroIcon';

    constructor(private readonly state: IClientCore) {}

    func(param: ISetHeroIconEventParam) {
        this.state.heroRenderer.setIcon(param.icon);
    }
}
