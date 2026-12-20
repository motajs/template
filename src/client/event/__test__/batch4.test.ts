// 测试第四批渲染端模块与事件：图片/立绘覆盖层、动画管理器（跟随勇士/地图/屏幕）与地图后处理天气系统
import { describe, expect, it, vi } from 'vitest';
import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import { ISoundPlayer } from '@motajs/audio';
import { ITexture } from '@motajs/render';
import { AnimationBlendMode, IAnimationParsedData } from '@motajs/render-anim';
import { StatementType } from '@motajs/anon-tokyo';
import { EventTrigger, GameEventStore } from '@user/data-common';
import { IStateBase } from '@user/data-base';
import {
    BlockEventType,
    GameEventSystem,
    IBlockEventEnv
} from '@user/data-system';
import { IClientCore } from '@user/client-modules';
import { AnimationManager } from '../../../../packages-user/client-base/src/animation/manager';
import { AnimationTarget } from '../../../../packages-user/client-base/src/animation/types';
import { IMapHeroRenderer } from '../../../../packages-user/client-base/src/map/extension/types';
import {
    IMapRenderer,
    IMapRendererPostEffect
} from '../../../../packages-user/client-base/src/map/types';
import { ITextureManager } from '../../../../packages-user/client-base/src/material/types';
import { WeatherController } from '../../../../packages-user/client-modules/src/render/weather/controller';
import { ImageOverlayController } from '../../effect/imageOverlay';
import {
    EventHideImage,
    EventMoveImage,
    EventRotateImage,
    EventScaleImage,
    EventShowImage
} from '../image';
import { EventAnimate, EventStopAnimate } from '../animation';
import { EventSetWeather } from '../effect';
import { EventStopAsync, EventWaitAsync } from '../../../data/event/event';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: true });
    vi.stubGlobal('location', { origin: 'http://localhost' });
});

vi.mock('@motajs/render', () => ({
    compileProgramWith: vi.fn().mockReturnValue(null)
}));

vi.mock('@user/client-base', () => ({
    AnimationTarget: {
        Hero: 'hero',
        Map: 'map',
        Screen: 'screen'
    }
}));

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

describe('Batch 4: ImageOverlayController and image events', () => {
    // 验证 showImage/moveImage/rotateImage/scaleImage/hideImage、中心锚点补偿、存读档与 stopAsync
    it('manages onMap/screen overlays, compensates center anchor on rotate/scale, and persists state', async () => {
        const excitation = createMockExcitation();
        const materials = {
            getImageByAlias: vi.fn().mockReturnValue({
                width: 100,
                height: 80
            })
        } as unknown as ITextureManager;
        const overlay = new ImageOverlayController(excitation, materials);

        const mockClient = {
            replaySystem: { sandbox: null }
        } as unknown as IClientCore;
        const mockState = {
            eventStore: new GameEventStore(),
            hero: { location: { x: 0, y: 0, floorId: 'F1' } }
        } as unknown as IStateBase;
        const system = new GameEventSystem(mockState, [
            new EventShowImage(mockClient, overlay),
            new EventHideImage(mockClient, overlay),
            new EventMoveImage(mockClient, overlay),
            new EventRotateImage(mockClient, overlay),
            new EventScaleImage(mockClient, overlay),
            new EventWaitAsync(),
            new EventStopAsync()
        ]);
        const env = createEventEnv(system);

        await system.executor.interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'showImage',
                    builtIn: true,
                    async: true,
                    parameters: {
                        code: 1,
                        image: 'portrait.png',
                        x: 20,
                        y: 30,
                        onMap: false
                    }
                },
                {
                    type: StatementType.Call,
                    functionName: 'showImage',
                    builtIn: true,
                    async: true,
                    parameters: {
                        code: 'mapBanner',
                        image: 'banner.png',
                        x: 64,
                        y: 96,
                        width: 64,
                        height: 32,
                        onMap: true,
                        time: 200,
                        async: true
                    }
                }
            ],
            {},
            env
        );

        const item1 = overlay.getImage(1)!;
        expect(item1.width).toBe(100);
        expect(item1.height).toBe(80);
        expect(item1.anchorX).toBe(0);
        expect(item1.anchorY).toBe(0);
        expect(item1.onMap).toBe(false);

        const mapItem = overlay.getImage('mapBanner')!;
        expect(mapItem.onMap).toBe(true);
        expect(mapItem.alpha).toBe(0);
        expect(system.asyncManager.size()).toBe(1);

        // 推进淡入动画到一半，随后通过 stopAsync 中止
        excitation.excite(100);
        excitation.excite(200);
        expect(overlay.getImage('mapBanner')!.alpha).toBeCloseTo(0.5);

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
                    functionName: 'rotateImage',
                    builtIn: true,
                    async: true,
                    parameters: { code: 1, angle: 90 }
                },
                {
                    type: StatementType.Call,
                    functionName: 'scaleImage',
                    builtIn: true,
                    async: true,
                    parameters: { code: 1, scaleX: 2, scaleY: 1.5 }
                }
            ],
            {},
            env
        );

        // 从左上角 [0,0] 切至中心 [0.5,0.5] 时，x/y 补偿 +50 / +40 保证不跳动
        const rotated = overlay.getImage(1)!;
        expect(rotated.anchorX).toBe(0.5);
        expect(rotated.anchorY).toBe(0.5);
        expect(rotated.x).toBeCloseTo(70);
        expect(rotated.y).toBeCloseTo(70);
        expect(rotated.angle).toBe(90);
        expect(rotated.scaleX).toBe(2);
        expect(rotated.scaleY).toBe(1.5);

        // 验证存读档完整恢复
        const saved = overlay.saveState();
        overlay.reset();
        expect(overlay.items.value).toHaveLength(0);
        overlay.loadState(saved);
        expect(overlay.getImage(1)!.angle).toBe(90);
        expect(overlay.getImage('mapBanner')!.onMap).toBe(true);

        // 验证 hideImage 淡出移除
        const hideTask = overlay.hideImage(1, 100);
        excitation.excite(1000);
        excitation.excite(1100);
        await hideTask;
        expect(overlay.getImage(1)).toBeNull();

        overlay.destroy();
    });
});

