# `@motajs/loader`

- **源码路径**：`packages/loader`
- **架构层级**：基础设施层（流式加载框架）
- **核心职责**：提供平台无关的异步任务队列管理（`LoadManager`）、字节级流式下载进度追踪（`StreamLoader`）以及浏览器 `fetch` 启动器实现（`WebLoadStarter`），同时支持在 Node 测试环境中注入自定义 `ILoadTaskStarter`。

## 主要导出

| 导出符号                                                                 | 类型              | 说明                                                                      |
| ------------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------------- |
| `LoadManager` / `ILoadManager` / `ILoadManagerHooks`                     | Class / Interface | 任务批量调度、并发控制、总进度汇总与阶段回调                              |
| `LoadTask` / `ILoadTask` / `ILoadTaskInit` / `ILoadTaskHooks`            | Class / Interface | 单个加载任务（含自定义 `ILoadTaskProcessor` 后处理管线）                  |
| `WebLoadStarter` / `ILoadTaskStarter`                                    | Class / Interface | 浏览器 `fetch` 启动器与跨环境抽象启动器接口                               |
| `StreamLoader` / `IStreamLoader` / `IStreamReader` / `IStreamController` | Class / Interface | 流式读取响应体并实时汇报已下载字节数                                      |
| `LoadDataType` / `ILoadDataTypeMap` / `RequestMethod`                    | Enum / Interface  | 加载目标数据类型（`Text` / `JSON` / `ArrayBuffer` / `Blob` 等）与请求方式 |
| `ILoadTaskRequest` / `ILoadTaskProcessor` / `IResponseLike`              | Interface         | 请求描述、内容转换器与平台无关响应对象契约                                |

## 关联教程

- [加载系统](../../advanced/iii/loading-system.md)
- [CoreState 组装与初始化](../../advanced/iii/core-state.md)
