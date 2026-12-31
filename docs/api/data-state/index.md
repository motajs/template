# `@user/data-state`

- **源码路径**：`packages-user/data-state`
- **架构层级**：数据端 L3（主对象装配、加载与插件层）
- **核心职责**：将 L0–L2 全部模块装配为统一的数据端根对象 `CoreState`，提供数据端插件拓扑排序与三阶段生命周期、`MotaDataLoader` 内容加载管线、可存档内容注册与 `ISaveableExecutor` 读档迁移挂钩。

## 核心装配与插件系统（`core` / `plugin` / `types`）

| 导出符号                                               | 类型                        | 说明                                                                        |
| ------------------------------------------------------ | --------------------------- | --------------------------------------------------------------------------- |
| `CoreState` / `ICoreState` / `ICoreStateConfig`        | Class / Interface           | 数据端根对象与配置项（支持无头实例化与 `saveState` / `loadState` / `load`） |
| `CoreStateMetadata` / `ICoreStateSaveMetadata`         | Class / Interface           | 游戏版本、标题与存档元信息对象                                              |
| `IDataPluginDefine` / `IDataPlugin` / `IPluginBase`    | Interface                   | 数据端插件定义接口（`dataDeps`、`awake`、`initialize`、`afterLoad`）        |
| `PluginStatus` / `orderPlugins` / `IPluginOrderResult` | Enum / Function / Interface | 插件状态机枚举与依赖拓扑排序算法（检测环与缺失依赖）                        |
| `ISaveableExecutor`                                    | Interface                   | 绑定到指定存档 ID 的 `afterLoad` 迁移/后处理执行器                          |
| `ICoreStateExtended`                                   | Interface                   | 持有只读 `state: ICoreState` 的扩展基接口                                   |

## 数据加载器（`loader`）

| 导出符号                                      | 类型              | 说明                                                          |
| --------------------------------------------- | ----------------- | ------------------------------------------------------------- |
| `MotaDataLoader` / `IMotaDataLoader`          | Class / Interface | 分阶段加载 `core.jsonc`、图块/怪物/道具/地图/事件及自定义内容 |
| `IMotaDataLoaderHooks` / `ICustomContentInit` | Interface         | 加载阶段钩子与自定义内容注册描述                              |
| `PrefixedJSONCProcessor`                      | Class             | 解析带系统注释前缀和 `// ---` 分隔行的 `.jsonc` 文本处理器    |

## 核心配置类型与常量（`common` / `shared`）

| 导出符号                                                                                              | 类型             | 说明                                       |
| ----------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------ |
| `ICoreStateCoreConfig` / `ICoreStateInitConfig` / `ICoreStateHeroInitConfig`                          | Interface        | `public/content/core.jsonc` 的完整类型定义 |
| `ICoreStateShopInitConfig` / `ShopCurrency` / `ICoreStateQuickShopInitConfig` / `QuickShopTargetType` | Interface / Enum | 道具商店与快捷商店配置结构                 |
| `ICoreStateLevelChooseConfig` / `ICoreStateLevelUpEntry` / `ICoreStateFlagConfig`                     | Interface        | 难度选择、经验升级表与初始 Flag 配置类型   |
| `TILE_WIDTH` / `TILE_HEIGHT` / `DEFAULT_HERO_IMAGE`                                                   | Const            | 默认图块像素常量与默认勇士图               |
| `BG_ZINDEX` / `BG2_ZINDEX` / `EVENT_ZINDEX` / `FG_ZINDEX` / `FG2_ZINDEX`                              | Const            | 标准五层地图深度常量                       |
| `HERO_DEFAULT_ATTRIBUTE`                                                                              | Const            | `IHeroAttr` 的编译期完整默认形状常量       |

## 关联教程

- [数据端总览](../../intermediate/data-state-overview.md) 与 [数据插件](../../intermediate/data-plugins.md)
- [插件系统](../../advanced/i/plugin-system.md) 与 [插件内部机制](../../advanced/iii/plugin-internals.md)
- [CoreState 组装与初始化](../../advanced/iii/core-state.md) 与 [加载系统](../../advanced/iii/loading-system.md)
