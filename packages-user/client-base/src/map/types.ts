import {
    IDirtyMark,
    IDirtyTracker,
    IHookable,
    IHookBase,
    ITileLocator
} from '@motajs/common';
import {
    CanvasStyle,
    Font,
    IRenderItem,
    IRenderItemBaseHooks,
    ITextureRenderable,
    ITransformUpdatable,
    SizedCanvasImageSource,
    Transform
} from '@motajs/render';
import {
    IAutotileProcessor,
    IMaterialFramedData,
    ITextureManager,
    ITrackedAssetData
} from '@user/client-base';
import { IGameMap, IMapLayer } from '@user/data-base';
import {
    ExcitationCurve,
    ExcitationCurve2D,
    IExcitable,
    IExcitation
} from '@motajs/animate';
import { BaseProps, TagDefine } from '@motajs/render-vue';

//#region 枚举值

export const enum MapBackgroundRepeat {
    /** 直接重复 */
    Repeat,
    /** 重复，但镜像 */
    RepeatMirror,
    /** 超出范围的使用边缘像素 */
    ClampToEdge
}

export const enum MapTileBehavior {
    /** 适应到格子尺寸，宽高会被设置为格子尺寸，如果比例不对会被拉伸 */
    FitToSize,
    /** 保持图块尺寸，具体渲染位置会受到对齐属性的影响 */
    KeepSize,
    /** 按比例缩放使宽度与格子宽度一致，高度按原始宽高比缩放，竖直位置受 `tileAlignY` 影响 */
    FitWidth,
    /** 按比例缩放使高度与格子高度一致，宽度按原始宽高比缩放，水平位置受 `tileAlignX` 影响 */
    FitHeight
}

export const enum MapTileSizeTestMode {
    /** 只要宽度或高度有一个大于格子，那么就视为超出格子大小，会执行图块缩小行为 */
    WidthOrHeight,
    /** 当宽度和高度都大于格子宽度和高度时，才视为超出格子大小，执行图块缩小行为 */
    WidthAndHeight
}

export const enum MapTileAlign {
    /** 对于水平对齐，表示与格子左侧对齐；对于竖直对齐，表示与格子上侧对齐 */
    Start,
    /** 对于水平对齐，表示与格子左右居中对齐；对于竖直对齐，表示与格子上下居中对齐 */
    Center,
    /** 对于水平对齐，表示与格子右侧对齐；对于竖直对齐，表示与格子下侧对齐 */
    End
}

//#endregion

//#region 渲染配置

export interface IMapBackgroundConfig {
    /** 是否使用图片大小作为背景图渲染大小，如果是 `false`，则使用 `renderWidth` `renderHeight` 作为渲染大小 */
    readonly useImageSize: boolean;
    /** 背景图渲染宽度，即要画多宽，单位像素 */
    readonly renderWidth: number;
    /** 背景图渲染高度，即要画多高，单位像素 */
    readonly renderHeight: number;
    /** 背景图等比缩放倍率，默认为 1 */
    readonly scale: number;
    /** 背景图在水平方向上的重复方式 */
    readonly repeatX: MapBackgroundRepeat;
    /** 背景图在竖直方向上的重复方式 */
    readonly repeatY: MapBackgroundRepeat;
    /** 动态背景图每帧的时长 */
    readonly frameSpeed: number;
}

export interface IMapRenderConfig {
    /** 当图块比格子大时，图块应该如何渲染 */
    readonly minBehavior: MapTileBehavior;
    /** 当图块比格子小时，图块应该如何渲染 */
    readonly magBehavior: MapTileBehavior;
    /** 当图块与格子大小不匹配时，图块水平对齐方式 */
    readonly tileAlignX: MapTileAlign;
    /** 当图块与格子大小不匹配时，图块竖直对齐方式 */
    readonly tileAlignY: MapTileAlign;
    /** 图块与网格判断大小的方式 */
    readonly tileTestMode: MapTileSizeTestMode;
    /** 帧动画时长 */
    readonly frameSpeed: number;
}

export interface IContextData {
    /** 图块程序 */
    readonly tileProgram: WebGLProgram;
    /** 背景程序 */
    readonly backProgram: WebGLProgram;
    /** 图块顶点着色器 */
    readonly tileVertShader: WebGLShader;
    /** 图块片段着色器 */
    readonly tileFragShader: WebGLShader;
    /** 背景顶点着色器 */
    readonly backVertShader: WebGLShader;
    /** 背景片段着色器 */
    readonly backFragShader: WebGLShader;
    /** 偏移池 uniform 地址 */
    readonly offsetPoolLocation: WebGLUniformLocation;
    /** 当前帧 uniform 地址 */
    readonly nowFrameLocation: WebGLUniformLocation;
    /** 图块采样器 uniform 地址 */
    readonly tileSamplerLocation: WebGLUniformLocation;
    /** 图块变换矩阵 uniform 地址 */
    readonly tileTransformLocation: WebGLUniformLocation;
    /** 背景采样器 uniform 地址 */
    readonly backSamplerLocation: WebGLUniformLocation;
    /** 背景变换矩阵 uniform 地址 */
    readonly backTransformLocation: WebGLUniformLocation;
    /** 背景图当前帧数 uniform 地址 */
    readonly backNowFrameLocation: WebGLUniformLocation;
    /** 顶点数组输入 */
    readonly vertexAttribLocation: number;
    /** 图块坐标输入 */
    readonly insTilePosAttribLocation: number;
    /** 图块纹理坐标输入 */
    readonly insTexCoordAttribLocation: number;
    /** 图块数据输入 */
    readonly insTileDataAttribLocation: number;
    /** 图块当前帧数输入 */
    readonly insTexDataAttribLocation: number;
    /** 背景顶点数组输入 */
    readonly backVertexAttribLocation: number;
    /** 背景纹理数组输入 */
    readonly backTexCoordAttribLocation: number;
    /** 顶点数组 */
    readonly vertexBuffer: WebGLBuffer;
    /** 实例化数据数组 */
    readonly instancedBuffer: WebGLBuffer;
    /** 背景顶点数组 */
    readonly backgroundVertexBuffer: WebGLBuffer;
    /** 覆盖层实例化数据数组 */
    readonly overlayBuffer: WebGLBuffer;
    /** 图块纹理对象 */
    readonly tileTexture: WebGLTexture;
    /** 背景纹理对象 */
    readonly backgroundTexture: WebGLTexture;
    /** 图块程序的 VAO */
    readonly tileVAO: WebGLVertexArrayObject;
    /** 背景程序的 VAO */
    readonly backVAO: WebGLVertexArrayObject;

