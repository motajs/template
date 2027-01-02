import { describe, expect, it, vi } from 'vitest';
import { Color, normalizeColorString } from '../color';
import { Font } from '../font';
import { LinearGradient, RadialGradient } from '../gradient';
import { Pattern } from '../pattern';
import { resolveCanvasStyle } from '../resolve';

function createMockCtx() {
    const linearCalls: { args: number[]; stops: [number, string][] }[] = [];
    const radialCalls: { args: number[]; stops: [number, string][] }[] = [];
    const patternCalls: { source: unknown; repetition: string }[] = [];

    const ctx = {
        createLinearGradient: vi.fn(
            (x0: number, y0: number, x1: number, y1: number) => {
                const record = {
                    args: [x0, y0, x1, y1],
                    stops: [] as [number, string][]
                };
                linearCalls.push(record);
                return {
                    addColorStop: (offset: number, color: string) => {
                        record.stops.push([offset, color]);
                    }
                } as unknown as CanvasGradient;
            }
        ),
        createRadialGradient: vi.fn(
            (
                x0: number,
                y0: number,
                r0: number,
                x1: number,
                y1: number,
                r1: number
            ) => {
                const record = {
                    args: [x0, y0, r0, x1, y1, r1],
                    stops: [] as [number, string][]
                };
                radialCalls.push(record);
                return {
                    addColorStop: (offset: number, color: string) => {
                        record.stops.push([offset, color]);
                    }
                } as unknown as CanvasGradient;
            }
        ),
        createPattern: vi.fn((source: unknown, repetition: string) => {
            patternCalls.push({ source, repetition });
            return {
                setTransform: vi.fn()
            } as unknown as CanvasPattern;
        })
    } as unknown as CanvasRenderingContext2D;

    return { ctx, linearCalls, radialCalls, patternCalls };
}

