# @motajs/render（`render`）

本页列出 `@motajs/render` 模块（命名空间 `render`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 9 条）

### render:1 {#error-1}

- 模板：`Failed to initialize shader program: \$1`

### render:2 {#error-2}

- 模板：`Failed to compile \$1 shader: \$2`

### render:3 {#error-3}

- 模板：`Failed to compile \$1 shader: \$2`

### render:4 {#error-4}

- 模板：`Cannot register render tag because the tag name is already in use.`

### render:5 {#error-5}

- 模板：`Render tag '\$1' is not registered.`

### render:6 {#error-6}

- 模板：`Cannot use a shader program that does not belong to this shader element.`

### render:7 {#error-7}

- 模板：`Cannot delete a shader program that does not belong to this shader element.`

### render:8 {#error-8}

- 模板：`Cannot create MotaRenderer: target canvas does not exist.`

### render:9 {#error-9}

- 模板：`Invalid render prop type for key '\$1': expected '\$2', got '\$3'.`

## 警告码（Warning，共 16 条）

### render:1 {#warn-1}

- 模板：`Duplicate render item ID '\$1'. Avoid duplicate IDs so 'getElementById' remains unambiguous.`

### render:2 {#warn-2}

- 模板：`Cannot set attribute with only element count specified. Use 'pointer' or 'pointerI' instead.`

### render:3 {#warn-3}

- 模板：`Redefinition of shader \$1: '\$2'.`

### render:4 {#warn-4}

- 模板：`Cannot bind new texture: texture unit index exceeds the maximum texture count.`

### render:5 {#warn-5}

- 模板：`Cannot use index buffer '\$1': it has not been defined yet.`

### render:6 {#warn-6}

- 模板：`Cannot use index buffer: it does not belong to this shader program.`

### render:7 {#warn-7}

- 模板：`Sub-image exceeds texture bounds; clamping dimensions automatically.`

### render:8 {#warn-8}

- 模板：`Invalid rounded-rect 'ellipse' length: expected 2, 4, 6, or 8, got \$1.`

### render:9 {#warn-9}

- 模板：`Unexpected recursive call to \$1.update (uid: \$2) inside a render function. Ignore if intentional.`

### render:10 {#warn-10}

- 模板：`Circular fallback font reference detected in '\$1'.`

### render:11 {#warn-11}

- 模板：`Duplicate texture identifier: '\$1'.`

### render:12 {#warn-12}

- 模板：`Cannot assign alias '\$1' to texture \$2: it already has alias '\$3'.`

### render:13 {#warn-13}

- 模板：`Cannot assign alias '\$1' to texture \$2: '\$1' is already assigned to \$3.`

### render:14 {#warn-14}

- 模板：`Clip rectangle lies completely outside texture bounds; no operation applied.`

### render:15 {#warn-15}

- 模板：`All textures packed into a WebGL2 composer must have identical dimensions.`

### render:16 {#warn-16}

- 模板：`Clipped texture area is zero. Ensure the clip rectangle intersects the texture with non-zero size.`