    /** 第一个 framebuffer */
    readonly pingFramebuffer: WebGLFramebuffer;
    /** 第二个 framebuffer */
    readonly pongFramebuffer: WebGLFramebuffer;
    /** 第一个 texture2D */
    readonly pingTexture2D: WebGLTexture;
    /** 第二个 texture2D */
    readonly pongTexture2D: WebGLTexture;
    /** 第一个 framebuffer 的深度缓冲 */
    readonly pingDepthBuffer: WebGLRenderbuffer;
    /** 第二个 framebuffer 的深度缓冲 */
    readonly pongDepthBuffer: WebGLRenderbuffer;

    /** 当前画布的图块纹理宽度 */
    tileTextureWidth: number;
    /** 当前画布的图块纹理高度 */
    tileTextureHeight: number;
    /** 当前画布的图块纹理深度 */
    tileTextureDepth: number;
    /** 当前画布的背景纹理宽度 */
    backgroundWidth: number;
    /** 当前画布的背景纹理高度 */
    backgroundHeight: number;
    /** 当前画布的背景纹理深度 */
    backgroundDepth: number;

    /** 图块纹理的脏标记 */
    tileTextureMark: IDirtyMark;
    /** 顶点数组的脏标记 */
    vertexMark: IDirtyMark;
}

//#endregion

//#region 图块状态

export interface IBlockStatus {
    /** 图块所属图层 */
    readonly layer: IMapLayer;

    /**
     * 设置图块的不透明度。静态图块设置小于 1 的不透明度会自动提升为覆盖层图块，
     * 覆盖层图块设置为 1 不会降级回静态层。
     * @param alpha 图块不透明度
     */
    setAlpha(alpha: number): void;

    /**
     * 获取图块的不透明度
     */
    getAlpha(): number;

    /**
     * 使用全局帧动画
     */
    useGlobalFrame(): void;

    /**
     * 使用指定的动画帧数，传入第几帧图块就画第几帧，超过最大帧数会自动取模
     * @param frame 第几帧
     */
    useSpecifiedFrame(frame: number): void;

    /**
     * 获取动画帧数，-1 表示使用全局帧动画，非负整数表示图块是第几帧
     */
    getFrame(): number;
}

export interface IOverlayBlock extends IBlockStatus {
    /** 所属图层 */
    readonly layer: IMapLayer;
    /** 同一排序位置时的绘制优先级，数值小的先绘制，显示在优先级更高者的下面 */
    readonly priority: number;
    /** 覆盖层实例数组索引，由渲染器分配并保证唯一 */
    readonly index: number;
    /** 横坐标，可为小数 */
    readonly x: number;
    /** 纵坐标，可为小数 */
    readonly y: number;
    /** 图块使用的纹理 */
    readonly texture: IMaterialFramedData;
    /** 所属的地图渲染器 */
    readonly renderer: IMapRenderer;

    /**
     * 设置图块的不透明度。覆盖层图块设置为 1 时仍留在覆盖层，
     * 不会自动降级回静态层。
     * @param alpha 目标不透明度
     */
    setAlpha(alpha: number): void;

    /**
     * 直接设置图块的位置，可以填写小数
     * @param x 目标横坐标
     * @param y 目标纵坐标
     */
    setPos(x: number, y: number): void;

    /**
     * 设置此移动图块使用的贴图，最好预先打包至图集中，否则动态重建图集会很耗时间
     * @param texture 贴图对象
     */
    setTexture(texture: IMaterialFramedData): void;

    /**
     * 使用图块默认帧数（如果图块存在的话）
     */
    useDefaultFrame(): void;

    /**
     * 摧毁这个移动图块对象，之后不会再显示到画面上
     */
    destroy(): void;

    /**
     * 把覆盖层实例数据写回目标静态图块，重算静态纵坐标与位置，
     * 删除当前覆盖层图块并释放索引，图块数据由调用方维护。
     * @param layer 目标图块所属的图层
     * @param x 目标图块横坐标
     * @param y 目标图块纵坐标
     */
    toStatic(layer: IMapLayer, x: number, y: number): void;
}

export interface IRenderBlockMover extends IExcitable<number> {
    /**
     * 绑定要移动的覆盖层图块
     * @param block 要移动的覆盖层图块
     */
    bind(block: IOverlayBlock): void;

    /**
     * 沿直线移动到目标点
     * @param x 目标横坐标，可以填小数
     * @param y 目标纵坐标，可以填小数
     * @param timing 移动的速率曲线，默认为匀速移动
     */
    lineTo(
        x: number,
        y: number,
        time: number,
        timing?: ExcitationCurve
    ): Promise<this>;

    /**
     * 按照指定曲线移动，使用绝对模式，即 `curve` 输出值就是图块当前位置
     * @param curve 移动曲线，接收完成度作为参数，输出图块应该在的位置
     * @param timing 移动的速率曲线，默认为匀速移动
     */
    moveAs(
        curve: ExcitationCurve2D,
        time: number,
        timing?: ExcitationCurve
    ): Promise<this>;

