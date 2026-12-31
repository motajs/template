import {
    AudioBufferSource,
    AudioElementSource,
    AudioStreamSource
} from './source';
import {
    ChannelVolumeEffect,
    DelayEffect,
    EchoEffect,
    StereoEffect,
    VolumeEffect
} from './effect';
import { VanillaDecoder } from './decoder';
import {
    AudioDecoderCreateFunc,
    AudioCodec,
    AudioContainer,
    AudioCodecDecoderCreateFunc,
    AudioInputSource,
    AudioType,
    IAudioBufferSource,
    IAudioChannelVolumeEffect,
    IAudioCodecDecoder,
    IAudioDecoderRegistry,
    IAudioDecodeData,
    IAudioDecodeError,
    IAudioDecoder,
    IAudioDecodeSession,
    IAudioDelayEffect,
    IAudioEchoEffect,
    IAudioEffect,
    IAudioElementSource,
    IAudioFormatInfo,
    IAudioRoute,
    IAudioSource,
    IAudioStereoEffect,
    IAudioStreamSource,
    IAudioVolumeEffect,
    IMotaAudioContext,
    ISoundPlayer
} from './types';
import { probeAudioSource } from './probe';
import { createOpusDecodeSession, OpusCodecDecoder } from './opusSession';
import { createVorbisDecodeSession } from './vorbisSession';
import { AudioDecoderRegistry } from './decoderRegistry';
import { SoundPlayer } from './sound';
import { AudioRoute } from './route';
import { audioLogger } from './logger';

const fileSignatures: [AudioType, number[]][] = [
    [AudioType.Mp3, [0x49, 0x44, 0x33]],
    [AudioType.Ogg, [0x4f, 0x67, 0x67, 0x53]],
    [AudioType.Wav, [0x52, 0x49, 0x46, 0x46]],
    [AudioType.Flac, [0x66, 0x4c, 0x61, 0x43]],
    [AudioType.Aac, [0xff, 0xf1]],
    [AudioType.Aac, [0xff, 0xf9]]
];
const oggHeaders: [AudioType, number[]][] = [
    [AudioType.Opus, [0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64]]
];

export class MotaAudioContext implements IMotaAudioContext {
    /** 音频播放上下文 */
    readonly ac: AudioContext;

    /** 所有的音频播放路由 */
    readonly audioRoutes: Map<string, IAudioRoute> = new Map();
    /** 音量节点 */
    readonly gain: GainNode;

    /** 测试用 audio 元素 */
    private readonly testAudio: HTMLAudioElement = new Audio();
    /** 所有注册的解码器 */
    private readonly decoders: Map<AudioType, AudioDecoderCreateFunc> =
        new Map();
    /** 编码解码器注册表 */
    private readonly codecRegistry: IAudioDecoderRegistry;

    /** 最小音量 */
    private readonly minDb = -60;
    /** 等待 AudioContext 解锁后执行的补播回调 */
    private readonly unlockCallbacks: Set<() => void> = new Set();
    /** 是否已绑定用户首次交互解锁监听 */
    private unlockBound: boolean = false;

    constructor() {
        this.ac = new AudioContext();
        this.gain = this.ac.createGain();
        this.gain.connect(this.ac.destination);
        this.codecRegistry = new AudioDecoderRegistry(this);
        // Opus 解码器由 opus-decoder 自行管理资源，不需要音频上下文
        this.registerCodecDecoder(
            AudioCodec.Opus,
            () => new OpusCodecDecoder()
        );
        this.bindAutoplayUnlock();
    }

