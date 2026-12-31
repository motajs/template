import { IHookController } from '@motajs/common';
import {
    IAudioSourceHooks,
    IAudioVolumeEffect,
    IMotaAudioContext,
    ISoundPlayer
} from './types';
import { audioLogger } from './logger';

type LocationArray = [number, number, number];

export class SoundPlayer implements ISoundPlayer {
    /** 每个音效的唯一标识符 */
    private num: number = 0;

    /** 每个音效的数据 */
    readonly buffer: Map<string, AudioBuffer> = new Map();
    /** 所有正在播放的音乐 */
    readonly playing: Set<number> = new Set();
    /** 播放实例 id 到音效名称的映射 */
    private readonly playingNames: Map<number, string> = new Map();
    /** 播放实例 id 到音频源结束钩子的映射 */
    private readonly playingHooks: Map<
        number,
        IHookController<IAudioSourceHooks>
    > = new Map();
    /** 等待单个音效结束的回调表（键为播放 id） */
    private readonly endResolvers: Map<number, (() => void)[]> = new Map();
    /** 音量节点 */
    readonly gain: IAudioVolumeEffect;

    /** 是否已经启用 */
    enabled: boolean = true;

    constructor(public readonly ac: IMotaAudioContext) {
        this.gain = ac.createVolumeEffect();
        // 共享总音量节点一次性直连主输出，各音效路由作为汇入端接入，避免单音效结束销毁时断开共享总线
        this.gain.connect?.({ input: ac.getDestination() });
    }

    /**
     * 设置是否启用音效
     * @param enabled 是否启用音效
     */
    setEnabled(enabled: boolean) {
        if (!enabled) this.stopAllSounds();
        this.enabled = enabled;
    }

    /**
     * 设置音量大小
     * @param volume 音量大小
     * @param time 可选渐变时长（毫秒）
     */
    setVolume(volume: number, time?: number) {
        this.gain.setVolume(volume, time);
    }

    /**
     * 获取音量大小
     */
    getVolume() {
        return this.gain.getVolume();
    }

    /**
     * 添加一个音效
     * @param id 音效名称
     * @param data 音效的Uint8Array数据
     */
    async add(id: string, data: Uint8Array | AudioBuffer) {
        if (data instanceof Uint8Array) {
            const buffer = await this.ac.decodeToAudioBuffer(data);
            if (!buffer) {
                audioLogger.warn(5, id);
                return;
            }
            this.buffer.set(id, buffer);
        } else {
            this.buffer.set(id, data);
        }
    }

    /**
     * 播放一个音效
     * @param id 音效名称
     * @param position 音频位置，[0, 0, 0]表示正中心，x轴指向水平向右，y轴指向水平向上，z轴指向竖直向上
     * @param orientation 音频朝向，[0, 1, 0]表示朝向前方
     */
    play(
        id: string,
        position: LocationArray = [0, 0, 0],
        orientation: LocationArray = [1, 0, 0],
        pitch: number = 1
    ) {
        if (!this.enabled) return -1;
        const buffer = this.buffer.get(id);
        if (!buffer) {
            audioLogger.warn(6, id);
            return -1;
        }
        const soundNum = this.num++;
        const source = this.ac.createBufferSource();
        source.setBuffer(buffer);
        if (pitch !== 1 && pitch > 0) {
            source.setPlaybackRate(pitch);
        }
        const route = this.ac.createRoute(source);
        route.setDestination(this.gain);
        // 仅在显式指定非原点 3D 位置时挂载 PannerNode，避免默认 equalpower 声像公式对中心音效额外衰减 -3dB
        const useSpatial =
            position[0] !== 0 || position[1] !== 0 || position[2] !== 0;
        if (useSpatial) {
            const stereo = this.ac.createStereoEffect();
            stereo.setPosition(position[0], position[1], position[2]);
            stereo.setOrientation(
                orientation[0],
                orientation[1],
                orientation[2]
            );
            route.addEffect(stereo);
        }
        this.ac.addRoute(`sounds.${soundNum}`, route);
        this.playing.add(soundNum);
        this.playingNames.set(soundNum, id);

        // 通过音频源 onEnd 钩子监听真正起播节点的结束事件，避免在异步 resume 前挂到旧占位节点上漏触发
        const hook = source.addHook({
            onEnd: () => {
                hook.unload();
                this.playingHooks.delete(soundNum);
                this.playing.delete(soundNum);
                this.playingNames.delete(soundNum);
                this.ac.removeRoute(`sounds.${soundNum}`);
                this.notifySoundEnded(soundNum);
            }
        });
        this.playingHooks.set(soundNum, hook);
        void route.play();
        return soundNum;
    }

    /**
     * 停止一个音效
     * @param num 音效的唯一 id
     */
    stop(num: number) {
        const id = `sounds.${num}`;
        const hook = this.playingHooks.get(num);
        if (hook) {
            hook.unload();
            this.playingHooks.delete(num);
        }
        const route = this.ac.getRoute(id);
        if (route) {
            route.stop();
            this.ac.removeRoute(id);
            this.playing.delete(num);
            this.playingNames.delete(num);
            this.notifySoundEnded(num);
        }
    }

    stopByName(id: string) {
        const targets: number[] = [];
        for (const [num, name] of this.playingNames) {
            if (name === id) {
                targets.push(num);
            }
        }
        for (const num of targets) {
            this.stop(num);
        }
    }

    /**
     * 停止播放所有音效
     */
    stopAllSounds() {
        for (const hook of this.playingHooks.values()) {
            hook.unload();
        }
        this.playingHooks.clear();
        this.playing.forEach(v => {
            const id = `sounds.${v}`;
            const route = this.ac.getRoute(id);
            if (route) {
                route.stop();
                this.ac.removeRoute(id);
            }
        });
        this.playing.clear();
        this.playingNames.clear();
        for (const num of [...this.endResolvers.keys()]) {
            this.notifySoundEnded(num);
        }
    }

    /**
     * 等待指定播放 id 对应的音效自然结束或被停止（若已结束则立即兑现）
     */
    waitSound(num: number): Promise<void> {
        if (!this.playing.has(num)) {
            return Promise.resolve();
        }
        return new Promise<void>(resolve => {
            let list = this.endResolvers.get(num);
            if (!list) {
                list = [];
                this.endResolvers.set(num, list);
            }
            list.push(resolve);
        });
    }

    private notifySoundEnded(num: number): void {
        const list = this.endResolvers.get(num);
        if (!list) return;
        this.endResolvers.delete(num);
        for (const resolve of list) {
            resolve();
        }
    }
}
