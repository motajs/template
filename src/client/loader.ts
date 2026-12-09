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

/** 图标切片索引与别名映射，对应旧版 icons.png 的纵向 32x32 切分 */
const STATUS_ICON_ALIASES: ReadonlyArray<readonly [number, string]> = [
    [1, 'icon-lv.png'],
    [2, 'icon-hpmax.png'],
    [3, 'icon-hp.png'],
    [4, 'icon-atk.png'],
    [5, 'icon-def.png'],
    [6, 'icon-mdef.png'],
    [7, 'icon-money.png'],
    [8, 'icon-exp.png'],
    [9, 'icon-up.png'],
    [10, 'icon-book.png'],
    [11, 'icon-fly.png'],
    [12, 'icon-toolbox.png'],
    [13, 'icon-keyboard.png'],
    [14, 'icon-shop.png'],
    [15, 'icon-save.png'],
    [16, 'icon-load.png'],
    [17, 'icon-settings.png'],
    [24, 'icon-equipbox.png'],
    [25, 'icon-mana.png']
];

const ICON_CELL_SIZE = 32;

export class ClientLoaderHook implements IClientLoaderHook {
    /** 已加载的位图图像 */
    private readonly bitmaps: Map<string, ImageBitmap> = new Map();
    /** 已加载的音频二进制文件 */
    private readonly sounds: Map<string, Uint8Array> = new Map();
    /** 所捕获的 bgm 列表 */
    private readonly bgms: Map<string, string> = new Map();

    async onExtraConfigLoaded(loader: IMotaDataLoader): Promise<void> {
        const client = loader.getConfig<IClientConfig>('client');
        if (!client) return;

        const tasks: Promise<void>[] = [];
        const bitmapProcessor = new BitmapLoadProcessor();
        const uint8Processor = new Uint8LoadProcessor();

        const textureFile = loader.getConfig<ITextureListFile>('texture-list');
        if (textureFile) {
            for (const entry of textureFile.textures) {
                const source = entry.source;
                if (this.bitmaps.has(source)) continue;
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
                    const resolved = import.meta.env.DEV
                        ? `${import.meta.env.BASE_URL}src/${url}`
                        : `${import.meta.env.BASE_URL}${url}`;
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

        await Promise.all(tasks);
    }

    async registerAll(state: IClientCore): Promise<void> {
        const textureFile =
            state.loader.getConfig<ITextureListFile>('texture-list');
        let imageIndex = 0;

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
        }

        // 图标文件
        const iconsBitmap = this.bitmaps.get('icons.png');
        if (iconsBitmap) {
            for (const [row, alias] of STATUS_ICON_ALIASES) {
                const canvas = document.createElement('canvas');
                canvas.width = ICON_CELL_SIZE;
                canvas.height = ICON_CELL_SIZE;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(
                        iconsBitmap,
                        0,
                        row * ICON_CELL_SIZE,
                        ICON_CELL_SIZE,
                        ICON_CELL_SIZE,
                        0,
                        0,
                        ICON_CELL_SIZE,
                        ICON_CELL_SIZE
                    );
                    state.materials.addImage(canvas, {
                        index: imageIndex++,
                        alias
                    });
                }
            }
        }

        state.materials.buildAssets();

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
