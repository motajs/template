/** 原生 Canvas2D 可接受的填充/描边值 */
export type NativeCanvasStyle = string | CanvasGradient | CanvasPattern;

/**
 * 可解析为原生 Canvas2D `fillStyle` / `strokeStyle` 的样式描述对象接口
 * （颜色、渐变、图案等统一实现该接口，避免跨画布共享原生对象）
 */
export interface IRenderStyle {
    /**
     * 在指定画布上下文与目标尺寸下解析出原生填充/描边样式
     * @param ctx 目标 Canvas2D 渲染上下文
     * @param width 目标元素宽度（供相对比例坐标换算）
     * @param height 目标元素高度（供相对比例坐标换算）
     */
    resolve(
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number
    ): NativeCanvasStyle;
}
