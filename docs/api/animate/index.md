# `@motajs/animate`

- **源码路径**：`packages/animate`
- **架构层级**：通用动画与时钟驱动层
- **核心职责**：提供统一的激励源（Excitation）时钟管道、变速与分频节点、多步骤编排执行器 `Animater`、单值渐变器 `Transition` 以及可组合的数学缓动曲线库。

## 激励源与时钟管道（`excitation` / `types`）

| 导出符号                                                           | 类型                     | 说明                                                       |
| ------------------------------------------------------------------ | ------------------------ | ---------------------------------------------------------- |
| `ExcitationBase` / `IExcitation`                                   | Class / Interface        | 激励源基类与发布-订阅时钟接口                              |
| `RafExcitation`                                                    | Class                    | 绑定浏览器 `requestAnimationFrame` 的帧激励源              |
| `IntervalExcitation` / `IIntervalExcitation`                       | Class / Interface        | 固定时间间隔递进的定时激励源                               |
| `ExcitationVariator` / `IExcitationVariator` / `VariatorCurveMode` | Class / Interface / Enum | 可动态调速的变速器（驱动 `gameExcitation` 随录像倍速缩放） |
| `ExcitationDivider` / `IExcitationDivider`                         | Class / Interface        | 按整数比例降频的分频器（驱动 `excitationDivider`）         |
| `IExcitable` / `IExcitableController` / `excited` / `excitable`    | Interface / Function     | 受激励对象接口、退订句柄与函数适配辅助                     |

## 动画执行器与渐变（`animater` / `transition`）

| 导出符号                                                                    | 类型                     | 说明                                                       |
| --------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------- |
| `Animater` / `IAnimater` / `IAnimatable` / `IAnimationPlan` / `EndRelation` | Class / Interface / Enum | 多对象多步骤串/并行时间线计划编排器                        |
| `Transition` / `ITransition`                                                | Class / Interface        | 单数值目标平滑逼近过渡器（支持中断、重设目标与自定义曲线） |

## 曲线与组合算子（`utils`）

| 导出符号                                                                                            | 类型            | 说明                                               |
| --------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------- |
| `CurveMode` / `applyCurveMode` / `normalize`                                                        | Enum / Function | 缓入（EaseIn）、缓出（EaseOut）、缓入缓出与归一化  |
| `linear` / `constant` / `step` / `pow` / `sin` / `tan` / `sec` / `cosh` / `tanh` / `sech`           | Function        | 内置基础时间曲线生成器                             |
| `addCurve` / `subCurve` / `mulCurve` / `divCurve` / `powCurve` / `compositeCurve` / `sequenceCurve` | Function        | 曲线四则运算、复合与分段拼接算子                   |
| `moveCurve` / `oppositeCurve` / `scaleCurve` / `reciprocalCurve`                                    | Function        | 曲线平移、反相、缩放与倒数变换                     |
| `stackCurve` / `stackCurve2D` / `stackCurve3D` / `splitCurve` / `splitCurve2D` / `splitCurve3D`     | Function        | 多维轨迹曲线（`ExcitationCurve2D` / `3D`）合拆工具 |

## 关联教程

- [渲染指南 · 动画曲线](../../render-guide/internals/animation-curves.md) 与 [动画激励](../../render-guide/internals/animation-excitation.md)
- [渲染指南 · 动画执行器](../../render-guide/internals/animation-runner.md) 与 [渐变执行器](../../render-guide/internals/animation-transition.md)
- [客户端架构与热重载 · 双时钟激励管道](../../advanced/iii/client-architecture.md)
