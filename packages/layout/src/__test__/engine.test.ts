// 测试纯函数 Flex 与 Grid 布局算法：对齐、伸缩约束、换行、轨道分配、绝对定位、嵌套测量与像素取整
import { describe, expect, it } from 'vitest';
import { computeFlexLayout } from '../engine/flex';
import { computeGridLayout } from '../engine/grid';
import { repeat } from '../engine/utils';
import { ILayoutChildInput, ILayoutItemStyle } from '../types';

function makeBox(
    w?: number,
    h?: number,
    style: ILayoutItemStyle = {},
    resizable: boolean = true
): ILayoutChildInput {
    return {
        style,
        explicitWidth: w,
        explicitHeight: h,
        intrinsicWidth: w ?? 0,
        intrinsicHeight: h ?? 0,
        resizable
    };
}

function makeIntrinsic(
    w: number,
    h: number,
    style: ILayoutItemStyle = {}
): ILayoutChildInput {
    return {
        style,
        intrinsicWidth: w,
        intrinsicHeight: h,
        resizable: false
    };
}

describe('computeFlexLayout', () => {
    // 验证 row 主轴排布、padding、gap 与交叉轴 stretch/center/end 对齐
    it('lays out row items with padding, gap, and cross-axis alignments', () => {
        const children = [
            makeBox(40, undefined, {}),
            makeBox(50, 20, { alignSelf: 'center' }),
            makeBox(30, 16, { alignSelf: 'end' })
        ];
        const res = computeFlexLayout(children, 200, 100, {
            direction: 'row',
            padding: [10, 12],
            gap: 8,
            align: 'stretch'
        });

        expect(res.rects[0]).toEqual({ x: 12, y: 10, width: 40, height: 80 });
        expect(res.rects[1]).toEqual({ x: 60, y: 40, width: 50, height: 20 });
        expect(res.rects[2]).toEqual({ x: 118, y: 74, width: 30, height: 16 });
    });

    // 验证 grow 与 shrink 在 min/max 夹紧下的迭代再分配以及边缘像素取整零缝隙
    it('distributes grow/shrink with min/max clamping and seamless pixel rounding', () => {
        // 3 个等权 grow 均分 200px：67 + 66 + 67 = 200，无 1px 缝隙
        const equalThree = [
            makeBox(undefined, 20, { grow: 1 }),
            makeBox(undefined, 20, { grow: 1 }),
            makeBox(undefined, 20, { grow: 1 })
        ];
        const eqRes = computeFlexLayout(equalThree, 200, 40, {
            direction: 'row',
            roundToPixel: true
        });
        expect(eqRes.rects[0].x).toBe(0);
        expect(eqRes.rects[0].x + eqRes.rects[0].width).toBe(eqRes.rects[1].x);
        expect(eqRes.rects[1].x + eqRes.rects[1].width).toBe(eqRes.rects[2].x);
        expect(eqRes.rects[2].x + eqRes.rects[2].width).toBe(200);

        // 第一项 maxWidth=40 触发冻结后，剩余 160px 全部分配给第二项
        const clamped = [
            makeBox(undefined, 20, { grow: 1, maxWidth: 40 }),
            makeBox(undefined, 20, { grow: 1 })
        ];
        const clampRes = computeFlexLayout(clamped, 200, 40, {
            direction: 'row'
        });
        expect(clampRes.rects[0].width).toBe(40);
        expect(clampRes.rects[1].width).toBe(160);
        expect(clampRes.rects[1].x).toBe(40);

        // 溢出收缩时 minWidth=80 冻结，另一项承担剩余收缩
        const shrunk = [
            makeBox(100, 20, { shrink: 1, minWidth: 80 }),
            makeBox(100, 20, { shrink: 1 })
        ];
        const shrinkRes = computeFlexLayout(shrunk, 120, 40, {
            direction: 'row'
        });
        expect(shrinkRes.rects[0].width).toBe(80);
        expect(shrinkRes.rects[1].width).toBe(40);
    });

    // 验证 justify（between/around/evenly/center/end）、row-reverse 与 order 稳定排序
    it('supports justify modes, reverse direction, and stable order sorting', () => {
        const children = [
            makeBox(20, 20, { order: 2 }),
            makeBox(20, 20, { order: 1 }),
            makeBox(20, 20, { order: 1 })
        ];
        const between = computeFlexLayout(children, 100, 20, {
            direction: 'row',
            justify: 'between'
        });
        // order=1 的索引 1、2 在前，order=2 的索引 0 在最后
        expect(between.rects[1].x).toBe(0);
        expect(between.rects[2].x).toBe(40);
        expect(between.rects[0].x).toBe(80);

        const reversed = computeFlexLayout(
            [makeBox(20, 20), makeBox(30, 20)],
            100,
            20,
            { direction: 'row-reverse', gap: 10 }
        );
        expect(reversed.rects[1].x).toBe(0);
        expect(reversed.rects[0].x).toBe(40);
    });

    // 验证 wrap 多行折行、rowGap/columnGap 与 alignContent
    it('wraps overflowing items onto multiple lines with rowGap and alignContent', () => {
        const children = [makeBox(60, 20), makeBox(60, 30), makeBox(60, 25)];
        const res = computeFlexLayout(children, 130, 120, {
            direction: 'row',
            wrap: 'wrap',
            rowGap: 10,
            columnGap: 8,
            align: 'start',
            alignContent: 'end'
        });
        // 第 1 行放 [0, 1]（60+8+60=128 <= 130），行高 30；第 2 行放 [2]，行高 25；总高 65
        // alignContent='end' => 起始 y = 120 - 65 = 55
        expect(res.rects[0]).toEqual({ x: 0, y: 55, width: 60, height: 20 });
        expect(res.rects[1]).toEqual({ x: 68, y: 55, width: 60, height: 30 });
        expect(res.rects[2]).toEqual({ x: 0, y: 95, width: 60, height: 25 });
    });

    // 验证 absolute 脱离文档流子项按 inset 铺满父容器且不影响流式排布，同时非可拉伸叶节点保持固有尺寸
    it('positions absolute inset children out of flow and preserves intrinsic leaf sizes', () => {
        const children = [
            makeBox(undefined, undefined, { absolute: true, inset: 0 }),
            makeIntrinsic(48, 16, { alignSelf: 'center' }),
            makeBox(undefined, 24, { grow: 1 })
        ];
        const res = computeFlexLayout(children, 200, 100, {
            direction: 'column',
            padding: 10,
            gap: 6
        });

        // 背景绝对定位铺满整盒 200x100
        expect(res.rects[0]).toEqual({ x: 0, y: 0, width: 200, height: 100 });
        // 文本叶节点居中且保持 48x16 不被拉伸
        expect(res.rects[1]).toEqual({ x: 76, y: 10, width: 48, height: 16 });
        // 剩余高度 80 - 16 - 6 = 58
        expect(res.rects[2]).toEqual({ x: 10, y: 32, width: 180, height: 58 });
    });

    // 验证嵌套宽定高 measure 回调在单趟求解中自动反推容器高度
    it('supports single-pass height-for-width measurement for nested content', () => {
        const wrappingChild: ILayoutChildInput = {
            style: { grow: 1 },
            intrinsicWidth: 400,
            intrinsicHeight: 20,
            resizable: true,
            measure(availW) {
                const w = availW ?? 400;
                const lines = Math.ceil(400 / Math.max(1, w));
                return { width: w, height: lines * 20 };
            }
        };
        const res = computeFlexLayout(
            [makeBox(50, 20, { shrink: 0 }), wrappingChild],
            150,
            undefined,
            { direction: 'row', gap: 0, align: 'start' }
        );
        // wrappingChild 分到 100px 宽 -> 400/100 = 4 行 = 80px 高
        expect(res.rects[1]).toEqual({ x: 50, y: 0, width: 100, height: 80 });
        expect(res.contentHeight).toBe(80);
    });
});

