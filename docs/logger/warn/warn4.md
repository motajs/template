# 警告码 150–199

本页收录警告码 `150` 至 `199`（涵盖录像读写与安全检查、楼层切换、事件与寻路、存档缺键、贴图与自动元件切分、装备对比及商店系统）。

### 警告码 150 {#warn-code-150}

- **原文**：`Replay $1 array reached its maximum length ($2). Increase the limit if needed, or check for unintended repeated recording.`
- **说明**：录像 `$1` 数组达到上限 `$2`。若确实需要更长录像可提高上限配置，否则排查是否存在循环重复录制。

### 警告码 151 {#warn-code-151}

- **原文**：`Boolean replay parameter must be 0 or 1 (got $1).`
- **说明**：解码布尔型录像参数时读到了非 `0` / `1` 的值 `$1`，录像数据可能损坏。

### 警告码 152 {#warn-code-152}

- **原文**：`BigInt replay parameter is outside the representable range [-(2n**2040n - 1n), 2n**2040n - 1n]; parameter ignored.`
- **说明**：`bigint` 录像参数超出编码范围，已被忽略。

### 警告码 153 {#warn-code-153}

- **原文**：`A single replay command accepts at most 255 parameters (got $1); extra parameters will be ignored.`
- **说明**：单条录像指令最多允许 `255` 个参数，超出部分将被忽略。

### 警告码 154 {#warn-code-154}

- **原文**：`Cannot narrow replay command code $1 from uint16 to uint8 because it exceeds 255.`
- **说明**：指令码 `$1` 超过 `255`，无法压缩到 `Uint8` 指令位宽。

### 警告码 155 {#warn-code-155}

- **原文**：`Replay read stream has expired. Ignore if intentional, or check your replay reading logic.`
- **说明**：录像读取流已失效（底层录像数组被修改或重写），请检查读取逻辑或重新获取读取流。

### 警告码 156 {#warn-code-156}

- **原文**：`Replay playback requires a valid, non-expired read stream. Create a new replay sandbox.`
- **说明**：录像沙箱需要未过期的读取流，请基于最新录像重新创建沙箱。

### 警告码 157 {#warn-code-157}

- **原文**：`Replay error: unknown command code $1.`
- **说明**：回放遇到未注册的录像指令码 `$1`。确认自定义录像指令已在初始化阶段注册。

### 警告码 159 {#warn-code-159}

- **原文**：`Cannot begin replay safety collection while another collection is already active.`
- **说明**：上一次录像安全检查采集尚未结束时又重复调用了 `beginReplaySafetyCollection()`。

### 警告码 160 {#warn-code-160}

- **原文**：`Replay safety collection end was called with no active collection.`
- **说明**：当前并未开启录像安全采集，却调用了 `endReplaySafetyCollection()`。

### 警告码 161 {#warn-code-161}

- **原文**：`Replay safety violation detected. Summary below; run '$1' for full details:\n$2`
- **说明**：录像一致性安全检查告警——执行了带 `@shouldReplay` 标记的方法却没有产生录像记录。把 `$1` 粘贴到浏览器控制台运行即可查看完整调用链（详见[录像一致性](../../advanced/i/replay-consistency.md)）。

### 警告码 162 {#warn-code-162}

- **原文**：`No replay safety detail found for code $1: the record may have expired or never existed.`
- **说明**：找不到编号 `$1` 对应的录像安全检查详情，记录可能已过期清理或编号输错。

### 警告码 163 {#warn-code-163}

- **原文**：`Replay command code $1 is already registered; existing registration will be kept.`
- **说明**：录像指令码 `$1` 已经注册，重复注册被忽略，保留原指令对象。

### 警告码 170 {#warn-code-170}

- **原文**：`Game event ID '$1' is already registered and will be overwritten.`
- **说明**：事件 ID `$1` 在 `GameEventStore` 中重复注册，旧事件将被覆盖。

### 警告码 171 {#warn-code-171}

- **原文**：`Event ID '$1' was not found in the event store and will be skipped.`
- **说明**：引用的事件 ID `$1` 在 `GameEventStore` 中不存在，已跳过执行。检查 `public/content/events/.list.jsonc` 或拼写。

### 警告码 172 {#warn-code-172}

- **原文**：`Event returned non-boolean value '$1' during reduction; JavaScript short-circuit semantics will be applied.`
- **说明**：多事件折叠归约期间某个事件返回了非布尔值 `$1`，引擎将按 JavaScript 真值短路语义处理。

### 警告码 173 {#warn-code-173}

- **原文**：`Missing required '$1' binding for map graph construction; returning an empty result.`
- **说明**：构建寻路图时缺少必需绑定 `$1`（如地图图层或通行谓词），已返回空图。

### 警告码 174 {#warn-code-174}

- **原文**：`Pathfinding cost function returned a negative value or NaN; falling back to default cost 1.`
- **说明**：自动寻路自定义代价函数返回了负数或 `NaN`，已自动回退为默认代价 `1`（不可达应通过通行谓词控制，而非返回非法代价）。

### 警告码 176 {#warn-code-176}

- **原文**：`Cannot record movement step: only 'up', 'right', 'down', and 'left' directions are supported.`
- **说明**：录像移动步仅支持四方向（`up`、`right`、`down`、`left`），其他方向无法直接写入移动步。

### 警告码 177 {#warn-code-177}

- **原文**：`Missing save data for saveable content '$1' (possibly from an older save version). Remaining entries will still be loaded.`
- **说明**：读档时存档中缺少可存档对象 `$1` 的数据（常见于升级新插件后读旧档），引擎会继续恢复其余存档项。

