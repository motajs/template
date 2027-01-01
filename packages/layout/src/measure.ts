import { Font, MotaOffscreenCanvas2D } from '@motajs/render';
import { ILayoutMeasuredSize } from './types';

let measureCanvas: MotaOffscreenCanvas2D | null = null;

/**
 * 测量单行文本在指定字体下的近似绘制宽高（供纯函数 layoutWrap 等直接使用）
 */
export function measureTextBox(
    text: string,
    font: Font = Font.defaults(),
    strokeWidth: number = 1
): ILayoutMeasuredSize {
    if (!measureCanvas) {
        measureCanvas = new MotaOffscreenCanvas2D();
        measureCanvas.setHD(false);
        measureCanvas.setScale(1);
        measureCanvas.size(1, 1);
    }
    const ctx = measureCanvas.ctx;
    ctx.textBaseline = 'bottom';
    ctx.font = font.string();
    const metrics = ctx.measureText(text);
    const ascent = metrics.actualBoundingBoxAscent || font.size;
    const descent = metrics.actualBoundingBoxDescent || 0;
    const pad = strokeWidth * 2;
    return {
        width: Math.ceil(metrics.width + pad),
        height: Math.ceil(ascent + descent + pad + 2)
    };
}
