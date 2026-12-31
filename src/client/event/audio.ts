import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import { clamp, isNil } from 'lodash-es';
import { setEventAudioVolume, setEventBgmKeep } from '../misc/audioVolume';
import {
    AudioVolumeTarget,
    IFreeBgmEventParam,
    ILoadBgmEventParam,
    IPauseBgmEventParam,
    IPlayBgmEventParam,
    IPlaySoundEventParam,
    IResumeBgmEventParam,
    ISetBgmSpeedEventParam,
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
        if (!param.name) {
            setEventBgmKeep(this.state, false);
            this.state.bgmPlayer.stop();
            return;
        }
        setEventBgmKeep(this.state, Boolean(param.keep));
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
        setEventBgmKeep(this.state, false);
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

export class EventLoadBgm implements BuiltInFunction<
    ILoadBgmEventParam,
    IBlockEventEnv
> {
    name: string = 'loadBgm';

    constructor(private readonly state: IClientCore) {}

    func(param: ILoadBgmEventParam) {
        this.state.bgmPlayer.loadBgm(param.name);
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

export class EventSetBgmSpeed implements BuiltInFunction<
    ISetBgmSpeedEventParam,
    IBlockEventEnv
> {
    name: string = 'setBgmSpeed';

    constructor(private readonly state: IClientCore) {}

    func(param: ISetBgmSpeedEventParam) {
        this.state.bgmPlayer.setSpeed(param.speed, param.preservesPitch);
    }
}

export class EventPlaySound implements BuiltInFunction<
    IPlaySoundEventParam,
    IBlockEventEnv
> {
    name: string = 'playSound';

    constructor(private readonly state: IClientCore) {}

    func(param: IPlaySoundEventParam, env: IBlockEventEnv) {
        const soundId = this.state.soundPlayer.play(
            param.name,
            param.position,
            param.orientation,
            param.pitch
        );
        if (soundId >= 0) {
            env.system.asyncManager.track(
                this.state.soundPlayer.waitSound(soundId),
                () => {
                    this.state.soundPlayer.stop(soundId);
                },
                'sound'
            );
        }
        return soundId;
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
        } else if (!isNil(param.name)) {
            this.state.soundPlayer.stopByName(param.name);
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
        const setBgm =
            target === AudioVolumeTarget.All ||
            target === AudioVolumeTarget.Bgm;
        const setSound =
            target === AudioVolumeTarget.All ||
            target === AudioVolumeTarget.Sound;
        setEventAudioVolume(
            this.state,
            setBgm ? volume : void 0,
            setSound ? volume : void 0,
            param.time
        );
    }
}
