# `@user/data-common`

- **源码路径**：`packages-user/data-common`
- **架构层级**：数据端 L0（数据基础设施层）
- **核心职责**：提供只读内容 Store、二进制录像数组与播放沙箱、录像安全检查装饰器、CBOR 存档编码、通用对象移动器 `ObjectMover` 以及朝向处理体系。

## 内容存储（`store`）

| 导出符号         | 类型  | 说明                                 |
| ---------------- | ----- | ------------------------------------ |
| `TileStore`      | Class | 图块编号、ID、类别与默认属性只读仓库 |
| `EnemyStore`     | Class | 怪物基础模板定义只读仓库             |
| `ItemStore`      | Class | 道具与装备定义只读仓库               |
| `MapStore`       | Class | 楼层原始地图定义只读仓库             |
| `GameEventStore` | Class | 公共事件与地图事件定义只读仓库       |

## 录像与安全检查（`replay`）

| 导出符号                                                                              | 类型              | 说明                                                                                  |
| ------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------- |
| `ReplaySystem` / `IReplaySystem`                                                      | Class / Interface | 录像录制（`record`）、禁用计数（`disable` / `revert`）与沙箱管理                      |
| `ReplayArray` / `IReplayArray`                                                        | Class / Interface | 紧凑二进制录像指令与参数缓冲区（`ReplayCommandWidth`、`clearDisableFlag`）            |
| `ReplaySandbox` / `IReplaySandbox`                                                    | Class / Interface | 录像回放沙箱（`play`、`playTo`、`runToEnd`、`pause`、`resume`、`step`、`getPassive`） |
| `ReplayCode` / `ReplayCommandType` / `ReplayCommandResult`                            | Enum              | 内置录像指令码、主动/被动类型与执行结果状态                                           |
| `IReplayCommand` / `IReplayStepHandler` / `IReplayPassiveHandler`                     | Interface         | 自定义录像指令与步进/被动参数句柄                                                     |
| `IReplayArraySnapshot` / `IReplayRunResult` / `IReplaySystemSave`                     | Interface         | 录像二进制快照、运行结果摘要与存档格式                                                |
| `shouldReplay` / `ignoreReplay`                                                       | Function          | 方法装饰器：登记应计入录像的路径或忽略整段安全检查                                    |
| `beginReplaySafetyCollection` / `endReplaySafetyCollection` / `logReplaySafetyDetail` | Function          | 安全检查采集边界与控制台详细路径展开辅助                                              |

## 事件定义与序列化（`event` / `save`）

| 导出符号                                                  | 类型                   | 说明                                                |
| --------------------------------------------------------- | ---------------------- | --------------------------------------------------- |
| `GameEvent` / `FunctionGameEvent`                         | Class                  | 积木语句事件与 TypeScript 函数事件实例              |
| `EventTrigger` / `EventTriggerName` / `parseEventTrigger` | Enum / Type / Function | 事件触发时机枚举（`OnTouch`、`OnEnter` 等）与解析器 |
| `IGameEvent` / `IFunctionGameEvent` / `IRawGameEvent`     | Interface              | 事件对象与原始配置结构                              |
| `CBOREncoder` / `ICBOREncoder`                            | Class / Interface      | 存档用 CBOR 二进制编解码器                          |
| `ISaveableContent` / `ISaveRead` / `SaveCompression`      | Interface / Enum       | 可存档内容标准接口与压缩策略枚举                    |

## 移动与朝向（`common`）

| 导出符号                                                             | 类型                     | 说明                                  |
| -------------------------------------------------------------------- | ------------------------ | ------------------------------------- |
| `ObjectMover` / `IObjectMover` / `IMoverController`                  | Class / Interface        | 链式步进规划与执行控制器              |
| `IObjectMovable` / `ObjectMoveType` / `ObjectMoveStep`               | Interface / Enum / Type  | 可移动对象抽象与移动步骤类型          |
| `FaceManager` / `Dir4FaceHandler` / `Dir8FaceHandler`                | Class                    | 4 向与 8 向朝向换算、位移与旋转管理器 |
| `RoleFaceBinder` / `IRoleFaceBinder` / `FaceDirection` / `FaceGroup` | Class / Interface / Enum | 逻辑朝向到图块数字的映射绑定          |
| `MapLocIndexer` / `ILocationIndexer` / `ILocationHelper`             | Class / Interface        | 二维坐标与一维数组索引互转工具        |

## 公共基础类型（`types`）

导出 `IHeroAttr`（勇士属性形状）、`IEnemyAttr`（怪物属性形状）、`IStateReseter` 等跨层共享类型。

## 关联教程

- [data-common 的 Store](../../advanced/i/data-stores.md)
- [可存档内容](../../advanced/i/saveable-content.md) 与 [录像一致性](../../advanced/i/replay-consistency.md)
- [移动 Mover](../../advanced/i/mover.md) 与 [FaceHandler 系列](../../advanced/i/face-handler.md)
- [录像系统底层](../../advanced/iii/replay-internals.md)
