# 警告码 1001–1002

本页收录警告码 `1001` 与 `1002`（应用层事件指令与角色朝向绑定警告）。

### 警告码 1001 {#warn-code-1001}

- **原文**：`Event(setBlock): unknown tile '$1'.`
- **说明**：内置事件指令 `setBlock` 指定的图块标识 `$1` 在 `TileStore` 中不存在，无法放置图块。检查图块 ID 拼写或编号。

### 警告码 1002 {#warn-code-1002}

- **原文**：`Role face conflict: tile $1 binds direction $3 to $2, while tile $4 binds the same direction to $5.`
- **说明**：角色朝向绑定冲突——图块 `$1` 与图块 `$4` 在同一个朝向 `$3` 上给出了不同的映射目标（`$2` 与 `$5`）。检查 `tile.jsonc` 中角色多朝向图块配置是否重叠。

返回[错误码与警告码参考](../index.md)。
