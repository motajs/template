# `@motajs/common`

- **源码路径**：`packages/common`
- **架构层级**：基础设施层（公共底层工具）
- **核心职责**：为数据端与客户端提供零业务耦合的通用机制——强类型钩子混入基类 `Hookable`、空间范围扫描对象（`RectRange` / `ManhattanRange` / `RayRange` 等）、脏状态追踪器、统一日志器 `logger` 与坐标/数组工具函数。

## 钩子系统（`hook` / `types`）

| 导出符号                                                           | 类型              | 说明                                       |
| ------------------------------------------------------------------ | ----------------- | ------------------------------------------ |
| `Hookable` / `IHookable`                                           | Class / Interface | 强类型多钩子挂载、卸载与触发基类           |
| `HookController` / `IHookController` / `IHookBase` / `IHookObject` | Class / Interface | 钩子注册返回的便捷卸载句柄与钩子族约束接口 |

## 范围对象与搜索（`utils/range` / `utils/types`）

| 导出符号                                                                                    | 类型              | 说明                                                       |
| ------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------- |
| `BaseRange` / `IRange` / `IRangeHost`                                                       | Class / Interface | 范围对象抽象基类、范围接口与宿主地图边界绑定接口           |
| `RectRange` / `ManhattanRange` / `RayRange` / `FullRange` / `NoneRange`                     | Class             | 矩形、曼哈顿距离、射线、全图与空范围五种内置范围实现       |
| `IRectRangeParam` / `IManhattanRangeParam` / `IRayRangeParam`                               | Interface         | 内置范围构造/扫描参数类型                                  |
| `ITileLocator` / `IFaceHandler` / `IFaceDescriptor` / `ISearchable4Dir` / `ISearchable8Dir` | Interface         | 格子坐标对象 `{ x, y }`、朝向处理器接口与 4/8 邻域搜索契约 |

## 脏追踪、日志与通用工具（`dirtyTracker` / `logger` / `utils/func`）

| 导出符号                                                                            | 类型                             | 说明                                                                     |
| ----------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| `PrivateBooleanDirtyTracker` / `PrivateListDirtyTracker` / `PrivateMapDirtyTracker` | Class                            | 布尔、列表与映射三种细粒度脏标记追踪器（`IDirtyTracker` / `IDirtyMark`） |
| `logger` / `Logger` / `LogLevel` / `ILoggerInfo`                                    | Const / Class / Enum / Interface | 全局统一编号日志器与日志级别过滤                                         |
| `sleep` / `cumsum` / `matchArray` / `tupleToLocator` / `tupleToLocatorNullable`     | Function                         | 异步延时、前缀和、数组匹配与坐标元组转换工具                             |
| `SelectType` / `SelectKey`                                                          | Type                             | 按值类型过滤对象键的工具泛型                                             |

## 关联教程

- [钩子](../../intermediate/hooks.md) 与 [钩子深入](../../advanced/i/hooks-in-depth.md)
- [自定义范围对象](../../advanced/ii/custom-range.md)
