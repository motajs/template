import { ILoadTaskProcessor, LoadDataType } from '@motajs/loader';
import { parseRenderAnimation } from '@motajs/render-anim';
import { AutotileType, IIndexedIdentifier } from '@user/client-base';
import {
    ClientAudioType,
    IClientAudioListConfig,
    IClientConfig,
    IClientCore
} from '@user/client-modules';
import { ITileRawData } from '@user/data-common';
import { IMotaDataLoader, IMotaDataLoaderHooks } from '@user/data-state';

export interface ITextureListEntry {
    /** 贴图读取类型 */
    readonly type: string;
    /** 贴图文件名 */
    readonly source: string;
    /** 图块数字映射表 */
    readonly map?: number[];
    /** 网格宽度 */
    readonly width?: number;
    /** 网格高度 */
    readonly height?: number;
    /** 自动元件图块数字 */
    readonly identifier?: number | IIndexedIdentifier;
    /** 自动元件类型 */
    readonly autotileType?: AutotileType;
    /** 自动元件跨图块连接目标列表（图块数字或 id） */
    readonly connections?: readonly (number | string)[];
    /** Tileset 格子宽度 */
    readonly cellWidth?: number;
    /** Tileset 格子高度 */
    readonly cellHeight?: number;
}

export interface ITextureListFile {
    /** 贴图配置列表 */
    readonly textures: readonly ITextureListEntry[];
    /** 图块默认显示帧映射，键为图块数字，值为默认帧索引 */
    readonly defaultFrames?: Readonly<Record<string, number>>;
}

export interface IClientLoaderHook extends IMotaDataLoaderHooks {
    /**
     * 将已加载的贴图、音频注册到渲染端主对象
     * @param state 渲染端主对象
     */
    registerAll(state: IClientCore): Promise<void>;
}

interface IBitmapProcessor extends ILoadTaskProcessor<
    LoadDataType.Blob,
    ImageBitmap
> {}

interface IUint8Processor extends ILoadTaskProcessor<
    LoadDataType.Uint8Array,
    Uint8Array
> {}

class BitmapLoadProcessor implements IBitmapProcessor {
    process(data: Blob): Promise<ImageBitmap> {
        return createImageBitmap(data);
    }
}

class Uint8LoadProcessor implements IUint8Processor {
    process(data: Uint8Array): Promise<Uint8Array> {
        return Promise.resolve(data);
    }
}

const ICON_CELL_SIZE = 32;

export class ClientLoaderHook implements IClientLoaderHook {
    /** 已加载的位图图像 */
    private readonly bitmaps: Map<string, ImageBitmap> = new Map();
    /** 已加载的音频二进制文件 */
    private readonly sounds: Map<string, Uint8Array> = new Map();
    /** 已加载的动画二进制文件 */
    private readonly animations: Map<string, Uint8Array> = new Map();
    /** 已加载的自定义字体二进制文件（键为去扩展名后的字体族名称） */
    private readonly fonts: Map<string, Uint8Array> = new Map();
    /** 所捕获的 bgm 列表 */
    private readonly bgms: Map<string, string> = new Map();
    /** 等待全部资源加载任务完成的 Promise */
    private pendingLoad: Promise<void> = Promise.resolve();

