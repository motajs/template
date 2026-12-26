import { ILoadTaskStarter } from '@motajs/loader';
import {
    ClientCore,
    IClientCore,
    IClientCoreConfig
} from '@user/client-modules';
import { clamp } from 'lodash-es';
import {
    CLIENT_CORE_URL,
    RENDER_CANVAS,
    RENDER_HEIGHT,
    RENDER_WIDTH,
    TILESET_RESERVE,
    TILESET_UNIT
} from './constant';
import { createCoreStateConfig } from '../data/entry';
import { MainClientPlugin } from './initialize';
import { clientPlugins } from './plugin';
import {
    CELL_HEIGHT,
    CELL_WIDTH,
    MAP_BLOCK_HEIGHT,
    MAP_BLOCK_WIDTH,
    MAP_HEIGHT,
    MAP_WIDTH
} from './uiConstant';
import { createRendererScene } from './ui/scene';
import { syncViewportFromWindow, viewport } from './viewport';

/** 辅助地图渲染器相对逻辑尺寸的最大物理像素倍率上限 */
const MAX_EXPAND_PIXEL_SCALE = 3;

/**
 * 按当前窗口适配缩放与设备像素比计算辅助地图渲染器的固定物理画布尺寸，
 * 使其与主地图渲染器清晰度对齐，同时保持画布冻结避免缩略图反复重建帧缓冲
 */
function resolveExpandMapSize(): readonly [width: number, height: number] {
    if (typeof window === 'undefined') {
        return [MAP_WIDTH, MAP_HEIGHT];
    }
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    const renderW = viewport.width.value || RENDER_WIDTH;
    const renderH = viewport.height.value || RENDER_HEIGHT;
    if (viewW <= 0 || viewH <= 0 || renderW <= 0 || renderH <= 0) {
        return [MAP_WIDTH, MAP_HEIGHT];
    }
    const fitScale = Math.min(viewW / renderW, viewH / renderH);
    const dpr = window.devicePixelRatio || 1;
    const pixelScale = clamp(fitScale * dpr, 1, MAX_EXPAND_PIXEL_SCALE);
    return [
        Math.max(1, Math.round(MAP_WIDTH * pixelScale)),
        Math.max(1, Math.round(MAP_HEIGHT * pixelScale))
    ];
}

/**
 * 创建渲染端配置对象
 * @param starter 加载启动器
 */
export function createClientCoreConfig(
    starter: ILoadTaskStarter
): IClientCoreConfig {
    syncViewportFromWindow();
    const [expandWidth, expandHeight] = resolveExpandMapSize();
    const config: IClientCoreConfig = {
        clientURL: CLIENT_CORE_URL,
        tilesetReserve: TILESET_RESERVE,
        tilesetUnit: TILESET_UNIT,
        rendererCanvas: RENDER_CANVAS,
        renderWidth: viewport.width.value,
        renderHeight: viewport.height.value,
        mapCellWidth: CELL_WIDTH,
        mapCellHeight: CELL_HEIGHT,
        mapBlockWidth: MAP_BLOCK_WIDTH,
        mapBlockHeight: MAP_BLOCK_HEIGHT,
        expandMapRendererWidth: expandWidth,
        expandMapRendererHeight: expandHeight,
        createInitialComponent: createRendererScene,
        clientPlugins: [new MainClientPlugin(), ...clientPlugins],

        ...createCoreStateConfig(starter)
    };
    return config;
}

/**
 * 创建渲染端主对象，返回未经过异步初始化的主对象实例，需要手动调用 `state.load` 初始化
 * @param starter 加载启动器
 */
export function createClientCore(starter: ILoadTaskStarter): IClientCore {
    const config = createClientCoreConfig(starter);
    const state = new ClientCore(config);
    state.awake();
    return state;
}
