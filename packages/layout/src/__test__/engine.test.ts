import { describe, expect, it } from 'vitest';
import { solveGrid, solveStack } from '../engine';
import {
    insetBox,
    layoutCol,
    layoutGrid,
    layoutRow,
    layoutWrap
} from '../pure';
import { ILayoutChildInput } from '../types';

function makeBox(
    width: number | undefined,
    height: number | undefined,
    extra: Partial<ILayoutChildInput> = {}
): ILayoutChildInput {
    return {
        grow: 0,
        colSpan: 1,
        rowSpan: 1,
        collapse: false,
        explicitWidth: width,
        explicitHeight: height,
        intrinsicWidth: width ?? 0,
        intrinsicHeight: height ?? 0,
        resizable: true,
        ...extra
    };
}

describe('@motajs/layout simplified engine & pure functions', () => {
    // 验证横排 grow 均分剩余空间、默认绝不压缩子元素以及 center 简写居中
    it('distributes grow without shrinking children and supports center shorthand', () => {
        const res = solveStack(
            [
                makeBox(80, 20),
                makeBox(undefined, 20, { grow: 1 }),
                makeBox(undefined, 20, { grow: 2 })
            ],
            300,
            60,
            'row',
            { gap: 10, padding: [0, 10], align: 'center' }
        );

        // innerW = 280, gaps = 20, fixed = 80 -> remaining = 180 (60 + 120)
        expect(res.rects[0]).toEqual({ x: 10, y: 20, width: 80, height: 20 });
        expect(res.rects[1]).toEqual({ x: 100, y: 20, width: 60, height: 20 });
        expect(res.rects[2]).toEqual({ x: 170, y: 20, width: 120, height: 20 });

        // 超宽时绝不压缩固定宽度子项
        const overflow = solveStack(
            [makeBox(120, 20), makeBox(120, 20)],
            200,
            40,
            'row',
            { gap: 10 }
        );
        expect(overflow.rects[0].width).toBe(120);
        expect(overflow.rects[1].width).toBe(120);
        expect(overflow.rects[1].x).toBe(130);
    });

    // 验证横排 wrap 自动换行与总高度撑开
    it('wraps overflowing row items onto multiple lines and computes wrapped height', () => {
        const res = solveStack(
            [
                makeBox(90, 24),
                makeBox(90, 24),
                makeBox(90, 30),
                makeBox(90, 24)
            ],
            200,
            undefined,
            'row',
            { wrap: true, gap: [6, 10], align: 'center' }
        );

        expect(res.rects[0]).toEqual({ x: 0, y: 0, width: 90, height: 24 });
        expect(res.rects[1]).toEqual({ x: 100, y: 0, width: 90, height: 24 });
        expect(res.rects[2]).toEqual({ x: 0, y: 30, width: 90, height: 30 });
        expect(res.rects[3]).toEqual({ x: 100, y: 33, width: 90, height: 24 });
        expect(res.contentHeight).toBe(60);
    });

    // 验证 inset 贴边覆盖脱离文档流，并支持用 undefined 仅约束底边或右边
    it('positions inset overlays without occupying flow space and supports partial edge pinning', () => {
        const res = solveStack(
            [
                makeBox(undefined, undefined, { inset: 0 }),
                makeBox(undefined, 1, { inset: [undefined, 12, 0] }),
                makeBox(60, 20)
            ],
            200,
            80,
            'row',
            { center: true }
        );

        expect(res.rects[0]).toEqual({ x: 0, y: 0, width: 200, height: 80 });
        expect(res.rects[1]).toEqual({ x: 12, y: 79, width: 176, height: 1 });
        expect(res.rects[2]).toEqual({ x: 70, y: 30, width: 60, height: 20 });

        // 验证 CSS 三元组 padding: [top, horizontal, bottom]
        const padded = solveStack([makeBox(undefined, 20)], 100, 60, 'col', {
            padding: [6, 10, 14]
        });
        expect(padded.rects[0]).toEqual({ x: 10, y: 6, width: 80, height: 20 });
        expect(padded.contentHeight).toBe(40);
    });

    // 验证二维网格等分列、混合轨道数组、colSpan/rowSpan 跨格与自动换行放置
    it('solves Grid equal cols, mixed tracks, and colSpan/rowSpan auto placement', () => {
        const res = solveGrid(
            [
                makeBox(undefined, undefined, { colSpan: 2 }),
                makeBox(undefined, undefined, { rowSpan: 2 }),
                makeBox(undefined, undefined),
                makeBox(undefined, undefined)
            ],
            320,
            undefined,
            { cols: 3, rowHeight: 40, gap: 10 }
        );

        // 3 cols in 320 with gap 10 -> 100 each
        expect(res.rects[0]).toEqual({ x: 0, y: 0, width: 210, height: 40 });
        expect(res.rects[1]).toEqual({ x: 220, y: 0, width: 100, height: 90 });
        expect(res.rects[2]).toEqual({ x: 0, y: 50, width: 100, height: 40 });
        expect(res.rects[3]).toEqual({ x: 110, y: 50, width: 100, height: 40 });
        expect(res.contentHeight).toBe(90);

        const mixed = solveGrid(
            [makeBox(undefined, undefined), makeBox(undefined, undefined)],
            200,
            30,
            { cols: [40, '1fr'], align: 'stretch' }
        );
        expect(mixed.rects[0]).toEqual({ x: 0, y: 0, width: 40, height: 30 });
        expect(mixed.rects[1]).toEqual({ x: 40, y: 0, width: 160, height: 30 });
    });

    // 验证纯函数 layoutCol 与 layoutRow 支持具名槽位、弹性份数和父偏移继承
    it('computes named ElementLocator slots cleanly via layoutCol, layoutRow, and insetBox', () => {
        const page = layoutCol(
            [10, 20, 400, 300],
            { header: 40, body: '1fr', footer: 36 },
            { gap: 8, padding: 10 }
        );

        expect(page.slots.header).toEqual([20, 30, 380, 40]);
        expect(page.slots.body).toEqual([20, 78, 380, 188]);
        expect(page.slots.footer).toEqual([20, 274, 380, 36]);

        const footer = layoutRow(
            page.slots.footer,
            { left: '1fr', ok: 80 },
            { gap: 10 }
        );
        expect(footer.slots.left).toEqual([20, 274, 290, 36]);
        expect(footer.slots.ok).toEqual([320, 274, 80, 36]);

        expect(insetBox([10, 20, 100, 80], [5, 10])).toEqual([20, 25, 80, 70]);
    });

    // 验证纯函数 layoutWrap 自动折行与 layoutGrid 跨格产出精确 ElementLocator
    it('computes wrapped tag locs via layoutWrap and spanned grid locs via layoutGrid', () => {
        const wrapped = layoutWrap(200, [80, 90, 70, 60], {
            rowHeight: 24,
            gap: [6, 10]
        });
        expect(wrapped.lineCount).toBe(2);
        expect(wrapped.height).toBe(54);
        expect(wrapped.locs[0]).toEqual([0, 0, 80, 24]);
        expect(wrapped.locs[1]).toEqual([90, 0, 90, 24]);
        expect(wrapped.locs[2]).toEqual([0, 30, 70, 24]);
        expect(wrapped.locs[3]).toEqual([80, 30, 60, 24]);

        const grid = layoutGrid([10, 20, 210, 100], {
            cols: 2,
            rows: 2,
            gap: 10
        });
        expect(grid.cols).toBe(2);
        expect(grid.rows).toBe(2);
        expect(grid.locs[0]).toEqual([10, 20, 100, 45]);
        expect(grid.locs[3]).toEqual([120, 75, 100, 45]);
    });
});
