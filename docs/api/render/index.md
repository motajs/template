# `@motajs/render`

- **源码路径**：`packages/render`
- **架构层级**：核心渲染引擎层
- **核心职责**：提供画布渲染树（`MotaRenderer`）、基础容器与图形/文字/图片/WebGL2/Shader 节点、二维/三维变换矩阵、指针/滚轮捕获冒泡事件体系，以及纹理切分与 MaxRects 图集打包工具。

## 渲染树与核心元素（`core`）

| 导出符号                                                                                                         | 类型              | 说明                                                         |
| ---------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------ |
| `MotaRenderer` / `IRenderTreeRoot` / `IMotaRendererConfig`                                                       | Class / Interface | 画布渲染树根节点（尺寸、缩放、注册自定义元素、驱动逐帧重绘） |
| `RenderItem` / `IRenderItem` / `Container` / `CustomContainer` / `CustomRenderItem`                              | Class / Interface | 元素基类、通用容器、自定义容器与 Canvas 2D 自绘元素          |
| `RenderText` / `RenderImage` / `Animated` / `Comment`                                                            | Class             | 单行文字、静态图片、序列帧动画与注释占位节点                 |
| `GraphicItemBase` / `Rect` / `RectR` / `Circle` / `Ellipse` / `Line` / `BezierCurve` / `QuadraticCurve` / `Path` | Class             | 八种内置矢量图形元素与公共基类                               |
| `GL2` / `GL2Program` / `Shader` / `ShaderProgram`                                                                | Class             | WebGL2 画布节点与自定义片段着色器元素                        |
| `MotaOffscreenCanvas2D`                                                                                          | Class             | 离屏 2D 画布缓存封装                                         |
| `Transform` / `Transform3D` / `ITransformUpdatable`                                                              | Class / Interface | 2D / 3D 仿射变换矩阵与脏更新接口                             |
| `ElementLocator` / `ElementAnchor` / `ElementScale` / `RenderPosition`                                           | Type / Enum       | 元素定位数组 `[x, y, w?, h?]`、锚点、缩放与绘制位置          |

## 交互事件（`core/event`）

| 导出符号                                                                     | 类型      | 说明                                      |
| ---------------------------------------------------------------------------- | --------- | ----------------------------------------- |
| `ActionType` / `MouseType` / `WheelType` / `EventProgress`                   | Enum      | 指针/点击/滚轮动作类型与捕获/冒泡阶段枚举 |
| `IActionEvent` / `IWheelEvent` / `ERenderItemActionEvent` / `ActionEventMap` | Interface | 画布命中测试后的交互事件对象与元素事件表  |

## 纹理与图集（`assets`）

| 导出符号                                                                                        | 类型              | 说明                                                       |
| ----------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------- |
| `Texture` / `ITexture` / `ITextureRenderable` / `TextureStore`                                  | Class / Interface | 纹理包装对象、可渲染源与纹理存储                           |
| `TextureRowSplitter` / `TextureColumnSplitter` / `TextureGridSplitter` / `TextureAssetSplitter` | Class             | 按行、按列、按网格与按图集清单切分纹理的切分器             |
| `TextureRowAnimater` / `TextureColumnAnimater` / `TextureScanAnimater`                          | Class             | 序列帧切分动画生成器                                       |
| `TextureGridComposer` / `TextureMaxRectsComposer` / `TextureMaxRectsWebGL2Composer`             | Class             | 网格与 MaxRects 矩形装箱图集打包器（含 WebGL2 与流式版本） |

## 样式（`style`）

导出 `Font`（字体构造与默认变体 `Font.defaults(...)`）、`CanvasStyle`（颜色/渐变/样式联合类型）等样式工具。

## 关联教程

- [渲染指南 · 基础图形](../../render-guide/basics/basic-shapes.md)、[容器与坐标](../../render-guide/basics/container-and-coordinates.md)、[图片与纹理](../../render-guide/basics/image-and-texture.md)
- [渲染指南 · 层级、变换与性能](../../render-guide/basics/layer-transform-performance.md)
