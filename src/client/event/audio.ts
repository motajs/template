import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import { clamp, isNil } from 'lodash-es';
import {
    AudioVolumeTarget,
    IFreeBgmEventParam,
    IPauseBgmEventParam,
    IPlayBgmEventParam,
    IPlaySoundEventParam,
    IResumeBgmEventParam,
    ISetVolumeEventParam,
    IStopSoundEventParam
} from './types';

export class EventPlayBgm implements BuiltInFunction<
    IPlayBgmEventParam,
    IBlockEventEnv
> {
    name: string = 'playBgm';

    constructor(private readonly state: IClientCore) {}

    func(param: IPlayBgmEventParam) {
        this.state.bgmPlayer.play(param.name, param.when);
    }
}

export class EventPauseBgm implements BuiltInFunction<
    IPauseBgmEventParam,
    IBlockEventEnv
> {
    name: string = 'pauseBgm';

    constructor(private readonly state: IClientCore) {}

    func() {
        this.state.bgmPlayer.pause();
    }
}

export class EventResumeBgm implements BuiltInFunction<
    IResumeBgmEventParam,
    IBlockEventEnv
> {
    name: string = 'resumeBgm';

    constructor(private readonly state: IClientCore) {}

    func() {
        this.state.bgmPlayer.resume();
    }
}

export class EventFreeBgm implements BuiltInFunction<
    IFreeBgmEventParam,
    IBlockEventEnv
> {
    name: string = 'freeBgm';

    constructor(private readonly state: IClientCore) {}

    func(param: IFreeBgmEventParam) {
        this.state.bgmPlayer.removeBgm(param.name);
    }
}

export class EventPlaySound implements BuiltInFunction<
    IPlaySoundEventParam,
    IBlockEventEnv
> {
    name: string = 'playSound';

    constructor(private readonly state: IClientCore) {}

    func(param: IPlaySoundEventParam) {
        return this.state.soundPlayer.play(
            param.name,
            param.position,
            param.orientation
        );
    }
}

export class EventStopSound implements BuiltInFunction<
    IStopSoundEventParam,
    IBlockEventEnv
> {
    name: string = 'stopSound';

    constructor(private readonly state: IClientCore) {}

    func(param: IStopSoundEventParam) {
        if (!isNil(param.id)) {
            this.state.soundPlayer.stop(param.id);
        } else {
            this.state.soundPlayer.stopAllSounds();
        }
    }
}

export class EventSetVolume implements BuiltInFunction<
    ISetVolumeEventParam,
    IBlockEventEnv
> {
    name: string = 'setVolume';

    constructor(private readonly state: IClientCore) {}

    func(param: ISetVolumeEventParam) {
        const volume = clamp(param.volume, 0, 1);
        const target = param.target ?? AudioVolumeTarget.All;
        if (
            target === AudioVolumeTarget.All ||
            target === AudioVolumeTarget.Bgm
        ) {
            this.state.bgmPlayer.setVolume(volume);
        }
        if (
            target === AudioVolumeTarget.All ||
            target === AudioVolumeTarget.Sound
        ) {
            this.state.soundPlayer.setVolume(volume);
        }
    }
}