    async onExtraConfigLoaded(loader: IMotaDataLoader): Promise<void> {
        const client = loader.getConfig<IClientConfig>('client');
        if (!client) return;

        const tasks: Promise<void>[] = [];
        const bitmapProcessor = new BitmapLoadProcessor();
        const uint8Processor = new Uint8LoadProcessor();

        const textureFile = loader.getConfig<ITextureListFile>('texture-list');
        if (textureFile) {
            const scheduledTextures = new Set<string>();
            for (const entry of textureFile.textures) {
                const source = entry.source;
                if (this.bitmaps.has(source) || scheduledTextures.has(source)) {
                    continue;
                }
                scheduledTextures.add(source);
                const url = `content/${client.content.textureDir}/${source}`;
                const task = loader
                    .addCustomContent<ImageBitmap, LoadDataType.Blob>({
                        identifier: `texture:${source}`,
                        url,
                        dataType: LoadDataType.Blob,
                        processor: bitmapProcessor
                    })
                    .then(bitmap => {
                        this.bitmaps.set(source, bitmap);
                    });
                tasks.push(task);
            }
        }

        const audioList =
            loader.getConfig<IClientAudioListConfig[]>('audio-list');
        if (Array.isArray(audioList)) {
            for (const audio of audioList) {
                const url = `content/${client.content.audioDir}/${audio.source}`;
                if (audio.type === ClientAudioType.BGM) {
                    const resolved = `${import.meta.env.BASE_URL}${url}`;
                    this.bgms.set(audio.source, resolved);
                } else {
                    const task = loader
                        .addCustomContent<Uint8Array, LoadDataType.Uint8Array>({
                            identifier: `sound:${audio.source}`,
                            url,
                            dataType: LoadDataType.Uint8Array,
                            processor: uint8Processor
                        })
                        .then(data => {
                            this.sounds.set(audio.source, data);
                        });
                    tasks.push(task);
                }
            }
        }

        const animList = loader.getConfig<string[]>('animation-list');
        if (Array.isArray(animList)) {
            for (const name of animList) {
                if (this.animations.has(name)) continue;
                const url = `content/${client.content.animationDir}/${name}.animate`;
                const task = loader
                    .addCustomContent<Uint8Array, LoadDataType.Uint8Array>({
                        identifier: `animation:${name}`,
                        url,
                        dataType: LoadDataType.Uint8Array,
                        processor: uint8Processor
                    })
                    .then(data => {
                        this.animations.set(name, data);
                    });
                tasks.push(task);
            }
        }

        const fontList = loader.getConfig<string[]>('font-list');
        if (Array.isArray(fontList)) {
            for (const file of fontList) {
                const family = file.replace(/\.[^.]+$/, '');
                if (!family || this.fonts.has(family)) continue;
                const url = `content/${client.content.fontDir}/${file}`;
                const task = loader
                    .addCustomContent<Uint8Array, LoadDataType.Uint8Array>({
                        identifier: `font:${file}`,
                        url,
                        dataType: LoadDataType.Uint8Array,
                        processor: uint8Processor
                    })
                    .then(data => {
                        this.fonts.set(family, data);
                    });
                tasks.push(task);
            }
        }

        this.pendingLoad = Promise.all(tasks).then(() => void 0);
    }

