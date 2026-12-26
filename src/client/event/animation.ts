import { BuiltInFunction } from '@motajs/anon-tokyo';
import { AnimationTarget } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import { IAnimateEventParam, IStopAnimateEventParam } from './types';

function isReplaying(state: IClientCore): boolean {
    const sandbox = state.replaySystem.sandbox;
    return Boolean(sandbox && sandbox.playing);
}

export class EventAnimate implements BuiltInFunction<
    IAnimateEventParam,
    IBlockEventEnv
> {
    name: string = 'animate';

    constructor(private readonly state: IClientCore) {}

    func(param: IAnimateEventParam, env: IBlockEventEnv) {
        if (isReplaying(this.state)) return;

        let target = param.target;
        if (isNil(target)) {
            target =
                param.onMap === false
                    ? AnimationTarget.Screen
                    : AnimationTarget.Map;
        }

        const handle = this.state.animationManager.play({
            name: param.name,
            target,
            x: param.x,
            y: param.y,
            pixel: param.pixel,
            angle: param.angle,
            ratio: param.ratio,
            keep: param.keep,
            id: param.id,
            interval: param.interval,
            zIndex: param.zIndex
        });

        // 循环播放动画不会自行结束，不阻塞后续事件流
        if (param.keep) {
            return;
        }
        if (param.async) {
            env.system.asyncManager.track(
                handle.done,
                () => {
                    handle.stop();
                },
                'animate'
            );
            return;
        }
        return handle.done;
    }
}

export class EventStopAnimate implements BuiltInFunction<
    IStopAnimateEventParam,
    IBlockEventEnv
> {
    name: string = 'stopAnimate';

    constructor(private readonly state: IClientCore) {}

    func(param: IStopAnimateEventParam) {
        if (!isNil(param.id)) {
            this.state.animationManager.stop(param.id);
        } else {
            this.state.animationManager.stopAll();
        }
    }
}