    /**
     * 监听首次用户交互事件以应对浏览器 Autoplay Policy，自动恢复 suspended 的 AudioContext 并触发补播
     */
    private bindAutoplayUnlock(): void {
        if (this.unlockBound || typeof window === 'undefined') return;
        if (this.ac.state === 'running') return;
        this.unlockBound = true;
        const events = ['pointerdown', 'keydown', 'touchstart'] as const;
        const flush = () => {
            const callbacks = [...this.unlockCallbacks];
            this.unlockCallbacks.clear();
            for (const cb of callbacks) {
                cb();
            }
        };
        const cleanup = () => {
            for (const type of events) {
                window.removeEventListener(type, unlock, true);
            }
            this.unlockBound = false;
        };
        const unlock = () => {
            if (this.ac.state === 'running') {
                cleanup();
                flush();
                return;
            }
            this.ac.resume().then(
                () => {
                    if (this.ac.state === 'running') {
                        cleanup();
                        flush();
                    }
                },
                () => {
                    // 解锁失败时保留监听，等待下一次用户交互再试
                }
            );
        };
        for (const type of events) {
            window.addEventListener(type, unlock, true);
        }
    }

    onUnlock(callback: () => void): void {
        if (this.ac.state === 'running') {
            callback();
            return;
        }
        this.unlockCallbacks.add(callback);
        this.bindAutoplayUnlock();
    }

    /**
     * 设置音量，音量映射采用 `gain = 10 ** (dB / 20), where minDB = -60`
     * @param volume 音量
     */
    setVolume(volume: number): void {
        if (volume === 0) this.gain.gain.value = 0;
        else {
            const db = this.minDb + -this.minDb * volume;
            const gain = 10 ** (db / 20);
            this.gain.gain.value = gain;
        }
    }

    /**
     * 获取音量，音量映射采用 `gain = 10 ** (dB / 20), where minDB = -60`
     */
    getVolume(): number {
        if (this.gain.gain.value === 0) return 0;
        const db = -Math.log10(this.gain.gain.value) * 20;
        return db / this.minDb;
    }

    /**
     * 创建音效播放器
     */
    createSoundPlayer(): ISoundPlayer {
        return new SoundPlayer(this);
    }

    /**
     * 创建一个音频源
     * @param Source 音频源类
     */
    createSource<T extends IAudioSource>(
        Source: new (ac: IMotaAudioContext) => T
    ): T {
        return new Source(this);
    }

    /**
     * 创建一个兼容流式音频源，可以与流式加载相结合，主要用于处理 opus ogg 不兼容的情况
     */
    createStreamSource(): IAudioStreamSource {
        return new AudioStreamSource(this);
    }

    /**
     * 创建一个通过 audio 元素播放的音频源
     */
    createElementSource(): IAudioElementSource {
        return new AudioElementSource(this);
    }

    /**
     * 创建一个通过 AudioBuffer 播放的音频源
     */
    createBufferSource(): IAudioBufferSource {
        return new AudioBufferSource(this);
    }

    /**
     * 获取音频目的地
     */
    getDestination(): GainNode {
        return this.gain;
    }

    /**
     * 创建一个音频效果器
     * @param Effect 效果器类
     */
    createEffect<T extends IAudioEffect>(
        Effect: new (ac: IMotaAudioContext) => T
    ): T {
        return new Effect(this);
    }

    /**
     * 创建一个修改音量的效果器
     * ```txt
     *             |----------|
     * Input ----> | GainNode | ----> Output
     *             |----------|
     * ```
     */
    createVolumeEffect(): IAudioVolumeEffect {
        return new VolumeEffect(this);
    }

    /**
     * 创建一个立体声效果器
     * ```txt
     *             |------------|
     * Input ----> | PannerNode | ----> Output
     *             |------------|
     * ```
     */
    createStereoEffect(): IAudioStereoEffect {
        return new StereoEffect(this);
    }

    /**
     * 创建一个修改单个声道音量的效果器
     * ```txt
     *                                  |----------|
     *                               -> | GainNode | \
     *             |--------------| /   |----------|  -> |------------|
     * Input ----> | SplitterNode |        ......        | MergerNode | ----> Output
     *             |--------------| \   |----------|  -> |------------|
     *                               -> | GainNode | /
     *                                  |----------|
     * ```
     */
    createChannelVolumeEffect(): IAudioChannelVolumeEffect {
        return new ChannelVolumeEffect(this);
    }

    /**
     * 创建一个延迟效果器
     * ```txt
     *             |-----------|
     * Input ----> | DelayNode | ----> Output
     *             |-----------|
     * ```
     */
    createDelayEffect(): IAudioDelayEffect {
        return new DelayEffect(this);
    }

