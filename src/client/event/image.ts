import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import { IImageOverlayController } from '../effect';
import {
    IHideImageEventParam,
    IMoveImageEventParam,
    IRotateImageEventParam,
    IScaleImageEventParam,
    IShowImageEventParam
} from './types';

function isReplaying(state: IClientCore): boolean {
    const sandbox = state.replaySystem.sandbox;
    return Boolean(sandbox && sandbox.playing);
}

export class EventShowImage implements BuiltInFunction<
    IShowImageEventParam,
    IBlockEventEnv
> {
    name: string = 'showImage';

    constructor(
        private readonly state: IClientCore,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    func(param: IShowImageEventParam, env: IBlockEventEnv) {
        const time = isReplaying(this.state) ? 0 : (param.time ?? 0);
        const task = this.imageOverlay.showImage({
            code: param.code,
            image: param.image,
            x: param.x,
            y: param.y,
            width: param.width,
            height: param.height,
            crop: param.crop,
            anchor: param.anchor,
            opacity: param.opacity,
            angle: param.angle,
            scaleX: param.scaleX,
            scaleY: param.scaleY,
            flipX: param.flipX,
            flipY: param.flipY,
            onMap: param.onMap,
            zIndex: param.zIndex,
            time,
            curve: param.curve
        });
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.imageOverlay.stopImage(param.code);
            });
            return;
        }
        return task;
    }
}

export class EventHideImage implements BuiltInFunction<
    IHideImageEventParam,
    IBlockEventEnv
> {
    name: string = 'hideImage';

    constructor(
        private readonly state: IClientCore,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    func(param: IHideImageEventParam, env: IBlockEventEnv) {
        const time = isReplaying(this.state) ? 0 : (param.time ?? 0);
        const task = this.imageOverlay.hideImage(param.code, time, param.curve);
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.imageOverlay.stopImage(param.code);
            });
            return;
        }
        return task;
    }
}

export class EventMoveImage implements BuiltInFunction<
    IMoveImageEventParam,
    IBlockEventEnv
> {
    name: string = 'moveImage';

    constructor(
        private readonly state: IClientCore,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    func(param: IMoveImageEventParam, env: IBlockEventEnv) {
        const time = isReplaying(this.state) ? 0 : (param.time ?? 0);
        const task = this.imageOverlay.moveImage(param.code, {
            x: param.x,
            y: param.y,
            width: param.width,
            height: param.height,
            opacity: param.opacity,
            flipX: param.flipX,
            flipY: param.flipY,
            time,
            curve: param.curve
        });
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.imageOverlay.stopImage(param.code);
            });
            return;
        }
        return task;
    }
}

export class EventRotateImage implements BuiltInFunction<
    IRotateImageEventParam,
    IBlockEventEnv
> {
    name: string = 'rotateImage';

    constructor(
        private readonly state: IClientCore,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    func(param: IRotateImageEventParam, env: IBlockEventEnv) {
        const time = isReplaying(this.state) ? 0 : (param.time ?? 0);
        const task = this.imageOverlay.rotateImage(param.code, {
            angle: param.angle,
            relative: param.relative,
            anchor: param.anchor,
            time,
            curve: param.curve
        });
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.imageOverlay.stopImage(param.code);
            });
            return;
        }
        return task;
    }
}

export class EventScaleImage implements BuiltInFunction<
    IScaleImageEventParam,
    IBlockEventEnv
> {
    name: string = 'scaleImage';

    constructor(
        private readonly state: IClientCore,
        private readonly imageOverlay: IImageOverlayController
    ) {}

    func(param: IScaleImageEventParam, env: IBlockEventEnv) {
        const time = isReplaying(this.state) ? 0 : (param.time ?? 0);
        const task = this.imageOverlay.scaleImage(param.code, {
            scaleX: param.scaleX,
            scaleY: param.scaleY,
            anchor: param.anchor,
            time,
            curve: param.curve
        });
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.imageOverlay.stopImage(param.code);
            });
            return;
        }
        return task;
    }
}