    /**
     * 按照指定曲线移动，使用相对模式，即 `curve` 输出值与原始坐标相加得到当前位置
     * @param curve 移动曲线，接收完成度作为参数，输出图块应该在的位置
     * @param timing 移动的速率曲线，默认为匀速移动
     */
    moveRelative(
        curve: ExcitationCurve2D,
        time: number,
        timing?: ExcitationCurve
    ): Promise<this>;

    /**
     * 立刻结束当前移动
     * @param keep 图块保持在当前移动的位置（true）还是瞬移到目标位置（false），默认为后者
     */
    endMoving(keep?: boolean): void;
}

//#endregion

//#region 地图渲染器

export interface IMapRendererPostEffect {
    /** 当前后处理对象是否启用 */
    readonly enabled: boolean;

    /**
     * 启用此后处理对象
     */
    enable(): void;

    /**
     * 禁用此后处理对象
     */
    disable(): void;

    /**
     * 初始化渲染器效果对象，一般是编译着色器、准备数据缓冲区等
     * @param gl WebGL2 画布上下文
     * @param data 地图渲染的上下文数据
     */
    init(gl: WebGL2RenderingContext, data: IContextData): void;

    /**
     * 渲染效果对象，将内容渲染到输出 FBO 上，不建议使用 `gl.viewport` 切换渲染区域，因为在调用此方法时已经处理完毕了。
     * 需要自行绑定输出 FBO 和输入纹理、缓冲区清空等内容。
     * @param gl WebGL2 画布上下文
     * @param input 输入的 Texture2D
     * @param output 输出 FBO，内容要画到这个 FBO 上，如果是 `null` 的话说明本次绘制会直接推送到画布
     * @param data 地图渲染的上下文数据
     */
    render(
        gl: WebGL2RenderingContext,
        input: WebGLTexture,
        output: WebGLFramebuffer | null,
        data: IContextData
    ): void;
}

export interface IMapRenderResult {
    /** 渲染结果所在的画布 */
    readonly canvas: HTMLCanvasElement;
    /** 渲染内容所包含的分块 */
    readonly area: IMapRenderData;
}

export interface IMapRendererInitConfig extends IMapVertexConfig {
    /** 贴图资源管理器 */
    readonly manager: ITextureManager;
    /** 每个图块的初始像素宽度 */
    readonly initCellWidth: number;
    /** 每个图块的初始像素高度 */
    readonly initCellHeight: number;
}

export interface IMapRenderer extends IExcitable<number> {
    /** 地图渲染器使用的资源管理器 */
    readonly manager: ITextureManager;
    /** 画布渲染上下文 */
    readonly gl: WebGL2RenderingContext;
    /** 画布元素 */
    readonly canvas: HTMLCanvasElement;

    /** 自动元件处理对象 */
    readonly autotile: IAutotileProcessor;
    /** 地图变换矩阵 */
    readonly transform: Transform;
    /** 地图渲染的视角控制 */
    readonly viewport: IMapViewportController;
    /** 顶点数组生成器 */
    readonly vertex: IMapVertexGenerator;
    /** 使用的地图状态对象 */
    readonly map: IGameMap | null;

    /** 地图宽度 */
    readonly mapWidth: number;
    /** 地图高度 */
    readonly mapHeight: number;
    /** 图层数量 */
    readonly layerCount: number;
    /** 渲染宽度 */
    readonly renderWidth: number;
    /** 渲染高度 */
    readonly renderHeight: number;
    /** 每个格子的宽度 */
    readonly cellWidth: number;
    /** 每个格子的高度 */
    readonly cellHeight: number;
    /** 图集宽度 */
    readonly assetWidth: number;
    /** 图集高度 */
    readonly assetHeight: number;

    /** 当前是否冻结了画布尺寸，冻结后不允许修改画布尺寸与分块尺寸 */
    readonly canvasSizeFreezed: boolean;

    /**
     * 设置地图渲染器使用的激励源对象
     * @param excitation 激励源对象
     */
    useExcitation(excitation: IExcitation<number> | null): void;

    /**
     * 使用指定图集对象
     * @param asset 要使用的缓存对象
     */
    useAsset(asset: ITrackedAssetData): void;

    /**
     * 摧毁此地图渲染器，表示当前渲染器不会再被使用到
     */
    destroy(): void;

    /**
     * 添加一个地图渲染器效果对象，一般是对地图渲染的后处理，可以是一些特效和自定义绘制等
     * @param effect 地图渲染器效果对象
     * @param priority 效果对象优先级
     */
    addPostEffect(effect: IMapRendererPostEffect, priority: number): void;

    /**
     * 移除指定的效果对象
     * @param effect 地图渲染器效果对象
     */
    removePostEffect(effect: IMapRendererPostEffect): void;

    /**
     * 设置效果对象的优先级
     * @param effect 地图渲染器效果对象
     * @param priority 效果对象优先级
     */
    setPostEffectPriority(
        effect: IMapRendererPostEffect,
        priority: number
    ): void;

    /**
     * 渲染地图
     */
    render(): IMapRenderResult;

    /**
     * 设置地图的变换矩阵
     * @param transform 变换矩阵
     */
    setTransform(transform: Transform): void;

    /**
     * 设置画布尺寸
     * @param width 画布宽度
     * @param height 画布高度
     */
    setCanvasSize(width: number, height: number): void;

    /**
     * 冻结画布尺寸，之后不再允许修改画布尺寸与分块尺寸
     */
    freezeCanvasSize(): void;