describe('Batch 4: AnimationManager and animate/stopAnimate events', () => {
    // 验证跟随勇士/地图/屏幕三种挂载目标、帧音效、切层清理与 stopAnimate
    it('plays hero/map/screen animations, tracks hero movement, triggers frame sounds, and clears on floor change', async () => {
        const excitation = createMockExcitation();
        const soundPlayer = {
            play: vi.fn()
        } as unknown as ISoundPlayer;
        const heroPos = { x: 2, y: 3 };
        const heroRenderer = {
            getHeroVisualPos: () => ({ x: heroPos.x, y: heroPos.y })
        } as unknown as IMapHeroRenderer;
        const mapRenderer = {
            cellWidth: 32,
            cellHeight: 32
        } as unknown as IMapRenderer;

        const manager = new AnimationManager(
            soundPlayer,
            heroRenderer,
            mapRenderer,
            excitation
        );

        const parsed: IAnimationParsedData = {
            texture: {} as ITexture,
            width: 64,
            height: 64,
            originX: 32,
            originY: 32,
            bitmaps: [],
            blend: AnimationBlendMode.Add,
            frames: [
                {
                    width: 64,
                    height: 64,
                    originX: 32,
                    originY: 32,
                    objects: [],
                    sound: [{ name: 'attack.opus', pitch: 1.2 }]
                },
                {
                    width: 64,
                    height: 64,
                    originX: 32,
                    originY: 32,
                    objects: []
                }
            ]
        };
        manager.registerAnimation('sword', parsed);

        const mockClient = {
            replaySystem: { sandbox: null },
            animationManager: manager
        } as unknown as IClientCore;
        const mockState = {
            eventStore: new GameEventStore(),
            hero: { location: { x: 2, y: 3, floorId: 'F1' } }
        } as unknown as IStateBase;
        const system = new GameEventSystem(mockState, [
            new EventAnimate(mockClient),
            new EventStopAnimate(mockClient)
        ]);
        const env = createEventEnv(system);

        await system.executor.interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'animate',
                    builtIn: true,
                    async: true,
                    parameters: {
                        name: 'sword',
                        target: AnimationTarget.Hero,
                        x: 4,
                        y: -8,
                        keep: true,
                        id: 'hero-aura'
                    }
                },
                {
                    type: StatementType.Call,
                    functionName: 'animate',
                    builtIn: true,
                    async: true,
                    parameters: {
                        name: 'sword',
                        target: AnimationTarget.Map,
                        x: 5,
                        y: 6,
                        keep: true,
                        id: 'map-fx'
                    }
                },
                {
                    type: StatementType.Call,
                    functionName: 'animate',
                    builtIn: true,
                    async: true,
                    parameters: {
                        name: 'sword',
                        onMap: false,
                        x: 120,
                        y: 160,
                        keep: true,
                        id: 'screen-fx'
                    }
                }
            ],
            {},
            env
        );

        expect(manager.instances.value).toHaveLength(3);
        const heroInst = manager.instances.value.find(
            i => i.id === 'hero-aura'
        )!;
        const mapInst = manager.instances.value.find(i => i.id === 'map-fx')!;
        const screenInst = manager.instances.value.find(
            i => i.id === 'screen-fx'
        )!;
        expect(heroInst.x).toBe(2.5 * 32 + 4);
        expect(heroInst.y).toBe(3.5 * 32 - 8);
        expect(mapInst.x).toBe(5.5 * 32);
        expect(mapInst.y).toBe(6.5 * 32);
        expect(screenInst.x).toBe(120);
        expect(screenInst.y).toBe(160);

        // 勇士移动后，激励触发跟随动画自动同步到新位置
        heroPos.x = 4.5;
        heroPos.y = 5;
        excitation.excite(16);
        expect(heroInst.x).toBe(5 * 32 + 4);
        expect(heroInst.y).toBe(5.5 * 32 - 8);

        // 帧推进触发第 1 帧音效
        manager.onInstanceFrame('hero-aura', 1);
        expect(soundPlayer.play).toHaveBeenCalledWith(
            'attack.opus',
            undefined,
            undefined,
            1.2
        );

        // 切层清空地图与勇士动画，保留屏幕动画
        manager.clearOnFloorChange();
        expect(manager.instances.value.map(i => i.id)).toEqual(['screen-fx']);

        // stopAnimate 停止剩余动画
        await system.executor.interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'stopAnimate',
                    builtIn: true,
                    async: true,
                    parameters: {}
                }
            ],
            {},
            env
        );
        expect(manager.instances.value).toHaveLength(0);

        manager.destroy();
    });
});

