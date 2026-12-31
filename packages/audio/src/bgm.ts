import {
    guessTypeByExt,
    isAudioStreamSupport,
    isAudioSupport
} from './support';
import { IHookController } from '@motajs/common';
import { StreamLoader } from '@motajs/loader';
import {
    IAudioRoute,
    IAudioRouteHooks,
    IAudioSourceHooks,
    IAudioVolumeEffect,
    IBGMPlayer,
    IMotaAudioContext
} from './types';
import { AudioElementSource, AudioStreamSource } from './source';
import { audioLogger } from './logger';

interface BGMInfo {
    /** 音频路由 */
    readonly route: IAudioRoute;
    /** 音频路由的钩子控制器，用于移除渐变钩子 */
    readonly controller: IHookController<IAudioRouteHooks>;
}

interface AudioCacheInfo {
    /** 音频路由 */
    readonly route: IAudioRoute;
    /** 当前其占用的内存，如果是 `AudioElementSource`，那么此值为估计值，并非准确值 */
    size: number;
}

export class BGMPlayer implements IBGMPlayer {
    /** bgm音频名称的前缀 */
    prefix: string = 'bgms.';
    /** 每个 bgm 的音量控制器 */
    private readonly gain: Map<string, BGMInfo> = new Map();

    /** 正在播放的 bgm */
    playingBGM?: string;
    /** 是否正在播放 */
    playing: boolean = false;

    /** 是否已经启用 */
    enabled: boolean = true;
    /** 主音量控制器 */
    private readonly mainGain: IAudioVolumeEffect;
    /** 是否屏蔽所有的音乐切换 */
    private blocking: boolean = false;
    /** 渐变时长 */
    private transitionTime: number = 2000;
    /** 当前播放速率倍率 */
    private playbackSpeed: number = 1;
    /** 变速时是否保持原音调 */
    private keepPitch: boolean = false;

    /** 最大缓存容量 */
    maxCacheSize: number = 256;
    /** 音频缓存池 */
    private readonly cachePool: AudioCacheInfo[] = [];

    constructor(public readonly ac: IMotaAudioContext) {
        this.mainGain = ac.createVolumeEffect();
        const dest = ac.getDestination?.();
        if (dest) {
            this.mainGain.connect?.({ input: dest });
        }
    }

    setMaxCacheSize(size: number): void {
        this.maxCacheSize = size;
        this.checkMaxCache();
    }

    private checkMaxCache() {
        if (this.cachePool.length <= 1) return;
        let total = 0;
        let toDelete = 0;
        for (let i = this.cachePool.length - 1; i >= 0; i--) {
            total += this.cachePool[i].size;
            if (total >= this.maxCacheSize) {
                toDelete = i + 1;
                break;
            }
        }
        for (let i = 0; i < toDelete; i++) {
            const data = this.cachePool.shift();
            if (!data) continue;
            data.route.source.free();
            data.size = 0;
        }
    }

    /**
     * 设置音频渐变时长
     * @param time 渐变时长
     */
    setTransitionTime(time: number) {
        this.transitionTime = time;
    }

    /**
     * 屏蔽音乐切换
     */
    blockChange() {
        this.blocking = true;
    }

    /**
     * 取消屏蔽音乐切换
     */
    unblockChange() {
        this.blocking = false;
    }

    /**
     * 设置总音量大小
     * @param volume 音量大小
     * @param time 可选渐变时长（毫秒）
     */
    setVolume(volume: number, time?: number) {
        this.mainGain.setVolume(volume, time);
    }

    /**
     * 获取总音量大小
     */
    getVolume() {
        return this.mainGain.getVolume();
    }

    private applySpeedToRoute(route: IAudioRoute | null) {
        if (!route) return;
        const source = route.source;
        if (source instanceof AudioElementSource) {
            source.setPlaybackRate(this.playbackSpeed, this.keepPitch);
        } else if (source instanceof AudioStreamSource) {
            source.setPlaybackRate(this.playbackSpeed);
        }
    }

    setSpeed(speed: number, preservesPitch: boolean = false) {
        if (speed <= 0) return;
        this.playbackSpeed = speed;
        this.keepPitch = preservesPitch;
        if (this.playingBGM) {
            this.applySpeedToRoute(this.get(this.playingBGM));
        }
    }

    getSpeed() {
        return this.playbackSpeed;
    }

    loadBgm(id: string) {
        const route = this.get(id);
        if (!route) return;
        const source = route.source;
        if (
            source instanceof AudioElementSource ||
            source instanceof AudioStreamSource
        ) {
            source.preload();
        }
    }

    /**
     * 设置是否启用
     * @param enabled 是否启用
     */
    setEnabled(enabled: boolean) {
        if (enabled === this.enabled) return;
        if (enabled) {
            this.enabled = true;
            this.resume();
        } else {
            this.stop();
            this.enabled = false;
        }
    }

    /**
     * 设置 bgm 音频名称的前缀
     */
    setPrefix(prefix: string) {
        this.prefix = prefix;
    }

    private getId(name: string) {
        return `${this.prefix}${name}`;
    }

    /**
     * 根据 bgm 名称获取其 AudioRoute 实例
     * @param id 音频名称
     */
    get(id: string) {
        return this.ac.getRoute(this.getId(id));
    }