    /**
     * 设置渲染区域，等于 `gl.viewport`
     * @param x 左上角横坐标
     * @param y 左上角纵坐标
     * @param width 区域宽度
     * @param height 区域高度
     */
    setViewport(x: number, y: number, width: number, height: number): void;

    /**
     * 清空画布缓冲区
     * @param color 是否清空颜色缓冲区
     * @param depth 是否清空深度缓冲区
     */
    clear(color: boolean, depth: boolean): void;

    /**
     * 设置渲染器使用的地图状态
     * @param map 地图状态
     */
    setGameMap(map: IGameMap | null): void;

    /**
     * 判断当前渲染器是否包含指定图层对象
     * @param layer 图层对象
     */
    hasLayer(layer: IMapLayer): boolean;

    /**
     * 获取排序后的图层列表，是内部引用的副本，不是对内部的直接引用，不具有实时性
     */
    getSortedLayer(): IMapLayer[];

    /**
     * 获取指定图层排序后的索引位置
     * @param layer 要获取的图层
     */
    getLayerIndex(layer: IMapLayer): number;

    /**
     * 根据图集的图像源获取其索引
     * @param source 图像源
     */
    getAssetSourceIndex(source: SizedCanvasImageSource): number;

    /**
     * 获取指定偏移值在偏移池中的索引
     * @param offset 原始偏移值，非归一化偏移值
     */
    getOffsetIndex(offset: number): number;

    /**
     * 使用静态图片作为地图背景图
     * @param renderable 可渲染对象
     */
    setStaticBackground(renderable: ITextureRenderable): void;

    /**
     * 使用普通动画图片作为地图背景图
     * @param renderable 可渲染对象列表，不能是无限循环动画（`ITexture.cycled`），需要是普通动画（`ITexture.dynamic`）
     */
    setDynamicBackground(renderable: Iterable<ITextureRenderable>): void;

    /**
     * 使用图块作为地图背景图，图块可以包含动画
     * @param tile 图块数字
     */
    setTileBackground(tile: number): void;

    /**
     * 配置背景图片的渲染方式，仅对静态与动态背景图有效，对图块背景图无效
     * @param config 背景图片配置
     */
    configBackground(config: Partial<IMapBackgroundConfig>): void;

    /**
     * 配置渲染器的渲染设置
     * @param config 渲染设置
     */
    configRendering(config: Partial<IMapRenderConfig>): void;

    /**
     * 申请在下一渲染周期重绘地图画面
     */
    requestUpdate(): void;

    /**
     * 设置渲染的宽高，单位像素
     * @param width 渲染的像素宽度
     * @param height 渲染的像素高度
     */
    setRenderSize(width: number, height: number): void;

    /**
     * 获取背景渲染设置。并不是内部存储的引用，不会实时更新。
     */
    getBackgroundConfig(): IMapBackgroundConfig;

    /**
     * 获取地图渲染设置。并不是内部存储的引用，不会实时更新。
     */
    getRenderingConfig(): IMapRenderConfig;

    /**
     * 设置每个格子的宽高
     * @param width 每个格子的宽度
     * @param height 每个格子的高度
     */
    setCellSize(width: number, height: number): void;

    /**
     * 添加一个覆盖层图块
     * @param layer 图块所属的图层
     * @param block 图块数字或图块的素材对象，要求可渲染对象的图像源必须出现在图集中
     * @param x 图块初始横坐标，可以填小数
     * @param y 图块初始纵坐标，可以填小数
     */
    addOverlayBlock(
        layer: IMapLayer,
        block: number | IMaterialFramedData,
        x: number,
        y: number
    ): IOverlayBlock;

    /**
     * 获取所有的覆盖层图块
     */
    getOverlayBlocks(): Set<IOverlayBlock>;

    /**
     * 根据索引获取覆盖层图块对象
     * @param index 覆盖层图块索引
     */
    getOverlayBlockByIndex(index: number): IOverlayBlock | null;

    /**
     * 删除指定的覆盖层图块
     * @param block 覆盖层图块对象
     */
    deleteOverlayBlock(block: IOverlayBlock): void;

    /**
     * 根据索引删除覆盖层图块
     * @param index 覆盖层图块索引
     */
    deleteOverlayBlockByIndex(index: number): void;

    /**
     * 分配覆盖层索引、创建并登记覆盖层图块，不写实例数据
     * @param layer 图块所属的图层
     * @param priority 绘制优先级，数值小的先绘制
     * @param texture 图块使用的纹理
     * @param tile 图块数字，-1 表示不是由图块数字创建
     */
    createOverlayBlock(
        layer: IMapLayer,
        priority: number,
        texture: IMaterialFramedData,
        tile: number
    ): IOverlayBlock;

    /**
     * 获取指定图层的指定图块的状态信息，可以设置与获取图块状态。多次调用的返回值不同引用。
     * @param layer 图层对象
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    getBlockStatus(layer: IMapLayer, x: number, y: number): IBlockStatus | null;

    /**
     * 当前地图状态是否发生改变，需要更新
     */
    needUpdate(): boolean;
}

//#endregion

//#region 地图分块

export interface IChunkIndex {
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** 分块左上角数据的横坐标 */
    readonly elX: number;
    /** 分块左上角数据的纵坐标 */
    readonly elY: number;
    /** 索引，等于 横坐标+纵坐标*宽度 */
    readonly index: number;
}

export interface IChunkInfo extends IChunkIndex {
    /** 分块宽度 */
    readonly width: number;
    /** 分块高度 */
    readonly height: number;
}

export interface IChunkData<T> extends IChunkInfo {
    /** 这个分块的数据 */
    data: T;

    /**
     * 获取这个分块左方的分块
     */
    left(): IChunkData<T> | null;

    /**
     * 获取这个分块右方的分块
     */
    right(): IChunkData<T> | null;

