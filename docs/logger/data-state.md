# @user/data-state（`data-state`）

本页列出 `@user/data-state` 模块（命名空间 `data-state`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 8 条）

### data-state:1 {#error-1}

- 模板：`Failed to load '\$1': expected exactly one prefix separator '\$2' in prefixed JSONC response.`

### data-state:2 {#error-2}

- 模板：`Failed to parse JSON body from '\$1' after stripping prefix: \$2`

### data-state:3 {#error-3}

- 模板：`Conflicting extra config identifier '\$1': multiple configs share this ID, causing non-deterministic load results.`

### data-state:4 {#error-4}

- 模板：`Circular plugin dependency detected: \$1. Affected plugins will not be initialized.`

### data-state:5 {#error-5}

- 模板：`Plugin '\$1' depends on missing plugin '\$2'. Dependent plugins will not be initialized.`

### data-state:6 {#error-6}

- 模板：`Duplicate plugin ID '\$1': the duplicate registration will be ignored.`

### data-state:7 {#error-7}

- 模板：`Plugin '\$1' failed to advance lifecycle due to unexpected status: expected '\$2', got '\$3'.`

### data-state:8 {#error-8}

- 模板：`Plugin '\$1' did not reach the loaded state after startup. Check earlier errors or report an internal bug.`

## 警告码（Warning，共 4 条）

### data-state:1 {#warn-1}

- 模板：`Cannot register saveable content: ID '\$1' is already in use.`

### data-state:2 {#warn-2}

- 模板：`Cannot bind saveable executor: target saveable content has not been registered.`

### data-state:3 {#warn-3}

- 模板：`Missing save data for saveable content '\$1' (possibly from an older save version). Remaining entries will still be loaded.`

### data-state:4 {#warn-4}

- 模板：`Save keys '\$1' were present in the save file but not consumed by any registered saveable content.`
