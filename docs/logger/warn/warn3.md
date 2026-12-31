# 警告码 100–149

本页收录警告码 `100` 至 `149`（涵盖怪物光环与地图伤害、勇士修饰器与存档性能、地图与怪物状态恢复、图块/触发器、战斗流程及录像参数边界）。

### 警告码 100 {#warn-code-100}

- **原文**：`A single special aura cannot both add and remove specials. Split it into two separate auras.`
- **说明**：单个特殊光环不能同时添加和删除特殊属性，请拆分成两个不同优先级的光环。

### 警告码 101 {#warn-code-101}

- **原文**：`Local refresh affected an aura converted from special $1. Specials may have been modified outside special auras or special queries.`
- **说明**：局部刷新影响了由特殊属性 `$1` 转出的光环。不要在光环/特殊查询之外直接改动特殊属性而期望只做局部刷新。

### 警告码 102 {#warn-code-102}

- **原文**：`No map damage converter is registered; skipping map damage refresh.`
- **说明**：尚未注册地图伤害转换器，跳过地图伤害刷新。

### 警告码 103 {#warn-code-103}

- **原文**：`No map damage reducer is registered; reduced map damage is unavailable.`
- **说明**：尚未注册地图伤害合并器（`IMapDamageReducer`），无法获取汇总后的单格环境伤害。

### 警告码 104 {#warn-code-104}

- **原文**：`Failed to mark enemy dirty: target enemy is not in the current context.`
- **说明**：标脏的怪物视图不属于当前 `EnemyContext`。

### 警告码 106 {#warn-code-106}

- **原文**：`No damage calculator is registered; damage calculation is unavailable.`
- **说明**：尚未通过 `damageSystem.useCalculator(...)` 注册伤害计算器。

### 警告码 107 {#warn-code-107}

- **原文**：`Hero status is not bound; damage calculation is unavailable.`
- **说明**：伤害计算系统尚未绑定勇士属性对象。

### 警告码 108 {#warn-code-108}

- **原文**：`Hero modifier '$1' is already attached to attribute '$2'; duplicate addition ignored.`
- **说明**：同一个修饰器实例 `$1` 已经挂载到属性 `$2` 上，重复添加被忽略。

### 警告码 109 {#warn-code-109}

- **原文**：`Modifier '$1' for property '$2' returned the same object reference instead of a new value.`
- **说明**：对象型属性 `$2` 的修饰器 `$1` 原地修改并返回了相同引用，应返回新对象以保证基础值不被污染。

### 警告码 110 {#warn-code-110}

- **原文**：`Hero attributes must be bound before running enemy context calculations.`
- **说明**：执行怪物上下文计算前尚未绑定勇士属性。

### 警告码 111 {#warn-code-111}

- **原文**：`Cannot add numeric delta to flag field '$1': current value is not a number.`
- **说明**：Flag 字段 `$1` 当前存储的不是数字，无法执行数值增减。

### 警告码 112 {#warn-code-112}

- **原文**：`Cannot register saveable content: ID '$1' is already in use.`
- **说明**：可存档内容 ID `$1` 已被占用，请更换唯一 ID（建议带插件命名空间前缀）。

### 警告码 113 {#warn-code-113}

- **原文**：`Cannot bind saveable executor: target saveable content has not been registered.`
- **说明**：调用 `bindSaveableExecuter` 之前，目标存档 ID 尚未通过 `addSaveableContent` 注册。

### 警告码 114 {#warn-code-114}

- **原文**：`Save operation took $1ms, exceeding the $2ms threshold. Consider lowering the compression level.`
- **说明**：手动存档耗时 `$1ms` 超过了 `$2ms` 阈值，可适当降低存档压缩等级或检查存档中是否塞入了冗余大对象。

### 警告码 115 {#warn-code-115}

- **原文**：`Autosave operation took $1ms, exceeding the $2ms threshold. Consider lowering the compression level.`
- **说明**：自动存档耗时 `$1ms` 超过了 `$2ms` 阈值，可能影响每步操作流畅度，建议降低压缩等级。

### 警告码 116 {#warn-code-116}

- **原文**：`Cannot construct modifier of type '$1': no modifier constructor is registered for this type.`
- **说明**：读档恢复持久化修饰器（`save = true`）时，找不到类型 `$1` 的构造器。请先通过 `registerModifier` 注册该修饰器类型。

### 警告码 117 {#warn-code-117}

- **原文**：`EnemyManager.compareWith was called multiple times; the previous reference will be overwritten.`
- **说明**：`EnemyManager.compareWith` 被多次调用，旧的基准模板引用将被新值覆盖。

### 警告码 118 {#warn-code-118}

- **原文**：`No enemy comparer is attached to EnemyManager; all enemies will be treated as dirty.`
- **说明**：未给 `EnemyManager` 绑定差异比较器，存档时所有怪物模板都将作为脏数据全量保存。

### 警告码 119 {#warn-code-119}

- **原文**：`Enemy prefab code $1 was not found during loadState; entry skipped.`
- **说明**：读档时存档中记录的怪物编号 `$1` 在当前工程中已不存在，该条目已跳过。

### 警告码 120 {#warn-code-120}

- **原文**：`Special code $1 was not found on enemy '$2' during loadState; entry skipped.`
- **说明**：读档时怪物 `$2` 的特殊属性 `$1` 在当前特技表中未注册，已跳过。

