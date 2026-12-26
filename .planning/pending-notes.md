# 后续待办备忘

记录开发过程中明确暂缓、后续需回补的事项。

## 移动端与触屏适配（专门阶段实现）
- **响应式布局**：补齐手机竖屏下状态栏、主地图与底部工具栏的响应式布局（`ClientCore.isPC` 真实设备判定已完成）。
- **触屏交互手势**：补齐主地图拖拽移动、长按看怪（弹出 `EnemyOne`）、双击交互以及虚拟方向键操控区。

## 已完成项归档
- ~~**事件层过渡与动效能力下沉至上层系统**~~（已完成，commit `a3409143`）：`MapHeroRenderer.transitionAlpha`、`TextboxManager.moveTextbox` + `defaultStyle`、`BlockTransitionController` 与统一清场 `resetSceneToTitle`。
- ~~**全局配置收敛**~~（已完成，commit `2fc9a158`）：图块 `canBreak` / `canFreeze` 收口至 `tile.jsonc`，规则与表现常量分层收敛至 `src/data/config.ts` 与 `src/client/config.ts`。
- ~~**网络提交与站点对接**~~（已完成，commit `e601610d`）：对齐旧 H5 魔塔站点 `POST /games/upload.php`（开局人次 + 通关成绩/录像 + 比赛接口）、`EventWin` 完整通关流、`postMessage` 父窗口联动及 URL 参数录像回放/校验。
