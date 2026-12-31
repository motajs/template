# 地图渲染器与扩展

中级教程的[客户端事件与画面特效](../../intermediate/client-events-and-effects.md)和[客户端钩子与显伤](../../intermediate/client-hooks-and-damage.md)介绍了如何通过事件指令和默认显伤控制地图画面。当你需要调整超高图块的缩放对齐、在地图上叠加自定义覆盖层图块、动态挂载格内文字，或编写 WebGL2 全图后处理特效时，就需要直接与地图渲染器（`IMapRenderer`）及其扩展对象打交道。

## 双渲染器分工与渲染管线

客户端同时持有两个 `IMapRenderer` 实例，挂载在 `IClientBase` 上：

| 实例                | 职责                           | 画布尺寸策略                                             |
| ------------------- | ------------------------------ | -------------------------------------------------------- |
| `mainMapRenderer`   | 渲染游戏主画面中的当前楼层     | 随主界面布局与地图视口变化                               |
| `expandMapRenderer` | 渲染缩略图、浏览地图与楼层预览 | 构造后调用 `freezeCanvasSize()` 冻结，避免频繁重建帧缓冲 |

底层渲染采用 WebGL2 实例化绘制（Instanced Rendering）：`IMapVertexGenerator` 会按 `IBlockSplitter` 把静态图层切成三维张量 `[B, L, T]`（分块、图层、图块）的实例化数组，仅对脏区域和视口内分块（由 `IMapViewportController` 裁剪）更新缓冲并提交绘制；半透明图块与移动图块则进入独立的覆盖层（Overlay）按优先级排序绘制；最后通过双帧缓冲（Ping-Pong FBO）依次执行已启用的后处理效果。

```mermaid
flowchart LR
    A["静态分块层<br/>Instanced Buffer"] --> B["覆盖层图块<br/>IOverlayBlock"]
    B --> C["Ping-Pong FBO<br/>PostEffect 链"]
    C --> D["MapRenderItem<br/>输出到主画布"]
```

在 Vue 渲染树中，`<map-render renderer={state.mainMapRenderer} />` 标签通过 `IMapRenderItem` 把地图渲染器的离屏 WebGL2 画布绘制到主场景中。

## 图块缩放与背景配置

当素材图块尺寸与地图格子尺寸不一致时（例如 32×48 的高个子角色或大尺寸建筑图块），可以通过 `mainMapRenderer.configRendering(...)` 控制缩放与对齐策略：

```ts
import {
    MapTileAlign,
    MapTileBehavior,
    MapTileSizeTestMode
} from '@user/client-base';
import { IClientCore } from '@user/client-modules';

/** 配置大尺寸图块按宽度等比缩放并底部居中对齐，避免人物被压扁 */
export function setupTallTileRendering(state: IClientCore): void {
    state.mainMapRenderer.configRendering({
        // 图块大于格子时：宽度贴合格子，高度按原始宽高比向上延伸
        minBehavior: MapTileBehavior.FitWidth,
        // 图块小于格子时：保持原始像素尺寸
        magBehavior: MapTileBehavior.KeepSize,
        // 水平居中、竖直贴底（脚底落在格子下边缘）
        tileAlignX: MapTileAlign.Center,
        tileAlignY: MapTileAlign.End,
        // 只要宽或高任一超出格子尺寸，就按 minBehavior 处理
        tileTestMode: MapTileSizeTestMode.WidthOrHeight,
        // 全局图块帧动画间隔（毫秒）
        frameSpeed: 400
    });
}
```

`MapTileBehavior` 共有四种行为：

- `FitToSize`：强行拉伸至与格子完全等宽等高。
- `KeepSize`：保持素材原始像素大小，位置受 `tileAlignX` / `tileAlignY` 影响。
- `FitWidth`：等比缩放使宽度等于格子宽度，竖直方向按 `tileAlignY` 对齐（适合立绘式高图块）。
- `FitHeight`：等比缩放使高度等于格子高度，水平方向按 `tileAlignX` 对齐。

