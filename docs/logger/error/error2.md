# 错误码 50–97

本页收录错误码 `50` 至 `97`（涵盖动画计划、数据端 Store 与地图解析、JSONC 加载、录像回放、UI 控制器、插件生命周期、`.animate` 特效解析与音频解码会话）。

### 错误码 50 {#error-code-50}

- **原文**：`Expected a 'planEnd' call after starting an animation plan.`
- **说明**：在 `Animater` 中开启新的动画计划但未调用 `planEnd()` 结束前一段计划。检查成对调用。

### 错误码 51 {#error-code-51}

- **原文**：`An animatable object cannot be driven by multiple plans sharing the same start time.`
- **说明**：同一个 `IAnimatable` 对象在同一启动时间点被挂上了多个并发动画计划，请错开起始时间或合并计划。

### 错误码 52 {#error-code-52}

- **原文**：`Cannot read divider payload without a bound excitation.`
- **说明**：分频器 `ExcitationDivider` 尚未绑定上游激励源，无法读取当前负载值。

### 错误码 53 {#error-code-53}

- **原文**：`Enemy default attribute value must be serializable.`
- **说明**：怪物默认属性值包含不可序列化的内容（如函数、Symbol 或循环引用对象）。

### 错误码 55 {#error-code-55}

- **原文**：`Cannot load MapStore state: reference data ('compareWith') has not been set.`
- **说明**：恢复 `MapStore` 存档前未通过 `compareWith` 绑定基准地图数据。

### 错误码 58 {#error-code-58}

- **原文**：`Failed to determine maximum equipment UID while loading the equipment store.`
- **说明**：读档恢复装备仓库时无法确定最大装备 `uid`，存档中的装备数据可能损坏。

### 错误码 59 {#error-code-59}

- **原文**：`Item raw data not found for tile number $1.`
- **说明**：在 `ItemStore` 中找不到图块编号 `$1` 对应的道具原始定义。检查 `public/content/item.jsonc`。

### 错误码 60 {#error-code-60}

- **原文**：`Cannot create game map '$3' from raw data: layer areas do not match ($1 vs $2).`
- **说明**：解析楼层 `$3` 时，不同图层的格子总数不一致（`$1` 与 `$2`）。检查该楼层 `.jsonc` 的各图层数组长度。

### 错误码 61 {#error-code-61}

- **原文**：`Cannot create game map '$3' from raw data: map area ($1) is not evenly divisible by width ($2).`
- **说明**：楼层 `$3` 的图块数组总长度 `$1` 不能被地图宽度 `$2` 整除。

### 错误码 66 {#error-code-66}

- **原文**：`Failed to load '$1': expected exactly one prefix separator '$2' in prefixed JSONC response.`
- **说明**：加载带系统头的 JSONC 文件 `$1` 时，未找到（或找到多于一个）分隔标记 `$2`（通常为 `// ---`）。

### 错误码 67 {#error-code-67}

- **原文**：`Failed to parse JSON body from '$1' after stripping prefix: $2`
- **说明**：去除 `$1` 的前缀后，正文 JSON 语法解析失败（`$2`）。常见原因是文件里写了非法的行尾注释、块注释或多余逗号。

### 错误码 68 {#error-code-68}

- **原文**：`Conflicting extra config identifier '$1': multiple configs share this ID, causing non-deterministic load results.`
- **说明**：多个自定义扩展配置使用了相同的标识符 `$1`，请确保每个额外配置的 ID 唯一。

### 错误码 69 {#error-code-69}

- **原文**：`Core config '$1' has not been loaded for the next loading phase.`
- **说明**：进入下一加载阶段时，核心配置 `$1` 尚未加载完成。检查加载器钩子的执行顺序。

### 错误码 70 {#error-code-70}

- **原文**：`Cannot $1 replay parameter type $2: unsupported in this engine version.`
- **说明**：无法对录像参数类型码 `$2` 执行 `$1`（`encode` / `decode`），该类型码在当前引擎版本中未定义（可能读入了不兼容版本的录像）。

### 错误码 72 {#error-code-72}

- **原文**：`Replay error while executing '$1': see the accompanying error message for details.`
- **说明**：录像沙箱执行 `$1` 阶段出错，具体失败指令和原因请查看紧邻的错误日志。

### 错误码 73 {#error-code-73}

- **原文**：`Unexpected 'getPassive' call when no passive replay step is pending. Check the replay array or playback logic.`
- **说明**：当前下一步并不是被动录像指令，却调用了 `sandbox.getPassive()`。常见于回放时事件分支与录制时分叉，或在非被动步错误地读取了被动参数。

### 错误码 74 {#error-code-74}

- **原文**：`UI controller requires a bound base props creator before opening panels.`
- **说明**：在调用 `UIController.open(...)` 之前，未通过 `setPropsBaseCreator` 绑定基础属性构造器。

### 错误码 76 {#error-code-76}

