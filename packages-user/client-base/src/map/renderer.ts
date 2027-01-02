import {
    ITextureAnimater,
    ITextureRenderable,
    SizedCanvasImageSource,
    TextureColumnAnimater,
    Transform
} from '@motajs/render';
import {
    IAutotileProcessor,
    IMaterialFramedData,
    ITextureManager,
    ITrackedAssetData
} from '@user/client-base';
import {
    IBlockStatus,
    IContextData,
    IMapBackgroundConfig,
    IMapRenderConfig,
    IMapRenderer,
    IMapRendererInitConfig,
    IMapRendererPostEffect,
    IMapRenderResult,
    IMapVertexGenerator,
    IMapViewportController,
    IOverlayBlock,
    MapBackgroundRepeat,
    MapTileAlign,
    MapTileBehavior,
    MapTileSizeTestMode
} from './types';
import {
    IGameMap,
    IGameMapHooks,
    IMapLayer,
    IMapLayerHookController,
    IMapLayerHooks
} from '@user/data-base';
import { TileType } from '@user/data-common';
import { IHookController } from '@motajs/common';
import { compileProgramWith } from '@motajs/render';
import { isNil, maxBy } from 'lodash-es';
import { IMapDataGetter, MapVertexGenerator } from './vertex';
import mapVert from './shader/map.vert?raw';
import mapFrag from './shader/map.frag?raw';
import backVert from './shader/back.vert?raw';
import backFrag from './shader/back.frag?raw';
import { MapViewport } from './viewport';
import {
    INSTANCED_COUNT,
    OVERLAY_RESERVE,
    OVERLAY_TOLERANCE
} from './constant';
import { OverlayBlock, StaticBlockStatus } from './status';
import { IExcitableController, IExcitation } from '@motajs/animate';
import { clientBaseLogger } from '../logger';

const enum BackgroundType {
    Static,
    Dynamic,
    Tile
}

/** 背景纹理 LRU 缓存容量，用于多楼层缩略图切换时直接复用 WebGLTexture */
const BACKGROUND_CACHE_LIMIT = 12;

interface IBackgroundTextureEntry {
    /** 已上传完毕的 WebGL2 背景纹理数组 */
    readonly texture: WebGLTexture;
    /** 纹理像素宽度 */
    readonly width: number;
    /** 纹理像素高度 */
    readonly height: number;
    /** 纹理数组层数（帧数） */
    readonly depth: number;
    /** 背景总帧数 */
    readonly frames: number;
}

interface IBackgroundUploadResult {
    /** 纹理像素宽度 */
    readonly width: number;
    /** 纹理像素高度 */
    readonly height: number;
    /** 纹理数组层数（帧数） */
    readonly depth: number;
    /** 背景总帧数 */
    readonly frames: number;
}

export class MapRenderer implements IMapRenderer, IMapDataGetter {
    //#region 实例属性

    readonly autotile: IAutotileProcessor;
    readonly vertex: IMapVertexGenerator;
    readonly viewport: IMapViewportController;
    readonly manager: ITextureManager;

    mapWidth: number = 0;
    mapHeight: number = 0;
    layerCount: number = 0;
    renderWidth: number = 0;
    renderHeight: number = 0;
    cellWidth: number = 0;
    cellHeight: number = 0;
    assetWidth: number = 4096;
    assetHeight: number = 4096;
    canvasSizeFreezed: boolean = false;

    map: IGameMap | null = null;
    /** 地图状态钩子控制器 */
    private mapHook: IHookController<IGameMapHooks> | null = null;
    /** 逐图层更新钩子的登记，用于图层列表变化时同步注册与注销 */
    private layerHooks: Map<IMapLayer, IMapLayerHookController> = new Map();

    /** 排序后的图层 */
    private sortedLayers: IMapLayer[] = [];
    /** 图层到排序索引的映射 */
    private layerIndexMap: Map<IMapLayer, number> = new Map();

    /** 使用的图集数据 */
    private assetData: ITrackedAssetData | null = null;

    /** 背景图类型 */
    private backgroundType: BackgroundType = BackgroundType.Tile;
    /** 静态背景 */
    private staticBack: ITextureRenderable | null = null;
    /** 动态背景 */
    private dynamicBack: ITextureRenderable[] | null = null;
    /** 图块背景 */
    private tileBack: number = 0;
    /** 动态背景每帧持续时长 */
    private backFrameSpeed: number = 300;
    /** 当前背景图帧数 */
    private backgroundFrame: number = 0;
    /** 是否需要更新背景图帧数 */
    private needUpdateBackgroundFrame: boolean = true;
    /** 背景图总帧数 */
    private backgroundFrameCount: number = 1;
    /** 背景图上一帧的时刻 */
    private backLastFrame: number = 0;
    /** 背景图横向平铺方式 */
    private backRepeatModeX: MapBackgroundRepeat = MapBackgroundRepeat.Repeat;
    /** 背景图纵向平铺方式 */
    private backRepeatModeY: MapBackgroundRepeat = MapBackgroundRepeat.Repeat;
    /** 背景图是否使用图片大小作为渲染大小 */
    private backUseImageSize: boolean = true;
    /** 背景图的渲染宽度 */
    private backRenderWidth: number = 0;
    /** 背景图的渲染高度 */
    private backRenderHeight: number = 0;
    /** 背景图等比缩放倍率 */
    private backScale: number = 1;
    /** 背景图是否需要更新 */
    private backgroundDirty: boolean = false;
    /** 背景图是否正在更新 */
    private backgroundPending: boolean = false;
    /** 背景纹理 LRU 缓存（按背景键索引，避免同背景重复切片上传与 GPU 同步阻塞） */
    private readonly bgTextureCache: Map<string, IBackgroundTextureEntry> =
        new Map();
    /** 静态背景图像源对象到唯一编号的映射，用于生成稳定缓存键 */
    private readonly bgSourceIds: WeakMap<object, number> = new WeakMap();
    /** 静态背景图像源递增编号 */
    private bgSourceSeq: number = 1;
    /** 当前已激活的背景缓存键 */
    private activeBgKey: string | null = null;
    /** 当前已激活的缓存背景纹理（为空时回退至 contextData.backgroundTexture） */
    private activeBgTexture: WebGLTexture | null = null;
    /** 当前正在异步上传中的背景缓存键 */
    private pendingBgKey: string | null = null;
    /** 背景顶点数组 */
    private backgroundVertex: Float32Array = new Float32Array(4 * 4);

    /** 图块缩小行为，即当图块比格子大时，应该如何渲染 */
    tileMinifyBehavior: MapTileBehavior = MapTileBehavior.KeepSize;
    /** 图块放大行为，即当图块比格子小时，应该如何渲染 */
    tileMagnifyBehavior: MapTileBehavior = MapTileBehavior.FitWidth;
    /** 图块水平对齐，在 `KeepSize` 和 `FitHeight` 行为下有效 */
    tileAlignX: MapTileAlign = MapTileAlign.Center;
    /** 图块竖直对齐，在 `KeepSize` 和 `FitWidth` 行为下有效 */
    tileAlignY: MapTileAlign = MapTileAlign.End;
    /** 图块大小与网格大小的判断方式，如果图块大于网格，则执行缩小行为，否则执行放大行为 */
    tileTestMode: MapTileSizeTestMode = MapTileSizeTestMode.WidthOrHeight;

    /** 偏移池 */
    private offsetPool: number[];
    /** 顶点着色器 u_offsetPool 预留容量 */
    private offsetPoolCapacity: number;
    /** 归一化过后的偏移池 */
    private normalizedOffsetPool: number[];
    /** 是否应该更新偏移池 uniform */
    private needUpdateOffsetPool: boolean = true;

    /** 所有正在移动的图块 */
    private overlayBlocks: Set<IOverlayBlock> = new Set();
    /** 移动图块对象索引池 */
    private overlayIndexPool: number[] = [];
    /** 移动图块对象数量 */
    private overlayCount: number = OVERLAY_RESERVE;
    /** 移动索引映射 */
    private overlayIndexMap: Map<number, IOverlayBlock> = new Map();
    /** 移动容忍度，如果正在移动的图块数量长期小于预留数量的一半，那么将减少移动数组长度 */
    private lastExpandTime = 0;

    /** 上一帧动画的时刻 */
    private lastFrameTime: number = 0;
    /** 当前帧数 */
    private frameCounter: number = 0;
    /** 是否需要更新当前帧数 */
    private needUpdateFrameCounter: boolean = true;
    /** 帧动画速率 */
    private frameSpeed: number = 300;

    /** 画布元素 */
    readonly canvas: HTMLCanvasElement;
    /** 画布 WebGL2 上下文 */
    readonly gl: WebGL2RenderingContext;
    /** 画布上下文数据 */
    private contextData: IContextData;

    /** 效果对象优先级映射 */
    private effectPriority: Map<IMapRendererPostEffect, number> = new Map();
    /** 渲染器效果对象列表，使用数组是因为要有顺序 */
    private postEffects: IMapRendererPostEffect[] = [];

    /** 地图变换矩阵 */
    transform: Transform;
    /** 是否需要更新变换矩阵 */
    private needUpdateTransform: boolean = true;
    /** 是否需要重新渲染 */
    private updateRequired: boolean = true;

    /** 图块动画器 */
    private readonly tileAnimater: ITextureAnimater<number>;

