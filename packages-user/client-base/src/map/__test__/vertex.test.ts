import { describe, expect, it } from 'vitest';
import { IRect } from '@motajs/render';
import {
    IContextData,
    IMapRenderer,
    MapTileAlign,
    MapTileBehavior,
    MapTileSizeTestMode
} from '../types';
import { IMapDataGetter, MapVertexGenerator } from '../vertex';

interface ITilePositionInput {
    minBehavior: MapTileBehavior;
    magBehavior: MapTileBehavior;
    tileAlignX?: MapTileAlign;
    tileAlignY?: MapTileAlign;
    tileTestMode?: MapTileSizeTestMode;
    renderWidth?: number;
    renderHeight?: number;
    cellWidth?: number;
    cellHeight?: number;
}

function createVertexGenerator(input: ITilePositionInput): MapVertexGenerator {
    const renderer = {
        mapWidth: 13,
        mapHeight: 13,
        renderWidth: input.renderWidth ?? 416,
        renderHeight: input.renderHeight ?? 416,
        cellWidth: input.cellWidth ?? 32,
        cellHeight: input.cellHeight ?? 32,
        tileMinifyBehavior: input.minBehavior,
        tileMagnifyBehavior: input.magBehavior,
        tileAlignX: input.tileAlignX ?? MapTileAlign.Center,
        tileAlignY: input.tileAlignY ?? MapTileAlign.End,
        tileTestMode: input.tileTestMode ?? MapTileSizeTestMode.WidthOrHeight,
        requestUpdate: () => {}
    } as unknown as IMapRenderer & IMapDataGetter;
    const data = {} as unknown as IContextData;
    return new MapVertexGenerator(renderer, data, {
        initBlockWidth: 16,
        initBlockHeight: 16
    });
}

function computePosition(
    generator: MapVertexGenerator,
    mapX: number,
    mapY: number,
    width: number,
    height: number
): Readonly<IRect> {
    const invoke = (
        generator as unknown as {
            getTilePosition: (
                pos: { num: number; mapX: number; mapY: number },
                width: number,
                height: number
            ) => Readonly<IRect>;
        }
    ).getTilePosition;
    return invoke.call(generator, { num: 1, mapX, mapY }, width, height);
}

