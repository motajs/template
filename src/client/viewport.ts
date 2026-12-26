import { ElementLocator } from '@motajs/render';
import { computed, ref } from 'vue';
import {
    MAIN_HEIGHT,
    MAIN_WIDTH,
    MAP_HEIGHT,
    MAP_WIDTH,
    POP_BOX_WIDTH,
    STATUS_BAR_WIDTH
} from './uiConstant';

/** 界面横竖屏布局模式 */
export const enum LayoutMode {
    /** 自动按窗口宽高比判断（宽 < 高时切换为竖屏） */
    Auto = 0,
    /** 强制横屏（左状态栏 + 地图） */
    Landscape = 1,
    /** 强制竖屏（顶状态栏 + 地图 + 底工具栏） */
    Portrait = 2
}

/** 竖屏顶部单栏状态栏高度（按 16:9 竖屏 416 x 736 规划） */
export const TOP_STATUS_BAR_HEIGHT = 192;
/** 竖屏底部工具栏高度 */
export const BOTTOM_TOOLBAR_HEIGHT = 128;
/** 竖屏画布逻辑宽度（与地图同宽） */
export const PORTRAIT_MAIN_WIDTH = MAP_WIDTH;
/** 竖屏画布逻辑高度（顶状态栏 + 地图 + 底工具栏） */
export const PORTRAIT_MAIN_HEIGHT =
    TOP_STATUS_BAR_HEIGHT + MAP_HEIGHT + BOTTOM_TOOLBAR_HEIGHT;

const mode = ref<LayoutMode>(LayoutMode.Auto);
const windowWidth = ref<number>(
    typeof window !== 'undefined' ? window.innerWidth : MAIN_WIDTH
);
const windowHeight = ref<number>(
    typeof window !== 'undefined' ? window.innerHeight : MAIN_HEIGHT
);

const isPortrait = computed<boolean>(() => {
    if (mode.value === LayoutMode.Portrait) return true;
    if (mode.value === LayoutMode.Landscape) return false;
    return (
        windowWidth.value > 0 &&
        windowHeight.value > 0 &&
        windowWidth.value < windowHeight.value
    );
});

const width = computed<number>(() =>
    isPortrait.value ? PORTRAIT_MAIN_WIDTH : MAIN_WIDTH
);
const height = computed<number>(() =>
    isPortrait.value ? PORTRAIT_MAIN_HEIGHT : MAIN_HEIGHT
);
const halfWidth = computed<number>(() => width.value / 2);
const halfHeight = computed<number>(() => height.value / 2);
const fullLoc = computed<ElementLocator>(() => [
    0,
    0,
    width.value,
    height.value
]);
const centerLoc = computed<ElementLocator>(() => [
    halfWidth.value,
    halfHeight.value
]);
const mapX = computed<number>(() => (isPortrait.value ? 0 : STATUS_BAR_WIDTH));
const mapY = computed<number>(() =>
    isPortrait.value ? TOP_STATUS_BAR_HEIGHT : 0
);
const mapLoc = computed<ElementLocator>(() => [
    mapX.value,
    mapY.value,
    MAP_WIDTH,
    MAP_HEIGHT
]);

/** 响应式视口布局状态，驱动横竖屏动态画布与全部 UI 定位 */
export const viewport = {
    mode,
    windowWidth,
    windowHeight,
    isPortrait,
    width,
    height,
    halfWidth,
    halfHeight,
    fullLoc,
    centerLoc,
    mapX,
    mapY,
    mapLoc
};

/**
 * 切换横竖屏布局模式
 * @param next 目标布局模式（0 自动 / 1 横屏 / 2 竖屏）
 */
export function setLayoutMode(next: LayoutMode): void {
    if (
        next === LayoutMode.Landscape ||
        next === LayoutMode.Portrait ||
        next === LayoutMode.Auto
    ) {
        mode.value = next;
    } else {
        mode.value = LayoutMode.Auto;
    }
}

/**
 * 更新视口记录的浏览器窗口尺寸
 * @param w 窗口逻辑宽度
 * @param h 窗口逻辑高度
 */
export function updateViewportWindowSize(w: number, h: number): void {
    if (w > 0) windowWidth.value = w;
    if (h > 0) windowHeight.value = h;
}

/**
 * 从当前 window.innerWidth / innerHeight 同步视口尺寸
 */
export function syncViewportFromWindow(): void {
    if (typeof window === 'undefined') return;
    updateViewportWindowSize(window.innerWidth, window.innerHeight);
}

/** 获取当前全屏定位 */
export function getViewportFullLoc(): ElementLocator {
    return [0, 0, width.value, height.value];
}

/** 获取当前居中锚点定位 */
export function getViewportCenterLoc(): ElementLocator {
    return [halfWidth.value, halfHeight.value];
}

/**
 * 获取居中弹窗定位（宽度自动钳位到当前视口以内）
 * @param modalWidth 弹窗宽度，默认 POP_BOX_WIDTH
 * @param modalHeight 弹窗高度，默认 0（由组件自动撑开）
 */
export function getViewportModalLoc(
    modalWidth: number = POP_BOX_WIDTH,
    modalHeight: number = 0
): ElementLocator {
    const safeWidth = Math.min(modalWidth, width.value - 32);
    return [halfWidth.value, halfHeight.value, safeWidth, modalHeight];
}

/** 获取主菜单类居中高弹窗定位 */
export function getViewportMenuLoc(): ElementLocator {
    const safeWidth = Math.min(POP_BOX_WIDTH, width.value - 32);
    const maxHeight = Math.min(height.value - 72, 420);
    return [halfWidth.value, halfHeight.value, safeWidth, maxHeight];
}

/** 获取输入框弹窗定位（居中） */
export function getViewportInputLoc(): ElementLocator {
    return [halfWidth.value, halfHeight.value, void 0, void 0];
}

/** 获取虚拟键盘在当前视口下的定位与锚点 */
export function getViewportKeyboardLayout(): {
    readonly loc: ElementLocator;
    readonly anc: [number, number];
} {
    if (isPortrait.value) {
        return {
            loc: [8, height.value - 12, width.value - 16, 260],
            anc: [0, 1]
        };
    }
    return {
        loc: [8, halfHeight.value, width.value - 16, 290],
        anc: [0, 0.5]
    };
}
