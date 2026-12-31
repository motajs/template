# 警告码 200–218

本页收录警告码 `200` 至 `218`（涵盖商店商品、快捷键作用域与绑定、系统设置项、冻结画布的地图渲染器、序列动画曲线、音频输入源与未注册事件内建函数）。

### 警告码 200 {#warn-code-200}

- **原文**：`Cannot buy or sell item '$1': item does not exist.`
- **说明**：尝试在商店买卖不存在的商品 `$1`。

### 警告码 201 {#warn-code-201}

- **原文**：`Cannot configure hotkey condition or implement command: no hotkey scope is currently active.`
- **说明**：当前没有活跃的快捷键作用域，无法设置条件或实现按键回调。确认在 `useKey` / `enterScope` 之后调用。

### 警告码 202 {#warn-code-202}

- **原文**：`Cannot implement nonexistent hotkey command '$1'.`
- **说明**：尝试实现的快捷键指令 `$1` 尚未在 `HotkeySystem` 中注册。检查指令 ID 拼写。

### 警告码 204 {#warn-code-204}

- **原文**：`Duplicate hotkey command '$1': the existing command will be kept.`
- **说明**：快捷键指令 `$1` 重复注册，保留原有指令定义。

### 警告码 205 {#warn-code-205}

- **原文**：`Cannot leave a hotkey scope that does not exist.`
- **说明**：尝试退出一个不存在或已释放的快捷键作用域。

### 警告码 206 {#warn-code-206}

- **原文**：`Invalid key combination index for hotkey command: expected a positive integer, got $1.`
- **说明**：修改按键绑定槽位时传入了非法的索引 `$1`，应为正整数。

### 警告码 207 {#warn-code-207}

- **原文**：`Key combination count must be a positive integer (got $1).`
- **说明**：快捷键指令允许的绑定组合数量必须为正整数，实际收到 `$1`。

### 警告码 208 {#warn-code-208}

- **原文**：`Duplicate hotkey command group '$1': the existing group will be overwritten.`
- **说明**：快捷键分组 `$1` 重复注册，旧分组将被覆盖。

### 警告码 209 {#warn-code-209}

- **原文**：`Cannot load key bindings for hotkey command '$1': command is not registered.`
- **说明**：从持久化配置恢复键位时，快捷键指令 `$1` 在当前系统中未注册。

### 警告码 210 {#warn-code-210}

- **原文**：`Cannot add duplicate hotkey command '$1' to group '$2'.`
- **说明**：快捷键分组 `$2` 中已包含指令 `$1`，不可重复加入。

### 警告码 211 {#warn-code-211}

- **原文**：`Expected a hotkey scope for the current Vue component, but none was found. This is likely an internal engine bug; please report it.`
- **说明**：当前 Vue 组件对应的快捷键作用域意外丢失，属于内部异常，建议反馈。

### 警告码 212 {#warn-code-212}

- **原文**：`Duplicate implementation for hotkey command '$1': the previous handler will be overwritten. Check for missing cleanup.`
- **说明**：同一作用域内重复为快捷键 `$1` 绑定了回调，旧回调会被覆盖。检查组件卸载或重挂载时是否漏掉清理。

### 警告码 213 {#warn-code-213}

- **原文**：`Setting item '$1' already exists in group '$2' and will be moved to group '$3'.`
- **说明**：设置项 `$1` 原本位于分组 `$2`，再次注册到分组 `$3` 时将自动迁移过去。

### 警告码 214 {#warn-code-214}

- **原文**：`Range setting [$1, $2] is not evenly divisible by step $3, which may cause rounding issues.`
- **说明**：数值范围设置项 `[$1, $2]` 的跨度不能被步长 `$3` 整除，滑块到达末端时可能产生舍入误差。

### 警告码 215 {#warn-code-215}

- **原文**：`Cannot change canvas or block dimensions on a map renderer with a frozen canvas size.`
- **说明**：地图渲染器已调用 `freezeCanvasSize()`（例如 `expandMapRenderer`），不允许再修改画布尺寸或分块尺寸。

### 警告码 216 {#warn-code-216}

- **原文**：`All sequence curve arrays must be non-empty and share the same length (seq: $1, duration: $2, scale: $3, move: $4).`
- **说明**：`sequenceCurve` 传入的曲线、时长、缩放与偏移数组均须非空且长度完全一致。

### 警告码 217 {#warn-code-217}

- **原文**：`Unsupported audio input source type: '$1'.`
- **说明**：音频探测或加载器收到了不支持的输入源类型 `$1`。

### 警告码 218 {#warn-code-218}

- **原文**：`Event built-in function '$1' is not registered and will be skipped.`
- **说明**：事件语句调用了未注册的内建指令 `$1`，该指令已被跳过。检查数据端/客户端事件注册表及拼写（注意无头录像验证不会加载客户端事件）。

返回[错误码与警告码参考](../index.md)。