    /** `gl.viewport` 横坐标 */
    private viewportX: number = 0;
    /** `gl.viewport` 纵坐标 */
    private viewportY: number = 0;
    /** `gl.viewport` 宽度 */
    private viewportWidth: number = 0;
    /** `gl.viewport` 高度 */
    private viewportHeight: number = 0;

    /** 激励控制器 */
    private exciteController: IExcitableController<number> | null = null;
    /** 激励源 */
    private excitation: IExcitation<number> | null = null;

    //#endregion

    //#region 初始化

    /**
     * 创建地图渲染器
     * @param manager 素材管理器
     */
    constructor(config: IMapRendererInitConfig) {
        this.overlayIndexPool.push(
            ...Array.from({ length: this.overlayCount }, (_, i) => i).reverse()
        );
        this.canvas = document.createElement('canvas');
        this.gl = this.canvas.getContext('webgl2', { antialias: false })!;
        this.transform = new Transform();
        this.transform.bind(this);
        this.manager = config.manager;
        // 上下文初始化要依赖于 offsetPool，因此提前调用
        const offsetPool = this.getOffsetPool();
        this.offsetPool = offsetPool;
        const maxUniforms =
            Number(this.gl.getParameter(this.gl.MAX_VERTEX_UNIFORM_VECTORS)) ||
            256;
        this.offsetPoolCapacity = Math.min(
            maxUniforms,
            Math.max(64, offsetPool.length)
        );
        const data = this.initContext()!;
        this.normalizedOffsetPool = offsetPool.map(
            v => v / data.tileTextureWidth
        );
        this.contextData = data;
        this.vertex = new MapVertexGenerator(this, data, config);
        this.autotile = this.manager.autotile;
        this.viewport = new MapViewport(this);
        this.tileAnimater = new TextureColumnAnimater();
        this.initVertexPointer(this.gl, data);
        this.setViewport(0, 0, this.canvas.width, this.canvas.height);
        this.cellWidth = config.initCellWidth;
        this.cellHeight = config.initCellHeight;
    }