    /**
     * 创建一个回声效果器
     * ```txt
     *             |----------|
     * Input ----> | GainNode | ----> Output
     *        ^    |----------|   |
     *        |                   |
     *        |   |------------|  ↓
     *        |-- | Delay Node | <--
     *            |------------|
     * ```
     */
    createEchoEffect(): IAudioEchoEffect {
        return new EchoEffect(this);
    }

    /**
     * 创建一个音频播放路由
     * @param source 音频源
     */
    createRoute(source: IAudioSource): IAudioRoute {
        return new AudioRoute(source, this);
    }

    /**
     * 添加一个音频播放路由，可以直接被播放
     * @param id 这个音频播放路由的名称
     * @param route 音频播放路由对象
     */
    addRoute(id: string, route: IAudioRoute): void {
        if (this.audioRoutes.has(id)) {
            audioLogger.warn(2, id);
        }
        this.audioRoutes.set(id, route);
    }

    /**
     * 根据名称获取音频播放路由对象
     * @param id 音频播放路由的名称
     */
    getRoute(id: string): IAudioRoute | null {
        return this.audioRoutes.get(id) ?? null;
    }

    /**
     * 移除一个音频播放路由
     * @param id 要移除的播放路由的名称
     */
    removeRoute(id: string): void {
        const route = this.audioRoutes.get(id);
        if (route) {
            route.destroy();
        }
        this.audioRoutes.delete(id);
    }

    /**
     * 播放音频
     * @param id 音频名称
     * @param when 从音频的哪个位置开始播放，单位秒
     */
    play(id: string, when: number = 0): void {
        const route = this.getRoute(id);
        if (!route) {
            audioLogger.warn(7, 'play', id);
            return;
        }
        route.play(when);
    }

    /**
     * 暂停音频播放
     * @param id 音频名称
     * @returns 当音乐真正停止时兑现
     */
    pause(id: string): Promise<void> {
        const route = this.getRoute(id);
        if (!route) {
            audioLogger.warn(7, 'pause', id);
            return Promise.resolve();
        }
        return route.pause();
    }

    /**
     * 停止音频播放
     * @param id 音频名称
     * @returns 当音乐真正停止时兑现
     */
    stop(id: string): Promise<void> {
        const route = this.getRoute(id);
        if (!route) {
            audioLogger.warn(7, 'stop', id);
            return Promise.resolve();
        }
        return route.stop();
    }

    /**
     * 继续音频播放
     * @param id 音频名称
     */
    resume(id: string): void {
        const route = this.getRoute(id);
        if (!route) {
            audioLogger.warn(7, 'resume', id);
            return;
        }
        route.resume();
    }

    /**
     * 设置听者位置，x正方向水平向右，y正方向垂直于地面向上，z正方向垂直屏幕远离用户
     * @param x 位置x坐标
     * @param y 位置y坐标
     * @param z 位置z坐标
     */
    setListenerPosition(x: number, y: number, z: number) {
        const listener = this.ac.listener;
        listener.positionX.value = x;
        listener.positionY.value = y;
        listener.positionZ.value = z;
    }

    /**
     * 设置听者朝向，x正方向水平向右，y正方向垂直于地面向上，z正方向垂直屏幕远离用户
     * @param x 朝向x坐标
     * @param y 朝向y坐标
     * @param z 朝向z坐标
     */
    setListenerOrientation(x: number, y: number, z: number) {
        const listener = this.ac.listener;
        listener.forwardX.value = x;
        listener.forwardY.value = y;
        listener.forwardZ.value = z;
    }

    /**
     * 设置听者头顶朝向，x正方向水平向右，y正方向垂直于地面向上，z正方向垂直屏幕远离用户
     * @param x 头顶朝向x坐标
     * @param y 头顶朝向y坐标
     * @param z 头顶朝向z坐标
     */
    setListenerUp(x: number, y: number, z: number) {
        const listener = this.ac.listener;
        listener.upX.value = x;
        listener.upY.value = y;
        listener.upZ.value = z;
    }

