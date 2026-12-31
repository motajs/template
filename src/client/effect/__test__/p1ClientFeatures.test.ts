import { describe, expect, it, vi } from 'vitest';
import { IExcitable, IExcitation } from '@motajs/animate';
import { IMapRenderer } from '@user/client-base';
import { ScreenEffectController } from '../screen';
import { MapViewportEventController } from '../viewport';

function createFakeExcitation() {
    let time = 0;
    const listeners = new Set<IExcitable<number>>();
    const excitation: IExcitation<number> = {
        add(excitable: IExcitable<number>) {
            listeners.add(excitable);
            return {
                revoke: () => listeners.delete(excitable),
                pause: vi.fn(),
                resume: vi.fn(),
                isPaused: () => false,
                excitable,
                excitation
            } as never;
        },
        remove(excitable: IExcitable<number>) {
            listeners.delete(excitable);
        },
        payload: () => time
    } as unknown as IExcitation<number>;

    const tick = (nextTime: number) => {
        time = nextTime;
        listeners.forEach(item => item.excited(nextTime));
    };

    return { excitation, tick };
}

describe('P1 large map camera follow and floor transition', () => {
    // 验证大地图摄像机按视口与格子尺寸自动居中跟随、小地图不滚动、setViewport 暂停跟随并在 reset 恢复
    it('follows hero on large maps, pauses on setViewport, and resumes on reset', async () => {
        const { excitation, tick } = createFakeExcitation();
        const setTranslate = vi.fn();
        const renderer = {
            cellWidth: 32,
            cellHeight: 32,
            renderWidth: 320, // 10 格宽（不写死 13x13）
            renderHeight: 256, // 8 格高
            transform: { setTranslate }
        } as unknown as IMapRenderer;

        let target = { x: 10, y: 8, mapWidth: 20, mapHeight: 16 };
        const controller = new MapViewportEventController(renderer, excitation);
        controller.bindFollowTarget(() => target);

        // (10.5 * 32) - 160 = 176, maxX = 640 - 320 = 320
        // (8.5 * 32) - 128 = 144, maxY = 512 - 256 = 256
        expect(controller.following).toBe(true);
        expect(controller.offsetX).toBe(176);
        expect(controller.offsetY).toBe(144);

        // 勇士移动至边界外侧，应钳位在最大偏移
        target = { x: 19, y: 15, mapWidth: 20, mapHeight: 16 };
        tick(16);
        expect(controller.offsetX).toBe(320);
        expect(controller.offsetY).toBe(256);

        // 小于视口尺寸的地图偏移保持 0
        target = { x: 4, y: 3, mapWidth: 8, mapHeight: 6 };
        tick(32);
        expect(controller.offsetX).toBe(0);
        expect(controller.offsetY).toBe(0);

        // 事件主动调用 setViewport 后暂停自动跟随
        target = { x: 10, y: 8, mapWidth: 20, mapHeight: 16 };
        await controller.setViewport(2, 3, 0, false, false);
        expect(controller.following).toBe(false);
        expect(controller.offsetX).toBe(64);
        expect(controller.offsetY).toBe(96);

        tick(48);
        expect(controller.offsetX).toBe(64);
        expect(controller.offsetY).toBe(96);

        // reset 恢复自动跟随并立即对齐勇士位置
        controller.reset();
        expect(controller.following).toBe(true);
        expect(controller.offsetX).toBe(176);
        expect(controller.offsetY).toBe(144);

        controller.destroy();
    });

    // 验证切层过渡动画经历淡入、停留与淡出并最终归零兑现
    it('animates floor transition fade-in, hold, and fade-out lifecycle', async () => {
        const { excitation, tick } = createFakeExcitation();
        const screen = new ScreenEffectController(excitation);

        let finished = false;
        const promise = screen
            .playFloorTransition('主塔 2 层', 500)
            .then(() => {
                finished = true;
            });
        expect(screen.floorTransitionTitle.value).toBe('主塔 2 层');

        tick(0);
        expect(screen.floorTransitionAlpha.value).toBe(0);

        tick(200); // 40% 处于停留阶段
        expect(screen.floorTransitionAlpha.value).toBe(1);
        expect(finished).toBe(false);

        tick(500);
        await promise;
        expect(finished).toBe(true);
        expect(screen.floorTransitionAlpha.value).toBe(0);

        screen.destroy();
    });
});