    /**
     * 获取这个分块上方的分块
     */
    up(): IChunkData<T> | null;

    /**
     * 获取这个分块下方的分块
     */
    down(): IChunkData<T> | null;

    /**
     * 获取这个分块左上方的分块
     */
    leftUp(): IChunkData<T> | null;

    /**
     * 获取这个分块左下方的分块
     */
    leftDown(): IChunkData<T> | null;

    /**
     * 获取这个分块右上方的分块
     */
    rightUp(): IChunkData<T> | null;

    /**
     * 获取这个分块右下方的分块
     */
    rightDown(): IChunkData<T> | null;

    /**
     * 获取下一个索引的分块
     */
    next(): IChunkData<T> | null;
}

export interface IChunkSplitterConfig {
    /** 分块宽度 */
    readonly chunkWidth: number;
    /** 分块高度 */
    readonly chunkHeight: number;
    /** 数据的总宽度 */
    readonly elWidth: number;
    /** 数据的总高度 */
    readonly elHeight: number;
}

export interface IBlockSplitter<T> extends IChunkSplitterConfig {
    /** 宽度，即横向有多少分块 */
    readonly width: number;
    /** 高度，即纵向有多少分块 */
    readonly height: number;

    /**
     * 根据坐标获取分块内容（分块 -> 分块）
     * @param x 横坐标
     * @param y 纵坐标
     */
    getChunkByLoc(x: number, y: number): IChunkData<T> | null;

    /**
     * 根据分块索引获取分块内容（分块 -> 分块）
     * @param index 分块索引
     */
    getChunkByIndex(index: number): IChunkData<T> | null;

    /**
     * 根据分块坐标设置分块内容（分块 -> 分块）
     * @param data 分块数据
     * @param x 分块横坐标
     * @param y 分块纵坐标
     * @returns 分块内容
     */
    setChunkByLoc(data: T, x: number, y: number): IChunkData<T> | null;

    /**
     * 根据分块索引设置分块内容（分块 -> 分块）
     * @param data 分块数据
     * @param index 分块索引
     * @returns 分块内容
     */
    setChunkByIndex(data: T, index: number): IChunkData<T> | null;

    /**
     * 根据分块坐标，遍历指定分块中的所有坐标（分块 -> 元素）
     * @param x 分块横坐标
     * @param y 分块纵坐标
     */
    iterateElementsOfChunk(x: number, y: number): Generator<IChunkIndex, void>;

    /**
     * 根据分块索引，遍历指定分块中的所有坐标（分块 -> 元素）
     * @param index 分块索引
     */
    iterateElementsOfChunkIndex(index: number): Generator<IChunkIndex, void>;

    /**
     * 根据分块索引列表，依次遍历每个分块的所有坐标（分块 -> 元素）
     * @param indices 分块索引列表
     */
    iterateElementsOfChunks(
        indices: Iterable<number>
    ): Generator<IChunkIndex, void>;

    /**
     * 遍历所有的分块（分块 -> 分块）
     */
    iterateChunks(): Iterable<IChunkData<T>>;

    /**
     * 传入指定的元素区域，对其所涉及的分块依次遍历（元素 -> 分块）
     * @param x 元素左上角横坐标
     * @param y 元素左上角纵坐标
     * @param width 数据宽度
     * @param height 数据高度
     */
    iterateChunksOfElementArea(
        x: number,
        y: number,
        width: number,
        height: number
    ): Generator<IChunkData<T>>;

    /**
     * 根据分块坐标获取分块索引，如果坐标超出范围，返回 -1（分块 -> 分块）
     * @param x 分块横坐标
     * @param y 分块纵坐标
     */
    getChunkIndexByLoc(x: number, y: number): number;

    /**
     * 根据分块索引获取分块坐标，如果索引超出范围，返回 `null`（分块 -> 分块）
     * @param index 分块索引
     */
    getChunkLocByIndex(index: number): ITileLocator | null;

    /**
     * 根据坐标列表，获取对应的分块索引，并组成一个列表（分块 -> 分块）
     * @param list 坐标列表
     */
    getChunkIndicesByLocList(list: Iterable<ITileLocator>): Iterable<number>;

    /**
     * 根据索引列表，获取对应的分块坐标，并组成一个列表（分块 -> 分块）
     * @param list 索引列表
     */
    getChunkLocByIndices(list: Iterable<number>): Iterable<ITileLocator | null>;

    /**
     * 根据元素坐标获取其对应分块的信息（元素 -> 分块）
     * @param x 数据横坐标
     * @param y 数据纵坐标
     */
    getChunkByElementLoc(x: number, y: number): IChunkData<T> | null;

    /**
     * 根据元素索引获取其对应分块的信息（元素 -> 分块）
     * @param index 数据索引
     */
    getChunkByElementIndex(index: number): IChunkData<T> | null;

    /**
     * 根据元素的坐标列表，获取数据所在的分块索引，并组成一个集合（元素 -> 分块）
     * @param list 数据坐标列表
     */
    getIndicesByDataLocList(list: Iterable<ITileLocator>): Set<number>;

    /**
     * 根据元素的索引列表，获取数据所在的分块索引，并组成一个集合（元素 -> 分块）
     * @param list 数据索引列表
     */
    getChunkIndicesByElementIndices(list: Iterable<number>): Set<number>;

    /**
     * 根据数据的坐标列表，获取数据所在的分块内容，并组成一个集合（元素 -> 分块）
     * @param list 数据坐标列表
     */
    getChunksByElementLocList(list: Iterable<ITileLocator>): Set<IChunkData<T>>;

    /**
     * 根据数据的索引列表，获取数据所在的分块内容，并组成一个集合（元素 -> 分块）
     * @param list 数据索引列表
     */
    getChunksByElementIndices(list: Iterable<number>): Set<IChunkData<T>>;