- **原文**：`Circular plugin dependency detected: $1. Affected plugins will not be initialized.`
- **说明**：插件依赖图存在环路（`$1`），位于环上的所有插件均不会初始化。打破循环依赖即可解决。

### 错误码 77 {#error-code-77}

- **原文**：`Plugin '$1' depends on missing plugin '$2'. Dependent plugins will not be initialized.`
- **说明**：插件 `$1` 声明依赖了未注册的插件 `$2`。检查插件 ID 拼写或确认 `$2` 已加入 `plugin/list.ts`。

### 错误码 78 {#error-code-78}

- **原文**：`Duplicate plugin ID '$1': the duplicate registration will be ignored.`
- **说明**：存在重复的插件 ID `$1`，后注册的副本会被忽略。

### 错误码 79 {#error-code-79}

- **原文**：`Failed to initialize $1 side: core config is not loaded.`
- **说明**：初始化 `$1` 端时核心配置尚未就绪。检查 `state.load()` 流程是否按序执行。

### 错误码 80 {#error-code-80}

- **原文**：`Plugin '$1' failed to advance lifecycle due to unexpected status: expected '$2', got '$3'.`
- **说明**：插件 `$1` 进入下一阶段时状态机不符（期望 `$2`，实际 `$3`），通常因前置阶段失败或手工乱序调用生命周期方法导致。

### 错误码 81 {#error-code-81}

- **原文**：`Plugin '$1' did not reach the loaded state after startup. Check earlier errors or report an internal bug.`
- **说明**：游戏加载完毕后插件 `$1` 仍未处于 `Loaded` 状态。优先排查控制台前面的依赖或初始化报错（错误码 75–80）。

### 错误码 82 {#error-code-82}

- **原文**：`Failed to parse animation: invalid header ($1).`
- **说明**：解析 `.animate` 特效文件时头部结构无效（`$1`）。

### 错误码 83 {#error-code-83}

- **原文**：`Failed to parse animation: invalid file signature.`
- **说明**：`.animate` 文件签名不匹配，文件可能损坏或并非合法特效动画格式。

### 错误码 84 {#error-code-84}

- **原文**：`Failed to parse animation: unsupported format version.`
- **说明**：`.animate` 文件版本号不受当前解析器支持。

### 错误码 85 {#error-code-85}

- **原文**：`Failed to parse animation: invalid sprite table ($1).`
- **说明**：`.animate` 文件中的精灵表结构无效（`$1`）。

### 错误码 86 {#error-code-86}

- **原文**：`Failed to parse animation: invalid sprite at index $1.`
- **说明**：`.animate` 文件第 `$1` 项精灵定义非法。

### 错误码 87 {#error-code-87}

- **原文**：`Failed to parse animation: invalid bitmap table ($1).`
- **说明**：`.animate` 文件中的位图索引表无效（`$1`）。

### 错误码 88 {#error-code-88}

- **原文**：`Failed to parse animation: invalid bitmap at index $1 ($2).`
- **说明**：`.animate` 文件第 `$1` 项位图切片定义无效（`$2`）。

### 错误码 89 {#error-code-89}

- **原文**：`Failed to parse animation: bitmap at index $1 exceeds decoded image bounds.`
- **说明**：`.animate` 文件第 `$1` 项位图裁切矩形超出了实际解码图像的宽高边界。

### 错误码 90 {#error-code-90}

- **原文**：`Failed to parse animation: invalid frame list.`
- **说明**：`.animate` 文件中的帧序列不是合法数组。

### 错误码 91 {#error-code-91}

- **原文**：`Failed to parse animation: invalid frame at index $1 ($2).`
- **说明**：`.animate` 文件第 `$1` 帧数据非法（`$2`）。

### 错误码 92 {#error-code-92}

- **原文**：`Failed to parse animation: invalid object $2 in frame $1 ($3).`
- **说明**：`.animate` 文件第 `$1` 帧的第 `$2` 个绘制对象数据非法（`$3`）。

### 错误码 93 {#error-code-93}

- **原文**：`Failed to parse animation: invalid scalar field ($1).`
- **说明**：`.animate` 文件包含无效的数值/标量字段（`$1`）。

### 错误码 94 {#error-code-94}

- **原文**：`Failed to parse animation: invalid sound $2 in frame $1 ($3).`
- **说明**：`.animate` 文件第 `$1` 帧的第 `$2` 条音效配置无效（`$3`）。

### 错误码 95 {#error-code-95}

- **原文**：`Failed to parse animation: invalid metadata ($1).`
- **说明**：`.animate` 文件元数据对象结构非法（`$1`）。

### 错误码 96 {#error-code-96}

- **原文**：`Failed to parse animation: failed to decode image ($1).`
- **说明**：`.animate` 内嵌图像解码或创建纹理失败（`$1`）。

### 错误码 97 {#error-code-97}

- **原文**：`Cannot create audio decode session: missing audio track or decoder description.`
- **说明**：创建流式音频解码会话失败，音频文件中缺少音轨或解码器配置描述。检查音频封装是否完整。

返回[错误码与警告码参考](../index.md)。
