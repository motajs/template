# 警告码 50–99

本页收录警告码 `50` 至 `99`（涵盖音频解码、富文本与 UI 组件、贴图切分与图集打包、地图渲染性能与勇士跟随者、以及怪物光环装配）。

### 警告码 50 {#warn-code-50}

- **原文**：`Unknown audio file extension: '$1'.`
- **说明**：无法根据扩展名 `$1` 推断音频类型，请使用 `.ogg`、`.opus`、`.mp3`、`.wav` 等常见格式。

### 警告码 51 {#warn-code-51}

- **原文**：`Failed to decode sound '$1': audio format may not be supported by this engine version.`
- **说明**：短音效 `$1` 解码失败，格式可能不受支持或文件损坏。

### 警告码 52 {#warn-code-52}

- **原文**：`Cannot play sound '$1': no sound with that name has been registered.`
- **说明**：尝试播放未登记的音效 `$1`。检查 `public/content/audio/.list.jsonc` 及音效名拼写。

### 警告码 53 {#warn-code-53}

- **原文**：`Cannot $1 audio route '$2': no route with that name has been registered.`
- **说明**：找不到名为 `$2` 的音频路由，无法执行 `$1`（`play` / `pause` / `stop` / `resume`）。

### 警告码 54 {#warn-code-54}

- **原文**：`Missing opening tag for '$1' at index $2.`
- **说明**：富文本在第 `$2` 个字符处遇到闭合标签 `[/$1]`，但缺少对应的起始标签。

### 警告码 55 {#warn-code-55}

- **原文**：`Self-contained tag '$1' requires a parameter.`
- **说明**：无子内容的富文本标签 `$1`（如颜色或图标标签）缺少必需参数。

### 警告码 58 {#warn-code-58}

- **原文**：`Invalid rounded-rect 'ellipse' length: expected 2, 4, 6, or 8, got $1.`
- **说明**：圆角矩形 `g-rectr` 的 `ellipse` 属性数组长度只能为 `2`、`4`、`6` 或 `8`，实际收到 `$1`。

### 警告码 61 {#warn-code-61}

- **原文**：`Unexpected recursive call to $1.update (uid: $2) inside a render function. Ignore if intentional.`
- **说明**：在元素的渲染函数内部又递归调用了 `$1.update()`（`uid: $2`）。检查是否在绘制回调中意外修改了会触发重绘的属性。

### 警告码 62 {#warn-code-62}

- **原文**：`Circular fallback font reference detected in '$1'.`
- **说明**：字体 `$1` 的回退字体链存在循环引用。

### 警告码 63 {#warn-code-63}

- **原文**：`Uncaught promise rejection in waiting box component: $1`
- **说明**：等待弹窗组件中发生未捕获的 Promise 异常（`$1`）。

### 警告码 64 {#warn-code-64}

- **原文**：`Text node type does not match block type: '$1' vs '$2'.`
- **说明**：富文本排版节点类型 `$1` 与所属块类型 `$2` 不匹配。

### 警告码 66 {#warn-code-66}

- **原文**：`Duplicate texture identifier: '$1'.`
- **说明**：纹理标识 `$1` 重复注册。

### 警告码 67 {#warn-code-67}

- **原文**：`Cannot assign alias '$1' to texture $2: it already has alias '$3'.`
- **说明**：纹理 `$2` 已经绑定了别名 `$3`，不能再改为 `$1`。

### 警告码 68 {#warn-code-68}

- **原文**：`Cannot assign alias '$1' to texture $2: '$1' is already assigned to $3.`
- **说明**：别名 `$1` 已被纹理 `$3` 占用，无法再分配给纹理 `$2`。

### 警告码 69 {#warn-code-69}

- **原文**：`Clip rectangle lies completely outside texture bounds; no operation applied.`
- **说明**：裁剪矩形完全落在纹理范围之外，本次裁剪未生效。

### 警告码 73 {#warn-code-73}

- **原文**：`All textures packed into a WebGL2 composer must have identical dimensions.`
- **说明**：打包进同一个 WebGL2 图集组合器的纹理必须具有相同尺寸。

### 警告码 75 {#warn-code-75}

- **原文**：`Grid-split texture count ($1) does not match alias count ($2); some textures or aliases will be unmapped.`
- **说明**：网格切分出的贴图数（`$1`）与提供的别名数量（`$2`）不一致，部分贴图将没有别名或部分别名未映射。

### 警告码 76 {#warn-code-76}

