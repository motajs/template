import { afterAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
    vi.stubGlobal('devicePixelRatio', 1);
    vi.stubGlobal('document', {
        createElement: () => ({
            width: 300,
            height: 150,
            getContext: (type: string) =>
                type === '2d'
                    ? {
                          setTransform: () => {},
                          scale: () => {},
                          save: () => {},
                          restore: () => {},
                          clearRect: () => {}
                      }
                    : null
        })
    });
    vi.stubGlobal('location', { origin: 'http://localhost' });
    vi.stubGlobal('main', { replayChecking: true });
});

afterAll(() => {
    vi.unstubAllGlobals();
});
import {
    CurveMode,
    IExcitable,
    IExcitableController,
    IExcitation,
    pow
} from '@motajs/animate';
import { WebLoadStarter } from '@motajs/loader';
import {
    Dir4FaceHandler,
    FaceDirection,
    FaceGroup,
    TileType
} from '@user/data-common';
import { CoreState } from '@user/data-state';
import { AnimationManager } from '../../../../packages-user/client-base/src/animation/manager';
import { WeatherController } from '../../../../packages-user/client-modules/src/render/weather/controller';
import {
    CurveType,
    ImageOverlayController,
    MapViewportEventController,
    resolveCurve,
    ScreenEffectController
} from '../index';
import { EventDrawLight } from '../../event/effect';
import { EventAnimateSetBlock } from '../../../data/event/map';
import { DefaultPassPredicateImpl } from '../../../data/hero/predicate';

function createManualExcitation() {
    const subscribers = new Set<IExcitable<number>>();
    const excitation: IExcitation<number> = {
        add(target: IExcitable<number>): IExcitableController<number> {
            subscribers.add(target);
            return {
                revoke: () => {
                    subscribers.delete(target);
                }
            } as unknown as IExcitableController<number>;
        },
        remove(target: IExcitable<number>) {
            subscribers.delete(target);
        },
        payload: () => 0
    } as unknown as IExcitation<number>;
    const tick = (t: number) => {
        for (const sub of [...subscribers]) {
            sub.excited(t);
        }
    };
    return { excitation, tick };
}

