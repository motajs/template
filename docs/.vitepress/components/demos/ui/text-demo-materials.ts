import { Texture } from '@motajs/render';
import { TileType } from '@user/data-common';
import type {
    IMaterialFramedData,
    ITextureManager
} from '../../../../../packages-user/client-base/src/material';

// 演示用图标：只在 demo 内生成，正文不展示生成方式
function createIconTexture(ink: string, accent: string): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;

    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(8, 8, 5, 0, Math.PI * 2);
    ctx.fill();

    return new Texture(canvas);
}

function createTile(texture: Texture): IMaterialFramedData {
    return {
        texture,
        tileType: TileType.Tileset,
        frames: 1,
        // 单帧图标：offset 同时是帧宽，TextContent 用它取整张源图
        offset: texture.width,
        defaultFrame: 0
    };
}

// 演示用多帧图块：横向排四帧，颜色与图形都不同，方便观察动画与固定帧
function createAnimatedTile(): IMaterialFramedData {
    const frameWidth = 16;
    const frameHeight = 16;
    const frames = 4;
    const canvas = document.createElement('canvas');
    canvas.width = frameWidth * frames;
    canvas.height = frameHeight;

    const ctx = canvas.getContext('2d')!;
    const inks = ['#f2b84b', '#7ee787', '#58c4dd', '#c9a7ff'];
    inks.forEach((ink, index) => {
        const offset = index * frameWidth;
        ctx.fillStyle = ink;
        ctx.fillRect(offset, 0, frameWidth, frameHeight);
        ctx.fillStyle = '#141a22';
        ctx.beginPath();
        ctx.arc(offset + 8, 8, 4, 0, Math.PI * 2);
        ctx.fill();
    });

    const texture = new Texture(canvas);

    return {
        texture,
        tileType: TileType.Tileset,
        frames,
        offset: frameWidth,
        defaultFrame: 0
    };
}

// 演示用窗口皮肤：按 winskin 素材的取图区域铺一块深色窗口
function createWinskinTexture(): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 128;

    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#101820';
    ctx.fillRect(0, 0, 192, 128);
    ctx.fillStyle = '#1d2b45';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#6fa8ff';
    ctx.fillRect(128, 0, 16, 16);
    ctx.fillRect(128, 16, 16, 32);
    ctx.fillRect(128, 48, 16, 16);
    ctx.fillRect(144, 0, 32, 16);
    ctx.fillRect(144, 48, 32, 16);
    ctx.fillRect(176, 0, 16, 16);
    ctx.fillRect(176, 16, 16, 32);
    ctx.fillRect(176, 48, 16, 16);

    return new Texture(canvas);
}

const ICONS: Record<number, IMaterialFramedData> = {
    1: createTile(createIconTexture('#f2b84b', '#141a22')),
    2: createTile(createIconTexture('#7ee787', '#141a22')),
    3: createAnimatedTile()
};

const WINSKIN = createWinskinTexture();

const ALIASES: Record<string, number> = {
    demo_star: 2
};

function getTile(num: number) {
    return ICONS[num] ?? null;
}

function getTileByAlias(alias: string) {
    const num = ALIASES[alias];
    return num === undefined ? null : ICONS[num];
}

function getImageByAlias(alias: string) {
    return alias === 'winskin.png' ? WINSKIN : null;
}

export const demoMaterials = {
    getTile,
    getTileByAlias,
    getImageByAlias,
    tile(tile: number | string) {
        return typeof tile === 'number' ? getTile(tile) : getTileByAlias(tile);
    }
} as unknown as ITextureManager;
