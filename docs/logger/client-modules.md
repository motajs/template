# @user/client-modules（`client-modules`）

本页列出 `@user/client-modules` 模块（命名空间 `client-modules`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 5 条）

### client-modules:1 {#error-1}

- 模板：`Core config '\$1' has not been loaded for the next loading phase.`

### client-modules:2 {#error-2}

- 模板：`Circular plugin dependency detected: \$1. Affected plugins will not be initialized.`

### client-modules:3 {#error-3}

- 模板：`Plugin '\$1' depends on missing plugin '\$2'. Dependent plugins will not be initialized.`

### client-modules:4 {#error-4}

- 模板：`Duplicate plugin ID '\$1': the duplicate registration will be ignored.`

### client-modules:5 {#error-5}

- 模板：`Plugin '\$1' did not reach the loaded state after startup. Check earlier errors or report an internal bug.`

## 警告码（Warning，共 2 条）

### client-modules:1 {#warn-1}

- 模板：`Cannot activate weather: no weather preset named '\$1' is registered.`

### client-modules:2 {#warn-2}

- 模板：`Event built-in function '\$1' is not registered and will be skipped.`
