# @user/client-base（`client-base`）

本页列出 `@user/client-base` 模块（命名空间 `client-base`）的错误码与警告码，由对应模块的 `logger.json` 自动生成。

## 错误码（Error，共 12 条）

### client-base:1 {#error-1}

- 模板：`Failed to compile map renderer shader.`

### client-base:2 {#error-2}

- 模板：`Failed to retrieve uniform location for map renderer shader.`

### client-base:3 {#error-3}

- 模板：`No texture asset data is bound when rendering the map.`

### client-base:4 {#error-4}

- 模板：`Overlay block texture must be part of a built texture atlas.`

### client-base:5 {#error-5}

- 模板：`Tile background passed to map renderer does not exist.`

### client-base:6 {#error-6}

- 模板：`Tile background passed to map renderer has no frame data.`

### client-base:7 {#error-7}

- 模板：`All frames of a tile background passed to map renderer must have the same dimensions.`

### client-base:8 {#error-8}

- 模板：`Failed to convert cached texture to atlas asset. This is likely an internal engine bug; please report it.`

### client-base:9 {#error-9}

- 模板：`Offset pool size exceeds the WebGL2 limit; keep the number of distinct large-image sizes below \$1.`

### client-base:10 {#error-10}

- 模板：`Material used by map block \$1 was not found in the built atlas. Pack it into the asset before rendering.`

### client-base:11 {#error-11}

- 模板：`Overlay block texture offset is missing from the offset pool. Build it into the asset after loading.`

### client-base:12 {#error-12}

- 模板：`Cannot request a text area outside the bounds of the target map.`

## 警告码（Warning，共 31 条）

### client-base:1 {#warn-1}

- 模板：`Missing opening tag for '\$1' at index \$2.`

### client-base:2 {#warn-2}

- 模板：`Self-contained tag '\$1' requires a parameter.`

### client-base:3 {#warn-3}

- 模板：`Text node type does not match block type: '\$1' vs '\$2'.`

### client-base:4 {#warn-4}

- 模板：`Grid-split texture count (\$1) does not match alias count (\$2); some textures or aliases will be unmapped.`

### client-base:5 {#warn-5}

- 模板：`Cannot pipe a texture store after the asset builder has started.`

### client-base:6 {#warn-6}

- 模板：`Tileset sources must be added in sequential index order.`

### client-base:7 {#warn-7}

- 模板：`Texture assets can only be built once.`

### client-base:8 {#warn-8}

- 模板：`Large-image offset bucket count exceeds 64. Consider reducing distinct image offsets.`

### client-base:9 {#warn-9}

- 模板：`'\$1' is being called too frequently, which may degrade performance. Batch updates with 'updateArea' or 'updateBlockList'.`

### client-base:10 {#warn-10}

- 模板：`Map texture asset cache miss. Rendering still works, but performance may suffer; see the linked guide.`

### client-base:11 {#warn-11}

- 模板：`Cannot set hero image: image format or dimensions are invalid.`

### client-base:12 {#warn-12}

- 模板：`Cannot add follower: follower tile number \$1 does not exist.`

### client-base:13 {#warn-13}

- 模板：`Cannot add a follower while the last follower is moving.`

### client-base:14 {#warn-14}

- 模板：`Cannot remove a follower while the last follower is moving.`

### client-base:15 {#warn-15}

- 模板：`Save operation took \$1ms, exceeding the \$2ms threshold. Consider lowering the compression level.`

### client-base:16 {#warn-16}

- 模板：`Autosave operation took \$1ms, exceeding the \$2ms threshold. Consider lowering the compression level.`

### client-base:17 {#warn-17}

- 模板：`Cannot add texture for tile \$1: no tile ID is registered for it in TileStore.`

### client-base:18 {#warn-18}

- 模板：`Cannot add row-animated texture: texture width (\$1) is not evenly divisible by frame width (\$2).`

### client-base:19 {#warn-19}

- 模板：`Tileset dimensions [\$1, \$2] are not evenly divisible by cell size [\$3, \$4]; trailing pixels will be ignored.`

### client-base:20 {#warn-20}

- 模板：`Tile has a texture but lacks frame and offset metadata. This is likely an internal MotaJS bug; please report it.`

### client-base:21 {#warn-21}

- 模板：`Tileset tile \$1 exceeds the tileset bounds. Verify the tile number or report an internal MotaJS bug.`

### client-base:22 {#warn-22}

- 模板：`Cannot flatten autotile: width (\$1) is not evenly divisible by frame count (\$2).`

### client-base:23 {#warn-23}

- 模板：`Cannot flatten autotile: frame dimensions [\$1, \$2] are not evenly divisible into sub-tiles.`

### client-base:24 {#warn-24}

- 模板：`Cannot cache autotile: missing frame or autotile type metadata.`

### client-base:25 {#warn-25}

- 模板：`Duplicate hotkey command group '\$1': the existing group will be overwritten.`

### client-base:26 {#warn-26}

- 模板：`Cannot load key bindings for hotkey command '\$1': command is not registered.`

### client-base:27 {#warn-27}

- 模板：`Cannot add duplicate hotkey command '\$1' to group '\$2'.`

### client-base:28 {#warn-28}

- 模板：`Expected a hotkey scope for the current Vue component, but none was found. This is likely an internal engine bug; please report it.`

### client-base:29 {#warn-29}

- 模板：`Setting item '\$1' already exists in group '\$2' and will be moved to group '\$3'.`

### client-base:30 {#warn-30}

- 模板：`Range setting [\$1, \$2] is not evenly divisible by step \$3, which may cause rounding issues.`

### client-base:31 {#warn-31}

- 模板：`Cannot change canvas or block dimensions on a map renderer with a frozen canvas size.`