    /**
     * 配置此分块切分器，此行为不会清空分块数据，只有在执行下一次分块时才会生效
     * @param config 切分器配置
     */
    configSplitter(config: IChunkSplitterConfig): void;

    /**
     * 执行分块操作，对每个分块执行函数，获取分块数据
     * @param mapFn 对每个分块执行的函数
     */
    splitChunks(mapFn: (block: IChunkInfo) => T): void;
}

//#endregion

//#region 地图分块数据

export interface IMapVertexData {
    /** 这个分块的实例化数据数组 */
    readonly instancedArray: Float32Array;
}

export interface IIndexedMapVertexData extends IMapVertexData {
    /** 这个分块的实例化数据的起始索引 */
    readonly instancedStart: number;
}

export interface ILayerDirtyData {
    /** 是否需要更新顶点数组 */
    dirty: boolean;
    /** 脏区域左边缘 */
    dirtyLeft: number;
    /** 脏区域上边缘 */
    dirtyTop: number;
    /** 脏区域右边缘 */
    dirtyRight: number;
    /** 脏区域下边缘 */
    dirtyBottom: number;
}

export interface IMapVertexBlock extends IMapVertexData {
    /** 当前区域是否需要更新 */
    readonly dirty: boolean;
    /** 渲染是否需要更新 */
    readonly renderDirty: boolean;
    /** 起始索引，即第一个元素索引，以实例为单位 */
    readonly startIndex: number;
    /** 终止索引，即最后一个元素索引+1，以实例为单位 */
    readonly endIndex: number;
    /** 元素数量，即终止索引-起始索引，以实例为单位 */
    readonly count: number;

    /**
     * 取消渲染的脏标记
     */
    render(): void;

    /**
     * 取消数据脏标记
     */
    updated(): void;

    /**
     * 标记指定区域为脏，需要更新
     * @param layer 图层对象
     * @param left 标记区域左边缘，相对于分块，即分块左上角为 `0,0`，包含
     * @param top 标记区域上边缘，相对于分块，即分块左上角为 `0,0`，包含
     * @param right 标记区域右边缘，相对于分块，即分块左上角为 `0,0`，不包含
     * @param bottom 标记区域下边缘，相对于分块，即分块左上角为 `0,0`，不包含
     */
    markDirty(
        layer: IMapLayer,
        left: number,
        top: number,
        right: number,
        bottom: number
    ): void;

    /**
     * 获取图层需要更新的区域
     * @param layer 图层
     */
    getDirtyArea(layer: IMapLayer): Readonly<ILayerDirtyData> | null;

    /**
     * 获取指定图层的实例化数据数组，是对内部存储的直接引用
     * @param layer 图层对象
     */
    getLayerInstanced(layer: IMapLayer): Float32Array | null;

    /**
     * 获取指定图层的所有顶点数组数据，是对内部存储的直接引用
     * @param layer 图层对象
     */
    getLayerData(layer: IMapLayer): IMapVertexData | null;

    /**
     * 在此分块上附着数据，一般用于拓展地图渲染，比如需要自定义分块渲染的场景
     * @param symbol 附着数据的标识符
     * @param data 附着数据内容
     */
    attach<T>(symbol: symbol, data: T): void;

    /**
     * 获取这个分块上指定的附着数据
     * @param symbol 附着数据的标识符
     */
    getAttachedData<T>(symbol: symbol): T | undefined;

    /**
     * 获取这个分块上的附着数据，当不存在指定附着数据时，插入指定附着数据
     * @param symbol 附着数据的标识符
     * @param func 当附着数据不存在时，调用此函数，返回值将作为附着数据
     */
    getOrInsertAttachedData<T>(symbol: symbol, func: (sym: symbol) => T): T;

    /**
     * 删除这个分块上指定的附着数据
     * @param symbol 附着数据的标识符
     */
    deleteAttachedData(symbol: symbol): void;
}

//#endregion

//#region 顶点数组

export interface IMapBlockUpdateObject {
    /** 要更新为的图块数字 */
    readonly block: number;
    /** 图块横坐标 */
    readonly x: number;
    /** 图块纵坐标 */
    readonly y: number;
}

export interface IMapVertexArray {
    /**
     * 地图渲染实例化数组，结构是一个三维张量 `[B, L, T]`，其中 `B` 代表分块，`L` 代表图层，`T` 代表图块，并按照结构顺序平铺存储。
     *
     * 语义解释就是，最内层存储图块，再外面一层存储图层，最外层存储分块。这样的话可以一次性将一个分块的所有图层渲染完毕。
     *
     * 依次存储 a_tilePos, a_texCoord, a_tileData, a_texData
     */
    readonly tileInstanced: Float32Array;

    /** 动态内容的起始索引，以实例为单位 */
    readonly dynamicStart: number;
    /** 动态内容的数量，以实例为单位 */
    readonly dynamicCount: number;
}

/**
 * 静态图块视觉不透明度覆盖解析器（仅影响渲染，不修改图层数据）：
 * 返回 `number` 时以该值替代默认不透明度，返回 `null` 或 `undefined` 时保持默认。
 */
export type StaticAlphaResolver = (
    layer: IMapLayer,
    x: number,
    y: number,
    baseAlpha: number
) => number | null | undefined;

export interface IMapVertexStatus {
    /**
     * 设置图块的不透明度
     * @param layer 图块所属图层
     * @param x 图块横坐标
     * @param y 图块纵坐标
     * @param alpha 目标不透明度
     */
    setStaticAlpha(layer: IMapLayer, x: number, y: number, alpha: number): void;

