# src/data（`data`）

本页列出 `src/data` 模块（命名空间 `data`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 11 条）

### data:1 {#error-1}

- 模板：`Core config '\$1' has not been loaded for the next loading phase.`

### data:2 {#error-2}

- 模板：`Failed to initialize \$1 side: core config is not loaded.`

### data:3 {#error-3}

- 模板：`Plugin '\$1' failed to advance lifecycle due to unexpected status: expected '\$2', got '\$3'.`

### data:4 {#error-4}

- 模板：`Replay(\$1): parameter count mismatch (expected \$2, got \$3).`

### data:5 {#error-5}

- 模板：`Replay(\$1): parameter type mismatch at index \$2 (expected \$3, got \$4).`

### data:6 {#error-6}

- 模板：`Replay(move): hero must be stopped before executing a move step.`

### data:7 {#error-7}

- 模板：`Replay(move): missing move controller while executing move step.`

### data:8 {#error-8}

- 模板：`Replay(teleport): no path found to target position (\$1, \$2).`

### data:9 {#error-9}

- 模板：`Replay(use-item): failed to use item number \$1.`

### data:10 {#error-10}

- 模板：`Replay(equip): failed to equip item UID \$1 into slot \$2.`

### data:11 {#error-11}

- 模板：`Replay(unequip): failed to unequip slot \$1.`

## 警告码（Warning，共 8 条）

### data:1 {#warn-1}

- 模板：`Event ID '\$1' was not found in the event store and will be skipped.`

### data:2 {#warn-2}

- 模板：`Cannot update item '\$1' in shop: item does not exist in this shop.`

### data:3 {#warn-3}

- 模板：`Cannot load shop state: shop ID mismatch ('\$1' vs '\$2').`

### data:4 {#warn-4}

- 模板：`Duplicate shop ID '\$1': the existing shop will be overwritten.`

### data:5 {#warn-5}

- 模板：`Both shop state and hero state must be bound before buying or selling items.`

### data:6 {#warn-6}

- 模板：`Cannot buy or sell item '\$1': item does not exist.`

### data:7 {#warn-7}

- 模板：`Event(setBlock): unknown tile '\$1'.`

### data:8 {#warn-8}

- 模板：`Role face conflict: tile \$1 binds direction \$3 to \$2, while tile \$4 binds the same direction to \$5.`
