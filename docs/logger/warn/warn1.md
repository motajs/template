# 警告码 1–49

本页收录警告码 `1` 至 `49`（涵盖资源加载、弹幕、相机与着色器、渲染元素、文本组件与音频路由）。

### 警告码 8 {#warn-code-8}

- **原文**：`Incomplete render data provided; missing entries will be left empty.`
- **说明**：传入的渲染数据长度不完整，缺失部分将留空。

### 警告码 9 {#warn-code-9}

- **原文**：`Provided data is partially or completely out of bounds; overflow will be ignored.`
- **说明**：写入的数据区域部分或全部超出边界，越界部分将被忽略。

### 警告码 23 {#warn-code-23}

- **原文**：`Duplicate render item ID '$1'. Avoid duplicate IDs so 'getElementById' remains unambiguous.`
- **说明**：渲染树中出现了重复的元素 ID `$1`，会导致 `getElementById` 查询产生歧义。

### 警告码 25 {#warn-code-25}

- **原文**：`Cannot activate weather: no weather preset named '$1' is registered.`
- **说明**：找不到名为 `$1` 的天气预设，无法切换天气。检查天气名称拼写或确认是否已注册自定义天气。

### 警告码 26 {#warn-code-26}

- **原文**：`Cannot set attribute with only element count specified. Use 'pointer' or 'pointerI' instead.`
- **说明**：只指定了元素个数时不能直接调用 `set` 配置顶点属性，请改用 `pointer` 或 `pointerI`。

### 警告码 28 {#warn-code-28}

- **原文**：`Redefinition of shader $1: '$2'.`
- **说明**：着色器中的 `$1`（uniform / attribute 等）标识符 `$2` 被重复定义。

### 警告码 29 {#warn-code-29}

- **原文**：`Cannot bind new texture: texture unit index exceeds the maximum texture count.`
- **说明**：绑定的纹理槽位超出当前 GPU 允许的最大纹理单元数量。

### 警告码 30 {#warn-code-30}

- **原文**：`Cannot use index buffer '$1': it has not been defined yet.`
- **说明**：索引缓冲 `$1` 尚未定义，无法使用。

### 警告码 31 {#warn-code-31}

- **原文**：`Cannot use index buffer: it does not belong to this shader program.`
- **说明**：传入的索引缓冲对象不属于当前着色器程序。

### 警告码 32 {#warn-code-32}

- **原文**：`Sub-image exceeds texture bounds; clamping dimensions automatically.`
- **说明**：子图像区域超出目标纹理宽高，引擎已自动裁剪到合法范围。

### 警告码 38 {#warn-code-38}

- **原文**：`Plain text children in JSX are discouraged because their properties cannot be updated directly. Use the <text> element instead.`
- **说明**：在画布 TSX 中不建议直接写裸文本子节点，因为无法灵活控制字体、位置与更新；请改用 `<text text="..." />`。

### 警告码 39 {#warn-code-39}

- **原文**：`Plain text nodes are not supported outside a <text> element.`
- **说明**：`<text>` 之外的元素不支持裸文本节点。

### 警告码 44 {#warn-code-44}

- **原文**：`Unexpected end of stream while loading audio: '$1'.`
- **说明**：流式加载音频 `$1` 时数据流意外提前结束，检查网络或音频文件是否截断。

### 警告码 45 {#warn-code-45}

- **原文**：`Audio route '$1' already exists and will be overwritten.`
- **说明**：音频路由 ID `$1` 已存在，新路由会覆盖旧路由。

### 警告码 46 {#warn-code-46}

- **原文**：`Cannot pipe a new StreamReader while the stream is actively loading.`
- **说明**：流正在加载期间不允许继续 `pipe` 新的 `StreamReader`。

### 警告码 48 {#warn-code-48}

- **原文**：`Sample rate must remain constant across an audio stream.`
- **说明**：流式音频播放中途采样率发生变化，当前调度器要求整段流采样率恒定。

返回[错误码与警告码参考](../index.md)。