    /**
     * 注册或清除静态图块视觉不透明度覆盖解析器（用于前景自动虚化等纯视觉效果在分块重建后保持一致）
     * @param resolver 解析器函数，传 `null` 清除
     */
    setStaticAlphaResolver(resolver: StaticAlphaResolver | null): void;

    /**
     * 设置图块显示第几帧
     * @param layer 图块所属图层
     * @param x 图块横坐标
     * @param y 图块纵坐标
     * @param frame 图块的帧数，-1 表示使用全局帧数，非负整数表示画第几帧，超出最大帧数会自动取余
     */
    setStaticFrame(layer: IMapLayer, x: number, y: number, frame: number): void;

    /**
     * 设置移动图块的不透明度
     * @param index 移动图块索引
     * @param alpha 目标不透明度
     */
    setDynamicAlpha(index: number, alpha: number): void;

    /**
     * 设置移动图块显示第几帧
     * @param index 移动图块索引
     * @param frame 图块的帧数，-1 表示使用全局帧数，非负整数表示画第几帧，超出最大帧数会自动取余
     */
    setDynamicFrame(index: number, frame: number): void;

    /**
     * 获取指定位置图块的不透明度，如果图块不在地图内则返回 0
     * @param layer 图块所属图层
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    getStaticAlpha(layer: IMapLayer, x: number, y: number): number;

    /**
     * 获取指定位置图块的帧数，-1 表示使用全局帧数，非负整数表示当前第几帧，不会超出最大帧数，如果图块不在地图内则返回 -1
     * @param layer 图块所属图层
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    getStaticFrame(layer: IMapLayer, x: number, y: number): number;

    /**
     * 获取移动图块的不透明度
     * @param index 移动图块索引
     */
    getDynamicAlpha(index: number): number;

    /**
     * 获取移动图块的当前帧数，-1 表示使用全局帧数，非负整数表示当前第几帧
     * @param index 移动图块索引
     */
    getDynamicFrame(index: number): number;
}

export interface IMapVertexConfig {
    /** 初始状态下的分块宽度 */
    readonly initBlockWidth: number;
    /** 初始状态下的分块高度 */
    readonly initBlockHeight: number;
}

export interface IMapVertexGenerator
    extends IDirtyTracker<boolean>, IMapVertexStatus {
    /** 地图渲染器 */
    readonly renderer: IMapRenderer;
    /** 地图分块 */
    readonly block: IBlockSplitter<IMapVertexBlock>;
    /** 动态部分是否需要更新渲染缓冲区 */
    readonly dynamicRenderDirty: boolean;

    /** 动态内容起始索引，以实例为单位 */
    readonly dynamicStart: number;
    /** 动态内容数量，以实例为单位 */
    readonly dynamicCount: number;

    /**
     * 取消动态内容渲染的脏标记
     */
    renderDynamic(): void;

    /**
     * 设置分块大小。一般设置为与画面大小一致，这样在多数情况下性能最优。
     * 不建议主动调用此方法，因为此方法会重建顶点数组，对性能影响较大。
     * @param width 分块宽度
     * @param height 分块高度
     */
    setChunkSize(width: number, height: number): void;

    /**
     * 重设地图尺寸
     */
    resizeMap(): void;

    /**
     * 扩大移动图块数组尺寸
     * @param targetSize 目标大小
     */
    expandOverlay(targetSize: number): void;

    /**
     * 缩小移动图块数组尺寸
     * @param targetSize 目标大小
     */
    reduceOverlay(targetSize: number): void;

    /**
     * 更新图层数组
     */
    updateLayerArray(): void;

    /**
     * 检查是否需要重建数组
     */
    checkRebuild(): void;

    /**
     * 获取顶点数组，是对内部存储的直接引用，但是内部存储在重新分配内存时引用会丢失
     */
    getVertexArray(): IMapVertexArray;

    /**
     * 覆盖层是否需要重新排序或重新组装实例数据
     */
    isOverlayDirty(): boolean;

    /**
     * 获取覆盖层的实例数据数组，是对内部存储的直接引用，仅在脏时重新组装
     */
    getOverlayArray(): Float32Array;

    /**
     * 获取覆盖层当前的实例数量，顺序或值脏时需先调用 `getOverlayArray()` 完成组装，
     * 否则返回的是上一次组装的数量
     */
    getOverlayCount(): number;

    /**
     * 更新指定区域内的所有图块
     * @param layer 更新的图层
     * @param x 更新区域左上角横坐标
     * @param y 更新区域左上角纵坐标
     * @param w 更新区域宽度
     * @param h 更新区域高度
     */
    updateArea(
        layer: IMapLayer,
        x: number,
        y: number,
        w: number,
        h: number
    ): void;

    /**
     * 更新指定图块
     * @param layer 更新的图层
     * @param block 设置为的图块
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    updateBlock(layer: IMapLayer, block: number, x: number, y: number): void;

    /**
     * 更新一系列图块，适用于散点图块，如果需要更新某个区域，请换用 {@link updateArea}
     * @param layer 更新的图层
     * @param blocks 要更新的图块列表
     */
    updateBlockList(layer: IMapLayer, blocks: IMapBlockUpdateObject[]): void;

    /**
     * 更新指定分块的数据，专门用于懒更新
     * @param block 要更新的分块
     */
    updateBlockCache(block: Readonly<IChunkData<IMapVertexBlock>>): void;

    /**
     * 更新指定的移动图块对象，可以用于新增移动图块
     * @param moving 要更新的移动图块对象
     * @param updateTexture 是否更新贴图信息
     */
    updateOverlay(moving: IOverlayBlock, updateTexture: boolean): void;

    /**
     * 更新一系列移动图块，可以用于新增移动图块
     * @param moving 移动图块列表
     * @param updateTexture 是否更新贴图信息
     */
    updateOverlayList(moving: IOverlayBlock[], updateTexture: boolean): void;

    /**
     * 移除指定的移动图块
     * @param moving 移动图块对象
     */
    deleteOverlay(moving: IOverlayBlock): void;

    /**
     * 低层写回助手，把覆盖层槽位写入目标静态实例，重算 z 与位置并释放覆盖块
     * @param block 要写回的覆盖层图块
     * @param layer 目标图块所属的图层
     * @param x 目标图块横坐标
     * @param y 目标图块纵坐标
     */
    toStatic(
        block: IOverlayBlock,
        layer: IMapLayer,
        x: number,
        y: number
    ): void;
}

