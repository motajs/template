// 测试画面特效控制器（幕布、闪屏、震屏）与地图视口控制器及对应事件内建函数
import { describe, expect, it, vi } from 'vitest';
import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import { IMapRenderer } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { EventTrigger, GameEventStore } from '@user/data-common';
import { IStateBase } from '@user/data-base';
import {
    BlockEventType,
    GameEventSystem,
    IBlockEventEnv
} from '@user/data-system';
import { StatementType } from '@motajs/anon-tokyo';
import {
    MapViewportEventController,
    ScreenEffectController,
    VibrateDirection
} from '../index';
import {
    EventScreenFlash,
    EventSetCurtain,
    EventSetViewport,
    EventVibrate
} from '../../event/effect';
import {
    getEventAudioVolumes,
    resetEventAudioVolumes,
    setEventAudioVolume,
    SETTING_BGM_VOLUME,
    SETTING_SOUND_VOLUME
} from '../../misc/audioVolume';
import { EventStopAsync, EventWaitAsync } from '../../../data/event/event';

function createMockExcitation(): IExcitation<number> {
    const listeners = new Set<IExcitable<number>>();
    let current = 0;
    return {
        payload: () => current,
        excite(payload: number) {
            current = payload;
            for (const obj of [...listeners]) {
                obj.excited(payload);
            }
        },
        add(object: IExcitable<number>): IExcitableController<number> {
            listeners.add(object);
            return {
                excitable: object,
                revoke: () => {
                    listeners.delete(object);
                },
                excite: payload => {
                    object.excited(payload);
                }
            };
        },
        remove(object: IExcitable<number>): boolean {
            return listeners.delete(object);
        },
        destroy() {
            listeners.clear();
        }
    };
}

function createMockRenderer(
    renderWidth: number = 416,
    renderHeight: number = 416,
    cellWidth: number = 32,
    cellHeight: number = 32
): IMapRenderer {
    const transform = {
        x: 0,
        y: 0,
        setTranslate(x: number, y: number) {
            this.x = x;
            this.y = y;
            return this;
        }
    };
    return {
        renderWidth,
        renderHeight,
        cellWidth,
        cellHeight,
        transform
    } as never;
}

function createEventEnv(system: GameEventSystem): IBlockEventEnv {
    return {
        state: system.state,
        type: BlockEventType.CommonEvent,
        trigger: EventTrigger.None,
        system,
        heroLocator: { x: 0, y: 0 },
        heroFloor: 'F1',
        triggerLocator: null,
        tile: null,
        layer: null,
        map: null
    };
}

describe('ScreenEffectController', () => {
    // 验证 setCurtain 支持立即生效、按时长线性插值与 stopCurtain 中断
    it('transitions curtain color over time and supports stopCurtain', async () => {
        const excitation = createMockExcitation();
        const effect = new ScreenEffectController(excitation);

        await effect.setCurtain('rgba(17, 34, 51, 0.4)', 0);
        expect(effect.curtainColor.value).toBe('rgba(17, 34, 51, 0.4)');

        let done = false;
        const promise = effect
            .setCurtain('rgba(17, 34, 51, 1)', 200)
            .then(() => {
                done = true;
            });

        excitation.excite(1000);
        expect(effect.curtainColor.value).toBe('rgba(17, 34, 51, 0.4)');
        excitation.excite(1100);
        expect(effect.curtainColor.value).toBe('rgba(17, 34, 51, 0.7)');
        expect(done).toBe(false);

        excitation.excite(1200);
        await promise;
        expect(done).toBe(true);
        expect(effect.curtainColor.value).toBe('rgba(17, 34, 51, 1)');

        const canceled = effect.setCurtain('', 500);
        effect.stopCurtain();
        await canceled;

        effect.destroy();
    });

    // 验证 screenFlash 按次数淡入淡出归零，vibrate 按方向震动并在结束后自动复位
    it('drives screenFlash cycles and directional vibrate then resets cleanly', async () => {
        const excitation = createMockExcitation();
        const effect = new ScreenEffectController(excitation);

        const flashPromise = effect.screenFlash('#ffffff', 0.8, 100, 2);
        excitation.excite(0);
        expect(effect.flashAlpha.value).toBeCloseTo(0);
        excitation.excite(50);
        expect(effect.flashAlpha.value).toBeCloseTo(0.8);
        excitation.excite(150);
        expect(effect.flashAlpha.value).toBeCloseTo(0.8);
        excitation.excite(200);
        await flashPromise;
        expect(effect.flashAlpha.value).toBe(0);

        const vibPromise = effect.vibrate(200, 6, VibrateDirection.Horizontal);
        excitation.excite(1000);
        excitation.excite(1020);
        expect(effect.vibrateOffsetY.value).toBe(0);
        expect(Math.abs(effect.vibrateOffsetX.value)).toBeGreaterThan(0);
        excitation.excite(1200);
        await vibPromise;
        expect(effect.vibrateOffsetX.value).toBe(0);
        expect(effect.vibrateOffsetY.value).toBe(0);

        effect.destroy();
    });
});

