# `@user/client-base`

- **源码路径**：`packages-user/client-base`
- **架构层级**：客户端 L4（渲染、素材、存档与基础组件层）
- **核心职责**：定义 `IClientBase` 接口，并提供 WebGL2 地图渲染器与扩展、纹理图集与自动元件管理、IndexedDB 存档系统、特效动画播放、内置画布 UI 组件库、客户端按键包装与设置系统。

## 地图渲染与扩展（`map`）

| 导出符号                                                                           | 类型             | 说明                                                                        |
| ---------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------- |
| `IMapRenderer` / `IMapRenderConfig` / `IMapBackgroundConfig`                       | Interface        | WebGL2 实例化地图渲染器与渲染/背景配置                                      |
| `MapTileBehavior` / `MapTileAlign` / `MapTileSizeTestMode` / `MapBackgroundRepeat` | Enum             | 图块缩放行为（`FitToSize`/`KeepSize`/`FitWidth`/`FitHeight`）与背景平铺枚举 |
| `IOverlayBlock` / `IRenderBlockMover` / `IBlockStatus`                             | Interface        | 覆盖层半透明/移动图块及其平滑运动控制器                                     |
| `IMapRendererPostEffect` / `IContextData`                                          | Interface        | WebGL2 Ping-Pong FBO 地图后处理效果接口                                     |
| `IMapHeroRenderer` / `IMapDoorRenderer` / `IMapDynamicTileRenderer`                | Interface        | 勇士（含跟随者）、开门动画与动态图块地图扩展渲染器                          |
| `IMapTextManager` / `IMapTextArea` / `IMapTextRenderable`                          | Interface        | 随地图坐标滚动的格内附着文字管理（用于显伤与角标）                          |
| `IMapVertexGenerator` / `StaticAlphaResolver` / `IMapViewportController`           | Interface / Type | 静态分块实例化顶点生成、纯视觉不透明度解析器与视口裁剪                      |

## 素材管理与自动元件（`material`）

| 导出符号                                                     | 类型             | 说明                                                  |
| ------------------------------------------------------------ | ---------------- | ----------------------------------------------------- |
| `ITextureManager` / `IMaterialFramedData`                    | Interface        | 网格/序列帧/自动元件/Tileset/单图统一注册与按别名读取 |
| `IAssetBuilder` / `ITrackedAssetData`                        | Interface        | 纹理图集打包器与追踪数据                              |
| `IAutotileProcessor` / `AutotileType` / `AutotileConnection` | Interface / Enum | 2×3 与 3×4 自动元件邻接掩码与四象限拼接处理器         |

## 持久化存档、设置与按键（`save` / `setting` / `hotkey` / `use`）

| 导出符号                                         | 类型                 | 说明                                                         |
| ------------------------------------------------ | -------------------- | ------------------------------------------------------------ |
| `ISaveSystem` / `ISaveSystemConfig`              | Interface            | 基于 Dexie/IndexedDB 的手动槽位、自动存档撤销/重做与全局存储 |
| `ISettingSystem` / `ISettingSystemSave`          | Interface            | 分类设置项读写、变更监听与全局持久化                         |
| `IClientHotkey` / `IClientHotkeySave` / `useKey` | Interface / Function | 客户端分组快捷键管理与组件内响应式按键绑定钩子               |

## 内置 UI 组件与特效动画（`components` / `animation` / `layout`）

| 导出符号                                                                                            | 类型                     | 说明                                           |
| --------------------------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------- |
| `Background` / `Winskin` / `Icon` / `Icons` / `Arrow` / `Selection` / `Progress` / `Slider` / `Tip` | Component                | 常用基础画布组件与内置矢量图标（`defineIcon`） |
| `Scroll` / `Page` / `List` / `ListPage` / `ListSelector`                                            | Component                | 滚动容器、分页与列表选择器组件                 |
| `Thumbnail` / `ThumbnailCell`                                                                       | Component                | 地图缩略图与单格预览组件                       |
| `TextContent` / `ScrollText` / `Textbox` / `TextboxUI` / `TextboxManager` / `TextContentTyper`      | Component / Class        | 富文本折行、滚动字幕、对话窗口与全局对话管理器 |
| `Input` / `routedInput` / `routedInputNumber`                                                       | Component / Function     | 文本/数字输入框与路由输入弹窗辅助              |
| `AnimationManager` / `AnimationLayer` / `AnimationTarget`                                           | Class / Component / Enum | 绑定地图、勇士或屏幕层的 `.animate` 特效播放器 |
| `adjustGrid2` 等布局函数                                                                            | Function                 | 二维网格尺寸与间距自适应计算辅助               |

## 核心根接口（`types`）

导出 `IClientBase`（继承 `ICoreState`，挂载 `save`、`audioContext`、`soundPlayer`、`bgmPlayer`、`materials`、`renderer`、`rafExcitation`、`gameExcitation`、`excitationDivider`、`mainMapRenderer`、`expandMapRenderer`、`doorRenderer`、`dynamicTileRenderer`、`heroRenderer`、`mainMapTextManager`、`animationManager`、`sceneController`、`mainUIController`、`hotkey`、`vueApp`、`mainTextboxManager`、`mainSettings`、`isPC`）与 `IGameUIPropsBase`。

## 关联教程

- [客户端总览](../../intermediate/client-overview.md)、[系统设置与界面改造](../../intermediate/settings-and-ui-customization.md)
- [地图渲染器与扩展](../../advanced/ii/map-renderer-and-extensions.md)、[素材管理与自动元件](../../advanced/ii/materials-and-autotile.md)、[存读档与录像回放](../../advanced/ii/save-and-replay-ui.md)
- [渲染指南 · 内置组件](../../render-guide/advanced/builtin-basic.md)