describe('P3 visual, effect, animation and gameplay features', () => {
    // 验证 resolveCurve 按新引擎 @motajs/animate 曲线配置及函数模式正确解析
    it('resolves @motajs/animate curve configs and direct curve functions accurately', () => {
        const linearFn = resolveCurve();
        expect(linearFn(0.5)).toBe(0.5);

        const powIn = resolveCurve({
            type: CurveType.Pow,
            param: 2,
            mode: CurveMode.EaseIn
        });
        expect(powIn(0.5)).toBe(0.25);

        const powOut = resolveCurve({
            type: CurveType.Pow,
            param: 2,
            mode: CurveMode.EaseOut
        });
        expect(powOut(0.5)).toBe(0.75);

        const sinInOut = resolveCurve({
            type: CurveType.Sin,
            mode: CurveMode.EaseInOut
        });
        expect(sinInOut(0.5)).toBeCloseTo(0.5);

        const stepCurve = resolveCurve({ type: CurveType.Step, param: 4 });
        expect(stepCurve(0.6)).toBe(0.5);

        const direct = pow(3, CurveMode.EaseIn);
        expect(resolveCurve(direct)).toBe(direct);
    });

    // 验证 ScreenEffectController 的开关禁用、灯光遮罩、EventDrawLight 与存读档持久化
    it('supports screen effect toggle, light overlay, and save/load persistence', async () => {
        const { excitation, tick } = createManualExcitation();
        const ctrl = new ScreenEffectController(excitation);

        // 禁用闪屏与震动特效后，flash/vibrate 立即兑现且不产生偏移
        ctrl.setEffectsEnabled(false);
        await ctrl.vibrate(200, 10);
        await ctrl.screenFlash('#ffffff', 0.8, 200);
        expect(ctrl.vibrateOffsetX.value).toBe(0);
        expect(ctrl.flashAlpha.value).toBe(0);

        // 设置幕布与灯光并验证存档往返
        await ctrl.setCurtain('rgba(10, 20, 30, 0.5)', 0);
        const drawLightFn = new EventDrawLight(ctrl);
        drawLightFn.func({
            color: 'rgba(0, 0, 0, 0.9)',
            radius: 120,
            followHero: true,
            extraLights: [{ x: 64, y: 96, radius: 48 }]
        });
        expect(ctrl.light.value?.radius).toBe(120);
        expect(ctrl.light.value?.extraLights).toHaveLength(1);

        const saved = ctrl.saveState();
        ctrl.reset();
        expect(ctrl.curtainColor.value).toBe('');
        expect(ctrl.light.value).toBeNull();

        ctrl.loadState(saved);
        expect(ctrl.curtainColor.value).toBe('rgba(10, 20, 30, 0.5)');
        expect(ctrl.light.value?.radius).toBe(120);

        // clear: true 清除灯光
        drawLightFn.func({ clear: true });
        expect(ctrl.light.value).toBeNull();
        tick(16);
        ctrl.destroy();
    });

    // 验证 MapViewportEventController 的缓动移动与存读档持久化
    it('supports viewport easing and save/load persistence', async () => {
        const { excitation, tick } = createManualExcitation();
        const setTranslate = vi.fn();
        const renderer = {
            cellWidth: 32,
            cellHeight: 32,
            renderWidth: 416,
            renderHeight: 416,
            transform: { setTranslate }
        } as never;
        const ctrl = new MapViewportEventController(renderer, excitation);

        const moving = ctrl.setViewport(100, 0, 100, false, true, {
            type: CurveType.Pow,
            param: 2,
            mode: CurveMode.EaseIn
        });
        tick(0);
        tick(50);
        // easeIn 在 50% 时间点对应 0.25 进度 -> offsetX = 25
        expect(ctrl.offsetX).toBeCloseTo(25);
        tick(100);
        await moving;
        expect(ctrl.offsetX).toBe(100);
        expect(ctrl.following).toBe(false);

        const saved = ctrl.saveState();
        ctrl.reset();
        expect(ctrl.following).toBe(true);
        ctrl.loadState(saved);
        expect(ctrl.following).toBe(false);
        expect(ctrl.offsetX).toBe(100);
        ctrl.destroy();
    });

    // 验证 ImageOverlayController 的镜像翻转、缓动移动与存读档持久化
    it('supports image flipX/flipY, curve easing, and save/load persistence', async () => {
        const { excitation, tick } = createManualExcitation();
        const ctrl = new ImageOverlayController(excitation);

        await ctrl.showImage({
            code: 1,
            image: 'hero.png',
            x: 0,
            y: 0,
            width: 64,
            height: 64,
            flipX: true,
            flipY: false
        });
        expect(ctrl.getImage(1)?.flipX).toBe(true);

        const moveTask = ctrl.moveImage(1, {
            x: 100,
            flipY: true,
            time: 100,
            curve: pow(2, CurveMode.EaseOut)
        });
        tick(0);
        tick(50);
        // easeOut 在 50% 时间点对应 0.75 进度 -> x = 75
        expect(ctrl.getImage(1)?.x).toBeCloseTo(75);
        tick(100);
        await moveTask;
        expect(ctrl.getImage(1)?.flipY).toBe(true);

        const saved = ctrl.saveState();
        ctrl.reset();
        ctrl.loadState(saved);
        expect(ctrl.getImage(1)?.flipX).toBe(true);
        expect(ctrl.getImage(1)?.flipY).toBe(true);
        ctrl.destroy();
    });

    // 验证 AnimationManager.getPlayingAnimates 返回当前运行中动画实例列表
    it('returns active playing instances from getPlayingAnimates', () => {
        const { excitation } = createManualExcitation();
        const soundPlayer = { play: vi.fn() } as never;
        const heroRenderer = {
            getHeroVisualPos: () => ({ x: 1, y: 2 })
        } as never;
        const mapRenderer = { cellWidth: 32, cellHeight: 32 } as never;
        const manager = new AnimationManager(
            soundPlayer,
            heroRenderer,
            mapRenderer,
            excitation
        );
        manager.registerAnimation('slash', {
            frames: [[]],
            bitmaps: [],
            frameWidth: 32,
            frameHeight: 32
        } as never);

        expect(manager.getPlayingAnimates()).toHaveLength(0);
        const handle = manager.play({
            name: 'slash',
            id: 'anim-1',
            keep: true
        });
        expect(manager.getPlayingAnimates()).toHaveLength(1);
        expect(manager.getPlayingAnimates()[0].id).toBe('anim-1');
        handle.stop();
        expect(manager.getPlayingAnimates()).toHaveLength(0);
        manager.destroy();
    });

    // 验证 WeatherController.setEnabled 禁用与重新启用时正确摘挂后处理效果
    it('detaches and re-attaches weather post effects when toggled via setEnabled', () => {
        const { excitation } = createManualExcitation();
        const addPostEffect = vi.fn();
        const removePostEffect = vi.fn();
        const requestUpdate = vi.fn();
        const renderer = {
            addPostEffect,
            removePostEffect,
            setPostEffectPriority: vi.fn(),
            requestUpdate,
            gl: null
        } as never;
        const materials = {} as never;
        const weather = new WeatherController(renderer, excitation, materials);

        weather.setWeather('rain', 5, true);
        expect(addPostEffect).toHaveBeenCalledTimes(1);

        weather.setEnabled(false);
        expect(weather.enabled).toBe(false);
        expect(removePostEffect).toHaveBeenCalledTimes(1);
        expect(weather.hasWeather('rain')).toBe(true);

        weather.setEnabled(true);
        expect(weather.enabled).toBe(true);
        expect(addPostEffect).toHaveBeenCalledTimes(2);
        weather.destroy();
    });

    // 验证 EventAnimateSetBlock 渐变放置与移除图块及 debugPass 调试穿墙
    it('supports EventAnimateSetBlock fade placement/removal and debugPass flag', async () => {
        const state = new CoreState({
            loadStarter: new WebLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [],
            events: []
        });
        const dir4 = new Dir4FaceHandler();
        state.faceManager.register(FaceGroup.Dir4, dir4);
        state.tileStore.addTile({
            num: 10,
            id: 'wall',
            type: TileType.Terrain,
            pass: { inPass: 0, outPass: 0, onlyEvents: false },
            eventPass: false,
            events: {},
            translucence: false,
            faceIds: []
        });
        const map = state.maps.createMap('f1', 4, 4);
        const layer = map.addLayer('event');
        map.setEventLayer(layer);

        const fn = new EventAnimateSetBlock();
        const env = {
            state,
            map,
            layer,
            system: state.eventSystem
        } as never;
        await fn.func({ x: 1, y: 1, tile: 'wall', time: 0 }, env);
        expect(layer.getBlock(1, 1)).toBe(10);
        expect(layer.getBlockAlpha(1, 1)).toBe(1);

        // 校验未开 debugPass 时不可穿墙，开启后可穿且不触发撞击
        const predicate = new DefaultPassPredicateImpl(state);
        const handler = {
            state,
            map,
            currLoc: { x: 0, y: 1 },
            nextLoc: { x: 1, y: 1 },
            direction: FaceDirection.Right
        };
        expect(predicate.canPass(handler)).toBe(false);
        state.flags.setFieldValue('debugPass', true);
        expect(predicate.canPass(handler)).toBe(true);
        expect(predicate.shouldHit(handler)).toBe(false);

        await fn.func({ x: 1, y: 1, tile: 0, time: 0 }, env);
        expect(layer.getBlock(1, 1)).toBe(0);
    });
});
