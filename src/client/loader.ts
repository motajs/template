import { ILoadTaskProcessor, LoadDataType } from '@motajs/loader';
import { AutotileType, IIndexedIdentifier } from '@user/client-base';
import {
    ClientAudioType,
    IClientAudioListConfig,
    IClientConfig,
    IClientCore
} from '@user/client-modules';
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
        await Promise.all(soundTasks);
    }
}
