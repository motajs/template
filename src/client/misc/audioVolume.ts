import { IClientCore } from '@user/client-modules';
import { clamp } from 'lodash-es';

/** 背景音乐音量设置项 id */
export const SETTING_BGM_VOLUME = 'audio.bgmVolume';
/** 音效音量设置项 id */
export const SETTING_SOUND_VOLUME = 'audio.soundVolume';

export interface IEventAudioVolumeState {
    /** 事件层设定的背景音乐相对音量（0 到 1） */
    bgm: number;
    /** 事件层设定的音效相对音量（0 到 1） */
    sound: number;
    /** 切层时是否保持当前通过事件播放的 BGM */
    bgmKeep: boolean;
}

/** 每个客户端实例独立的事件音量倍率，与用户偏好设置音量相乘生效 */
const eventAudioVolumeMap = new WeakMap<IClientCore, IEventAudioVolumeState>();

function getEventAudioState(state: IClientCore): IEventAudioVolumeState {
    let entry = eventAudioVolumeMap.get(state);
    if (!entry) {
        entry = { bgm: 1, sound: 1, bgmKeep: false };
        eventAudioVolumeMap.set(state, entry);
    }
    return entry;
}

/** 读取用户设置的音量值，未注册设置项时回退为 1 */
function readUserVolumeSetting(state: IClientCore, id: string): number {
    const val = state.mainSettings?.getSetting(id)?.getValue();
    return typeof val === 'number' ? clamp(val, 0, 1) : 1;
}

/** 应用合并后的背景音乐音量（用户音量 * 事件相对音量） */
export function applyEffectiveBgmVolume(
    state: IClientCore,
    time?: number
): void {
    const userVol = readUserVolumeSetting(state, SETTING_BGM_VOLUME);
    const eventVol = getEventAudioState(state).bgm;
    state.bgmPlayer.setVolume(clamp(userVol * eventVol, 0, 1), time);
}

/** 应用合并后的音效音量（用户音量 * 事件相对音量） */
export function applyEffectiveSoundVolume(
    state: IClientCore,
    time?: number
): void {
    const userVol = readUserVolumeSetting(state, SETTING_SOUND_VOLUME);
    const eventVol = getEventAudioState(state).sound;
    state.soundPlayer.setVolume(clamp(userVol * eventVol, 0, 1), time);
}

/** 设置事件层相对音量并应用到音频播放器，不覆盖用户设置 */
export function setEventAudioVolume(
    state: IClientCore,
    bgm: number | undefined,
    sound: number | undefined,
    time?: number
): void {
    const entry = getEventAudioState(state);
    if (bgm !== undefined) {
        entry.bgm = clamp(bgm, 0, 1);
        applyEffectiveBgmVolume(state, time);
    }
    if (sound !== undefined) {
        entry.sound = clamp(sound, 0, 1);
        applyEffectiveSoundVolume(state, time);
    }
}

/** 获取当前事件层相对音量（供存档序列化） */
export function getEventAudioVolumes(
    state: IClientCore
): Readonly<{ bgm: number; sound: number }> {
    const entry = getEventAudioState(state);
    return { bgm: entry.bgm, sound: entry.sound };
}

/** 查询当前是否处于事件 BGM 跨层保持状态 */
export function isEventBgmKeep(state: IClientCore): boolean {
    return getEventAudioState(state).bgmKeep;
}

/** 设置事件 BGM 跨层保持开关 */
export function setEventBgmKeep(state: IClientCore, keep: boolean): void {
    getEventAudioState(state).bgmKeep = keep;
}

/** 将事件层相对音量与 BGM 保持状态复位（供重开游戏调用） */
export function resetEventAudioVolumes(state: IClientCore): void {
    setEventBgmKeep(state, false);
    setEventAudioVolume(state, 1, 1);
}
