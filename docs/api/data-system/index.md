# `@user/data-system`

- **源码路径**：`packages-user/data-system`
- **架构层级**：数据端 L2（玩法规则与系统层）
- **核心职责**：将 L1 状态组织为三大玩法系统——战斗与怪物计算上下文（光环、查询、最终属性、伤害/临界、地图伤害与战斗脚本）、游戏事件调度执行器、以及基于通行谓词的自动寻路系统。

## 战斗与伤害计算（`combat`）

| 导出符号                                                                                    | 类型              | 说明                                                                           |
| ------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------ |
| `EnemyContext` / `IEnemyContext` / `IReadonlyEnemyContext`                                  | Class / Interface | 当前楼层怪物上下文（`buildup` 五段装配、局部刷新 `requestRefresh` 与全量重建） |
| `EnemyView` / `IEnemyView` / `IComputingEnemyView`                                          | Class / Interface | 地图上单只怪物的视图（隔离原始模板与计算后属性）                               |
| `DamageSystem` / `IDamageSystem` / `DamageContext`                                          | Class / Interface | 伤害缓存、临界生成器（`calculateViewCritical`）与隔离属性试算（`with`）        |
| `IDamageCalculator` / `IEnemyDamageInfo` / `IEnemyCritical`                                 | Interface         | 自定义伤害公式与临界上界计算接口                                               |
| `IAuraView` / `IEnemyAuraView` / `IAuraConverter`                                           | Interface         | 全局光环视图、来源怪物光环视图与特技到光环转换器                               |
| `IEnemyCommonQueryEffect` / `IEnemySpecialQueryEffect`                                      | Interface         | 读取上下文的常规查询与特殊属性查询效果                                         |
| `IEnemyFinalEffect`                                                                         | Interface         | 独立于外部上下文的自身最终属性修正阶段                                         |
| `MapDamage` / `IMapDamage` / `IMapDamageView` / `IMapDamageConverter` / `IMapDamageReducer` | Class / Interface | 领域、夹击、血网等地图格环境伤害计算与叠加                                     |
| `CombatFlow` / `ICombatFlow` / `ICombatScript` / `ICombatResult`                            | Class / Interface | 战斗流程编排、战前/战后钩子与结算脚本                                          |

## 事件执行系统（`event`）

| 导出符号                                                           | 类型              | 说明                                                 |
| ------------------------------------------------------------------ | ----------------- | ---------------------------------------------------- |
| `GameEventSystem` / `IGameEventSystem`                             | Class / Interface | 按坐标收集点事件/图块事件、过滤触发器并调度执行      |
| `EventExecutor` / `IGameEventExecutor` / `IGameEventExecutorHooks` | Class / Interface | 封装 `AnonTokyoInterpreter` 执行事件与折叠返回值     |
| `EventAsyncManager` / `IEventAsyncManager`                         | Class / Interface | 异步等待句柄与切层/重置时的统一取消控制              |
| `BlockEventType` / `EventExecuteMode` / `EventReduceMode`          | Enum              | 格子事件来源类型、执行顺序模式与多事件返回值折叠策略 |
| `IBlockEvent` / `IBlockEventEnv` / `IGameEventInvocation`          | Interface         | 单条待执行事件描述与运行时上下文环境                 |

## 自动寻路系统（`path`）

| 导出符号                                                               | 类型              | 说明                                                                    |
| ---------------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------- |
| `PathfindingSystem` / `IPathfindingSystem` / `IPathfindingSystemHooks` | Class / Interface | 对外寻路入口（`moveTo`、`teleportTo`、`interrupt`、损失函数与回退策略） |
| `MapGraphBuilder` / `IMapGraphBuilder` / `IMapGraph`                   | Class / Interface | 基于通行性谓词构建有向寻路图与节点/边列表                               |
| `PathFinder` / `IPathFinder` / `IPathfindingResult`                    | Class / Interface | 最短路径求解器与路径步进结果（`PathfindingStatus`）                     |
| `PathCostFunction` / `PathFallbackPolicy`                              | Type              | 自定义步进代价函数与瞬移回退策略签名                                    |
| `appendDragWaypoint` / `buildDragPostfixSteps`                         | Function          | 拖拽划路轨迹点拼接与后缀路径构建辅助                                    |

## 关联教程

- [战斗总览](../../intermediate/combat-overview.md) 与 [怪物上下文与战斗深入](../../advanced/ii/enemy-context-and-combat.md)
- [自定义范围对象](../../advanced/ii/custom-range.md)、[自动寻路](../../advanced/ii/pathfinding.md)
- [事件系统](../../advanced/iii/event-system.md) 与 [通行性谓词与寻路原理](../../advanced/iii/passability-and-pathfinding.md)
