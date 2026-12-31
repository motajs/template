# 错误码 1–49

本页收录错误码 `1` 至 `49`（主要涵盖弹幕与 CSS、画布渲染器与着色器、音频流解码、WebGL2 地图渲染与图集、以及激励源基础错误）。

### 错误码 9 {#error-code-9}

- **原文**：`Failed to initialize shader program: $1`
- **说明**：WebGL 着色器程序链接或初始化失败，详细日志见 `$1`。检查顶点/片段着色器接口变量是否匹配。

### 错误码 10 {#error-code-10}

- **原文**：`Failed to compile $1 shader: $2`
- **说明**：编译 `$1`（顶点或片段）着色器失败，GLSL 编译报错见 `$2`。

### 错误码 13 {#error-code-13}

- **原文**：`Failed to compile $1 shader: $2`
- **说明**：GL2 元素编译 `$1` 着色器失败，编译信息见 `$2`。

### 错误码 14 {#error-code-14}

- **原文**：`Cannot register render tag because the tag name is already in use.`
- **说明**：尝试注册已存在的自定义渲染标签名。更换唯一标签名或避免重复注册。

### 错误码 15 {#error-code-15}

- **原文**：`Render tag '$1' is not registered.`
- **说明**：渲染标签 `$1` 未注册。检查拼写，或确认已通过 `renderer.registerElement` 完成注册。

### 错误码 16 {#error-code-16}

- **原文**：`No log message is defined for $1 code $2.`
- **说明**：`logger.$1($2)` 引用了未在 `packages/common/src/logger.json` 中登记的日志编号。

### 错误码 17 {#error-code-17}

- **原文**：`Cannot use a shader program that does not belong to this shader element.`
- **说明**：传入的 `ShaderProgram` 并非由当前 `Shader` 元素创建，无法跨元素混用。

### 错误码 18 {#error-code-18}

- **原文**：`Cannot delete a shader program that does not belong to this shader element.`
- **说明**：尝试从当前 `Shader` 元素删除不属于它的 `ShaderProgram`。

### 错误码 19 {#error-code-19}

- **原文**：`Cannot create MotaRenderer: target canvas does not exist.`
- **说明**：传入 `MotaRenderer` 的画布选择器未匹配到任何 `<canvas>` 元素。检查 HTML 中是否存在对应 ID（默认 `#render-main`）。

### 错误码 21 {#error-code-21}

- **原文**：`Invalid render prop type for key '$1': expected '$2', got '$3'.`
- **说明**：渲染元素属性 `$1` 类型错误，期望 `$2`，实际收到 `$3`。

### 错误码 23 {#error-code-23}

- **原文**：`Failed to acquire stream reader while fetching '$1'.`
- **说明**：请求 `$1` 时无法从响应体获取流式 `ReadableStreamDefaultReader`。检查服务器响应或浏览器环境。

### 错误码 25 {#error-code-25}

- **原文**：`Failed to decode audio binary: format may be unsupported (file header: '$1').`
- **说明**：无法解码音频二进制数据（文件头 `$1`），文件可能已损坏或格式不受支持。建议转码为 `.ogg` / `.opus` / `.mp3`。

### 错误码 28 {#error-code-28}

- **原文**：`Failed to compile map renderer shader.`
- **说明**：WebGL2 地图渲染器内置着色器编译失败。检查设备是否支持 WebGL2 及驱动状态。

### 错误码 29 {#error-code-29}

- **原文**：`Failed to retrieve uniform location for map renderer shader.`
- **说明**：无法获取地图渲染器着色器的 uniform 变量地址，通常由着色器编译异常或变量被优化剔除引起。

### 错误码 30 {#error-code-30}

- **原文**：`Load task requires a bound load starter before starting.`
- **说明**：启动 `LoadTask` 前未绑定 `ILoadTaskStarter`（例如 `new WebLoadStarter()`）。

### 错误码 31 {#error-code-31}

- **原文**：`No texture asset data is bound when rendering the map.`
- **说明**：渲染地图时尚未通过 `renderer.useAsset(materials.trackedAsset)` 绑定图集数据。

### 错误码 34 {#error-code-34}

- **原文**：`Overlay block texture must be part of a built texture atlas.`
- **说明**：覆盖层图块（`IOverlayBlock`）使用的纹理必须已经打包在当前图集中，不能传入未入图集的孤立贴图。

### 错误码 35 {#error-code-35}

- **原文**：`Tile background passed to map renderer does not exist.`
- **说明**：`setTileBackground(tile)` 指定的图块编号在素材管理器中不存在。

### 错误码 36 {#error-code-36}

- **原文**：`Tile background passed to map renderer has no frame data.`
- **说明**：用作地图背景的图块缺少帧数据，无法绘制。

### 错误码 37 {#error-code-37}

- **原文**：`All frames of a tile background passed to map renderer must have the same dimensions.`
- **说明**：用作动态图块背景的所有动画帧必须尺寸一致。

### 错误码 38 {#error-code-38}

- **原文**：`Failed to convert cached texture to atlas asset. This is likely an internal engine bug; please report it.`
- **说明**：缓存纹理转成图集资产时失败，通常属于引擎内部异常，建议保留复现步骤并反馈。

### 错误码 39 {#error-code-39}

- **原文**：`Offset pool size exceeds the WebGL2 limit; keep the number of distinct large-image sizes below $1.`
- **说明**：大图偏移池大小超出了 WebGL2 uniform 上限。请减少不同尺寸大图/超高图块的种类数量（需小于 `$1`）。

### 错误码 40 {#error-code-40}

- **原文**：`Material used by map block $1 was not found in the built atlas. Pack it into the asset before rendering.`
- **说明**：地图图块 `$1` 引用的贴图未打进当前图集。确认素材已在 `buildAssets` 前完成注册。

### 错误码 41 {#error-code-41}

- **原文**：`Overlay block texture offset is missing from the offset pool. Build it into the asset after loading.`
- **说明**：覆盖层图块贴图的尺寸偏移未录入偏移池，请确保在资源加载阶段一并打包进图集。

### 错误码 43 {#error-code-43}

- **原文**：`Cannot bind face direction to main block $1: allocate the block first with 'malloc'.`
- **说明**：在 `RoleFaceBinder` 中向主图块 `$1` 绑定朝向之前，必须先调用 `malloc` 分配槽位。

### 错误码 44 {#error-code-44}

- **原文**：`Cannot bind face direction to main block $1: the main direction cannot be overridden.`
- **说明**：尝试覆盖主图块 `$1` 的默认主朝向绑定，主朝向不可覆写。

### 错误码 46 {#error-code-46}

- **原文**：`Cannot close door at ($1, $2): target position is not empty.`
- **说明**：在坐标 `($1, $2)` 执行关门动作时目标格子并非空地，无法关闭。

### 错误码 47 {#error-code-47}

- **原文**：`Cannot request a text area outside the bounds of the target map.`
- **说明**：调用 `IMapTextManager.requireBlockArea(x, y)` 传入的坐标超出了当前地图边界。

### 错误码 48 {#error-code-48}

- **原文**：`Cannot $1 excitable on a destroyed excitation.`
- **说明**：激励源已经销毁，无法再对其执行 `$1`（`add` / `remove`）受激励对象操作。

### 错误码 49 {#error-code-49}

- **原文**：`Cannot $1 on a variator without a bound excitation.`
- **说明**：变速器 `ExcitationVariator` 尚未绑定上游激励源，无法执行 `$1`（如 `set speed` / `curve speed`）。

返回[错误码与警告码参考](../index.md)。
