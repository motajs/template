# `@motajs/render-anim`

- **源码路径**：`packages/render-anim`
- **架构层级**：特效动画解析与播放层
- **核心职责**：解析旧版与新版兼容的 `.animate` 战斗/事件特效动画数据，并通过 `RenderAnimater` 在画布上逐帧绘制图层混合与触发同步音效。

## 主要导出

| 导出符号               | 类型      | 说明                                                             |
| ---------------------- | --------- | ---------------------------------------------------------------- |
| `parseRenderAnimation` | Function  | 将原始 `.animate` JSON 对象解析为规范化 `IAnimationParsedData`   |
| `RenderAnimater`       | Class     | 驱动单个 `.animate` 动画逐帧绘制、混合模式切换与音效触发的播放器 |
| `AnimationBlendMode`   | Enum      | 动画帧图像混合模式枚举                                           |
| `IAnimationParsedData` | Interface | 解析后的完整动画数据（位图、帧序列、音效表与帧率信息）           |
| `IAnimationFrame`      | Interface | 单帧内所有对象变换与透明度描述                                   |
| `IAnimationObject`     | Interface | 单个动画切片的位置、缩放、旋转、镜像与混合参数                   |
| `IAnimationBitmap`     | Interface | 动画内嵌位图资源描述                                             |
| `IAnimationSound`      | Interface | 指定帧触发的音效名称与音量配置                                   |
| `IAnimationAnimater`   | Type      | 动画播放器接口类型                                               |

## 关联教程

- [客户端事件与画面特效](../../intermediate/client-events-and-effects.md)
- [`@user/client-base` · `AnimationManager`](../client-base/)