    /**
     * 添加一个 bgm
     * @param id 要添加的 bgm 的名称
     * @param url 指定 bgm 的加载地址
     */
    addBGMFromURL(id: string, url: string) {
        const type = guessTypeByExt(id);
        if (!type) {
            audioLogger.warn(4, id.split('.').slice(0, -1).join('.'));
            return;
        }
        const gain = this.ac.createVolumeEffect();
        // 流式音频源只支持 Ogg 与 WebM 的 Opus / Vorbis，其余格式必须交给 audio 元素
        const useElement = isAudioSupport(type) || !isAudioStreamSupport(type);
        if (useElement) {
            const source = this.ac.createElementSource();
            source.setSource(url);
            source.setLoop(true);
            const route = this.ac.createRoute(source);
            route.setDestination?.(this.mainGain);
            route.addEffect(gain);
            this.ac.addRoute(this.getId(id), route);
            this.setTransition(id, route, gain);
        } else {
            const source = this.ac.createStreamSource();
            const stream = new StreamLoader(url);
            stream.pipe(source);
            source.setLoop(true);
            const route = this.ac.createRoute(source);
            route.setDestination?.(this.mainGain);
            route.addEffect(gain);
            this.ac.addRoute(this.getId(id), route);
            this.setTransition(id, route, gain);
        }
    }

    /**
     * 移除一个 bgm
     * @param id 要移除的 bgm 的名称
     */
    removeBgm(id: string) {
        this.ac.removeRoute(this.getId(id));
        const gain = this.gain.get(id);
        if (gain) {
            gain.route.removeHookByController(gain.controller);
        }
        this.gain.delete(id);
    }

    private setTransition(
        id: string,
        route: IAudioRoute,
        gain: IAudioVolumeEffect
    ) {
        const controller: IHookController<IAudioRouteHooks> = route.addHook({
            onStart: () => {
                gain.output.gain.cancelScheduledValues(this.ac.ac.currentTime);
                gain.output.gain.setTargetAtTime(
                    1,
                    this.ac.ac.currentTime,
                    this.transitionTime / 1000 / 3
                );
            },
            onEnd: () => {
                gain.output.gain.cancelScheduledValues(this.ac.ac.currentTime);
                gain.output.gain.setTargetAtTime(
                    0,
                    this.ac.ac.currentTime,
                    this.transitionTime / 1000 / 3
                );
            }
        });
        route.setEndTime(this.transitionTime);

        this.gain.set(id, { route, controller });
    }

    /**
     * 播放一个 bgm
     * @param id 要播放的 bgm 名称
     */
    play(id: string, when?: number) {
        if (this.blocking) return;
        if (id !== this.playingBGM && this.playingBGM) {
            this.ac.pause(this.getId(this.playingBGM));
        }
        this.playingBGM = id;
        if (!this.enabled) return;
        if (this.ac.ac.state === 'suspended' && this.ac.onUnlock) {
            const targetId = id;
            const targetWhen = when;
            this.ac.onUnlock(() => {
                if (this.enabled && this.playingBGM === targetId) {
                    this.play(targetId, targetWhen);
                }
            });
        }
        const full = this.getId(id);
        this.ac.play(full, when);
        this.playing = true;
        const route = this.ac.getRoute(full);
        if (!route) return;
        this.applySpeedToRoute(route);
        const index = this.cachePool.findIndex(v => v.route === route);
        if (index !== -1) {
            // 说明还在缓冲区内，将其移动至最后面
            const [data] = this.cachePool.splice(index, 1);
            this.cachePool.push(data);
        } else {
            // 不在缓冲区内，则执行加载，加载完毕后检查尺寸
            const cacheInfo: AudioCacheInfo = {
                route,
                size: 0
            };
            const source = route.source;
            if (source instanceof AudioElementSource) {
                // audio 元素音频源
                const controller: IHookController<IAudioSourceHooks> =
                    source.addHook({
                        onLoad: () => {
                            controller.unload();
                            const duration = source.audio.duration;
                            const estimatedSize = duration * 48000 * 2 * 4;
                            cacheInfo.size = estimatedSize;
                            this.checkMaxCache();
                        }
                    });
            } else if (source instanceof AudioStreamSource) {
                // 流式加载音频源
                const controller: IHookController<IAudioSourceHooks> =
                    source.addHook({
                        onLoad: () => {
                            controller.unload();
                            if (!source.buffer) return;
                            const buffer = source.buffer;
                            const size =
                                buffer.numberOfChannels * buffer.length * 4;
                            cacheInfo.size = size;
                            this.checkMaxCache();
                        }
                    });
            } else {
                // 其他音频源
                const controller: IHookController<IAudioSourceHooks> =
                    source.addHook({
                        onLoad: () => {
                            controller.unload();
                            const duration = source.duration;
                            const estimatedSize = duration * 48000 * 2 * 4;
                            cacheInfo.size = estimatedSize;
                            this.checkMaxCache();
                        }
                    });
            }
            this.cachePool.push(cacheInfo);
        }
    }

    /**
     * 继续当前的 bgm
     */
    resume() {
        if (this.blocking || !this.enabled || this.playing) return;
        if (this.playingBGM) {
            this.ac.resume(this.getId(this.playingBGM));
        }
        this.playing = true;
    }

    /**
     * 暂停当前的 bgm
     */
    pause() {
        if (this.blocking || !this.enabled) return;
        if (this.playingBGM) {
            this.ac.pause(this.getId(this.playingBGM));
        }
        this.playing = false;
    }

    /**
     * 停止当前的 bgm
     */
    stop() {
        if (this.blocking || !this.enabled) return;
        if (this.playingBGM) {
            this.ac.stop(this.getId(this.playingBGM));
        }
        this.playing = false;
    }

    destroy(): void {}
}
