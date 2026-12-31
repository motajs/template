import { describe, expect, it, vi } from 'vitest';
import { AudioRoute } from '../route';
import { SoundPlayer } from '../sound';
import { IAudioSourceHooks, IMotaAudioContext } from '../types';

function createFakeAudioEnv() {
    const routes = new Map<string, AudioRoute>();
    const destination = { id: 'main-dest' } as unknown as GainNode;
    const gainConnect = vi.fn();
    const gainDisconnect = vi.fn();
    const sharedGain = {
        input: { id: 'sound-gain-in' },
        output: { id: 'sound-gain-out' },
        connect: gainConnect,
        disconnect: gainDisconnect,
        setVolume: vi.fn(),
        getVolume: vi.fn().mockReturnValue(1),
        start: vi.fn(),
        end: vi.fn()
    };

    const stereoList: {
        setPosition: ReturnType<typeof vi.fn>;
        setOrientation: ReturnType<typeof vi.fn>;
        connect: ReturnType<typeof vi.fn>;
        disconnect: ReturnType<typeof vi.fn>;
    }[] = [];

    const sources: {
        triggerEnd: () => void;
        connect: ReturnType<typeof vi.fn>;
    }[] = [];

    const ac = {
        ac: {
            currentTime: 0,
            resume: vi.fn().mockResolvedValue(undefined)
        },
        getDestination: () => destination,
        createVolumeEffect: () => sharedGain,
        createStereoEffect: () => {
            const stereo = {
                input: { id: 'stereo-in' },
                output: { id: 'stereo-out' },
                setPosition: vi.fn(),
                setOrientation: vi.fn(),
                connect: vi.fn(),
                disconnect: vi.fn(),
                start: vi.fn(),
                end: vi.fn()
            };
            stereoList.push(stereo);
            return stereo;
        },
        createBufferSource: () => {
            const hooks = new Set<Partial<IAudioSourceHooks>>();
            const connect = vi.fn();
            const src = {
                output: { addEventListener: vi.fn() },
                playing: false,
                duration: 0.2,
                currentTime: 0,
                setBuffer: vi.fn(),
                setPlaybackRate: vi.fn(),
                play: vi.fn(() => {
                    src.playing = true;
                }),
                stop: vi.fn(() => {
                    src.playing = false;
                    return 0;
                }),
                connect,
                addHook: (hook: Partial<IAudioSourceHooks>) => {
                    hooks.add(hook);
                    return {
                        unload: () => {
                            hooks.delete(hook);
                        }
                    };
                }
            };
            sources.push({
                connect,
                triggerEnd: () => {
                    src.playing = false;
                    for (const hook of [...hooks]) {
                        hook.onEnd?.();
                    }
                }
            });
            return src;
        },
        createRoute: (source: unknown) =>
            new AudioRoute(source as never, ac as unknown as IMotaAudioContext),
        addRoute: (id: string, route: AudioRoute) => {
            routes.set(id, route);
        },
        getRoute: (id: string) => routes.get(id) ?? null,
        removeRoute: (id: string) => {
            const route = routes.get(id);
            route?.destroy();
            routes.delete(id);
        }
    };

    return {
        ac: ac as unknown as IMotaAudioContext,
        routes,
        gainConnect,
        gainDisconnect,
        sharedGain,
        stereoList,
        sources
    };
}

describe('SoundPlayer routing and volume integrity', () => {
    // 验证默认中心位置音效绕过 PannerNode（避免 -3dB 衰减），且仅在非原点位置时启用立体声效果器
    it('bypasses StereoEffect for centered sounds and uses it for spatial positions', async () => {
        const env = createFakeAudioEnv();
        const player = new SoundPlayer(env.ac);
        await player.add('hit.opus', {} as AudioBuffer);

        expect(env.gainConnect).toHaveBeenCalledTimes(1);

        // 默认 [0, 0, 0] 不应创建 StereoEffect，直接接入共享 gain 节点
        player.play('hit.opus');
        await Promise.resolve();
        expect(env.stereoList).toHaveLength(0);
        expect(env.sources[0].connect).toHaveBeenCalledWith(env.sharedGain);

        // 传入非原点坐标时才创建并连接 StereoEffect
        player.play('hit.opus', [2, 0, 0]);
        await Promise.resolve();
        expect(env.stereoList).toHaveLength(1);
        expect(env.stereoList[0].setPosition).toHaveBeenCalledWith(2, 0, 0);
        expect(env.stereoList[0].connect).toHaveBeenCalledWith(env.sharedGain);
    });

    // 验证音效自然结束时触发清理与 waitSound，且不会断开共享总音量节点影响并发音效
    it('cleans up via source onEnd without disconnecting shared gain bus', async () => {
        const env = createFakeAudioEnv();
        const player = new SoundPlayer(env.ac);
        await player.add('hit.opus', {} as AudioBuffer);

        const id1 = player.play('hit.opus');
        const id2 = player.play('hit.opus');
        await Promise.resolve();
        expect(player.playing.size).toBe(2);

        let waited = false;
        const waitPromise = player.waitSound(id1).then(() => {
            waited = true;
        });

        env.sources[0].triggerEnd();
        await waitPromise;

        expect(waited).toBe(true);
        expect(player.playing.has(id1)).toBe(false);
        expect(player.playing.has(id2)).toBe(true);
        expect(env.routes.has(`sounds.${id1}`)).toBe(false);
        // 第一个音效结束后，共享总音量节点绝对不可被断开
        expect(env.gainDisconnect).not.toHaveBeenCalled();
    });
});