describe('MapViewportEventController and client effect built-ins', () => {
    // 验证 setViewport 按格子/像素/相对模式正确换算 WebGL2 NDC 平移并支持 reset
    it('applies exact WebGL2 NDC translation for grid, pixel, and relative setViewport', async () => {
        const excitation = createMockExcitation();
        const renderer = createMockRenderer(416, 416, 32, 32);
        const viewport = new MapViewportEventController(renderer, excitation);

        await viewport.setViewport(2, 3, 0, false, false);
        expect(viewport.offsetX).toBe(64);
        expect(viewport.offsetY).toBe(96);
        expect(renderer.transform.x).toBeCloseTo((-2 * 64) / 416);
        expect(renderer.transform.y).toBeCloseTo((2 * 96) / 416);

        const movePromise = viewport.setViewport(32, -32, 100, true, true);
        excitation.excite(100);
        excitation.excite(150);
        expect(viewport.offsetX).toBeCloseTo(80);
        expect(viewport.offsetY).toBeCloseTo(80);
        excitation.excite(200);
        await movePromise;
        expect(viewport.offsetX).toBeCloseTo(96);
        expect(viewport.offsetY).toBeCloseTo(64);

        viewport.reset();
        expect(viewport.offsetX).toBe(0);
        expect(viewport.offsetY).toBe(0);

        viewport.destroy();
    });

    // 验证 setCurtain/screenFlash/vibrate/setViewport 事件支持异步登记与 stopAsync 取消
    it('tracks async client effect built-ins and cancels them via stopAsync', async () => {
        const excitation = createMockExcitation();
        const renderer = createMockRenderer();
        const screenEffect = new ScreenEffectController(excitation);
        const viewport = new MapViewportEventController(renderer, excitation);

        const store = new GameEventStore();
        const mockState = {
            eventStore: store,
            hero: { location: { x: 0, y: 0, floorId: 'F1' } }
        } as unknown as IStateBase;
        const system = new GameEventSystem(mockState, [
            new EventSetCurtain(screenEffect),
            new EventScreenFlash(screenEffect),
            new EventVibrate(screenEffect),
            new EventSetViewport(viewport),
            new EventWaitAsync(),
            new EventStopAsync()
        ]);
        const env = createEventEnv(system);

        await system.executor.interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'setCurtain',
                    builtIn: true,
                    async: true,
                    parameters: {
                        color: 'rgba(0, 0, 0, 0.5)',
                        time: 500,
                        async: true
                    }
                },
                {
                    type: StatementType.Call,
                    functionName: 'screenFlash',
                    builtIn: true,
                    async: true,
                    parameters: { time: 500, async: true }
                },
                {
                    type: StatementType.Call,
                    functionName: 'vibrate',
                    builtIn: true,
                    async: true,
                    parameters: { time: 500, async: true }
                },
                {
                    type: StatementType.Call,
                    functionName: 'setViewport',
                    builtIn: true,
                    async: true,
                    parameters: { x: 2, y: 2, time: 500, async: true }
                }
            ],
            {},
            env
        );

        expect(system.asyncManager.size()).toBe(4);

        await system.executor.interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'stopAsync',
                    builtIn: true,
                    async: true,
                    parameters: {}
                },
                {
                    type: StatementType.Call,
                    functionName: 'waitAsync',
                    builtIn: true,
                    async: true,
                    parameters: {}
                }
            ],
            {},
            env
        );

        expect(system.asyncManager.size()).toBe(0);
        expect(screenEffect.flashAlpha.value).toBe(0);
        expect(screenEffect.vibrateOffsetX.value).toBe(0);

        screenEffect.destroy();
        viewport.destroy();
    });

    // 验证 setCurtain 的 keep 跨层标志位持久化和清空逻辑
    it('persists curtainKeep across save/load and clears it on empty color or reset', async () => {
        const excitation = createMockExcitation();
        const effect = new ScreenEffectController(excitation);

        await effect.setCurtain('rgba(0, 0, 0, 0.5)', 0, true);
        expect(effect.curtainKeep).toBe(true);
        const saved = effect.saveState();
        expect(saved.curtainKeep).toBe(true);

        const restored = new ScreenEffectController(excitation);
        restored.loadState(saved);
        expect(restored.curtainKeep).toBe(true);
        expect(restored.curtainColor.value).toBe('rgba(0, 0, 0, 0.5)');

        await restored.setCurtain('', 0, true);
        expect(restored.curtainKeep).toBe(false);

        await restored.setCurtain('#112233', 0, true);
        restored.reset();
        expect(restored.curtainKeep).toBe(false);

        effect.destroy();
        restored.destroy();
    });

    // 验证事件相对音量与用户设置音量相乘生效且不覆盖用户设置
    it('multiplies event audio volume with user setting volume without mutating user settings', () => {
        const bgmSetVolume = vi.fn();
        const soundSetVolume = vi.fn();
        const userBgmSet = vi.fn();
        const userSoundSet = vi.fn();

        const mockClient = {
            bgmPlayer: { setVolume: bgmSetVolume },
            soundPlayer: { setVolume: soundSetVolume },
            mainSettings: {
                getSetting: (id: string) => {
                    if (id === SETTING_BGM_VOLUME) {
                        return { getValue: () => 0.8, setValue: userBgmSet };
                    }
                    if (id === SETTING_SOUND_VOLUME) {
                        return { getValue: () => 0.5, setValue: userSoundSet };
                    }
                    return null;
                }
            }
        } as unknown as IClientCore;

        setEventAudioVolume(mockClient, 0.5, 0.4, 200);
        expect(bgmSetVolume).toHaveBeenLastCalledWith(0.4, 200);
        expect(soundSetVolume).toHaveBeenLastCalledWith(0.2, 200);
        expect(userBgmSet).not.toHaveBeenCalled();
        expect(userSoundSet).not.toHaveBeenCalled();
        expect(getEventAudioVolumes(mockClient)).toEqual({
            bgm: 0.5,
            sound: 0.4
        });

        resetEventAudioVolumes(mockClient);
        expect(bgmSetVolume).toHaveBeenLastCalledWith(0.8, undefined);
        expect(soundSetVolume).toHaveBeenLastCalledWith(0.5, undefined);
    });
});
