# `@user/client-modules`

- **源码路径**：`packages-user/client-modules`
- **架构层级**：客户端 L5（客户端主对象装配与扩展模块层）
- **核心职责**：提供继承自 `CoreState` 的浏览器端主对象 `ClientCore`，负责装配全部 L4 子系统、挂载 Vue 自定义渲染器、按依赖顺序调度渲染端插件，并内置天气后处理控制器与客户端加载钩子。

## 主对象与渲染端插件（`client` / `types`）

| 导出符号                                                    | 类型      | 说明                                                                            |
| ----------------------------------------------------------- | --------- | ------------------------------------------------------------------------------- |
| `ClientCore`                                                | Class     | 浏览器客户端根类（继承 `CoreState`，实现 `IClientCore`）                        |
| `IClientCore` / `IClientCoreConfig` / `IClientCoreExtended` | Interface | 客户端主对象接口（含 `weather` 与 `getClientPlugin`）及构造配置                 |
| `IClientPluginDefine` / `IClientPlugin`                     | Interface | 渲染端插件定义（支持 `dataDeps` 与 `clientDeps` 及三阶段生命周期）              |
| `createUIPropsBase`                                         | Function  | 为 `sceneController` 与 `mainUIController` 构造统一的 `IGameUIPropsBase` 注入器 |

## 天气与视觉特效（`render`）

| 导出符号                                                                     | 类型                     | 说明                                           |
| ---------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------- |
| `WeatherController` / `IWeatherController` / `IWeatherControllerSave`        | Class / Interface        | 地图天气切换、存档持久化与生命周期管理         |
| `WeatherPostEffect` / `IWeather` / `WeatherFactory` / `IWeatherState`        | Class / Interface / Type | 挂接在地图渲染器上的天气后处理与自定义天气工厂 |
| `RainWeather` / `SnowWeather` / `FogWeather` / `CloudWeather` / `SunWeather` | Class                    | 五种内置天气视觉预设                           |
| `EffectBase` / `Image3DEffect`                                               | Class                    | 渲染特效基类与 3D 透视图像变换特效             |

## 客户端加载与配置类型（`loader` / `common`）

| 导出符号                                                                                    | 类型             | 说明                                                              |
| ------------------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------- |
| `RenderLoaderHooks`                                                                         | Class            | 挂载到 `state.loader` 的客户端资源（图片/音频/动画/字体）加载钩子 |
| `IClientConfig` / `IClientContentConfig` / `IClientContentDefaultConfig`                    | Interface        | `public/content/client.jsonc` 配置结构                            |
| `TextureReadType` / `TextureUsage` / `IClientTextureListConfig` / `IClientTextureListEntry` | Enum / Interface | 纹理清单（`texture/.list.jsonc`）切分与用途配置类型               |
| `ClientAudioType` / `IClientAudioListConfig`                                                | Enum / Interface | 音频清单（`audio/.list.jsonc`）BGM / SE 分类配置类型              |

## 关联教程

- [渲染端插件](../../advanced/i/client-plugins.md)
- [客户端架构与热重载](../../advanced/iii/client-architecture.md)
- [视口适配与双布局](../../advanced/ii/viewport-and-layout.md)