    isAudioVanillaSupport(type: AudioType): boolean {
        const support = this.testAudio.canPlayType(type);
        return support === 'probably' || support === 'maybe';
    }

    registerDecoder(type: AudioType, decoder: AudioDecoderCreateFunc): void {
        if (this.isAudioVanillaSupport(type)) return;
        this.decoders.set(type, decoder);
    }

    createDecoder(type: AudioType): IAudioDecoder | null {
        if (this.isAudioVanillaSupport(type)) {
            return new VanillaDecoder(this);
        } else {
            const create = this.decoders.get(type);
            if (!create) return null;
            return create(this);
        }
    }

    registerCodecDecoder(
        codec: AudioCodec,
        decoder: AudioCodecDecoderCreateFunc
    ): void {
        this.codecRegistry.registerCodecDecoder(codec, decoder);
    }

    createCodecDecoder(codec: AudioCodec): IAudioCodecDecoder | null {
        return this.codecRegistry.createCodecDecoder(codec);
    }

    getAudioTypeFromData(data: Uint8Array): AudioType {
        let audioType: AudioType = AudioType.Unknown;
        // 检查头文件获取音频类型，仅检查前256个字节
        const toCheck = data.slice(0, 256);
        for (const [type, value] of fileSignatures) {
            if (value.every((v, i) => toCheck[i] === v)) {
                audioType = type;
                break;
            }
        }
        if (audioType === AudioType.Ogg) {
            // 如果是ogg的话，进一步判断是不是opus
            for (const [key, value] of oggHeaders) {
                const has = toCheck.some((_, i) => {
                    return value.every((v, ii) => toCheck[i + ii] === v);
                });
                if (has) {
                    audioType = key;
                    break;
                }
            }
        }
        return audioType;
    }

    private getErrorHeaderInfo(data: Uint8Array) {
        const toCheck = data.slice(0, 256);
        return [...toCheck]
            .map(v => v.toString(16).padStart(2, '0'))
            .join(' ')
            .toUpperCase();
    }

    /**
     * 复制字节后尝试浏览器原生解码，失败返回 null
     * 先复制是为了避免 decodeAudioData 分离原始数据
     * @param data 待解码的原始音频数据
     */
    private async decodeNative(data: Uint8Array): Promise<AudioBuffer | null> {
        const copy = data.slice();
        try {
            return await this.ac.decodeAudioData(copy.buffer);
        } catch {
            return null;
        }
    }

    /**
     * 把 AudioBuffer 转换为统一解码结果
     * @param buffer 原生解码得到的音频缓冲
     */
    private convertAudioBuffer(buffer: AudioBuffer): IAudioDecodeData {
        const channelData: Float32Array<ArrayBuffer>[] = [];
        for (let i = 0; i < buffer.numberOfChannels; i++) {
            channelData.push(buffer.getChannelData(i));
        }
        return {
            channelData,
            samplesDecoded: buffer.length,
            sampleRate: buffer.sampleRate,
            errors: []
        };
    }