### 警告码 121 {#warn-code-121}

- **原文**：`MapStore.createLayerState: floor '$1' already exists and will be overwritten.`
- **说明**：创建楼层 `$1` 运行时图层状态时该楼层已存在，旧状态会被覆盖。

### 警告码 122 {#warn-code-122}

- **原文**：`MapStore.loadState: floor '$1' was not found in current map data; entry skipped.`
- **说明**：读档时存档里的楼层 `$1` 在当前地图库中不存在，已跳过。

### 警告码 123 {#warn-code-123}

- **原文**：`MapLayer.setMapRef: array length $1 does not match expected size $2; call ignored.`
- **说明**：`setMapRef` 传入的参考数组长度 `$1` 与图层尺寸 `$2` 不匹配，调用已忽略。

### 警告码 124 {#warn-code-124}

- **原文**：`MapStore.loadState: floor '$1' or its layers were not found in reference data; entry skipped.`
- **说明**：读档差量恢复时在基准地图中找不到楼层 `$1` 或对应图层，已跳过。

### 警告码 126 {#warn-code-126}

- **原文**：`Expected move code '$1', got '$2'.`
- **说明**：移动结果码不符合预期（期望 `$1`，实际 `$2`）。

### 警告码 127 {#warn-code-127}

- **原文**：`Static block at ($1, $2) is 0; the created dynamic tile will have tile number 0.`
- **说明**：将 `($1, $2)` 的空静态格（`0`）转成动态图块，新动态图块编号也将为 `0`。

### 警告码 128 {#warn-code-128}

- **原文**：`Cannot transfer $1 to $2: target position ($3, $4) is out of bounds.`
- **说明**：图块动静转换目标坐标 `($3, $4)` 超出地图边界。

### 警告码 129 {#warn-code-129}

- **原文**：`Target position ($1, $2) is not empty; converting the dynamic tile to static will overwrite the existing tile.`
- **说明**：动态图块落回静态层时目标格 `($1, $2)` 已有图块，原有图块将被覆盖。

### 警告码 131 {#warn-code-131}

- **原文**：`Cannot set event layer: target layer does not belong to this GameMap instance.`
- **说明**：指定为事件层的图层不属于当前 `GameMap` 实例。

### 警告码 133 {#warn-code-133}

- **原文**：`TileStore.addTile: tile number $1 already exists (id: '$2') and will be overwritten.`
- **说明**：图块编号 `$1`（ID `$2`）在 `TileStore` 中重复注册，旧定义将被覆盖。

### 警告码 134 {#warn-code-134}

- **原文**：`TileStore.addTile: tile ID '$1' already maps to number $2 and will be overwritten.`
- **说明**：图块 ID `$1` 原本已映射到编号 `$2`，重复登记会覆盖旧映射。

### 警告码 136 {#warn-code-136}

- **原文**：`Duplicate trigger priority $1 detected, which may result in non-deterministic execution order.`
- **说明**：同一位置存在多个优先级均为 `$1` 的触发器，执行先后可能不确定，建议分配不同优先级。

### 警告码 138 {#warn-code-138}

- **原文**：`Expected $1 to belong to the same CoreState instance as CombatFlow.`
- **说明**：绑定到 `CombatFlow` 的对象 `$1` 来自不同的 `CoreState` 实例。

### 警告码 139 {#warn-code-139}

- **原文**：`Expected $1 to be bound before starting combat flow, got null.`
- **说明**：启动战斗流程前，必需依赖 `$1` 尚未绑定。

### 警告码 140 {#warn-code-140}

- **原文**：`Duplicate combat script priority detected; each script should have a distinct priority.`
- **说明**：注册了多个优先级相同的战斗脚本，请为不同战斗脚本分配唯一优先级。

### 警告码 141 {#warn-code-141}

- **原文**：`An issue occurred in the damage system bound to CombatFlow; check the console for details.`
- **说明**：`CombatFlow` 绑定的伤害系统返回异常，请结合前后控制台日志排查。

### 警告码 143 {#warn-code-143}

- **原文**：`Cannot create dynamic tile for '$1': raw tile data not found.`
- **说明**：创建动态图块 `$1` 时在 `TileStore` 找不到对应的原始图块定义。

### 警告码 144 {#warn-code-144}

- **原文**：`A hero movement top-level implementation must be bound before moving the hero.`
- **说明**：驱动勇士移动前未通过 `bindTopImpl` 绑定 `IHeroMoveTopImpl`。

### 警告码 146 {#warn-code-146}

- **原文**：`No equipment with UID $1 exists in the hero's inventory.`
- **说明**：勇士装备仓中找不到 `uid = $1` 的装备实例。

### 警告码 147 {#warn-code-147}

- **原文**：`No available equipment slot can hold item '$1'.`
- **说明**：没有可用于穿戴装备 `$1` 的空闲或匹配装备槽。

### 警告码 148 {#warn-code-148}

- **原文**：`Unknown replay parameter type $1 (stringified value: $2).`
- **说明**：录像参数类型 `$1` 不受支持（值：`$2`）。录像参数只支持 `number`、`string`、`boolean`、`bigint`。

### 警告码 149 {#warn-code-149}

- **原文**：`Replay $1 array growth multiplier must be greater than 1 (got $2).`
- **说明**：录像 `$1` 数组的扩容倍率必须大于 `1`，实际传入 `$2`。

返回[错误码与警告码参考](../index.md)。
