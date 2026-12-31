# 错误码 2001–2008

本页收录错误码 `2001` 至 `2008`（内置录像指令在回放执行期间触发的参数校验与动作执行失败）。

### 错误码 2001 {#error-code-2001}

- **原文**：`Replay($1): parameter count mismatch (expected $2, got $3).`
- **说明**：回放指令 `$1` 时参数个数与声明不符（期望 `$2` 个，实际收到 `$3` 个）。检查录制侧 `replaySystem.record` 传入的参数数量。

### 错误码 2002 {#error-code-2002}

- **原文**：`Replay($1): parameter type mismatch at index $2 (expected $3, got $4).`
- **说明**：回放指令 `$1` 时第 `$2` 个参数类型错误（期望 `$3`，实际为 `$4`）。

### 错误码 2003 {#error-code-2003}

- **原文**：`Replay(move): hero must be stopped before executing a move step.`
- **说明**：执行移动录像步时勇士仍处于未结束的移动状态。检查前一步移动是否未正常收尾。

### 错误码 2004 {#error-code-2004}

- **原文**：`Replay(move): missing move controller while executing move step.`
- **说明**：执行移动录像步后未取得预期的 `IMoverController`，勇士移动可能被外部中断或顶层移动实现返回异常。

### 错误码 2005 {#error-code-2005}

- **原文**：`Replay(teleport): no path found to target position ($1, $2).`
- **说明**：回放自动寻路瞬移步时，当前地图状态下无法到达目标点 `($1, $2)`。通常是地图改动、通行性规则变动或此前某一步状态分叉导致。

### 错误码 2006 {#error-code-2006}

- **原文**：`Replay(use-item): failed to use item number $1.`
- **说明**：回放使用道具编号 `$1` 失败（如道具数量不足、当前场景不允许使用或道具效果返回失败）。

### 错误码 2007 {#error-code-2007}

- **原文**：`Replay(equip): failed to equip item UID $1 into slot $2.`
- **说明**：回放穿戴装备（`uid = $1`，目标槽位 `$2`）失败。检查背包中是否存在该装备或槽位是否合法。

### 错误码 2008 {#error-code-2008}

- **原文**：`Replay(unequip): failed to unequip slot $1.`
- **说明**：回放卸下装备槽 `$1` 失败（如目标槽位为空或槽位索引越界）。

返回[错误码与警告码参考](../index.md)。