describe('@motajs/render style system', () => {
    // 验证 Color 解析各种格式（hex/rgb/rgba/hsl/transparent）、输出兼容字符串以及 alpha/mix 变换
    it('parses and transforms Color values cleanly across hex, rgb, hsl, and alpha/mix', () => {
        const c1 = Color.hex('#f80c')!;
        expect(c1.r).toBe(255);
        expect(c1.g).toBe(136);
        expect(c1.b).toBe(0);
        expect(c1.a).toBeCloseTo(204 / 255, 3);
        expect(c1.string()).toMatch(/^rgba\(255,136,0,0\.8/);

        const c2 = Color.parse('#11223380')!;
        expect(c2.toHex(true)).toBe('#11223380');
        expect(c2.alpha(1).string()).toBe('rgb(17,34,51)');

        const hslRed = Color.hsl(0, 100, 50);
        expect(hslRed.toRGBA()).toEqual([255, 0, 0, 1]);
        expect(Color.parse('hsl(120 100% 50% / 50%)')?.toRGBA()).toEqual([
            0, 255, 0, 0.5
        ]);
        expect(Color.parse('transparent')?.toRGBA()).toEqual([0, 0, 0, 0]);

        const mid = Color.rgb(0, 0, 0, 0).mix('#ffffff', 0.5);
        expect(mid.r).toBe(128);
        expect(mid.g).toBe(128);
        expect(mid.b).toBe(128);
        expect(mid.a).toBe(0.5);

        // 静态预置色与命名解析
        expect(Color.transparent.toRGBA()).toEqual([0, 0, 0, 0]);
        expect(Color.gold.toRGBA()).toEqual([255, 215, 0, 1]);
        expect(Color.black.alpha(0.5).string()).toBe('rgba(0,0,0,0.5)');
        expect(Color.parse('gold')).toBe(Color.gold);
        expect(Color.parse('white')).toBe(Color.white);
    });

    // 验证 #RGBA / #RRGGBBAA 字符串自动规范化为 rgba(...)，普通颜色字符串原样透传
    it('normalizes 4/8-digit hex alpha strings while passing standard color strings untouched', () => {
        expect(normalizeColorString('#fff')).toBe('#fff');
        expect(normalizeColorString('#112233')).toBe('#112233');
        expect(normalizeColorString('gold')).toBe('gold');
        expect(normalizeColorString('#ff000080')).toBe('rgba(255,0,0,0.502)');
        expect(normalizeColorString('#0f0f')).toBe('rgb(0,255,0)');
        expect(normalizeColorString('#0000')).toBe('rgba(0,0,0,0)');
    });

    // 验证 LinearGradient 与 RadialGradient 按目标 ctx 独立缓存（禁止跨画布复用），并在元素尺寸变化时自动重建
    it('caches gradients per ctx without cross-canvas sharing and invalidates on resize', () => {
        const a = createMockCtx();
        const b = createMockCtx();
        const grad = LinearGradient.vertical('#ff000080', Color.rgb(0, 0, 255));

        const g1 = resolveCanvasStyle(a.ctx, grad, 100, 200);
        const g2 = resolveCanvasStyle(a.ctx, grad, 100, 200);
        expect(g1).toBe(g2);
        expect(a.linearCalls).toHaveLength(1);
        expect(a.linearCalls[0].args).toEqual([0, 0, 0, 200]);
        expect(a.linearCalls[0].stops).toEqual([
            [0, 'rgba(255,0,0,0.502)'],
            [1, 'rgb(0,0,255)']
        ]);

        // 尺寸变化后在同一 ctx 上重建
        const g3 = resolveCanvasStyle(a.ctx, grad, 100, 300);
        expect(g3).not.toBe(g1);
        expect(a.linearCalls).toHaveLength(2);
        expect(a.linearCalls[1].args).toEqual([0, 0, 0, 300]);

        // 另一张画布 b 独立创建自己的 CanvasGradient，不复用画布 a 的对象
        const gb = resolveCanvasStyle(b.ctx, grad, 100, 300);
        expect(gb).not.toBe(g3);
        expect(b.linearCalls).toHaveLength(1);

        // RadialGradient 相对比例按较长边换算半径
        const radial = RadialGradient.center('#fff', '#0000');
        resolveCanvasStyle(a.ctx, radial, 200, 100);
        expect(a.radialCalls[0].args).toEqual([100, 50, 0, 100, 50, 100]);
        expect(a.radialCalls[0].stops).toEqual([
            [0, '#fff'],
            [1, 'rgba(0,0,0,0)']
        ]);
    });

    // 验证 px 单位渐变不因元素宽高变化重复重建，且 Pattern 按 ctx 独立缓存
    it('keeps px-unit gradients cached across resizes and caches Pattern per ctx', () => {
        const a = createMockCtx();
        const b = createMockCtx();
        const pxGrad = new LinearGradient(
            0,
            0,
            0,
            64,
            [
                [0, '#000'],
                [1, '#0000']
            ],
            'px'
        );
        const r1 = pxGrad.resolve(a.ctx, 100, 64);
        const r2 = pxGrad.resolve(a.ctx, 300, 128);
        expect(r1).toBe(r2);
        expect(a.linearCalls).toHaveLength(1);

        const fakeImg = { width: 32, height: 32 } as HTMLImageElement;
        const pat = new Pattern(fakeImg, 'repeat');
        const pa1 = resolveCanvasStyle(a.ctx, pat, 100, 100);
        const pa2 = resolveCanvasStyle(a.ctx, pat, 200, 200);
        const pb = resolveCanvasStyle(b.ctx, pat, 100, 100);
        expect(pa1).toBe(pa2);
        expect(pb).not.toBe(pa1);
        expect(a.patternCalls).toHaveLength(1);
        expect(b.patternCalls).toHaveLength(1);
    });
});

describe('Font dynamic defaults', () => {
    // 验证模块顶层创建的 Font.defaults 与 Font.clone 会响应后续 Font.setDefaults 更新未显式覆盖的字段
    it('inherits updated default font fields lazily after Font.setDefaults', () => {
        const snapshot = new Font(
            Font.defaultFamily,
            Font.defaultSize,
            Font.defaultSizeUnit,
            Font.defaultWeight,
            Font.defaultItalic
        );
        try {
            const titleFont = Font.defaults({ size: 20 });
            const boldTitle = Font.clone(titleFont, { weight: 700 });
            const fixedFont = new Font('Courier', 14);

            expect(titleFont.family).toBe('Verdana');
            expect(titleFont.string()).toContain('20px Verdana');

            Font.setDefaults(new Font('KaiTi', 18, 'px', 500, false));

            expect(titleFont.family).toBe('KaiTi');
            expect(titleFont.size).toBe(20);
            expect(titleFont.weight).toBe(500);
            expect(titleFont.string()).toContain('500 20px KaiTi');

            expect(boldTitle.family).toBe('KaiTi');
            expect(boldTitle.size).toBe(20);
            expect(boldTitle.weight).toBe(700);
            expect(boldTitle.string()).toContain('700 20px KaiTi');

            // 显式通过 new Font 构造的字体不受后续全局默认变更影响
            expect(fixedFont.family).toBe('Courier');
            expect(fixedFont.string()).toContain('14px Courier');
        } finally {
            Font.setDefaults(snapshot);
        }
    });
});