楼层背景可以通过 `setStaticBackground`、`setDynamicBackground`（注意需传普通动画而非无限循环 `cycled` 纹理）或 `setTileBackground(tileNum)` 设置，并用 `configBackground` 调整平铺方式（`MapBackgroundRepeat.Repeat` / `RepeatMirror` / `ClampToEdge`）与渲染尺寸。

## 覆盖层图块与移动动画

静态分块适合成百上千个静止图块，不适合逐帧修改坐标或半透明过渡。需要在地图上平滑移动、淡入淡出或临时叠加贴图时，使用 `addOverlayBlock` 创建覆盖层图块（`IOverlayBlock`），再配合 `IRenderBlockMover` 驱动运动：

```ts
import { IClientCore } from '@user/client-modules';
import { IMapLayer } from '@user/data-base';

/** 在指定图层叠加一个半透明图块并修改位置与帧 */
export function spawnGhostOverlay(
    state: IClientCore,
    layer: IMapLayer,
    tileNum: number,
    x: number,
    y: number
): () => void {
    const overlay = state.mainMapRenderer.addOverlayBlock(layer, tileNum, x, y);
    overlay.setAlpha(0.6);
    overlay.useSpecifiedFrame(0);
    // 支持小数坐标，适合像素级平滑偏移
    overlay.setPos(x + 0.25, y - 0.15);

    // 返回清理函数；若需写回静态层，可调用 overlay.toStatic(layer, x, y)
    return () => {
        overlay.destroy();
    };
}
```

需要注意两条内部规则：

- 静态图块把不透明度设为小于 `1` 时会自动提升为覆盖层图块，但覆盖层图块把不透明度设回 `1` 时**不会**自动降级回静态层；必须显式调用 `toStatic(layer, x, y)` 或 `destroy()` 释放槽位。
- 如果只需要按条件临时改变某些静态图块的视觉不透明度（例如勇士走到高大前景下方时前景自动半透明），不要把图块提升为覆盖层，而是通过 `mainMapRenderer.vertex.setStaticAlphaResolver(resolver)` 注册纯视觉解析器，它在分块重建后仍会自动保持一致。

## 内置地图扩展对象

`ClientCore` 已经为主地图渲染器装配了三个高频扩展控制器，直接挂载在 `IClientBase` 上：

| 属性                  | 接口                      | 职责                                                                             |
| --------------------- | ------------------------- | -------------------------------------------------------------------------------- |
| `heroRenderer`        | `IMapHeroRenderer`        | 勇士行走动画、朝向、跟随者、`transitionAlpha`、获取视觉坐标 `getHeroVisualPos()` |
| `doorRenderer`        | `IMapDoorRenderer`        | 开门逐帧动画与同步跳过                                                           |
| `dynamicTileRenderer` | `IMapDynamicTileRenderer` | 数据端动态图块在地图上的平滑移动渲染                                             |

三者都提供 `setSkipAnimate(skip: boolean)` 方法。在录像回退补跑、快速切层等不需要过渡动画的场景中，调用 `setSkipAnimate(true)` 可以让状态一步到位，避免视觉队列堆积；完成后务必在 `finally` 中恢复为 `false`。

## 地图附着文字管理器

显伤数字、区域角标或格内倒计时都属于随地图坐标滚动的文字。`state.mainMapTextManager`（`IMapTextManager`）按图块坐标管理这些文字，并在渲染分块时自动裁剪视野外的格子：

