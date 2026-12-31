# @user/data-system（`data-system`）

本页列出 `@user/data-system` 模块（命名空间 `data-system`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 0 条）

当前模块无错误码定义。

## 警告码（Warning，共 21 条）

### data-system:1 {#warn-1}

- 模板：`Multiple aura converters matched special code \$1; conversion skipped.`

### data-system:2 {#warn-2}

- 模板：`Special modifier conflicts with aura priority \$1 (current priority: \$2), which may cause unexpected behavior.`

### data-system:3 {#warn-3}

- 模板：`Converted aura priority (\$1) is higher than current stage priority (\$2); aura skipped.`

### data-system:4 {#warn-4}

- 模板：`A single special aura cannot both add and remove specials. Split it into two separate auras.`

### data-system:5 {#warn-5}

- 模板：`Local refresh affected an aura converted from special \$1. Specials may have been modified outside special auras or special queries.`

### data-system:6 {#warn-6}

- 模板：`No map damage converter is registered; skipping map damage refresh.`

### data-system:7 {#warn-7}

- 模板：`No map damage reducer is registered; reduced map damage is unavailable.`

### data-system:8 {#warn-8}

- 模板：`Failed to mark enemy dirty: target enemy is not in the current context.`

### data-system:9 {#warn-9}

- 模板：`No damage calculator is registered; damage calculation is unavailable.`

### data-system:10 {#warn-10}

- 模板：`Hero status is not bound; damage calculation is unavailable.`

### data-system:11 {#warn-11}

- 模板：`Hero attributes must be bound before running enemy context calculations.`

### data-system:12 {#warn-12}

- 模板：`Expected \$1 to belong to the same CoreState instance as CombatFlow.`

### data-system:13 {#warn-13}

- 模板：`Expected \$1 to be bound before starting combat flow, got null.`

### data-system:14 {#warn-14}

- 模板：`Duplicate combat script priority detected; each script should have a distinct priority.`

### data-system:15 {#warn-15}

- 模板：`An issue occurred in the damage system bound to CombatFlow; check the console for details.`

### data-system:16 {#warn-16}

- 模板：`Event ID '\$1' was not found in the event store and will be skipped.`

### data-system:17 {#warn-17}

- 模板：`Event returned non-boolean value '\$1' during reduction; JavaScript short-circuit semantics will be applied.`

### data-system:18 {#warn-18}

- 模板：`Missing required '\$1' binding for map graph construction; returning an empty result.`

### data-system:19 {#warn-19}

- 模板：`Pathfinding cost function returned a negative value or NaN; falling back to default cost 1.`

### data-system:20 {#warn-20}

- 模板：`Cannot bind '\$1' to '\$2': both instances must belong to the same CoreState.`

### data-system:21 {#warn-21}

- 模板：`Map graph construction requires an in-bounds starting location.`