- **原文**：`Cannot pipe a texture store after the asset builder has started.`
- **说明**：图集构建器启动后不能再追加接入新的 `TextureStore`。

### 警告码 77 {#warn-code-77}

- **原文**：`Clipped texture area is zero. Ensure the clip rectangle intersects the texture with non-zero size.`
- **说明**：纹理裁剪结果面积为 0。检查裁剪矩形宽、高及其与原图的交集。

### 警告码 78 {#warn-code-78}

- **原文**：`Tileset sources must be added in sequential index order.`
- **说明**：向素材管理器注册 Tileset 图像源时必须按索引顺序依次添加。

### 警告码 79 {#warn-code-79}

- **原文**：`Texture assets can only be built once.`
- **说明**：`buildAssets` 只能构建一次，重复调用将被忽略。

### 警告码 80 {#warn-code-80}

- **原文**：`MapLayer.getMapData expects either 0 or 4 arguments.`
- **说明**：`MapLayer.getMapData()` 要么不传参数（取整层），要么传 `(x, y, width, height)` 四个参数。

### 警告码 81 {#warn-code-81}

- **原文**：`Requested map region is partially or completely out of bounds; out-of-range cells will be zero-filled.`
- **说明**：读取的地图区域部分或完全越界，越界格子将以 `0` 填充。

### 警告码 82 {#warn-code-82}

- **原文**：`Large-image offset bucket count exceeds 64. Consider reducing distinct image offsets.`
- **说明**：不同尺寸大图的偏移桶数量超过 `64`，建议统一图块尺寸减少变体，避免接近 WebGL2 上限。

### 警告码 83 {#warn-code-83}

- **原文**：`'$1' is being called too frequently, which may degrade performance. Batch updates with 'updateArea' or 'updateBlockList'.`
- **说明**：单格顶点更新方法 `$1` 被过于频繁地逐格调用，建议合并为一次 `updateArea` 或 `updateBlockList` 批量更新。

### 警告码 87 {#warn-code-87}

- **原文**：`Map texture asset cache miss. Rendering still works, but performance may suffer; see the linked guide.`
- **说明**：地图纹理图集缓存未命中。虽然画面仍能正常绘制，但会造成性能下降，建议在加载阶段提前 `cacheTileset` / `cacheAutotile` 并打包入图集（详见[素材管理与自动元件](../../advanced/ii/materials-and-autotile.md)）。

### 警告码 90 {#warn-code-90}

- **原文**：`Cannot set hero image: image format or dimensions are invalid.`
- **说明**：传入的勇士行走图格式或宽高比例不符合 4×4 行走图规范。

### 警告码 91 {#warn-code-91}

- **原文**：`Cannot add follower: follower tile number $1 does not exist.`
- **说明**：添加跟随者时指定的图块编号 `$1` 不存在。

### 警告码 92 {#warn-code-92}

- **原文**：`Cannot add a follower while the last follower is moving.`
- **说明**：队尾跟随者仍在移动中，请等移动结束后再添加新跟随者。

### 警告码 93 {#warn-code-93}

- **原文**：`Cannot remove a follower while the last follower is moving.`
- **说明**：队尾跟随者仍在移动中，请等移动结束后再移除跟随者。

### 警告码 95 {#warn-code-95}

- **原文**：`Add at least one load task before starting the loader.`
- **说明**：启动 `LoadManager` 时任务队列为空，请先添加至少一个加载任务。

### 警告码 96 {#warn-code-96}

- **原文**：`Enemy '$1' already has special attribute code $2.`
- **说明**：怪物 `$1` 已经拥有特殊属性 `$2`，重复添加被忽略。

### 警告码 97 {#warn-code-97}

- **原文**：`Multiple aura converters matched special code $1; conversion skipped.`
- **说明**：特殊属性 `$1` 同时匹配到多个光环转换器，转换已跳过。确保同一 `code` 只注册一个转换器。

### 警告码 98 {#warn-code-98}

- **原文**：`Special modifier conflicts with aura priority $1 (current priority: $2), which may cause unexpected behavior.`
- **说明**：特殊属性修改器与优先级 `$1`（当前 `$2`）的光环发生优先级冲突，建议调整光环优先级消除歧义。

### 警告码 99 {#warn-code-99}

- **原文**：`Converted aura priority ($1) is higher than current stage priority ($2); aura skipped.`
- **说明**：阶段中途动态转出的光环优先级 `$1` 高于当前阶段优先级 `$2`，已错过执行窗口而被跳过。

返回[错误码与警告码参考](../index.md)。
