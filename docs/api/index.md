# API 参考总览

本区汇总 MotaJS 3.0 全部 **15 个运行时工作区包** 的核心导出接口、类、枚举与辅助函数，按引擎分层分为「游戏业务层（`@user/*`）」「渲染与系统核心（`@motajs/*`）」「基础设施层（`@motajs/*`）」三组。独立的脚手架 CLI 包（`packages/create-template`）不属于运行时库，不在此列。

如果你正在学习某个机制的完整用法、设计取舍与避坑细节，建议先看对应的[中级教程](../intermediate/data-vs-render.md)、[高级教程](../advanced/)或[渲染指南](../render-guide/)，再回本区速查符号名与归属包；排查控制台报错编号时，请查阅[错误码与警告码参考](../logger/)。

## 游戏业务层（`@user/*`）

位于 `packages-user/`，构成魔塔引擎的 L0–L5 六层运行时：

| 层级 | 包名                                        | 职责概览                                                                       |
| ---- | ------------------------------------------- | ------------------------------------------------------------------------------ |
| L0   | [`@user/data-common`](./data-common/)       | 5 个只读内容 Store、录像数组与沙箱、`@shouldReplay`、CBOR 编码、朝向与移动基类 |
| L1   | [`@user/data-base`](./data-base/)           | 勇士属性/道具/装备/位置/移动器、怪物模板与特技、地图与动静图块、`FlagSystem`   |
| L2   | [`@user/data-system`](./data-system/)       | 战斗流程、怪物上下文、伤害与临界计算、地图伤害、事件执行器、自动寻路系统       |
| L3   | [`@user/data-state`](./data-state/)         | `CoreState` 主装配、数据端插件拓扑调度、`MotaDataLoader` 与 JSONC 处理器       |
| L4   | [`@user/client-base`](./client-base/)       | WebGL2 地图渲染器、素材图集与自动元件、IndexedDB 存档、内置组件、按键与设置    |
| L5   | [`@user/client-modules`](./client-modules/) | `ClientCore`（继承 `CoreState`）、渲染端插件调度、天气后处理与客户端加载钩子   |

## 渲染与系统核心（`@motajs/*`）

位于 `packages/`，提供通用画布渲染、Vue 绑定、动画与 UI 栈框架：

| 包名                                    | 职责概览                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| [`@motajs/render`](./render/)           | `MotaRenderer` 渲染树、图形/文字/图片/WebGL2/Shader 元素、纹理切分与图集打包 |
| [`@motajs/render-vue`](./render-vue/)   | Vue 3 自定义画布渲染器（`createRendererFor`）、TSX 元素类型与响应式动画钩子  |
| [`@motajs/render-anim`](./render-anim/) | `.animate` 特效动画解析与帧播放器                                            |
| [`@motajs/animate`](./animate/)         | 帧/定时激励源、变速器、分频器、`Animater`、`Transition` 与数学缓动曲线       |
| [`@motajs/system`](./system/)           | `UIController` / `GameUI` 界面栈与 `HotkeySystem` 快捷键作用域               |

## 基础设施层（`@motajs/*`）

位于 `packages/`，为数据端与渲染端提供音频、流式加载、通用工具与事件解释器：

| 包名                                  | 职责概览                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------- |
| [`@motajs/audio`](./audio/)           | `MotaAudioContext`、`BGMPlayer`、`SoundPlayer`、Ogg/Opus 流式解码与音效节点 |
| [`@motajs/loader`](./loader/)         | `LoadManager`、`LoadTask`、`WebLoadStarter` 流式资源加载框架                |
| [`@motajs/common`](./common/)         | `Hookable` 钩子基类、范围对象（`RectRange` 等）、脏追踪器与 `logger`        |
| [`@motajs/anon-tokyo`](./anon-tokyo/) | 事件脚本编译器与解释器（`AnonTokyoInterpreter`、`BuiltInFunction`）         |