describe('MapVertexGenerator MapTileBehavior', () => {
    // 验证 FitWidth 在宽图或高图下都将宽度贴合格子并按原始宽高比缩放高度，且受 tileAlignY 影响
    it('scales height proportionally to cell width and respects vertical alignment in FitWidth mode', () => {
        const genEnd = createVertexGenerator({
            minBehavior: MapTileBehavior.FitWidth,
            magBehavior: MapTileBehavior.FitWidth,
            tileAlignY: MapTileAlign.End
        });
        const cw = (32 / 416) * 2;
        const ch = (32 / 416) * 2;
        const cl = 2 * cw - 1;
        const ct = 1 - 3 * ch;

        // 64x96 高素材按 32px 格宽等比缩放到 32x48，底边与格子底边对齐
        const tallEnd = computePosition(genEnd, 2, 3, 64, 96);
        expect(tallEnd.x).toBeCloseTo(cl, 6);
        expect(tallEnd.w).toBeCloseTo(cw, 6);
        expect(tallEnd.h).toBeCloseTo((48 / 416) * 2, 6);
        expect(tallEnd.y - tallEnd.h).toBeCloseTo(ct - ch, 6);

        // 16x8 矮小素材按 32px 格宽等比放大到 32x16，居中对齐
        const genCenter = createVertexGenerator({
            minBehavior: MapTileBehavior.FitWidth,
            magBehavior: MapTileBehavior.FitWidth,
            tileAlignY: MapTileAlign.Center
        });
        const wideCenter = computePosition(genCenter, 2, 3, 16, 8);
        expect(wideCenter.w).toBeCloseTo(cw, 6);
        expect(wideCenter.h).toBeCloseTo((16 / 416) * 2, 6);
        expect(wideCenter.y).toBeCloseTo(ct - ch * 0.25, 6);

        // 顶对齐时上边与格子上边齐平
        const genStart = createVertexGenerator({
            minBehavior: MapTileBehavior.FitWidth,
            magBehavior: MapTileBehavior.FitWidth,
            tileAlignY: MapTileAlign.Start
        });
        const tallStart = computePosition(genStart, 2, 3, 64, 96);
        expect(tallStart.y).toBeCloseTo(ct, 6);
        expect(tallStart.h).toBeCloseTo((48 / 416) * 2, 6);
    });

    // 验证 FitHeight 在宽图或高图下都将高度贴合格子并按原始宽高比缩放宽度，且受 tileAlignX 影响
    it('scales width proportionally to cell height and respects horizontal alignment in FitHeight mode', () => {
        const genCenter = createVertexGenerator({
            minBehavior: MapTileBehavior.FitHeight,
            magBehavior: MapTileBehavior.FitHeight,
            tileAlignX: MapTileAlign.Center
        });
        const cw = (32 / 416) * 2;
        const ch = (32 / 416) * 2;
        const cl = 2 * cw - 1;
        const ct = 1 - 3 * ch;

        // 24x48 细长素材按 32px 格高缩放到 16x32，水平居中
        const narrow = computePosition(genCenter, 2, 3, 24, 48);
        expect(narrow.y).toBeCloseTo(ct, 6);
        expect(narrow.h).toBeCloseTo(ch, 6);
        expect(narrow.w).toBeCloseTo((16 / 416) * 2, 6);
        expect(narrow.x).toBeCloseTo(cl + cw * 0.25, 6);

        // 48x32 宽素材左对齐与右对齐分别贴合格子左右边
        const genStart = createVertexGenerator({
            minBehavior: MapTileBehavior.FitHeight,
            magBehavior: MapTileBehavior.FitHeight,
            tileAlignX: MapTileAlign.Start
        });
        const wideStart = computePosition(genStart, 2, 3, 48, 32);
        expect(wideStart.x).toBeCloseTo(cl, 6);
        expect(wideStart.w).toBeCloseTo((48 / 416) * 2, 6);

        const genEnd = createVertexGenerator({
            minBehavior: MapTileBehavior.FitHeight,
            magBehavior: MapTileBehavior.FitHeight,
            tileAlignX: MapTileAlign.End
        });
        const wideEnd = computePosition(genEnd, 2, 3, 48, 32);
        expect(wideEnd.x + wideEnd.w).toBeCloseTo(cl + cw, 6);
        expect(wideEnd.w).toBeCloseTo((48 / 416) * 2, 6);
    });

    // 验证 FitWidth 与 FitHeight 在等比正方形素材下与 FitToSize 完全一致且无接缝
    it('matches FitToSize seam-free cell bounds when aspect ratio equals cell aspect ratio', () => {
        const genFit = createVertexGenerator({
            minBehavior: MapTileBehavior.FitToSize,
            magBehavior: MapTileBehavior.FitToSize
        });
        const genWidth = createVertexGenerator({
            minBehavior: MapTileBehavior.FitWidth,
            magBehavior: MapTileBehavior.FitWidth
        });
        const genHeight = createVertexGenerator({
            minBehavior: MapTileBehavior.FitHeight,
            magBehavior: MapTileBehavior.FitHeight
        });

        const fitRect = computePosition(genFit, 5, 7, 64, 64);
        const widthRect = computePosition(genWidth, 5, 7, 64, 64);
        const heightRect = computePosition(genHeight, 5, 7, 64, 64);

        expect(widthRect).toEqual(fitRect);
        expect(heightRect).toEqual(fitRect);
    });

    // 验证缩小和放大行为可独立配置（如大图 FitWidth、小图 FitHeight）
    it('dispatches minBehavior and magBehavior independently', () => {
        const gen = createVertexGenerator({
            minBehavior: MapTileBehavior.FitWidth,
            magBehavior: MapTileBehavior.FitHeight,
            tileAlignX: MapTileAlign.Center,
            tileAlignY: MapTileAlign.End
        });
        const cw = (32 / 416) * 2;
        const ch = (32 / 416) * 2;

        // 64x96 超出 32x32，走 minBehavior=FitWidth -> 32x48
        const large = computePosition(gen, 1, 1, 64, 96);
        expect(large.w).toBeCloseTo(cw, 6);
        expect(large.h).toBeCloseTo((48 / 416) * 2, 6);

        // 16x24 小于 32x32，走 magBehavior=FitHeight -> (16*32/24)x32
        const small = computePosition(gen, 1, 1, 16, 24);
        expect(small.h).toBeCloseTo(ch, 6);
        expect(small.w).toBeCloseTo(((16 * 32) / 24 / 416) * 2, 6);
    });

    // 验证 checkRebuild 与 setChunkSize 重建顶点时会同步销毁已提升的覆盖层块，避免残影残留
    it('destroys promoted overlay blocks from renderer during checkRebuild and setChunkSize', () => {
        const deleted: unknown[] = [];
        const renderer = {
            mapWidth: 4,
            mapHeight: 4,
            renderWidth: 128,
            renderHeight: 128,
            cellWidth: 32,
            cellHeight: 32,
            canvasSizeFreezed: false,
            tileMinifyBehavior: MapTileBehavior.KeepSize,
            tileMagnifyBehavior: MapTileBehavior.FitWidth,
            tileAlignX: MapTileAlign.Center,
            tileAlignY: MapTileAlign.End,
            tileTestMode: MapTileSizeTestMode.WidthOrHeight,
            getSortedLayer: () => [],
            getOverlayBlocks: () => new Set(),
            deleteOverlayBlock: (block: unknown) => {
                deleted.push(block);
            },
            requestUpdate: () => {}
        } as unknown as IMapRenderer & IMapDataGetter;
        const data = {} as unknown as IContextData;
        const gen = new MapVertexGenerator(renderer, data, {
            initBlockWidth: 16,
            initBlockHeight: 16
        });

        const fakeLayer = { width: 4, height: 4 } as unknown;
        const promotedA = { index: 0 } as unknown;
        const promotedB = { index: 1 } as unknown;

        const internal = gen as unknown as {
            promotedBlocks: Map<unknown, Map<number, unknown>>;
            needRebuild: boolean;
        };
        internal.promotedBlocks.set(fakeLayer, new Map([[0, promotedA]]));
        internal.needRebuild = true;
        gen.checkRebuild();

        expect(deleted).toEqual([promotedA]);
        expect(internal.promotedBlocks.size).toBe(0);

        internal.promotedBlocks.set(fakeLayer, new Map([[1, promotedB]]));
        gen.setChunkSize(8, 8);

        expect(deleted).toEqual([promotedA, promotedB]);
        expect(internal.promotedBlocks.size).toBe(0);
    });
});