describe('Batch 4: WeatherController post-effect pipeline and setWeather', () => {
    // 验证天气仅挂载至 IMapRendererPostEffect、支持多层叠加与优先级、keep 切层语义及存读档持久化
    it('mounts stacked weathers as IMapRendererPostEffect with priorities, selective keep, and save/load', () => {
        const excitation = createMockExcitation();
        const postEffects: {
            effect: IMapRendererPostEffect;
            priority: number;
        }[] = [];
        const requestUpdate = vi.fn();
        const addPostEffect = vi.fn(
            (effect: IMapRendererPostEffect, priority: number) => {
                postEffects.push({ effect, priority });
            }
        );
        const removePostEffect = vi.fn((effect: IMapRendererPostEffect) => {
            const idx = postEffects.findIndex(v => v.effect === effect);
            if (idx !== -1) postEffects.splice(idx, 1);
        });
        const setPostEffectPriority = vi.fn(
            (effect: IMapRendererPostEffect, priority: number) => {
                const entry = postEffects.find(v => v.effect === effect);
                if (entry) entry.priority = priority;
            }
        );

        const renderer = {
            gl: null,
            addPostEffect,
            removePostEffect,
            setPostEffectPriority,
            requestUpdate
        } as unknown as IMapRenderer;
        const materials = {
            getImageByAlias: vi.fn().mockReturnValue(null)
        } as unknown as ITextureManager;

        const weather = new WeatherController(renderer, excitation, materials);
        const mockClient = { weather } as unknown as IClientCore;
        const setWeatherEvent = new EventSetWeather(mockClient);

        expect(WeatherController.has('rain')).toBe(true);
        expect(WeatherController.has('snow')).toBe(true);
        expect(WeatherController.has('fog')).toBe(true);
        expect(WeatherController.has('cloud')).toBe(true);
        expect(WeatherController.has('sun')).toBe(true);

        // 开启暴雨并叠加浓雾：fog 默认优先级 130 高于 rain 100（先雾后雨）
        setWeatherEvent.func({ name: 'rain', level: 8, keep: false });
        setWeatherEvent.func({
            name: 'fog',
            level: 6,
            keep: true,
            append: true
        });
        expect(postEffects).toHaveLength(2);
        expect(weather.getActiveWeathers()).toEqual([
            { name: 'rain', level: 8, keep: false, priority: 100 },
            { name: 'fog', level: 6, keep: true, priority: 130 }
        ]);
        excitation.excite(100);
        expect(requestUpdate).toHaveBeenCalled();

        // 同名天气调等级不重建后处理实例
        setWeatherEvent.func({
            name: 'rain',
            level: 10,
            keep: false,
            append: true
        });
        expect(addPostEffect).toHaveBeenCalledTimes(2);
        expect(
            weather.getActiveWeathers().find(w => w.name === 'rain')?.level
        ).toBe(10);

        // 切层时仅清除 keep: false 的 rain，保留 keep: true 的 fog
        weather.onFloorChange();
        expect(postEffects).toHaveLength(1);
        expect(weather.hasWeather('rain')).toBe(false);
        expect(weather.hasWeather('fog')).toBe(true);

        // 叠加 snow 后存读档完整恢复两层，再单独移除 fog
        setWeatherEvent.func({
            name: 'snow',
            level: 7,
            keep: true,
            append: true
        });
        const saved = weather.saveState();
        setWeatherEvent.func({ name: 'none' });
        expect(weather.getActiveWeathers()).toHaveLength(0);

        weather.loadState(saved);
        expect(weather.getActiveWeathers()).toHaveLength(2);
        expect(weather.hasWeather('fog')).toBe(true);
        expect(weather.hasWeather('snow')).toBe(true);

        setWeatherEvent.func({ name: 'fog', remove: true });
        expect(weather.hasWeather('fog')).toBe(false);
        expect(weather.hasWeather('snow')).toBe(true);

        weather.destroy();
    });
});
