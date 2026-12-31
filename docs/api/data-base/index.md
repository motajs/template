# `@user/data-base`

- **源码路径**：`packages-user/data-base`
- **架构层级**：数据端 L1（核心状态实体层）
- **核心职责**：管理运行时可变游戏状态——勇士（属性、修饰器、道具、装备、位置与移动器）、怪物实例与特技注册、楼层地图与动静图块、以及 Flag 变量系统。

## 勇士状态（`hero`）

| 导出符号                                                         | 类型                     | 说明                                                                       |
| ---------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------- |
| `HeroState` / `IHeroState` / `IHeroStateHooks`                   | Class / Interface        | 勇士总状态容器（聚合 `attribute`、`items`、`equips`、`location`、`mover`） |
| `HeroAttribute` / `IHeroAttribute` / `IReadonlyHeroAttribute`    | Class / Interface        | 勇士基础值与经修饰器重算后的最终值管理                                     |
| `BaseHeroModifier` / `ValueModifier` / `PercentageModifier`      | Class                    | 数值加减与基础百分比属性修饰器（`IHeroModifier`）                          |
| `HeroItems` / `IHeroItems` / `IHeroItemsHooks`                   | Class / Interface        | 勇士持有道具计数与变更钩子                                                 |
| `HeroEquipment` / `IHeroEquipment` / `EquipStatus`               | Class / Interface / Enum | 装备槽穿戴、卸下与状态查询                                                 |
| `HeroEquipsStore` / `EquipmentState` / `IEquipmentSorter`        | Class / Interface        | 独立装备实例仓库、实例修饰器与排序/对比接口                                |
| `HeroLocation` / `IHeroLocation` / `IHeroLocationHooks`          | Class / Interface        | 勇士所在楼层、坐标、朝向与切层事件信息                                     |
| `HeroMover` / `IHeroMover` / `IHeroMoveTopImpl` / `HeroMoveCode` | Class / Interface / Enum | 勇士专属移动器与碰撞/触发顶层接入接口                                      |

## 怪物模板与特技（`enemy`）

| 导出符号                                                        | 类型              | 说明                                       |
| --------------------------------------------------------------- | ----------------- | ------------------------------------------ |
| `EnemyManager` / `IEnemyManager`                                | Class / Interface | 运行时怪物模板管理器与特技工厂注册表       |
| `Enemy` / `IEnemy` / `IReadonlyEnemy`                           | Class / Interface | 单个怪物模板或计算后怪物属性与特技读写对象 |
| `ISpecial` / `SpecialCreation` / `IEnemyComparer`               | Interface / Type  | 怪物特殊属性抽象与怪物差异比较器           |
| `CommonSerializableSpecial` / `NonePropertySpecial`             | Class             | 带可序列化参数与无参特技基类               |
| `defineCommonSerializableSpecial` / `defineNonePropertySpecial` | Function          | 声明标准怪物特殊属性类的工厂函数           |

## 地图与图块（`map`）

| 导出符号                                     | 类型              | 说明                                                           |
| -------------------------------------------- | ----------------- | -------------------------------------------------------------- |
| `MapState`                                   | Class             | 全部运行时楼层管理与存档状态容器                               |
| `GameMap` / `IGameMap`                       | Class / Interface | 单个楼层状态（宽高、多图层、楼层属性、比对同步 `compareWith`） |
| `MapLayer` / `IMapLayer`                     | Class / Interface | 单个地图图层（静态二维图块阵与动态图块集合）                   |
| `MapTileBase` / `StaticTile` / `DynamicTile` | Class             | 图块基类、静态格图块与可自由移动的动态图块                     |
| `DynamicTileMover`                           | Class             | 动态图块专用移动控制器                                         |
| `LayerEventView`                             | Class             | 图层事件视图（统一收集点事件与图块事件）                       |

## Flag 变量系统（`flag`）

| 导出符号                                                         | 类型              | 说明                                           |
| ---------------------------------------------------------------- | ----------------- | ---------------------------------------------- |
| `FlagSystem` / `IFlagSystem` / `IFlagSystemHooks`                | Class / Interface | 全局键值对变量仓库（存档自动序列化、监听增删） |
| `FlagCommonField` / `IFlagCommonField` / `IFlagCommonFieldHooks` | Class / Interface | 单个 Flag 字段响应式读写与单键监听钩子         |

## 关联教程

- [勇士属性](../../intermediate/hero-attribute.md)、[勇士道具](../../intermediate/hero-items.md)、[勇士装备](../../intermediate/hero-equipment.md)、[勇士位置](../../intermediate/hero-location.md)
- [地图结构](../../intermediate/map-structure.md)、[地图图块](../../intermediate/map-tiles.md)、[Flag 变量](../../intermediate/flags.md)
- [静态图块与动态图块](../../advanced/ii/static-vs-dynamic-tiles.md)、[勇士的装备系统](../../advanced/ii/equipment-system.md)
