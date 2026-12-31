# `@motajs/render-vue`

- **源码路径**：`packages/render-vue`
- **架构层级**：渲染框架绑定层
- **核心职责**：基于 Vue 3 `createRenderer` 实现面向 `MotaRenderer` 画布渲染树的自定义渲染器，提供 TSX 固有标签类型声明、响应式动画 Composables 与布局坐标辅助函数。

## 渲染器桥接与 TSX 属性类型（`renderer` / `props` / `elements`）

| 导出符号                                                                                                                                         | 类型             | 说明                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------------ |
| `createRendererFor`                                                                                                                              | Function         | 为指定 `IRenderTreeRoot` 创建绑定画布节点的 Vue 3 `createApp` 工厂 |
| `DefaultProps` / `BaseProps` / `TagDefine`                                                                                                       | Type / Interface | 画布 TSX 组件通用透传属性与固有标签类型定义                        |
| `ContainerProps` / `CustomProps` / `ConatinerCustomProps`                                                                                        | Interface        | `<container>`、`<custom>`、`<container-custom>` 属性类型           |
| `TextProps` / `ImageProps` / `AnimatedProps` / `GL2Props` / `ShaderProps` / `CommentProps`                                                       | Interface        | 文本、图片、序列帧、WebGL2 与着色器标签属性类型                    |
| `GraphicPropsBase` / `RectProps` / `RectRProps` / `CirclesProps` / `EllipseProps` / `LineProps` / `BezierProps` / `QuadraticProps` / `PathProps` | Interface        | 八种 `g-*` 图形标签属性声明                                        |

## 组合式函数与定位辅助（`use` / `types`）

| 导出符号                                                  | 类型      | 说明                                                             |
| --------------------------------------------------------- | --------- | ---------------------------------------------------------------- |
| `useRendererRoot`                                         | Function  | 在组件 `setup` 中读取当前挂载的 `IRenderTreeRoot`                |
| `onExcited` / `onExcitedFunc`                             | Function  | 在组件生命周期内自动订阅与卸载激励源回调                         |
| `useAnimater` / `useTransition`                           | Function  | 绑定组件卸载自动清理的 `Animater` 与 `Transition` 工厂           |
| `transitioned` / `transitionedColor` / `cycledTransition` | Function  | 声明式数值渐变、颜色渐变与循环渐变控制器（返回可空句柄，需判空） |
| `ITransitionedController` / `ICycledTransitionController` | Interface | 渐变控制器返回句柄类型                                           |
| `xy` / `wh` / `xywh` / `lwh` / `lxywh` / `squeeze`        | Function  | 简洁生成 `ElementLocator` 数组与缩放内缩定位的辅助函数           |

## 关联教程

- [渲染指南 · UI 通用模板](../../render-guide/basics/ui-template.md) 与 [响应式](../../render-guide/advanced/reactivity.md)
- [渲染指南 · 动画](../../render-guide/advanced/animation.md) 与 [自定义组件](../../render-guide/advanced/custom-components.md)
