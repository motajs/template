# @user/data-common（`data-common`）

本页列出 `@user/data-common` 模块（命名空间 `data-common`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 5 条）

### data-common:1 {#error-1}

- 模板：`Cannot bind face direction to main block \$1: allocate the block first with 'malloc'.`

### data-common:2 {#error-2}

- 模板：`Cannot bind face direction to main block \$1: the main direction cannot be overridden.`

### data-common:3 {#error-3}

- 模板：`Cannot \$1 replay parameter type \$2: unsupported in this engine version.`

### data-common:4 {#error-4}

- 模板：`Replay error while executing '\$1': see the accompanying error message for details.`

### data-common:5 {#error-5}

- 模板：`Unexpected 'getPassive' call when no passive replay step is pending. Check the replay array or playback logic.`

## 警告码（Warning，共 21 条）

### data-common:1 {#warn-1}

- 模板：`TileStore.addTile: tile number \$1 already exists (id: '\$2') and will be overwritten.`

### data-common:2 {#warn-2}

- 模板：`TileStore.addTile: tile ID '\$1' already maps to number \$2 and will be overwritten.`

### data-common:3 {#warn-3}

- 模板：`Unknown replay parameter type \$1 (stringified value: \$2).`

### data-common:4 {#warn-4}

- 模板：`Replay \$1 array growth multiplier must be greater than 1 (got \$2).`

### data-common:5 {#warn-5}

- 模板：`Replay \$1 array reached its maximum length (\$2). Increase the limit if needed, or check for unintended repeated recording.`

### data-common:6 {#warn-6}

- 模板：`Boolean replay parameter must be 0 or 1 (got \$1).`

### data-common:7 {#warn-7}

- 模板：`BigInt replay parameter is outside the representable range [-(2n**2040n - 1n), 2n**2040n - 1n]; parameter ignored.`

### data-common:8 {#warn-8}

- 模板：`A single replay command accepts at most 255 parameters (got \$1); extra parameters will be ignored.`

### data-common:9 {#warn-9}

- 模板：`Cannot narrow replay command code \$1 from uint16 to uint8 because it exceeds 255.`

### data-common:10 {#warn-10}

- 模板：`Replay read stream has expired. Ignore if intentional, or check your replay reading logic.`

### data-common:11 {#warn-11}

- 模板：`Replay playback requires a valid, non-expired read stream. Create a new replay sandbox.`

### data-common:12 {#warn-12}

- 模板：`Replay error: unknown command code \$1.`

### data-common:13 {#warn-13}

- 模板：`Cannot begin replay safety collection while another collection is already active.`

### data-common:14 {#warn-14}

- 模板：`Replay safety collection end was called with no active collection.`

### data-common:15 {#warn-15}

- 模板：`Replay safety violation detected. Summary below; run '\$1' for full details: \$2`

### data-common:16 {#warn-16}

- 模板：`No replay safety detail found for code \$1: the record may have expired or never existed.`

### data-common:17 {#warn-17}

- 模板：`Replay command code \$1 is already registered; existing registration will be kept.`

### data-common:18 {#warn-18}

- 模板：`Game event ID '\$1' is already registered and will be overwritten.`

### data-common:19 {#warn-19}

- 模板：`Replay.\$1 received out-of-range index \$2 (current length: \$3); operation ignored.`

### data-common:20 {#warn-20}

- 模板：`Tile number \$1 is already registered in the \$2 store and will be overwritten.`

### data-common:21 {#warn-21}

- 模板：`Unexpected passive replay command \$1 encountered after active command \$2 completed. Continuing playback and ignoring it.`