### 警告码 178 {#warn-code-178}

- **原文**：`Save keys '$1' were present in the save file but not consumed by any registered saveable content.`
- **说明**：存档文件包含当前工程未注册的存档键 `$1`（可能来自已移除的插件或旧版本）。

### 警告码 179 {#warn-code-179}

- **原文**：`Replay.$1 received out-of-range index $2 (current length: $3); operation ignored.`
- **说明**：录像数组方法 `$1` 收到了越界索引 `$2`（当前长度 `$3`），操作已忽略。

### 警告码 181 {#warn-code-181}

- **原文**：`Tile number $1 is already registered in the $2 store and will be overwritten.`
- **说明**：图块编号 `$1` 在 `$2` 仓库中重复登记，旧记录将被覆盖。

### 警告码 182 {#warn-code-182}

- **原文**：`Cannot bind '$1' to '$2': both instances must belong to the same CoreState.`
- **说明**：`$1` 与 `$2` 归属于不同的 `CoreState` 实例，不能跨状态绑定。

### 警告码 183 {#warn-code-183}

- **原文**：`Map graph construction requires an in-bounds starting location.`
- **说明**：构建寻路图时传入的起点坐标超出当前地图范围。

### 警告码 184 {#warn-code-184}

- **原文**：`Cannot add texture for tile $1: no tile ID is registered for it in TileStore.`
- **说明**：为图块编号 `$1` 绑定贴图时，在 `TileStore` 中找不到该编号的注册信息。

### 警告码 185 {#warn-code-185}

- **原文**：`Cannot add row-animated texture: texture width ($1) is not evenly divisible by frame width ($2).`
- **说明**：按行切分序列帧贴图时，总宽度 `$1` 不能被单帧宽度 `$2` 整除。

### 警告码 186 {#warn-code-186}

- **原文**：`Tileset dimensions [$1, $2] are not evenly divisible by cell size [$3, $4]; trailing pixels will be ignored.`
- **说明**：Tileset 图片尺寸 `[$1, $2]` 不能被格子尺寸 `[$3, $4]` 整除，末尾多余像素将被忽略。

### 警告码 187 {#warn-code-187}

- **原文**：`Tile has a texture but lacks frame and offset metadata. This is likely an internal MotaJS bug; please report it.`
- **说明**：图块绑定了纹理但缺少帧与偏移元信息，属于引擎内部异常，建议反馈。

### 警告码 188 {#warn-code-188}

- **原文**：`Tileset tile $1 exceeds the tileset bounds. Verify the tile number or report an internal MotaJS bug.`
- **说明**：Tileset 图块编号 `$1` 超出该 Tileset 的实际格数范围。

### 警告码 189 {#warn-code-189}

- **原文**：`Cannot flatten autotile: width ($1) is not evenly divisible by frame count ($2).`
- **说明**：展平自动元件动画帧时，图片总宽度 `$1` 不能被帧数 `$2` 整除。

### 警告码 190 {#warn-code-190}

- **原文**：`Cannot flatten autotile: frame dimensions [$1, $2] are not evenly divisible into sub-tiles.`
- **说明**：自动元件单帧尺寸 `[$1, $2]` 无法均匀切分为子象限图块（检查是否符合 2×3 或 3×4 自动元件比例）。

### 警告码 191 {#warn-code-191}

- **原文**：`Cannot cache autotile: missing frame or autotile type metadata.`
- **说明**：缓存自动元件时缺少帧数据或自动元件类型信息。

### 警告码 192 {#warn-code-192}

- **原文**：`A 'FaceGroup.Dir8' face handler must be registered.`
- **说明**：当前操作要求先注册 `FaceGroup.Dir8` 八方向朝向处理器。

### 警告码 193 {#warn-code-193}

- **原文**：`Cannot load item state: no item ID is registered for item number $1.`
- **说明**：读档恢复道具计数时，道具编号 `$1` 在当前 `TileStore` / `ItemStore` 中没有注册 ID。

### 警告码 194 {#warn-code-194}

- **原文**：`Unexpected passive replay command $1 encountered after active command $2 completed. Continuing playback and ignoring it.`
- **说明**：主动录像指令 `$2` 已经执行完毕，但录像流下一条却出现了本应在其执行期间消费的被动指令 `$1`。常见原因是在被动步边界切了快照或回放分支与录制不一致。

### 警告码 195 {#warn-code-195}

- **原文**：`Cannot compare equipment: neither equipment instance exists (Equip A: $1, Equip B: $2).`
- **说明**：`compareEquip` 传入的两件装备（`$1` 与 `$2`）均不存在，将返回空对象 `{}`。

### 警告码 196 {#warn-code-196}

- **原文**：`Cannot update item '$1' in shop: item does not exist in this shop.`
- **说明**：商店中不存在商品 `$1`，无法修改其库存或价格。

### 警告码 197 {#warn-code-197}

- **原文**：`Cannot load shop state: shop ID mismatch ('$1' vs '$2').`
- **说明**：恢复商店存档时商店 ID 不匹配（`$1` 与 `$2`）。

### 警告码 198 {#warn-code-198}

- **原文**：`Duplicate shop ID '$1': the existing shop will be overwritten.`
- **说明**：商店 ID `$1` 重复注册，旧商店将被覆盖。

### 警告码 199 {#warn-code-199}

- **原文**：`Both shop state and hero state must be bound before buying or selling items.`
- **说明**：在商店执行买卖前，必须同时绑定商店状态与勇士状态。

返回[错误码与警告码参考](../index.md)。
