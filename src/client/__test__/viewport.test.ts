import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@motajs/render', () => ({
    Font: class {}
}));

import {
    BOTTOM_TOOLBAR_HEIGHT,
    getViewportCenterLoc,
    getViewportFullLoc,
    getViewportInputLoc,
    getViewportKeyboardLayout,
    getViewportMenuLoc,
    getViewportModalLoc,
    LayoutMode,
    PORTRAIT_MAIN_HEIGHT,
    PORTRAIT_MAIN_WIDTH,
    setLayoutMode,
    TOP_STATUS_BAR_HEIGHT,
    updateViewportWindowSize,
    viewport
} from '../viewport';
import {
    MAIN_HEIGHT,
    MAIN_WIDTH,
    MAP_HEIGHT,
    MAP_WIDTH,
    STATUS_BAR_WIDTH
} from '../uiConstant';

describe('viewport responsive layout', () => {
    afterEach(() => {
        setLayoutMode(LayoutMode.Auto);
        updateViewportWindowSize(1280, 720);
    });

    // 验证自动模式下宽屏窗口保持横屏尺寸与地图偏移
    it('uses landscape layout in Auto mode when window is wide', () => {
        setLayoutMode(LayoutMode.Auto);
        updateViewportWindowSize(1280, 720);

        expect(viewport.isPortrait.value).toBe(false);
        expect(viewport.width.value).toBe(MAIN_WIDTH);
        expect(viewport.height.value).toBe(MAIN_HEIGHT);
        expect(viewport.mapX.value).toBe(STATUS_BAR_WIDTH);
        expect(viewport.mapY.value).toBe(0);
        expect(getViewportFullLoc()).toEqual([0, 0, MAIN_WIDTH, MAIN_HEIGHT]);
    });

    // 验证自动模式下竖屏窗口自动切换为 416x560 竖屏布局且状态栏在顶部
    it('switches to portrait layout in Auto mode when window is taller than wide', () => {
        setLayoutMode(LayoutMode.Auto);
        updateViewportWindowSize(390, 844);

        expect(viewport.isPortrait.value).toBe(true);
        expect(viewport.width.value).toBe(PORTRAIT_MAIN_WIDTH);
        expect(viewport.height.value).toBe(PORTRAIT_MAIN_HEIGHT);
        expect(PORTRAIT_MAIN_HEIGHT).toBe(
            TOP_STATUS_BAR_HEIGHT + MAP_HEIGHT + BOTTOM_TOOLBAR_HEIGHT
        );
        expect(viewport.mapX.value).toBe(0);
        expect(viewport.mapY.value).toBe(TOP_STATUS_BAR_HEIGHT);
        expect(viewport.mapLoc.value).toEqual([
            0,
            TOP_STATUS_BAR_HEIGHT,
            MAP_WIDTH,
            MAP_HEIGHT
        ]);
    });

    // 验证强制横屏与强制竖屏模式覆盖窗口宽高比判断
    it('honors forced Landscape and Portrait modes regardless of window aspect ratio', () => {
        updateViewportWindowSize(390, 844);
        setLayoutMode(LayoutMode.Landscape);
        expect(viewport.isPortrait.value).toBe(false);
        expect(viewport.width.value).toBe(MAIN_WIDTH);

        updateViewportWindowSize(1920, 1080);
        setLayoutMode(LayoutMode.Portrait);
        expect(viewport.isPortrait.value).toBe(true);
        expect(viewport.width.value).toBe(PORTRAIT_MAIN_WIDTH);
        expect(viewport.height.value).toBe(PORTRAIT_MAIN_HEIGHT);
    });

    // 验证弹窗、输入框、菜单与虚拟键盘辅助定位随横竖屏实时计算且不超出视口宽度
    it('computes centered modal, input, menu, and keyboard layouts within current viewport', () => {
        setLayoutMode(LayoutMode.Portrait);

        expect(getViewportCenterLoc()).toEqual([
            PORTRAIT_MAIN_WIDTH / 2,
            PORTRAIT_MAIN_HEIGHT / 2
        ]);
        expect(getViewportModalLoc(280, 0)).toEqual([
            PORTRAIT_MAIN_WIDTH / 2,
            PORTRAIT_MAIN_HEIGHT / 2,
            280,
            0
        ]);
        const portraitInput = getViewportInputLoc();
        expect(portraitInput).toEqual([
            PORTRAIT_MAIN_WIDTH / 2,
            PORTRAIT_MAIN_HEIGHT / 2,
            void 0,
            void 0
        ]);

        setLayoutMode(LayoutMode.Landscape);
        expect(getViewportInputLoc()).toEqual([
            MAIN_WIDTH / 2,
            MAIN_HEIGHT / 2,
            void 0,
            void 0
        ]);

        setLayoutMode(LayoutMode.Portrait);
        const menuLoc = getViewportMenuLoc();
        expect(menuLoc[0]).toBe(PORTRAIT_MAIN_WIDTH / 2);
        expect(menuLoc[1]).toBe(PORTRAIT_MAIN_HEIGHT / 2);
        expect(menuLoc[2]).toBeLessThanOrEqual(PORTRAIT_MAIN_WIDTH);

        const kb = getViewportKeyboardLayout();
        expect(kb.loc[2]).toBeLessThanOrEqual(PORTRAIT_MAIN_WIDTH);
        expect(kb.loc[3]).toBeGreaterThan(0);
    });
});