    /**
     * 初始化顶点 pointer
     * @param gl 画布 WebGL2 上下文
     * @param data 上下文数据
     */
    private initVertexPointer(gl: WebGL2RenderingContext, data: IContextData) {
        // 顶点数组初始化
        const {
            backVAO,
            tileVAO,
            vertexBuffer,
            instancedBuffer,
            backgroundVertexBuffer,
            vertexAttribLocation: vaLocation,
            insTilePosAttribLocation: tilePos,
            insTexCoordAttribLocation: texCoord,
            insTileDataAttribLocation: tileData,
            insTexDataAttribLocation: texData,
            backVertexAttribLocation: bvaLocation,
            backTexCoordAttribLocation: btcaLocation
        } = data;
        // 背景初始化
        gl.bindVertexArray(backVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, backgroundVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, 16 * 4, gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(bvaLocation, 2, gl.FLOAT, false, 4 * 4, 0);
        gl.vertexAttribPointer(btcaLocation, 2, gl.FLOAT, false, 4 * 4, 2 * 4);
        gl.enableVertexAttribArray(bvaLocation);
        gl.enableVertexAttribArray(btcaLocation);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.bindVertexArray(null);

        // 顶点数组
        gl.bindVertexArray(tileVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        gl.bufferData(
            gl.ARRAY_BUFFER,
            // prettier-ignore
            new Float32Array([
                // 左下，右下，左上，右上，前两个是顶点坐标，后两个是纹理坐标
                // 因为我们已经在数据处理阶段将数据归一化到了 [-1, 1] 的范围，因此顶点坐标应该是 [0, 1] 的范围
                // 同时又因为我们以左上角为原点，纵坐标与 WebGL2 相反，因此纵坐标需要取反
                0, 0, 0, 0,
                1, 0, 1, 0,
                0, -1, 0, 1, 
                1, -1, 1, 1
            ]),
            gl.STATIC_DRAW
        );
        gl.vertexAttribPointer(vaLocation, 4, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(vaLocation, 0);
        gl.enableVertexAttribArray(vaLocation);
        gl.bindBuffer(gl.ARRAY_BUFFER, instancedBuffer);
        const stride = INSTANCED_COUNT * 4;
        gl.vertexAttribPointer(tilePos, 4, gl.FLOAT, false, stride, 0);
        gl.vertexAttribPointer(texCoord, 4, gl.FLOAT, false, stride, 4 * 4);
        gl.vertexAttribPointer(tileData, 4, gl.FLOAT, false, stride, 8 * 4);
        gl.vertexAttribPointer(texData, 4, gl.FLOAT, false, stride, 12 * 4);
        gl.vertexAttribDivisor(tilePos, 1);
        gl.vertexAttribDivisor(texCoord, 1);
        gl.vertexAttribDivisor(tileData, 1);
        gl.vertexAttribDivisor(texData, 1);
        gl.enableVertexAttribArray(tilePos);
        gl.enableVertexAttribArray(texCoord);
        gl.enableVertexAttribArray(tileData);
        gl.enableVertexAttribArray(texData);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.bindVertexArray(null);
    }

    private sortPostEffect() {
        this.postEffects.sort((a, b) => {
            const pa = this.effectPriority.get(a) ?? 0;
            const pb = this.effectPriority.get(b) ?? 0;
            return pb - pa;
        });
    }

    addPostEffect(effect: IMapRendererPostEffect, priority: number): void {
        if (this.effectPriority.has(effect)) {
            this.setPostEffectPriority(effect, priority);
            return;
        }
        effect.init(this.gl, this.contextData);
        this.postEffects.push(effect);
        this.effectPriority.set(effect, priority);
        this.sortPostEffect();
        this.updateRequired = true;
    }

    removePostEffect(effect: IMapRendererPostEffect): void {
        const index = this.postEffects.indexOf(effect);
        if (index === -1) return;
        this.postEffects.splice(index, 1);
        this.effectPriority.delete(effect);
        this.sortPostEffect();
        this.updateRequired = true;
    }

    setPostEffectPriority(
        effect: IMapRendererPostEffect,
        priority: number
    ): void {
        if (!this.effectPriority.has(effect)) return;
        this.effectPriority.set(effect, priority);
        this.sortPostEffect();
        this.updateRequired = true;
    }

    //#endregion

    //#region 状态控制

    setTransform(transform: Transform): void {
        this.transform.unbind(this);
        this.transform = transform;
        transform.bind(this);
        this.viewport.bindTransform(transform);
        this.needUpdateTransform = true;
    }

    setCanvasSize(width: number, height: number): void {
        if (this.canvasSizeFreezed) {
            clientBaseLogger.warn(31);
            return;
        }
        if (width === this.canvas.width && height === this.canvas.height) {
            return;
        }
        this.canvas.width = width;
        this.canvas.height = height;
        // 更新 FBO 的纹理尺寸信息
        const gl = this.gl;
        const {
            pingTexture2D,
            pongTexture2D,
            pingDepthBuffer,
            pongDepthBuffer
        } = this.contextData;
        gl.bindTexture(gl.TEXTURE_2D, pingTexture2D);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            width,
            height,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        gl.bindTexture(gl.TEXTURE_2D, pongTexture2D);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            width,
            height,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        gl.bindTexture(gl.TEXTURE_2D, null);
        // 深度缓冲要和颜色纹理保持同样的尺寸
        gl.bindRenderbuffer(gl.RENDERBUFFER, pingDepthBuffer);
        gl.renderbufferStorage(
            gl.RENDERBUFFER,
            gl.DEPTH_COMPONENT24,
            width,
            height
        );
        gl.bindRenderbuffer(gl.RENDERBUFFER, pongDepthBuffer);
        gl.renderbufferStorage(
            gl.RENDERBUFFER,
            gl.DEPTH_COMPONENT24,
            width,
            height
        );
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
        this.updateRequired = true;
    }

    freezeCanvasSize(): void {
        this.canvasSizeFreezed = true;
    }

    setViewport(x: number, y: number, width: number, height: number): void {
        this.viewportX = x;
        this.viewportY = y;
        this.viewportWidth = width;
        this.viewportHeight = height;
        this.updateRequired = true;
    }

    clear(color: boolean, depth: boolean): void {
        let bit = 0;
        if (color) bit |= this.gl.COLOR_BUFFER_BIT;
        if (depth) bit |= this.gl.DEPTH_BUFFER_BIT;
        if (bit > 0) this.gl.clear(bit);
    }

    //#endregion

    //#region 图层处理

    /**
     * 图层排序
     */
    private sortLayer() {
        if (!this.map) return;
        this.sortedLayers = [...this.map.layerList].sort((a, b) => {
            return a.zIndex - b.zIndex;
        });
        this.sortedLayers.forEach((v, i) => this.layerIndexMap.set(v, i));
    }

    /**
     * 使登记的逐图层更新钩子与当前地图的图层列表保持一致
     */
    private syncLayerHooks(): void {
        for (const [layer, controller] of this.layerHooks) {
            if (this.map && this.map.layerList.has(layer)) continue;
            controller.unload();
            this.layerHooks.delete(layer);
        }
        if (!this.map) return;
        for (const layer of this.map.layerList) {
            if (this.layerHooks.has(layer)) continue;
            // prettier-ignore
            const controller = layer.addHook(new RendererLayerHook(this, layer));
            this.layerHooks.set(layer, controller);
        }
    }

    updateLayerList() {
        if (!this.map) return;
        this.syncLayerHooks();
        this.sortLayer();
        this.resizeLayer();
        this.layerCount = this.map.layerList.size;
        this.vertex.updateLayerArray();
    }

    setGameMap(map: IGameMap | null): void {
        if (map === this.map) return;
        this.mapHook?.unload();
        this.map = map;
        this.syncLayerHooks();
        if (map) {
            this.mapHook = map.addHook(new RendererLayerStateHook(this));
            this.layerCount = map.layerList.size;
        } else {
            this.mapHook = null;
            this.layerCount = 0;
        }
        this.sortLayer();
        this.resizeLayer();
        this.vertex.updateLayerArray();
        this.vertex.resizeMap();
        this.viewport.updateTransform(this.viewport.transform);
        if (map) {
            this.syncMapBackground();
        }
        this.updateRequired = true;
    }

    hasLayer(layer: IMapLayer): boolean {
        if (!this.map) return false;
        return this.map.hasLayer(layer);
    }

    getSortedLayer(): IMapLayer[] {
        return this.sortedLayers.slice();
    }

    getLayerIndex(layer: IMapLayer): number {
        return this.layerIndexMap.get(layer) ?? -1;
    }

    /**
     * 重新适应新的图层大小
     */
    resizeLayer() {
        const maxWidth = maxBy(this.sortedLayers, v => v.width)?.width ?? 0;
        const maxHeight = maxBy(this.sortedLayers, v => v.height)?.height ?? 0;
        if (this.mapWidth === maxWidth && this.mapHeight === maxHeight) {
            return;
        }
        this.mapWidth = maxWidth;
        this.mapHeight = maxHeight;
        this.updateBackgroundVertex(
            this.gl,
            this.contextData,
            this.contextData.backgroundWidth,
            this.contextData.backgroundHeight
        );
        this.vertex.resizeMap();
    }

    //#endregion

    //#region 背景处理

    /**
     * 按当前楼层的背景楼层贴图与默认背景图块同步地图背景：
     * 若存在未禁用的 `bg` 楼层贴图且素材已加载，则作为静态背景图绘制；否则回退至楼层默认背景图块
     */
    syncMapBackground(): void {
        if (!this.map) return;
        const bgImages = this.map.images.filter(img => !img.disabled);
        if (bgImages.length === 1) {
            const single = bgImages[0];
            if (single.x === 0 && single.y === 0) {
                const tex = this.manager.getImageByAlias(single.name);
                if (tex) {
                    this.configBackground({
                        useImageSize: true,
                        repeatX: MapBackgroundRepeat.ClampToEdge,
                        repeatY: MapBackgroundRepeat.ClampToEdge
                    });
                    this.setStaticBackground(tex.render());
                    return;
                }
            }
        }
        if (bgImages.length > 0 && typeof document !== 'undefined') {
            const totalW = Math.max(1, this.map.width * this.cellWidth);
            const totalH = Math.max(1, this.map.height * this.cellHeight);
            const canvas = document.createElement('canvas');
            canvas.width = totalW;
            canvas.height = totalH;
            const ctx = canvas.getContext('2d');
            if (ctx) {
                let drawn = false;
                for (const img of bgImages) {
                    const tex = this.manager.getImageByAlias(img.name);
                    if (!tex) continue;
                    const rendered = tex.render();
                    const { x, y, w, h } = rendered.rect;
                    const im = rendered.source;
                    ctx.drawImage(im, x, y, w, h, img.x, img.y, w, h);
                    drawn = true;
                }
                if (drawn) {
                    this.configBackground({
                        useImageSize: true,
                        repeatX: MapBackgroundRepeat.ClampToEdge,
                        repeatY: MapBackgroundRepeat.ClampToEdge
                    });
                    this.setStaticBackground({
                        source: canvas,
                        rect: { x: 0, y: 0, w: totalW, h: totalH }
                    });
                    return;
                }
            }
        }
        const bg = this.map.getBackground();
        if (bg > 0) {
            this.configBackground({
                useImageSize: true,
                repeatX: MapBackgroundRepeat.Repeat,
                repeatY: MapBackgroundRepeat.Repeat
            });
            this.setTileBackground(bg);
        }
    }

    private getBgSourceId(source: object): number {
        const existing = this.bgSourceIds.get(source);
        if (existing !== undefined) return existing;
        const id = this.bgSourceSeq++;
        this.bgSourceIds.set(source, id);
        return id;
    }

    private computeStaticBgKey(renderable: ITextureRenderable): string {
        const id = this.getBgSourceId(renderable.source);
        const { x, y, w, h } = renderable.rect;
        return `static:${id}:${x},${y},${w},${h}`;
    }

    private resolveCurrentBgKey(): string | null {
        if (this.backgroundType === BackgroundType.Tile) {
            return `tile:${this.tileBack}`;
        }
        if (this.backgroundType === BackgroundType.Static && this.staticBack) {
            return this.computeStaticBgKey(this.staticBack);
        }
        return null;
    }

    private applyBackgroundTexParams(
        gl: WebGL2RenderingContext,
        texture: WebGLTexture
    ): void {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        switch (this.backRepeatModeX) {
            case MapBackgroundRepeat.Repeat: {
                gl.texParameteri(
                    gl.TEXTURE_2D_ARRAY,
                    gl.TEXTURE_WRAP_S,
                    gl.REPEAT
                );
                break;
            }
            case MapBackgroundRepeat.RepeatMirror: {
                gl.texParameteri(
                    gl.TEXTURE_2D_ARRAY,
                    gl.TEXTURE_WRAP_S,
                    gl.MIRRORED_REPEAT
                );
                break;
            }
            case MapBackgroundRepeat.ClampToEdge: {
                gl.texParameteri(
                    gl.TEXTURE_2D_ARRAY,
                    gl.TEXTURE_WRAP_S,
                    gl.CLAMP_TO_EDGE
                );
                break;
            }
        }
        switch (this.backRepeatModeY) {
            case MapBackgroundRepeat.Repeat: {
                gl.texParameteri(
                    gl.TEXTURE_2D_ARRAY,
                    gl.TEXTURE_WRAP_T,
                    gl.REPEAT
                );
                break;
            }
            case MapBackgroundRepeat.RepeatMirror: {
                gl.texParameteri(
                    gl.TEXTURE_2D_ARRAY,
                    gl.TEXTURE_WRAP_T,
                    gl.MIRRORED_REPEAT
                );
                break;
            }
            case MapBackgroundRepeat.ClampToEdge: {
                gl.texParameteri(
                    gl.TEXTURE_2D_ARRAY,
                    gl.TEXTURE_WRAP_T,
                    gl.CLAMP_TO_EDGE
                );
                break;
            }
        }
        gl.texParameteri(
            gl.TEXTURE_2D_ARRAY,
            gl.TEXTURE_MAG_FILTER,
            gl.NEAREST
        );
        gl.texParameteri(
            gl.TEXTURE_2D_ARRAY,
            gl.TEXTURE_MIN_FILTER,
            gl.NEAREST
        );
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    }

    private tryUseCachedBackground(key: string): boolean {
        const entry = this.bgTextureCache.get(key);
        if (!entry) return false;
        this.bgTextureCache.delete(key);
        this.bgTextureCache.set(key, entry);
        this.activeBgKey = key;
        this.activeBgTexture = entry.texture;
        this.contextData.backgroundWidth = entry.width;
        this.contextData.backgroundHeight = entry.height;
        this.contextData.backgroundDepth = entry.depth;
        this.backgroundFrameCount = entry.frames;
        this.backgroundDirty = false;
        this.applyBackgroundTexParams(this.gl, entry.texture);
        this.updateBackgroundVertex(
            this.gl,
            this.contextData,
            entry.width,
            entry.height
        );
        this.updateRequired = true;
        return true;
    }

    private storeCachedBackground(
        key: string,
        entry: IBackgroundTextureEntry
    ): void {
        const existing = this.bgTextureCache.get(key);
        if (existing) {
            this.bgTextureCache.delete(key);
            if (existing.texture !== entry.texture) {
                this.gl.deleteTexture(existing.texture);
            }
        }
        this.bgTextureCache.set(key, entry);
        while (this.bgTextureCache.size > BACKGROUND_CACHE_LIMIT) {
            const oldest = this.bgTextureCache.entries().next().value;
            if (!oldest) break;
            const [oldKey, oldEntry] = oldest;
            if (oldKey === this.activeBgKey) {
                this.bgTextureCache.delete(oldKey);
                this.bgTextureCache.set(oldKey, oldEntry);
                break;
            }
            this.bgTextureCache.delete(oldKey);
            this.gl.deleteTexture(oldEntry.texture);
        }
    }

    setStaticBackground(renderable: ITextureRenderable): void {
        const key = this.computeStaticBgKey(renderable);
        this.backgroundType = BackgroundType.Static;
        this.staticBack = renderable;
        this.dynamicBack = null;
        this.tileBack = 0;
        this.backLastFrame = this.getTimestamp();
        this.backgroundFrameCount = 1;
        if (this.tryUseCachedBackground(key)) return;
        if (this.backgroundPending && this.pendingBgKey === key) return;
        this.backgroundDirty = true;
        this.checkBackground(this.gl, this.contextData);
    }

    setDynamicBackground(renderable: Iterable<ITextureRenderable>): void {
        const array = [...renderable];
        this.backgroundType = BackgroundType.Dynamic;
        this.dynamicBack = array;
        this.staticBack = null;
        this.tileBack = 0;
        this.activeBgKey = null;
        this.activeBgTexture = null;
        this.backLastFrame = this.getTimestamp();
        this.backgroundFrameCount = array.length;
        this.backgroundDirty = true;
        this.checkBackground(this.gl, this.contextData);
    }

    setTileBackground(tile: number): void {
        const key = `tile:${tile}`;
        this.backgroundType = BackgroundType.Tile;
        this.tileBack = tile;
        this.staticBack = null;
        this.dynamicBack = null;
        this.backLastFrame = this.getTimestamp();
        if (this.tryUseCachedBackground(key)) return;
        if (this.backgroundPending && this.pendingBgKey === key) return;
        this.backgroundDirty = true;
        this.checkBackground(this.gl, this.contextData);
    }

    configBackground(config: Partial<IMapBackgroundConfig>): void {
        if (!isNil(config.renderWidth)) {
            this.updateRequired = true;
            this.backRenderWidth = config.renderWidth;
        }
        if (!isNil(config.renderHeight)) {
            this.updateRequired = true;
            this.backRenderHeight = config.renderHeight;
        }
        if (!isNil(config.repeatX)) {
            this.updateRequired = true;
            this.backRepeatModeX = config.repeatX;
        }
        if (!isNil(config.repeatY)) {
            this.updateRequired = true;
            this.backRepeatModeY = config.repeatY;
        }
        if (!isNil(config.useImageSize)) {
            this.updateRequired = true;
            this.backUseImageSize = config.useImageSize;
        }
        if (!isNil(config.scale) && config.scale > 0) {
            this.updateRequired = true;
            this.backScale = config.scale;
        }
        if (!isNil(config.frameSpeed)) {
            this.backFrameSpeed = config.frameSpeed;
        }
        if (
            (!isNil(config.repeatX) || !isNil(config.repeatY)) &&
            this.contextData.backgroundWidth > 0
        ) {
            this.applyBackgroundTexParams(
                this.gl,
                this.activeBgTexture ?? this.contextData.backgroundTexture
            );
        }
        this.updateBackgroundVertex(
            this.gl,
            this.contextData,
            this.contextData.backgroundWidth,
            this.contextData.backgroundHeight
        );
    }

    getBackgroundConfig(): Readonly<IMapBackgroundConfig> {
        return {
            renderWidth: this.backRenderWidth,
            renderHeight: this.backRenderHeight,
            scale: this.backScale,
            repeatX: this.backRepeatModeX,
            repeatY: this.backRepeatModeY,
            useImageSize: this.backUseImageSize,
            frameSpeed: this.backFrameSpeed
        };
    }

    //#endregion

    //#region 渲染设置

    useAsset(asset: ITrackedAssetData): void {
        if (this.assetData === asset) return;
        this.assetData = asset;
        this.sortedLayers.forEach(v => {
            this.updateLayerArea(v, 0, 0, v.width, v.height);
        });
    }

    setRenderSize(width: number, height: number): void {
        if (width === this.renderWidth && height === this.renderHeight) return;
        this.renderWidth = width;
        this.renderHeight = height;
        this.sortedLayers.forEach(v => {
            this.vertex.updateArea(v, 0, 0, this.mapWidth, this.mapHeight);
        });
        if (this.overlayBlocks.size > 0) {
            this.vertex.updateOverlayList([...this.overlayBlocks], true);
        }
        this.updateBackgroundVertex(
            this.gl,
            this.contextData,
            this.contextData.backgroundWidth,
            this.contextData.backgroundHeight
        );
        this.viewport.updateTransform(this.viewport.transform);
        this.updateRequired = true;
    }

    setCellSize(width: number, height: number): void {
        if (width === this.cellWidth && height === this.cellHeight) return;
        this.cellWidth = width;
        this.cellHeight = height;
        this.sortedLayers.forEach(v => {
            this.vertex.updateArea(v, 0, 0, this.mapWidth, this.mapHeight);
        });
        if (this.backgroundType === BackgroundType.Tile) {
            this.updateBackgroundVertex(
                this.gl,
                this.contextData,
                this.contextData.backgroundWidth,
                this.contextData.backgroundHeight
            );
        }
    }

    configRendering(config: Partial<IMapRenderConfig>): void {
        let vertexDirty = false;
        if (!isNil(config.minBehavior)) {
            this.tileMinifyBehavior = config.minBehavior;
            vertexDirty = true;
        }
        if (!isNil(config.magBehavior)) {
            this.tileMagnifyBehavior = config.magBehavior;
            vertexDirty = true;
        }
        if (!isNil(config.tileAlignX)) {
            this.tileAlignX = config.tileAlignX;
            vertexDirty = true;
        }
        if (!isNil(config.tileAlignY)) {
            this.tileAlignY = config.tileAlignY;
            vertexDirty = true;
        }
        if (!isNil(config.tileTestMode)) {
            this.tileTestMode = config.tileTestMode;
            vertexDirty = true;
        }
        if (!isNil(config.frameSpeed)) {
            this.frameSpeed = config.frameSpeed;
        }
        if (vertexDirty) {
            this.sortedLayers.forEach(v => {
                this.vertex.updateArea(v, 0, 0, this.mapWidth, this.mapHeight);
            });
            if (this.backgroundType === BackgroundType.Tile) {
                this.updateBackgroundVertex(
                    this.gl,
                    this.contextData,
                    this.contextData.backgroundWidth,
                    this.contextData.backgroundHeight
                );
            }
            this.updateRequired = true;
        }
    }

    getRenderingConfig(): Readonly<IMapRenderConfig> {
        return {
            minBehavior: this.tileMinifyBehavior,
            magBehavior: this.tileMagnifyBehavior,
            tileAlignX: this.tileAlignX,
            tileAlignY: this.tileAlignY,
            tileTestMode: this.tileTestMode,
            frameSpeed: this.frameSpeed
        };
    }

    private getOffsetPool(): number[] {
        const pool = new Set([0, 32]);
        // 收集全部已注册图块的帧偏移量，兼容任意非 32px 宽度的多帧图块与大怪物
        for (const offset of this.manager.tileOffsets.values()) {
            if (offset > 0) {
                pool.add(offset);
            }
        }
        // 还有勇士图片
        for (const tex of this.manager.imageStore.values()) {
            if (!this.manager.assetContainsTexture(tex)) continue;
            const { w } = tex.render().rect;
            pool.add(w / 4);
        }
        // 其他判断
        if (pool.size > 64 && import.meta.env.DEV) {
            clientBaseLogger.warn(8);
        }
        if (pool.size > this.gl.MAX_VERTEX_UNIFORM_VECTORS) {
            clientBaseLogger.error(
                9,
                this.gl.MAX_VERTEX_UNIFORM_VECTORS.toString()
            );
        }
        return [...pool];
    }

    getAssetSourceIndex(source: SizedCanvasImageSource): number {
        if (!this.assetData) return -1;
        return this.assetData.skipRef.get(source) ?? -1;
    }

    getOffsetIndex(offset: number): number {
        const existing = this.offsetPool.indexOf(offset);
        if (existing !== -1) return existing;
        // 贴图在 MapRenderer 构造后才加载时，按需将新的帧偏移量动态追加到预留容量中
        if (
            !Number.isFinite(offset) ||
            offset < 0 ||
            this.offsetPool.length >= this.offsetPoolCapacity
        ) {
            return -1;
        }
        const index = this.offsetPool.length;
        this.offsetPool.push(offset);
        const texWidth = this.contextData.tileTextureWidth;
        this.normalizedOffsetPool.push(texWidth > 0 ? offset / texWidth : 0);
        this.needUpdateOffsetPool = true;
        return index;
    }

    //#endregion

    //#region 画布上下文

    private initContext(): IContextData | null {
        const gl = this.gl;
        const vs = mapVert.replace('$1', this.offsetPoolCapacity.toString());
        const tileProgram = compileProgramWith(gl, vs, mapFrag);
        const backProgram = compileProgramWith(gl, backVert, backFrag);
        if (!tileProgram || !backProgram) {
            clientBaseLogger.error(1);
            return null;
        }

        const { program: tp } = tileProgram;
        const { program: bp } = backProgram;

        const poolLocation = gl.getUniformLocation(
            tp,
            // 数组要写 [0]
            'u_offsetPool[0]'
        );
        const frameLocation = gl.getUniformLocation(tp, 'u_nowFrame');
        const tileSampler = gl.getUniformLocation(tp, 'u_sampler');
        const backSampler = gl.getUniformLocation(bp, 'u_sampler');
        const tileTrans = gl.getUniformLocation(tp, 'u_transform');
        const backTrans = gl.getUniformLocation(bp, 'u_transform');
        const backFrame = gl.getUniformLocation(bp, 'u_nowFrame');
        if (
            !poolLocation ||
            !frameLocation ||
            !tileSampler ||
            !backSampler ||
            !tileTrans ||
            !backTrans ||
            !backFrame
        ) {
            clientBaseLogger.error(2);
            return null;
        }

        const vertexAttrib = gl.getAttribLocation(tp, 'a_position');
        const insTilePosAttrib = gl.getAttribLocation(tp, 'a_tilePos');
        const insTexCoordAttib = gl.getAttribLocation(tp, 'a_texCoord');
        const insTileDataAttrib = gl.getAttribLocation(tp, 'a_tileData');
        const insTexDataAttib = gl.getAttribLocation(tp, 'a_texData');
        const backVertex = gl.getAttribLocation(bp, 'a_position');
        const backTexCoord = gl.getAttribLocation(bp, 'a_texCoord');

        const vertexBuffer = gl.createBuffer();
        const instancedBuffer = gl.createBuffer();
        const backVertexBuffer = gl.createBuffer();
        const overlayBuffer = gl.createBuffer();

        const tileTexture = gl.createTexture();
        const backgroundTexture = gl.createTexture();

        const tileVAO = gl.createVertexArray();
        const backVAO = gl.createVertexArray();

        // Post effect
        const pingFramebuffer = gl.createFramebuffer();
        const pongFramebuffer = gl.createFramebuffer();
        const pingTexture2D = gl.createTexture();
        const pongTexture2D = gl.createTexture();
        const pingDepthBuffer = gl.createRenderbuffer();
        const pongDepthBuffer = gl.createRenderbuffer();

        // 初始化 Post effect FBO 和 Texture
        // ping 与 pong 各自持有颜色纹理，后处理链交替读写以避免反馈环
        gl.bindTexture(gl.TEXTURE_2D, pingTexture2D);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            this.canvas.width,
            this.canvas.height,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        // 非 2 的幂尺寸下必须夹取到边缘，否则采样会越界变成黑色
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, pongTexture2D);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            this.canvas.width,
            this.canvas.height,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);

        // 深度附件让场景在离屏渲染时依然保留深度测试
        gl.bindRenderbuffer(gl.RENDERBUFFER, pingDepthBuffer);
        gl.renderbufferStorage(
            gl.RENDERBUFFER,
            gl.DEPTH_COMPONENT24,
            this.canvas.width,
            this.canvas.height
        );
        gl.bindRenderbuffer(gl.RENDERBUFFER, pongDepthBuffer);
        gl.renderbufferStorage(
            gl.RENDERBUFFER,
            gl.DEPTH_COMPONENT24,
            this.canvas.width,
            this.canvas.height
        );
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);

        gl.bindFramebuffer(gl.FRAMEBUFFER, pingFramebuffer);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            pingTexture2D,
            0
        );
        gl.framebufferRenderbuffer(
            gl.FRAMEBUFFER,
            gl.DEPTH_ATTACHMENT,
            gl.RENDERBUFFER,
            pingDepthBuffer
        );
        gl.bindFramebuffer(gl.FRAMEBUFFER, pongFramebuffer);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            pongTexture2D,
            0
        );
        gl.framebufferRenderbuffer(
            gl.FRAMEBUFFER,
            gl.DEPTH_ATTACHMENT,
            gl.RENDERBUFFER,
            pongDepthBuffer
        );
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);

        // 初始化图块纹理
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, tileTexture);
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 4096, 4096, 1);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);

        // 配置清空选项
        gl.clearColor(0, 0, 0, 1);
        gl.clearDepth(1);

        // 其他配置
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.depthFunc(gl.LESS);
        // 分离式混合让 alpha 通道按 ONE / ONE_MINUS_SRC_ALPHA 累积，
        // 避免多次叠加后 alpha 被重复乘衰
        gl.blendFuncSeparate(
            gl.SRC_ALPHA,
            gl.ONE_MINUS_SRC_ALPHA,
            gl.ONE,
            gl.ONE_MINUS_SRC_ALPHA
        );

        const data: IContextData = {
            tileProgram: tileProgram.program,
            tileVertShader: tileProgram.vertexShader,
            tileFragShader: tileProgram.fragmentShader,
            backProgram: backProgram.program,
            backVertShader: backProgram.vertexShader,
            backFragShader: backProgram.fragmentShader,
            vertexBuffer,
            instancedBuffer,
            backgroundVertexBuffer: backVertexBuffer,
            overlayBuffer,
            offsetPoolLocation: poolLocation,
            nowFrameLocation: frameLocation,
            tileSamplerLocation: tileSampler,
            backSamplerLocation: backSampler,
            tileTransformLocation: tileTrans,
            backTransformLocation: backTrans,
            backNowFrameLocation: backFrame,
            vertexAttribLocation: vertexAttrib,
            insTilePosAttribLocation: insTilePosAttrib,
            insTexCoordAttribLocation: insTexCoordAttib,
            insTileDataAttribLocation: insTileDataAttrib,
            insTexDataAttribLocation: insTexDataAttib,
            backVertexAttribLocation: backVertex,
            backTexCoordAttribLocation: backTexCoord,
            tileVAO,
            backVAO,
            tileTexture,
            backgroundTexture,

            pingFramebuffer,
            pongFramebuffer,
            pingTexture2D,
            pongTexture2D,
            pingDepthBuffer,
            pongDepthBuffer,

            tileTextureWidth: 4096,
            tileTextureHeight: 4096,
            tileTextureDepth: 1,
            backgroundWidth: 0,
            backgroundHeight: 0,
            backgroundDepth: 0,
            tileTextureMark: Symbol(),
            vertexMark: Symbol()
        };

        return data;
    }

    destroy(): void {
        const gl = this.gl;
        const data = this.contextData;
        if (!data) return;
        gl.deleteBuffer(data.vertexBuffer);
        gl.deleteBuffer(data.instancedBuffer);
        gl.deleteBuffer(data.backgroundVertexBuffer);
        gl.deleteBuffer(data.overlayBuffer);
        gl.deleteProgram(data.tileProgram);
        gl.deleteProgram(data.backProgram);
        gl.deleteShader(data.tileVertShader);
        gl.deleteShader(data.tileFragShader);
        gl.deleteShader(data.backVertShader);
        gl.deleteShader(data.backFragShader);
        gl.deleteTexture(data.tileTexture);
        gl.deleteTexture(data.backgroundTexture);
        for (const entry of this.bgTextureCache.values()) {
            gl.deleteTexture(entry.texture);
        }
        this.bgTextureCache.clear();
        this.activeBgKey = null;
        this.activeBgTexture = null;
        this.pendingBgKey = null;
        gl.deleteTexture(data.pingTexture2D);
        gl.deleteTexture(data.pongTexture2D);
        gl.deleteFramebuffer(data.pingFramebuffer);
        gl.deleteFramebuffer(data.pongFramebuffer);
        gl.deleteRenderbuffer(data.pingDepthBuffer);
        gl.deleteRenderbuffer(data.pongDepthBuffer);
        gl.deleteVertexArray(data.tileVAO);
        gl.deleteVertexArray(data.backVAO);
    }

    //#endregion

    //#region 渲染

    /**
     * 检查指定画布的纹理数组尺寸，需要预先绑定 gl.TEXTURE_2D_ARRAY 纹理
     * @param gl WebGL2 上下文
     * @param data 画布上下文数据
     * @param source 图形源列表
     * @returns 最终贴图尺寸是否改变
     */
    private checkTextureArraySize(
        gl: WebGL2RenderingContext,
        data: IContextData,
        source: ImageBitmap[]
    ): boolean {
        const maxWidth = maxBy(source, v => v.width)?.width ?? 0;
        const maxHeight = maxBy(source, v => v.height)?.height ?? 0;
        const count = source.length;
        if (
            maxWidth !== data.tileTextureWidth ||
            maxHeight !== data.tileTextureHeight ||
            count !== data.tileTextureDepth
        ) {
            gl.texStorage3D(
                gl.TEXTURE_2D_ARRAY,
                1,
                gl.RGBA8,
                maxWidth,
                maxHeight,
                count
            );
            data.tileTextureWidth = maxWidth;
            data.tileTextureHeight = maxHeight;
            data.tileTextureDepth = count;
            this.assetWidth = maxWidth;
            this.assetHeight = maxHeight;
            this.normalizedOffsetPool = this.offsetPool.map(v => v / maxWidth);
            this.needUpdateOffsetPool = true;
            return true;
        } else {
            return false;
        }
    }

    /**
     * 检查指定画布上下文的纹理是否需要更新
     * @param gl WebGL2 上下文
     * @param data 画布上下文数据
     */
    private checkTexture(gl: WebGL2RenderingContext, data: IContextData) {
        if (!this.assetData) return;
        const tile = data.tileTexture;
        const source = this.assetData.sourceList;
        const sourceArray = [...source.values()];
        if (!this.assetData.hasMark(data.tileTextureMark)) {
            // 如果没有标记，那么直接全部重新传递
            this.assetData.unmark(data.tileTextureMark);
            data.tileTextureMark = this.assetData.mark();
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, tile);
            this.checkTextureArraySize(gl, data, sourceArray);
            source.forEach((v, i) => {
                gl.texSubImage3D(
                    gl.TEXTURE_2D_ARRAY,
                    0,
                    0,
                    0,
                    i,
                    v.width,
                    v.height,
                    1,
                    gl.RGBA,
                    gl.UNSIGNED_BYTE,
                    v
                );
            });
            gl.texParameteri(
                gl.TEXTURE_2D_ARRAY,
                gl.TEXTURE_WRAP_S,
                gl.CLAMP_TO_EDGE
            );
            gl.texParameteri(
                gl.TEXTURE_2D_ARRAY,
                gl.TEXTURE_WRAP_T,
                gl.CLAMP_TO_EDGE
            );
            gl.texParameteri(
                gl.TEXTURE_2D_ARRAY,
                gl.TEXTURE_MAG_FILTER,
                gl.NEAREST
            );
            gl.texParameteri(
                gl.TEXTURE_2D_ARRAY,
                gl.TEXTURE_MIN_FILTER,
                gl.NEAREST
            );
        } else {
            const dirty = this.assetData.dirtySince(data.tileTextureMark);
            if (dirty.size === 0) return;
            this.assetData.unmark(data.tileTextureMark);
            data.tileTextureMark = this.assetData.mark();
            clientBaseLogger.warn(10);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, tile);
            const sizeChanged = this.checkTextureArraySize(
                gl,
                data,
                sourceArray
            );
            if (sizeChanged) {
                // 尺寸变化，需要全部重新传递
                source.forEach((v, i) => {
                    gl.texSubImage3D(
                        gl.TEXTURE_2D_ARRAY,
                        0,
                        0,
                        0,
                        i,
                        v.width,
                        v.height,
                        1,
                        gl.RGBA,
                        gl.UNSIGNED_BYTE,
                        v
                    );
                });
            } else {
                // 否则只需要传递标记为脏的图像
                dirty.forEach(v => {
                    const img = source.get(v)!;
                    gl.texSubImage3D(
                        gl.TEXTURE_2D_ARRAY,
                        0,
                        0,
                        0,
                        v,
                        img.width,
                        img.height,
                        1,
                        gl.RGBA,
                        gl.UNSIGNED_BYTE,
                        img
                    );
                });
            }
        }
    }

    /**
     * 检查图块顶点数组是否需要更新
     * @param gl WebGL2 上下文
     * @param data 上下文数据
     */
    private checkTileVertexArray(
        gl: WebGL2RenderingContext,
        data: IContextData
    ) {
        if (!this.assetData) return;
        this.vertex.checkRebuild();
        const hasDirty = this.vertex.hasMark(data.vertexMark);
        if (hasDirty) {
            const dirty = this.vertex.dirtySince(data.vertexMark);
            if (!dirty) return;
        }
        this.vertex.unmark(data.vertexMark);
        data.vertexMark = this.vertex.mark();
        const array = this.vertex.getVertexArray();
        const { instancedBuffer } = data;
        // 更新实例化缓冲区
        gl.bindBuffer(gl.ARRAY_BUFFER, instancedBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, array.tileInstanced, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    /**
     * 传递静态背景图
     * @param gl 画布上下文
     * @param texture 目标纹理数组对象
     * @param source 图像源
     */
    private texStaticBackground(
        gl: WebGL2RenderingContext,
        texture: WebGLTexture,
        source: ImageBitmap
    ): IBackgroundUploadResult {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        const { width: w, height: h } = source;
        gl.texImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            gl.RGBA8,
            w,
            h,
            1,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            0,
            0,
            0,
            w,
            h,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            source
        );
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        return { width: w, height: h, depth: 1, frames: 1 };
    }

    /**
     * 传递动态背景图
     * @param gl 画布上下文
     * @param texture 目标纹理数组对象
     * @param width 图像源宽度
     * @param height 图像源高度
     * @param source 图像源列表，要求图像源尺寸一致
     */
    private texDynamicBackground(
        gl: WebGL2RenderingContext,
        texture: WebGLTexture,
        width: number,
        height: number,
        source: ImageBitmap[]
    ): IBackgroundUploadResult {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        const w = width;
        const h = height;
        const depth = source.length;
        gl.texImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            gl.RGBA8,
            w,
            h,
            depth,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        source.forEach((v, i) => {
            gl.texSubImage3D(
                gl.TEXTURE_2D_ARRAY,
                0,
                0,
                0,
                i,
                v.width,
                v.height,
                1,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                v
            );
        });
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        return { width: w, height: h, depth, frames: depth };
    }

    /**
     * 按当前图块缩放策略将图块背景的贴图像素尺寸换算为逻辑渲染尺寸，使高清地砖与图层图块保持一致比例
     */
    private resolveTileBackgroundSize(
        width: number,
        height: number
    ): [number, number] {
        const larger =
            this.tileTestMode === MapTileSizeTestMode.WidthOrHeight
                ? width > this.cellWidth || height > this.cellHeight
                : width > this.cellWidth && height > this.cellHeight;
        const mode = larger
            ? this.tileMinifyBehavior
            : this.tileMagnifyBehavior;
        switch (mode) {
            case MapTileBehavior.FitToSize:
                return [this.cellWidth, this.cellHeight];
            case MapTileBehavior.FitWidth:
                return [this.cellWidth, (height * this.cellWidth) / width];
            case MapTileBehavior.FitHeight:
                return [(width * this.cellHeight) / height, this.cellHeight];
            case MapTileBehavior.KeepSize:
                return [width, height];
        }
    }

    /**
     * 更新背景图的顶点数组。如果使用了图片尺寸作为渲染尺寸，则使用 `width` `height` 参数，
     * 否则使用 `this.backRenderWidth` 和 `this.backRenderHeight`
     * @param gl WebGL2 上下文
     * @param data 上下文数据
     * @param width 图片宽度
     * @param height 图片高度
     */
    private updateBackgroundVertex(
        gl: WebGL2RenderingContext,
        data: IContextData,
        width: number,
        height: number
    ) {
        let baseW: number;
        let baseH: number;
        if (!this.backUseImageSize) {
            baseW = this.backRenderWidth;
            baseH = this.backRenderHeight;
        } else if (
            this.backgroundType === BackgroundType.Tile &&
            width > 0 &&
            height > 0
        ) {
            [baseW, baseH] = this.resolveTileBackgroundSize(width, height);
        } else {
            baseW = width;
            baseH = height;
        }
        const w = baseW * this.backScale;
        const h = baseH * this.backScale;
        if (
            w === 0 ||
            h === 0 ||
            this.renderWidth === 0 ||
            this.renderHeight === 0
        ) {
            return;
        }
        const mapRenderWidth = this.mapWidth * this.cellWidth;
        const mapRenderHeight = this.mapHeight * this.cellHeight;
        const vx = mapRenderWidth / w;
        const vy = mapRenderHeight / h;
        const arr = this.backgroundVertex;
        const left = -1;
        const right = (mapRenderWidth / this.renderWidth) * 2 - 1;
        // WebGL2 NDC 纵轴向上：地图顶边 (y=0) 位于 +1，底边 (y=mapHeight) 向下延伸
        const top = 1;
        const bottom = 1 - (mapRenderHeight / this.renderHeight) * 2;
        // 左下角
        arr[0] = left;
        arr[1] = bottom;
        arr[2] = 0;
        arr[3] = vy;
        // 右下角
        arr[4] = right;
        arr[5] = bottom;
        arr[6] = vx;
        arr[7] = vy;
        // 左上角
        arr[8] = left;
        arr[9] = top;
        arr[10] = 0;
        arr[11] = 0;
        // 右上角
        arr[12] = right;
        arr[13] = top;
        arr[14] = vx;
        arr[15] = 0;
        gl.bindBuffer(gl.ARRAY_BUFFER, data.backgroundVertexBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    /**
     * 使用静态图片作为背景
     * @param gl WebGL2 上下文
     * @param texture 目标纹理数组对象
     * @param renderable 可渲染对象
     */
    private async useStaticBackground(
        gl: WebGL2RenderingContext,
        texture: WebGLTexture,
        renderable: ITextureRenderable
    ): Promise<IBackgroundUploadResult> {
        const { rect, source } = renderable;
        const { x, y, w, h } = rect;
        if (
            source.width === w &&
            source.height === h &&
            source instanceof ImageBitmap
        ) {
            // 如果图块的纹理直接就是整个图像源，那么直接传递，就不需要再创建位图了
            return this.texStaticBackground(gl, texture, source);
        }
        // 否则需要单独创建位图，上传完成后及时释放临时位图
        const image = await createImageBitmap(source, x, y, w, h);
        const result = this.texStaticBackground(gl, texture, image);
        image.close();
        return result;
    }

    /**
     * 使用动态图片作为背景
     * @param gl WebGL2 上下文
     * @param texture 目标纹理数组对象
     * @param renderable 可渲染对象列表
     */
    private async useDynamicBackground(
        gl: WebGL2RenderingContext,
        texture: WebGLTexture,
        renderable: ITextureRenderable[]
    ): Promise<IBackgroundUploadResult | null> {
        if (renderable.length === 0) {
            // 纹理不包含动画可渲染数据
            clientBaseLogger.error(6);
            return null;
        }
        const { w, h } = renderable[0].rect;
        if (renderable.some(v => v.rect.w !== w || v.rect.h !== h)) {
            // 如果纹理每帧尺寸不一致
            clientBaseLogger.error(7);
            return null;
        }
        const images = await Promise.all(
            renderable.map(v => {
                const { x, y, w, h } = v.rect;
                return createImageBitmap(v.source, x, y, w, h);
            })
        );
        const result = this.texDynamicBackground(gl, texture, w, h, images);
        for (const image of images) {
            image.close();
        }
        return result;
    }

    /**
     * 使用图块作为背景，当绑定过 VAO 与纹理后再调用此方法
     * @param gl 画布上下文
     * @param texture 目标纹理数组对象
     * @param tile 使用的背景图块
     */
    private useTileBackground(
        gl: WebGL2RenderingContext,
        texture: WebGLTexture,
        tile: number
    ): Promise<IBackgroundUploadResult | null> {
        // 图块背景
        const tex = this.manager.getTile(tile);
        if (!tex) {
            // 图块不存在
            clientBaseLogger.error(5);
            return Promise.resolve(null);
        }
        if (tex.frames === 1) {
            // 对于一帧图块，只需要传递一个纹理
            if (tex.tileType === TileType.Autotile) {
                const renderable = this.autotile.render(tex, 0b1111_1111)!;
                return this.useStaticBackground(gl, texture, renderable);
            } else {
                return this.useStaticBackground(
                    gl,
                    texture,
                    tex.texture.render()
                );
            }
        } else {
            // 多帧图块
            if (tex.tileType === TileType.Autotile) {
                const gen = this.autotile.renderAnimated(tex, 0b1111_1111);
                return this.useDynamicBackground(gl, texture, [...gen]);
            } else {
                const gen = this.tileAnimater.once(tex.texture, tex.frames);
                return this.useDynamicBackground(gl, texture, [...gen]);
            }
        }
    }

    private async checkBackground(
        gl: WebGL2RenderingContext,
        data: IContextData
    ) {
        if (!this.backgroundDirty || this.backgroundPending) return;
        const targetType = this.backgroundType;
        const targetTile = this.tileBack;
        const targetStatic = this.staticBack;
        const targetDynamic = this.dynamicBack;
        const targetKey = this.resolveCurrentBgKey();
        if (targetKey !== null && this.tryUseCachedBackground(targetKey)) {
            return;
        }
        this.backgroundDirty = false;
        this.backgroundPending = true;
        this.pendingBgKey = targetKey;

        const targetTexture =
            targetKey !== null ? gl.createTexture() : data.backgroundTexture;
        let uploaded: IBackgroundUploadResult | null = null;
        switch (targetType) {
            case BackgroundType.Tile: {
                uploaded = await this.useTileBackground(
                    gl,
                    targetTexture,
                    targetTile
                );
                break;
            }
            case BackgroundType.Static: {
                if (targetStatic) {
                    uploaded = await this.useStaticBackground(
                        gl,
                        targetTexture,
                        targetStatic
                    );
                }
                break;
            }
            case BackgroundType.Dynamic: {
                if (targetDynamic) {
                    uploaded = await this.useDynamicBackground(
                        gl,
                        targetTexture,
                        targetDynamic
                    );
                }
                break;
            }
        }

        if (uploaded) {
            this.applyBackgroundTexParams(gl, targetTexture);
            if (targetKey !== null) {
                this.storeCachedBackground(targetKey, {
                    texture: targetTexture,
                    ...uploaded
                });
            }
            const currentKey = this.resolveCurrentBgKey();
            const stillCurrent =
                targetKey !== null
                    ? currentKey === targetKey
                    : this.backgroundType === BackgroundType.Dynamic &&
                      this.dynamicBack === targetDynamic;
            if (stillCurrent) {
                this.activeBgKey = targetKey;
                this.activeBgTexture =
                    targetKey !== null ? targetTexture : null;
                data.backgroundWidth = uploaded.width;
                data.backgroundHeight = uploaded.height;
                data.backgroundDepth = uploaded.depth;
                this.backgroundFrameCount = uploaded.frames;
                this.updateBackgroundVertex(
                    gl,
                    data,
                    uploaded.width,
                    uploaded.height
                );
                this.updateRequired = true;
            }
        } else if (targetKey !== null) {
            gl.deleteTexture(targetTexture);
        }

        this.backgroundPending = false;
        this.pendingBgKey = null;
        if (this.backgroundDirty) {
            void this.checkBackground(gl, data);
        }
    }

    render(): IMapRenderResult {
        const gl = this.gl;
        const data = this.contextData;
        if (!this.assetData) {
            clientBaseLogger.error(3);
            return {
                canvas: this.canvas,
                area: { blockList: [], dirty: [], render: [] }
            };
        }

        const {
            backVAO,
            backProgram,
            backNowFrameLocation,
            backTransformLocation,
            backgroundTexture,
            tileVAO,
            tileProgram,
            tileTexture,
            instancedBuffer,
            overlayBuffer,
            offsetPoolLocation,
            nowFrameLocation,
            tileTransformLocation,
            insTilePosAttribLocation: tilePos,
            insTexCoordAttribLocation: texCoord,
            insTileDataAttribLocation: tileData,
            insTexDataAttribLocation: texData,
            pingFramebuffer,
            pongFramebuffer,
            pingTexture2D,
            pongTexture2D
        } = data;

        // 图层检查
        this.vertex.checkRebuild();

        // 数据检查
        this.checkTexture(gl, data);
        this.checkTileVertexArray(gl, data);

        const area = this.viewport.getRenderArea();
        area.blockList.forEach(v => {
            if (v.data.dirty) {
                this.vertex.updateBlockCache(v);
            }
            if (v.data.renderDirty) {
                v.data.render();
            }
        });
        this.vertex.renderDynamic();

        if (area.dirty.length > 0) {
            // 如果需要更新顶点数组...
            const array = this.vertex.getVertexArray();
            gl.bindBuffer(gl.ARRAY_BUFFER, instancedBuffer);
            area.dirty.forEach(v => {
                gl.bufferSubData(
                    gl.ARRAY_BUFFER,
                    // float32 需要 * 4
                    v.startIndex * INSTANCED_COUNT * 4,
                    array.tileInstanced,
                    v.startIndex * INSTANCED_COUNT,
                    v.count * INSTANCED_COUNT
                );
            });
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
        }

        gl.viewport(
            this.viewportX,
            this.viewportY,
            this.viewportWidth,
            this.viewportHeight
        );

        // 不透明遍必须写深度，覆盖层的遮挡完全依赖这一次写入
        gl.depthMask(true);

        // 有启用的效果时先把场景画进 ping，效果需要读取整幅画面才能处理
        const postEffects = this.postEffects.filter(v => v.enabled);

        if (postEffects.length > 0) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, pingFramebuffer);
        } else {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        // 背景
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(backProgram);
        if (this.needUpdateBackgroundFrame) {
            gl.uniform1f(backNowFrameLocation, this.backgroundFrame);
        }
        if (this.needUpdateTransform) {
            gl.uniformMatrix3fv(
                backTransformLocation,
                false,
                this.transform.mat
            );
        }
        gl.bindTexture(
            gl.TEXTURE_2D_ARRAY,
            this.activeBgTexture ?? backgroundTexture
        );
        gl.bindVertexArray(backVAO);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindVertexArray(null);

        // 图块
        gl.useProgram(tileProgram);
        if (this.needUpdateOffsetPool) {
            gl.uniform1fv(offsetPoolLocation, this.normalizedOffsetPool);
        }
        if (this.needUpdateFrameCounter) {
            gl.uniform1f(nowFrameLocation, this.frameCounter);
        }
        if (this.needUpdateTransform) {
            gl.uniformMatrix3fv(
                tileTransformLocation,
                false,
                this.transform.mat
            );
        }
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, tileTexture);
        gl.bindVertexArray(tileVAO);

        // 由于 WebGL2 没有 glDrawArraysInstancedBaseInstance，只能每次渲染的时候临时修改 VBO 读取方式
        const stride = INSTANCED_COUNT * 4;
        const dynamicStart = this.vertex.dynamicStart;
        gl.bindBuffer(gl.ARRAY_BUFFER, instancedBuffer);
        area.render.forEach(v => {
            // 动态图块改由覆盖层绘制，这里把动态尾部裁掉避免重复绘制
            const end = Math.min(v.endIndex, dynamicStart);
            const count = end - v.startIndex;
            if (count <= 0) return;
            const s = v.startIndex * INSTANCED_COUNT * 4;
            const o1 = s + 0;
            const o2 = o1 + 4 * 4;
            const o3 = o2 + 4 * 4;
            const o4 = o3 + 4 * 4;
            gl.vertexAttribPointer(tilePos, 4, gl.FLOAT, false, stride, o1);
            gl.vertexAttribPointer(texCoord, 4, gl.FLOAT, false, stride, o2);
            gl.vertexAttribPointer(tileData, 4, gl.FLOAT, false, stride, o3);
            gl.vertexAttribPointer(texData, 4, gl.FLOAT, false, stride, o4);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        });

        // 覆盖层最后画，它依赖不透明遍已经写入的深度做遮挡
        let overlayCount = this.vertex.getOverlayCount();
        if (this.vertex.isOverlayDirty()) {
            // 顶点数组已在上传前 flush，这里只把结果排序并组装成暂存数组
            const overlayArray = this.vertex.getOverlayArray();
            overlayCount = this.vertex.getOverlayCount();
            if (overlayCount > 0) {
                // 只上传已组装的实例数量，暂存数组尾部可能还留着上一次的残留
                gl.bindBuffer(gl.ARRAY_BUFFER, overlayBuffer);
                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    overlayArray.subarray(0, overlayCount * INSTANCED_COUNT),
                    gl.DYNAMIC_DRAW
                );
            }
        }

        // 没有覆盖层条目时跳过整段绘制，避免无意义的缓冲区绑定
        if (overlayCount > 0) {
            // 关闭深度写入：覆盖层彼此靠提交顺序混合，写深度会裁掉后提交的同深度面
            gl.depthMask(false);
            gl.bindBuffer(gl.ARRAY_BUFFER, overlayBuffer);
            // WebGL2 没有 baseInstance，每次绘制都要重设四个实例属性指针
            gl.vertexAttribPointer(tilePos, 4, gl.FLOAT, false, stride, 0);
            gl.vertexAttribPointer(texCoord, 4, gl.FLOAT, false, stride, 4 * 4);
            gl.vertexAttribPointer(tileData, 4, gl.FLOAT, false, stride, 8 * 4);
            gl.vertexAttribPointer(texData, 4, gl.FLOAT, false, stride, 12 * 4);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, overlayCount);
            // 恢复深度写入，避免污染下一帧的不透明遍与后处理链
            gl.depthMask(true);
        }

        gl.bindVertexArray(null);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);

        // Post effects
        // 场景已经渲染进 ping 帧缓冲，因此第一个效果读取 ping 的颜色纹理
        let inputTextrue = pingTexture2D;
        let outputFBO: WebGLFramebuffer | null = pongFramebuffer;

        postEffects.forEach((v, i, a) => {
            if (i === a.length - 1) {
                // 最后一个效果直接写默认帧缓冲上屏，不再多一次拷贝
                v.render(gl, inputTextrue, null, data);
                return;
            }
            // 读写必须落在不同帧缓冲上，否则会形成读自己正在写的纹理的反馈环
            v.render(gl, inputTextrue, outputFBO, data);
            if (outputFBO === pingFramebuffer) {
                inputTextrue = pingTexture2D;
                outputFBO = pongFramebuffer;
            } else {
                inputTextrue = pongTexture2D;
                outputFBO = pingFramebuffer;
            }
        });

        // 清空更新状态标识
        this.updateRequired = false;
        this.needUpdateFrameCounter = false;
        this.needUpdateBackgroundFrame = false;
        this.needUpdateTransform = false;
        this.needUpdateOffsetPool = false;
        this.vertex.renderDynamic();

        return { canvas: this.canvas, area };
    }

    //#endregion

    //#region 地图处理

    /**
     * 更新指定图层的指定区域
     * @param layer 更新的图层
     * @param x 左上角横坐标
     * @param y 左上角纵坐标
     * @param w 区域宽度
     * @param h 区域高度
     */
    updateLayerArea(
        layer: IMapLayer,
        x: number,
        y: number,
        w: number,
        h: number
    ) {
        this.vertex.updateArea(layer, x, y, w, h);
        this.updateRequired = true;
    }

    /**
     * 更新指定图层的指定图块
     * @param layer 更新的图层
     * @param block 更新为的图块
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    updateLayerBlock(layer: IMapLayer, block: number, x: number, y: number) {
        this.vertex.updateBlock(layer, block, x, y);
        this.updateRequired = true;
    }

    updateLayerBlockAlpha(
        layer: IMapLayer,
        x: number,
        y: number,
        alpha: number
    ) {
        this.vertex.setStaticAlpha(layer, x, y, layer.visible ? alpha : 0);
        this.updateRequired = true;
    }

    updateLayerVisible(layer: IMapLayer) {
        this.vertex.updateArea(layer, 0, 0, layer.width, layer.height);
        for (const [index, alpha] of layer.iterateBlockAlphas()) {
            const { x, y } = layer.indexer.locator(index);
            this.vertex.setStaticAlpha(layer, x, y, layer.visible ? alpha : 0);
        }
        this.updateRequired = true;
    }

    getBlockStatus(
        layer: IMapLayer,
        x: number,
        y: number
    ): IBlockStatus | null {
        if (x < 0 || y < 0 || x > this.mapWidth || y > this.mapHeight) {
            return null;
        }
        return new StaticBlockStatus(layer, this.vertex, x, y);
    }

    //#endregion

    //#region 移动图块处理

    /**
     * 扩大移动数组
     */
    private expandOverlay() {
        const start = this.overlayCount;
        this.overlayCount *= 2;
        this.vertex.expandOverlay(this.overlayCount);
        this.overlayIndexPool.push(
            // 翻转数组是因为这样的话内容会优先取到低索引的内容，更容易优化
            ...Array.from({ length: start }, (_, i) => i + start).reverse()
        );
    }

    /**
     * 减小移动数组
     */
    private reduceOverlay() {
        const half = Math.round(this.overlayCount / 2);
        if (half < OVERLAY_RESERVE) return;
        for (const moving of this.overlayBlocks) {
            if (moving.index >= half) return;
        }
        this.vertex.reduceOverlay(half);
    }

    /**
     * 申请移动索引
     * @returns 移动索引
     */
    private requireOverlayIndex(): number {
        if (this.overlayIndexPool.length === 0) {
            this.expandOverlay();
        }
        const half = Math.max(
            Math.round(this.overlayCount / 2),
            OVERLAY_RESERVE
        );
        if (this.overlayIndexPool.length < half) {
            this.lastExpandTime = this.getTimestamp();
        }
        return this.overlayIndexPool.pop()!;
    }

    /**
     * 退回移动索引
     * @param index 退回的索引
     */
    private returnOverlayIndex(index: number) {
        this.overlayIndexPool.push(index);
    }

    addOverlayBlock(
        layer: IMapLayer,
        block: number | IMaterialFramedData,
        x: number,
        y: number
    ): IOverlayBlock {
        let texture: IMaterialFramedData;
        let tile: number;
        if (typeof block === 'number') {
            texture = this.manager.getTile(block)!;
            tile = block;
        } else {
            if (!this.manager.assetContainsTexture(block.texture)) {
                clientBaseLogger.error(4);
            }
            if (this.getOffsetIndex(block.offset) === -1) {
                clientBaseLogger.error(11);
            }
            texture = block;
            tile = -1;
        }
        const overlay = this.createOverlayBlock(layer, 1, texture, tile);
        overlay.setPos(x, y);
        this.vertex.updateOverlay(overlay, true);
        this.requestUpdate();
        return overlay;
    }

    createOverlayBlock(
        layer: IMapLayer,
        priority: number,
        texture: IMaterialFramedData,
        tile: number
    ): IOverlayBlock {
        const index = this.requireOverlayIndex();
        const block = new OverlayBlock(
            layer,
            priority,
            index,
            texture,
            tile,
            this
        );
        this.overlayBlocks.add(block);
        this.overlayIndexMap.set(index, block);
        return block;
    }

    getOverlayBlocks(): Set<IOverlayBlock> {
        return this.overlayBlocks;
    }

    getOverlayBlockByIndex(index: number): IOverlayBlock | null {
        return this.overlayIndexMap.get(index) ?? null;
    }

    deleteOverlayBlock(block: IOverlayBlock): void {
        if (!this.overlayBlocks.has(block)) return;
        this.returnOverlayIndex(block.index);
        this.overlayBlocks.delete(block);
        this.overlayIndexMap.delete(block.index);
        this.vertex.deleteOverlay(block);
        this.requestUpdate();
    }

    deleteOverlayBlockByIndex(index: number): void {
        const block = this.overlayIndexMap.get(index);
        if (!block) return;
        this.deleteOverlayBlock(block);
    }

    //#endregion

    //#region 其他方法

    useExcitation(excitation: IExcitation<number> | null): void {
        if (this.exciteController) {
            this.exciteController.revoke();
        }
        if (this.excitation) {
            this.excitation.remove(this);
        }
        this.excitation = excitation;
        if (excitation) {
            this.exciteController = excitation.add(this);
        }
    }

    getTimestamp(): number {
        return this.excitation?.payload() ?? 0;
    }

    excited(payload: number) {
        // 移动数组
        const expandDT = payload - this.lastExpandTime;
        if (expandDT > OVERLAY_TOLERANCE * 1000) {
            this.reduceOverlay();
            this.lastExpandTime = payload;
        }

        // 背景
        const backgroundDT = payload - this.backLastFrame;
        if (backgroundDT > this.backFrameSpeed) {
            this.backgroundFrame++;
            this.backgroundFrame %= this.backgroundFrameCount;
            this.backLastFrame = payload;
            this.needUpdateBackgroundFrame = true;
        }

        // 地图帧动画
        const frameDT = payload - this.lastFrameTime;
        if (frameDT > this.frameSpeed) {
            this.lastFrameTime = payload;
            this.frameCounter++;
            this.needUpdateFrameCounter = true;
        }
    }

    updateTransform(): void {
        this.needUpdateTransform = true;
    }

    requestUpdate(): void {
        this.updateRequired = true;
    }

    needUpdate(): boolean {
        const assetDirty =
            this.assetData !== null &&
            (!this.assetData.hasMark(this.contextData.tileTextureMark) ||
                this.assetData.dirtySince(this.contextData.tileTextureMark)
                    .size > 0);
        return (
            this.updateRequired ||
            this.needUpdateFrameCounter ||
            this.needUpdateBackgroundFrame ||
            this.needUpdateTransform ||
            this.vertex.dynamicRenderDirty ||
            this.vertex.isOverlayDirty() ||
            this.needUpdateOffsetPool ||
            assetDirty
        );
    }

    //#endregion
}

class RendererLayerStateHook implements Partial<IGameMapHooks> {
    constructor(readonly renderer: MapRenderer) {}

    onChangeBackground(): void {
        this.renderer.syncMapBackground();
    }

    onUpdateImages(): void {
        this.renderer.syncMapBackground();
    }

    onResizeLayer(): void {
        this.renderer.resizeLayer();
    }

    onUpdateLayer(): void {
        this.renderer.updateLayerList();
    }
}

class RendererLayerHook implements Partial<IMapLayerHooks> {
    constructor(
        readonly renderer: MapRenderer,
        readonly layer: IMapLayer
    ) {}

    onUpdateArea(x: number, y: number, width: number, height: number): void {
        this.renderer.updateLayerArea(this.layer, x, y, width, height);
    }

    onUpdateBlock(block: number, x: number, y: number): void {
        this.renderer.updateLayerBlock(this.layer, block, x, y);
    }

    onUpdateBlockAlpha(x: number, y: number, alpha: number): void {
        this.renderer.updateLayerBlockAlpha(this.layer, x, y, alpha);
    }

    onUpdateVisible(): void {
        this.renderer.updateLayerVisible(this.layer);
    }
}
