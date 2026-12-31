# `@motajs/anon-tokyo`

- **源码路径**：`packages/anon-tokyo`
- **架构层级**：基础设施层（事件脚本引擎）
- **核心职责**：将结构化事件积木 AST（条件、分支、循环、跳转、内建指令调用）编译为控制流图与扁平执行节点，并由可中断、支持异步的 `AnonTokyoInterpreter` 逐步解释执行。

## 编译与解释执行（`interpreter` / `compile`）

| 导出符号                                                  | 类型             | 说明                                                                          |
| --------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------- |
| `AnonTokyoInterpreter`                                    | Class            | 事件解释器（注册 `BuiltInFunction`、执行 `AnonTokyoExecutable` 与管理上下文） |
| `AnonTokyoExecutable`                                     | Class            | 编译后的可执行事件单元（可重复执行且与运行态分离）                            |
| `AnonTokyoExecutionContext`                               | Class            | 单次事件执行的局部变量作用域、栈帧与中止状态                                  |
| `AnonTokyoIterator`                                       | Class            | 步进式执行迭代器（驱动同步/异步指令逐步推进）                                 |
| `BuiltInFunction` / `BuiltInFallback` / `LanguageFeature` | Interface / Type | 内建事件指令签名、未命中指令回退处理器与语言特性开关                          |
| `compile` / `flowAnalyzePass` / `nodeGenPass`             | Const            | 语句 AST 到控制流图与执行指令表的两阶段编译器管线                             |

## 语句 AST 与控制流类型（`type`）

| 导出符号                                                                                                                                                                     | 类型                    | 说明                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------- |
| `StatementType` / `Statement` / `Block` / `Expression` / `Value` / `Literal`                                                                                                 | Enum / Type             | 事件积木语句类型与字面量/表达式节点    |
| `CallStatement` / `ExpressionStatement` / `IfStatement` / `SwitchStatement` / `LoopStatement` / `BreakStatement` / `ContinueStatement` / `ReturnStatement` / `ExitStatement` | Interface               | 九种标准控制流与调用语句结构           |
| `FlowNodeType` / `FlowNode` / `OPType` / `OP` / `ExecutionNode` / `Scope`                                                                                                    | Enum / Type / Interface | 编译器中间控制流图节点与扁平操作码定义 |

## 关联教程

- [自定义事件](../../intermediate/events.md) 与 [事件表达式与函数事件](../../intermediate/event-scripts.md)
- [事件系统](../../advanced/iii/event-system.md)