```ts
import { Font } from '@motajs/render';
import { IClientCore } from '@user/client-modules';

const MARKER_FONT = Font.defaults({ size: 12, weight: 700 });

/** 在 (x, y) 格子右上角绘制一个红色警报标记，返回移除句柄 */
export function attachCellBadge(
    state: IClientCore,
    x: number,
    y: number,
    label: string
): () => void {
    const area = state.mainMapTextManager.requireBlockArea(x, y);
    if (!area) return () => {};

    // px / py 是相对于当前图块左上角的像素偏移，而非整张地图坐标
    const index = area.addTextRenderable({
        text: label,
        font: MARKER_FONT,
        fill: true,
        stroke: true,
        fillStyle: '#ff6666',
        strokeStyle: '#000000',
        px: 30,
        py: 2,
        textAlign: 'right',
        textBaseline: 'top'
    });

    return () => {
        area.removeTextRenderableByIndex(index);
    };
}
```

调用 `area.clear()` 可清空单个格子里的全部附着文字；切层时应清理旧楼层的标记或使用独立句柄管理，避免把显伤系统写入的文字一并清掉。

## WebGL2 地图后处理效果

全图滤镜、暗角、昼夜色调或光照层都通过 `IMapRendererPostEffect` 接入地图渲染器的 Ping-Pong FBO 链路。通过 `mainMapRenderer.addPostEffect(effect, priority)` 注册，优先级数值决定执行先后（例如内置光照插件 `ClientLightPlugin` 使用 `LIGHT_POST_EFFECT_PRIORITY = 200`）。

```ts
import { IContextData, IMapRendererPostEffect } from '@user/client-base';

/** 最小地图后处理骨架：开启后将地图画面做简单暗角或色调处理 */
export class CustomTintPostEffect implements IMapRendererPostEffect {
    private isEnabled: boolean = false;
    private program: WebGLProgram | null = null;
    private vao: WebGLVertexArrayObject | null = null;

    get enabled(): boolean {
        return this.isEnabled;
    }

    enable(): void {
        this.isEnabled = true;
    }

    disable(): void {
        this.isEnabled = false;
    }

    init(gl: WebGL2RenderingContext, _data: IContextData): void {
        // 在此处编译顶点/片段着色器、链接 program 并创建全屏四边形 VAO
        this.vao = gl.createVertexArray();
        // ...编译着色器并赋值给 this.program
    }

    render(
        gl: WebGL2RenderingContext,
        input: WebGLTexture,
        output: WebGLFramebuffer | null,
        _data: IContextData
    ): void {
        if (!this.program || !this.vao) return;
        // 绑定目标 FBO（output 为 null 时直接写入画布）
        gl.bindFramebuffer(gl.FRAMEBUFFER, output);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, input);
        gl.bindVertexArray(this.vao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
}
```

写后处理时有两条必须遵守的 WebGL2 约束：

- 不要在 `render` 中修改 `gl.viewport`：渲染器在调用前已经按当前渲染尺寸设置好视口。
- 需要自己绑定 `output` FBO（含 `null` 情况）、绑定 `input` 纹理并清空目标颜色缓冲，不要假设上一个效果留下的 GL 状态依然有效。

## 边界与注意

- **覆盖层贴图应预先打进图集**：给 `IOverlayBlock.setTexture(...)` 传入未在当前图集里的图像源会触发图集动态重建，造成明显卡顿；素材准备方式见[素材管理与自动元件](./materials-and-autotile.md)。
- **不要修改 `expandMapRenderer` 的画布尺寸**：它的画布尺寸在初始化时已调用 `freezeCanvasSize()` 冻结，强行修改会破坏缩略图与浏览地图之间的共享帧缓冲。
- **切层或改动后按需请求重绘**：通过低层接口直接修改了渲染状态但未触及数据层钩子时，调用 `mainMapRenderer.requestUpdate()` 申请下一周期重绘。
- **关于更底层的渲染树组件**：本篇聚焦地图渲染器本身；如果要开发地图之外的自定义画布元素或着色器组件，可进一步参阅[渲染指南](../../render-guide/)（难度较高，常规玩法定制一般不需要深入，复杂 UI 效果也可以直接交由 AI Agent 协助实现）。

返回[高级 II 导览](./index.md)。
