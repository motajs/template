import { describe, expect, it } from 'vitest';
import { TileType } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { ITexture } from '@motajs/render';
import { AutotileProcessor } from '../autotile';
import { AutotileConnection, IMaterialFramedData } from '../types';

function createProcessor(): AutotileProcessor {
    return new AutotileProcessor({} as ICoreState);
}

describe('AutotileProcessor 4x12 grid and self-inclusive connections', () => {
    // 验证配置自定义 connections 时隐式包含自动元件自身，且 updateConnectionFor 同时兼容默认与自定义连接
    it('implicitly connects to itself in connect and updateConnectionFor', () => {
        const processor = createProcessor();
        // 自动元件 10 仅配置了跨图块连接 20，未手动填写自身 10
        processor.setConnection(10, 20);

        // 3x3 地图：中心 (1,1) 为 10，左 (0,1) 为 10，右 (2,1) 为 20，上 (1,0) 为 30
        const map = new Uint32Array([0, 30, 0, 10, 10, 20, 0, 0, 0]);
        const result = processor.connect(map, 4, 3);
        expect(result.center).toBe(10);
        // 左侧自身 10 应连通，右侧 20 应连通，上方 30 不连通
        expect(result.connection & AutotileConnection.Left).toBe(
            AutotileConnection.Left
        );
        expect(result.connection & AutotileConnection.Right).toBe(
            AutotileConnection.Right
        );
        expect(result.connection & AutotileConnection.Up).toBe(0);

        // 增量更新：自定义连接同时识别自身 10 与目标 20
        let conn = 0;
        conn = processor.updateConnectionFor(
            conn,
            10,
            10,
            AutotileConnection.Up
        );
        expect(conn & AutotileConnection.Up).toBe(AutotileConnection.Up);
        conn = processor.updateConnectionFor(
            conn,
            10,
            20,
            AutotileConnection.Down
        );
        expect(conn & AutotileConnection.Down).toBe(AutotileConnection.Down);
        conn = processor.updateConnectionFor(
            conn,
            10,
            30,
            AutotileConnection.Down
        );
        expect(conn & AutotileConnection.Down).toBe(0);

        // 增量更新：未配置自定义 connections 的普通自动元件 50 也应与自身 50 连通
        const plainConn = processor.updateConnectionFor(
            0,
            50,
            50,
            AutotileConnection.Right
        );
        expect(plainConn & AutotileConnection.Right).toBe(
            AutotileConnection.Right
        );
    });

    // 验证 4x12 网格布局下高分单帧与多帧自动元件的 render / renderAnimated 裁切坐标与相邻帧步长
    it('maps 48 connections onto 4x12 grid with contiguous frame stride', () => {
        const processor = createProcessor();
        const frames = 4;
        const cellSize = 128;
        const texW = cellSize * frames * 4;
        const texH = cellSize * 12;
        const fakeSource = {} as HTMLImageElement;
        const fakeTexture = {
            width: texW,
            height: texH,
            source: fakeSource,
            render: () => ({
                source: fakeSource,
                rect: { x: 16, y: 32, w: texW, h: texH }
            })
        } as unknown as ITexture;
        const tile: IMaterialFramedData = {
            texture: fakeTexture,
            frames,
            offset: cellSize,
            tileType: TileType.Autotile,
            defaultFrame: 0
        };

        // 任选一个不在第 0 行第 0 列的连接状态，校验 4x12 行列映射及连续帧步长
        const conn = 0b1111_1111;
        const index = processor.distinct.get(conn)!;
        const expectedCol = index % 4;
        const expectedRow = Math.floor(index / 4);
        const expectedX = 16 + expectedCol * frames * cellSize;
        const expectedY = 32 + expectedRow * cellSize;

        const single = processor.render(tile, conn);
        expect(single?.rect).toEqual({
            x: expectedX,
            y: expectedY,
            w: cellSize,
            h: cellSize
        });

        const animated = [...processor.renderAnimated(tile, conn)];
        expect(animated).toHaveLength(frames);
        for (let i = 0; i < frames; i++) {
            expect(animated[i].rect).toEqual({
                x: expectedX + i * cellSize,
                y: expectedY,
                w: cellSize,
                h: cellSize
            });
        }
    });
});