    async registerAll(state: IClientCore): Promise<void> {
        await this.pendingLoad;
        const textureFile =
            state.loader.getConfig<ITextureListFile>('texture-list');
        let imageIndex = 0;
        const autotiles: number[] = [];

        // 图像文件
        if (textureFile) {
            for (const entry of textureFile.textures) {
                const bitmap = this.bitmaps.get(entry.source);
                if (!bitmap) continue;
                if (entry.type === 'grid' && entry.map) {
                    state.materials.addGrid(
                        bitmap,
                        entry.map,
                        entry.width ?? ICON_CELL_SIZE,
                        entry.height ?? ICON_CELL_SIZE
                    );
                } else if (entry.type === 'rowAnimate' && entry.map) {
                    state.materials.addRowAnimate(
                        bitmap,
                        entry.map,
                        entry.width ?? ICON_CELL_SIZE,
                        entry.height ?? ICON_CELL_SIZE
                    );
                } else if (
                    entry.type === 'autotile' &&
                    typeof entry.identifier === 'number' &&
                    entry.autotileType !== void 0
                ) {
                    state.materials.addAutotile(
                        bitmap,
                        entry.identifier,
                        entry.autotileType
                    );
                    if (entry.connections && entry.connections.length > 0) {
                        for (const target of entry.connections) {
                            const targetNum =
                                typeof target === 'number'
                                    ? target
                                    : state.tileStore.num(target);
                            if (targetNum !== undefined) {
                                state.materials.autotile.setConnection(
                                    entry.identifier,
                                    targetNum
                                );
                            }
                        }
                    }
                    autotiles.push(entry.identifier);
                } else if (
                    entry.type === 'tileset' &&
                    entry.identifier &&
                    typeof entry.identifier !== 'number'
                ) {
                    state.materials.addTileset(
                        bitmap,
                        entry.identifier,
                        entry.cellWidth ?? ICON_CELL_SIZE,
                        entry.cellHeight ?? ICON_CELL_SIZE
                    );
                } else if (entry.type === 'image') {
                    state.materials.addImage(bitmap, {
                        index: imageIndex++,
                        alias: entry.source
                    });
                }
            }
            if (textureFile.defaultFrames) {
                for (const [numStr, frame] of Object.entries(
                    textureFile.defaultFrames
                )) {
                    const num = Number(numStr);
                    if (!Number.isNaN(num)) {
                        state.materials.setDefaultFrame(num, frame);
                    }
                }
            }
        }

        state.materials.buildAssets();
        if (autotiles.length > 0) {
            state.materials.cacheAutotileList(autotiles);
        }

        // 将已注册及楼层引用的 Tileset 图块提前打包进图集，避免地图首次渲染时图集缺失报错
        const tilesetReserve = state.materials.tilesetReserve;
        const tilesetTileNums = new Set<number>();
        const rawTiles = state.loader.getConfig<ITileRawData[]>('tile') ?? [];
        for (const tile of rawTiles) {
            if (tile.num >= tilesetReserve) {
                tilesetTileNums.add(tile.num);
            }
        }
        const mapList = state.loader.getConfig<string[]>('map-list') ?? [];
        for (const floorId of mapList) {
            const rawMap = state.mapStore.getMap(floorId);
            if (!rawMap) continue;
            if (rawMap.defaultGround) {
                const groundNum = state.tileStore.num(rawMap.defaultGround);
                if (groundNum !== undefined && groundNum >= tilesetReserve) {
                    tilesetTileNums.add(groundNum);
                }
            }
            for (const layerData of Object.values(rawMap.map)) {
                for (const num of layerData) {
                    if (num >= tilesetReserve) {
                        tilesetTileNums.add(num);
                    }
                }
            }
        }
        if (tilesetTileNums.size > 0) {
            state.materials.cacheTilesetList(tilesetTileNums);
        }

        // 将可能用于勇士渲染的贴图一并打包进图集
        const client = state.loader.getConfig<IClientConfig>('client');
        if (client) {
            const heroImageSet = new Set<string>(client.heroImages ?? []);
            if (client.heroImage) {
                heroImageSet.add(client.heroImage);
            }
            const heroTextures = [...heroImageSet]
                .map(alias => state.materials.getImageByAlias(alias))
                .filter(tex => tex !== null);
            if (heroTextures.length > 0) {
                state.materials.buildListToAsset(heroTextures);
            }
        }

        await state.materials.trackedAsset.then();

        // 音乐与音频文件
        for (const [id, url] of this.bgms) {
            state.bgmPlayer.addBGMFromURL(id, url);
        }

        const soundTasks: Promise<void>[] = [];
        for (const [id, data] of this.sounds) {
            soundTasks.push(state.soundPlayer.add(id, data));
        }

        const animTasks: Promise<void>[] = [];
        for (const [name, bytes] of this.animations) {
            const copy = new Uint8Array(bytes.byteLength);
            copy.set(bytes);
            animTasks.push(
                parseRenderAnimation(copy.buffer).then(parsed => {
                    if (parsed) {
                        state.animationManager.registerAnimation(name, parsed);
                    }
                })
            );
        }

        const fontTasks: Promise<void>[] = [];
        if (
            typeof FontFace !== 'undefined' &&
            typeof document !== 'undefined' &&
            document.fonts
        ) {
            for (const [family, bytes] of this.fonts) {
                const copy = new Uint8Array(bytes.byteLength);
                copy.set(bytes);
                const face = new FontFace(family, copy.buffer);
                fontTasks.push(
                    face.load().then(
                        loaded => {
                            document.fonts.add(loaded);
                        },
                        () => {
                            // 字体文件无效时忽略，不阻断游戏启动
                        }
                    )
                );
            }
        }

        await Promise.all([...soundTasks, ...animTasks, ...fontTasks]);
    }
}