//#endregion

//#region 视角控制

export interface IMapRenderArea {
    /** 顶点起始索引，从哪个顶点开始处理 */
    startIndex: number;
    /** 顶点终止索引，处理到哪个顶点 */
    endIndex: number;
    /** 顶点数量，即终止索引减去起始索引 */
    count: number;
}

export interface IMapRenderData {
    /** 需要渲染的区域 */
    readonly render: Readonly<IMapRenderArea>[];
    /** 需要更新顶点数组的区域 */
    readonly dirty: Readonly<IMapRenderArea>[];
    /** 需要更新的分块列表 */
    readonly blockList: IChunkData<IMapVertexBlock>[];
}

export interface IMapViewportController extends ITransformUpdatable<Transform> {
    /** 变换矩阵 */
    readonly transform: Transform;

    /**
     * 获取渲染区域，即哪些分块在画面内
     */
    getRenderArea(): IMapRenderData;

    /**
     * 绑定变换矩阵
     * @param transform 变换矩阵
     */
    bindTransform(transform: Transform): void;
}

//#endregion

//#region 渲染元素

export interface IMapRenderItem extends IRenderItem {
    /** 当前使用的地图渲染器 */
    readonly renderer: IMapRenderer | null;

    /**
     * 设置当前使用的地图渲染器
     * @param renderer 地图渲染器
     */
    setRenderer(renderer: IMapRenderer | null): void;
}

export interface MapRenderProps extends BaseProps {
    /** 当前使用的地图渲染器 */
    renderer?: IMapRenderer;
}

declare module 'vue/jsx-runtime' {
    namespace JSX {
        export interface IntrinsicElements {
            'map-render': TagDefine<MapRenderProps, IRenderItemBaseHooks>;
        }
    }
}

//#endregion

//#region 拓展内容

export interface IMapTextRenderable {
    /** 文本内容 */
    readonly text: string;
    /** 文本字体 */
    readonly font: Font;
    /** 是否填充 */
    readonly fill?: boolean;
    /** 是否描边 */
    readonly stroke?: boolean;
    /** 文本填充样式 */
    readonly fillStyle?: CanvasStyle;
    /** 文本描边样式 */
    readonly strokeStyle?: CanvasStyle;
    /** 文本横坐标，注意 {@link IMapTextArea.addTextRenderable} 的相对关系 */
    readonly px?: number;
    /** 文本纵坐标，注意 {@link IMapTextArea.addTextRenderable} 的相对关系 */
    readonly py?: number;
    /** 文本横向对齐方式 */
    readonly textAlign?: CanvasTextAlign;
    /** 文本纵向对齐方式 */
    readonly textBaseline?: CanvasTextBaseline;
}

export interface IMapTextArea {
    /** 图块在地图上的索引 */
    readonly index: number;
    /** 图块横坐标 */
    readonly mapX: number;
    /** 图块纵坐标 */
    readonly mapY: number;

    /**
     * 添加文字可渲染对象。可渲染对象的坐标相对于图块，而非地图。
     * @param renderable 可渲染对象
     * @returns 添加的可渲染对象的唯一索引标识符
     */
    addTextRenderable(renderable: IMapTextRenderable): number;

    /**
     * 移除指定的文字可渲染对象
     * @param renderable 可渲染对象
     */
    removeTextRenderable(renderable: IMapTextRenderable): void;

    /**
     * 根据可渲染对象的索引标识符移除文字的可渲染对象
     * @param index 可渲染对象对应的索引标识符
     */
    removeTextRenderableByIndex(index: number): void;

    /**
     * 获取当前的所有文字可渲染对象
     */
    getRenderables(): Iterable<IMapTextRenderable>;

    /**
     * 清除本图块的所有文字可渲染对象
     */
    clear(): void;
}

export interface IMapTextManagerHooks extends IHookBase {
    /**
     * 当内容变化需要更新时触发
     */
    onUpdate?(): void;
}

export interface IMapTextManager extends IHookable<IMapTextManagerHooks> {
    /**
     * 申请指定图块坐标的文字管理对象，如果该点已被申请，则会使用已申请的对象
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    requireBlockArea(x: number, y: number): IMapTextArea | null;

    /**
     * 删除指定图块坐标的文字管理对象
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    deleteBlockArea(x: number, y: number): void;

    /**
     * 根据图块坐标获取已申请的文字管理对象，如果未申请则返回 `null`
     * @param x 图块横坐标
     * @param y 图块纵坐标
     */
    getBlockByLoc(x: number, y: number): IMapTextArea | null;

    /**
     * 根据索引获取已申请的文字管理对象，如果未申请则返回 `null`
     * @param index 管理对象索引
     */
    getBlockByIndex(index: number): IMapTextArea | null;

    /**
     * 获取某一个分块的所有文字管理对象
     * @param block 分块对象
     */
    iterateBlockData(
        block: IChunkData<IMapVertexBlock>
    ): Iterable<IMapTextArea>;

    /**
     * 清空所有文字内容
     */
    clear(): void;

    /**
     * 摧毁这个文字管理对象，释放相关资源
     */
    destroy(): void;
}

//#endregion