describe('computeGridLayout', () => {
    // 验证强类型数组 + repeat() 与字符串简写轨道、fr/px/auto 求解以及自动流式放置
    it('solves fixed, auto, and fr grid tracks with repeat() and string shorthand', () => {
        const makeAutoHeight = (intrinsicH: number): ILayoutChildInput => ({
            style: {},
            intrinsicWidth: 0,
            intrinsicHeight: intrinsicH,
            resizable: true
        });
        const children = [
            makeAutoHeight(30),
            makeAutoHeight(40),
            makeAutoHeight(20),
            makeAutoHeight(25)
        ];
        const res = computeGridLayout(children, 260, undefined, {
            columns: [60, ...repeat(2, '1fr')],
            gap: [8, 10],
            padding: 10
        });
        // 内容宽 240，列宽 60 + (240 - 60 - 20)/2 = 80, 80
        expect(res.rects[0]).toEqual({ x: 10, y: 10, width: 60, height: 40 });
        expect(res.rects[1]).toEqual({ x: 80, y: 10, width: 80, height: 40 });
        expect(res.rects[2]).toEqual({ x: 170, y: 10, width: 80, height: 40 });
        expect(res.rects[3]).toEqual({ x: 10, y: 58, width: 60, height: 25 });
        expect(res.contentHeight).toBe(93);

        // 字符串简写产生完全相同的结果
        const strRes = computeGridLayout(children, 260, undefined, {
            columns: '60px repeat(2, 1fr)',
            gap: [8, 10],
            padding: 10
        });
        expect(strRes.rects).toEqual(res.rects);
    });

    // 验证 1-based 显式 col/row 定位、colSpan/rowSpan 跨格以及自动放置避让已占单元格
    it('places explicit 1-based col/row and spanning items and avoids occupied cells', () => {
        const children = [
            makeBox(undefined, undefined, { col: 1, row: 1, colSpan: 2 }),
            makeBox(undefined, undefined, { rowSpan: 2 }),
            makeBox(undefined, undefined),
            makeBox(undefined, undefined)
        ];
        const res = computeGridLayout(children, 300, 100, {
            columns: repeat(3, '1fr'),
            rows: [40, 40],
            gap: [10, 0]
        });
        // item0 占 (r0, c0..c1)，item1 自动落到 (r0..r1, c2)，item2 落到 (r1, c0)，item3 落到 (r1, c1)
        expect(res.rects[0]).toEqual({ x: 0, y: 0, width: 200, height: 40 });
        expect(res.rects[1]).toEqual({ x: 200, y: 0, width: 100, height: 90 });
        expect(res.rects[2]).toEqual({ x: 0, y: 50, width: 100, height: 40 });
        expect(res.rects[3]).toEqual({ x: 100, y: 50, width: 100, height: 40 });
    });

    // 验证单元格内 justifyItems/alignItems、子项覆盖与脱离文档流的 absolute 子项
    it('aligns non-stretched items inside grid cells and supports absolute overlays', () => {
        const children = [
            makeBox(undefined, undefined, { absolute: true, inset: 4 }),
            makeIntrinsic(30, 14),
            makeBox(40, 20, { justifySelf: 'end', alignSelf: 'end' })
        ];
        const res = computeGridLayout(children, 200, 60, {
            columns: repeat(2, '1fr'),
            rows: [60],
            justifyItems: 'center',
            alignItems: 'center'
        });

        expect(res.rects[0]).toEqual({ x: 4, y: 4, width: 192, height: 52 });
        expect(res.rects[1]).toEqual({ x: 35, y: 23, width: 30, height: 14 });
        expect(res.rects[2]).toEqual({ x: 160, y: 40, width: 40, height: 20 });
    });
});