    /**
     * 按顺序拼接同一声道的多个 PCM 片段
     * @param chunks 同一声道的 PCM 片段
     */
    private mergeChannelData(
        chunks: Float32Array<ArrayBuffer>[]
    ): Float32Array<ArrayBuffer> {
        const total = chunks.reduce((prev, curr) => prev + curr.length, 0);
        const merged = new Float32Array(total);
        let offset = 0;
        for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.length;
        }
        return merged;
    }

    /**
     * 消费会话的全部 PCM 片段并合并，结束后关闭会话
     * @param session 已建立但尚未消费的解码会话
     */
    private async decodeSession(
        session: IAudioDecodeSession
    ): Promise<IAudioDecodeData | null> {
        const channelChunks: Float32Array<ArrayBuffer>[][] = [];
        const errors: IAudioDecodeError[] = [];
        let samplesDecoded = 0;
        let sampleRate = 0;
        for await (const chunk of session.chunks) {
            for (let i = 0; i < chunk.channelData.length; i++) {
                if (!channelChunks[i]) channelChunks[i] = [];
                channelChunks[i].push(chunk.channelData[i]);
            }
            samplesDecoded += chunk.samplesDecoded;
            sampleRate = chunk.sampleRate;
            errors.push(...chunk.errors);
        }
        session.close();
        if (samplesDecoded === 0) return null;
        const channelData = channelChunks.map(chunks =>
            this.mergeChannelData(chunks)
        );
        return {
            channelData,
            samplesDecoded: channelData[0].length,
            sampleRate,
            errors
        };
    }

    /**
     * 使用旧的格式探测与解码器路径，作为新路径失败后的兜底
     * @param data 待解码的原始音频数据
     */
    private async decodeAudioLegacy(
        data: Uint8Array
    ): Promise<IAudioDecodeData | null> {
        const type = this.getAudioTypeFromData(data);
        if (type === AudioType.Unknown) {
            audioLogger.error(1, this.getErrorHeaderInfo(data));
            return null;
        }
        const decoder = this.createDecoder(type);
        if (!decoder) {
            audioLogger.error(1, this.getErrorHeaderInfo(data));
            return null;
        }
        await decoder.create();
        const decoded = await decoder.decodeAll(data);
        await decoder.destroy();
        return decoded;
    }

    async probeAudio(
        source: AudioInputSource
    ): Promise<IAudioFormatInfo | null> {
        return probeAudioSource(source);
    }

    async createDecodeSession(
        source: AudioInputSource
    ): Promise<IAudioDecodeSession | null> {
        const info = await this.probeAudio(source);
        if (!info) return null;
        if (
            info.container === AudioContainer.Ogg &&
            info.codec === AudioCodec.Vorbis
        ) {
            return createVorbisDecodeSession(source, info);
        } else if (info.codec === AudioCodec.Opus) {
            const container = info.container;
            if (
                container !== AudioContainer.Ogg &&
                container !== AudioContainer.WebM
            ) {
                return null;
            }
            const decoder = this.createCodecDecoder(AudioCodec.Opus);
            if (!decoder) return null;
            return createOpusDecodeSession(source, info, decoder);
        }
        return null;
    }

    async decodeAudio(data: Uint8Array): Promise<IAudioDecodeData | null> {
        const info = await this.probeAudio(data);
        if (info) {
            const native = await this.decodeNative(data);
            if (native) return this.convertAudioBuffer(native);
            const session = await this.createDecodeSession(data);
            if (session) {
                const decoded = await this.decodeSession(session);
                if (!decoded || decoded.errors.length > 0) {
                    audioLogger.error(1, this.getErrorHeaderInfo(data));
                    return null;
                }
                return decoded;
            }
        }
        return this.decodeAudioLegacy(data);
    }

    toAudioBuffer(data: IAudioDecodeData): AudioBuffer {
        const buffer = this.ac.createBuffer(
            data.channelData.length,
            data.samplesDecoded,
            data.sampleRate
        );
        for (let i = 0; i < data.channelData.length; i++) {
            buffer.copyToChannel(data.channelData[i], i);
        }
        return buffer;
    }

    async decodeToAudioBuffer(data: Uint8Array): Promise<AudioBuffer | null> {
        const info = await this.probeAudio(data);
        if (info) {
            const native = await this.decodeNative(data);
            if (native) return native;
            const session = await this.createDecodeSession(data);
            if (session) {
                const decoded = await this.decodeSession(session);
                if (!decoded || decoded.errors.length > 0) {
                    audioLogger.error(1, this.getErrorHeaderInfo(data));
                    return null;
                }
                return this.toAudioBuffer(decoded);
            }
        }
        const type = this.getAudioTypeFromData(data);
        if (type === AudioType.Unknown) {
            audioLogger.error(1, this.getErrorHeaderInfo(data));
            return null;
        }
        if (this.isAudioVanillaSupport(type)) return this.decodeNative(data);
        const legacy = await this.decodeAudioLegacy(data);
        if (!legacy) return null;
        return this.toAudioBuffer(legacy);
    }
}
