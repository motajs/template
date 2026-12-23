# 后续待办备忘

记录开发过程中明确暂缓、后续需回补的事项。

## 移动端与触屏适配（专门阶段实现）
- **响应式布局**：补齐手机竖屏下状态栏、主地图与底部工具栏的响应式布局（`ClientCore.isPC` 真实设备判定已完成）。
- **触屏交互手势**：补齐主地图拖拽移动、长按看怪（弹出 `EnemyOne`）、双击交互以及虚拟方向键操控区。

## 网络提交与站点对接（待与网站确认协议口径）
- **通关提交成绩与录像**：在 `EventWin` 接入提交成绩与二进制录像流程（需对齐接口地址、字段格式、CBOR/Base64 编码方式、`norank` / 本地环境 / `debugPass` 禁榜条件及提交前确认交互）。
- **游玩记录上报**：在开局（`startGame`）、读档、通关、失败等节点接入游玩统计与状态上报。
- **站内/父窗口联动（按需确认）**：`window.parent.postMessage` 通知协议、URL 参数拉取录像自动回放/验证等。

## 事件层过渡与动效能力下沉至上层系统（架构重构待办）
- **勇士透明度过渡**：为 `IMapHeroRenderer` / `MapHeroRenderer` 新增原生不透明度过渡接口（可统一接入 `@motajs/animate` 曲线与取消句柄），让 `EventSetHeroOpacity` 仅作为薄封装调用，不在事件层手写 `gameExcitation` 逐帧插值。
- **全面梳理事件层直写动效/过渡逻辑**：统一排查 `src/client/event/` 与 `src/data/event/` 中直接编排插值或状态管理的代码（如 `EventMoveTextBox` 文本框位移动画收进 `TextboxManager`、`EventAnimateSetBlock` 图块渐变收进地图/渲染层等），把通用能力抽象回对应上层系统，保持事件层职责单一。
