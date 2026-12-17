# 旧引擎事件移植方案与接口缺口记录

本文档以 [02-GAMEPLAY.md](./phases/09-minimum-browser-runnable/09-PARITY/02-GAMEPLAY.md) 第 7 节盘点的全部 129 条旧引擎 `events._action_*` 语句为基线，结合当前代码实测结果与逐项讨论结论，记录已确认的取舍决策、架构方向、需单独设计的专题项以及实现缺失清单。在方案全部确定前不开始编码实现。

---

## 1. 范围裁定汇总（总计 129 条）

| 分类 | 条数 | 状态 | 说明 |
| --- | --- | --- | --- |
| 1.1 `anon-tokyo` 语法替代 | 13 | 已确认：直接保留 | 由脚本语法本身承载，不单独写内建函数 |
| 1.2 已有事件内建函数 | 6 | 已确认：微调 | 已有基础实现，按后续方案做参数/语义微调 |
| 1.3 已废弃 / 暂不考虑 | 9 | 已确认：删除 | 不再移植（含新增剔除的 `setBlockFilter`、`setEquip`） |
| 1.4 旧 Canvas2D 绘制原语 | 20 | 已确认：删除 | 不再移植 |
| 1.5 待移植事件（数据侧 + 渲染侧） | 81 | 方案整理中 | 分为“已有接口可直接封装”“实现缺失补齐”“需单独设计/重构”三类 |

### 1.1 直接保留（由 `anon-tokyo` 语法承载，13 条）

- `comment`、`_label`（改用结构化块与 `ExitStatement`）
- `if`、`switch`、`for`、`forEach`（`Loop`）、`while`、`dowhile`、`break`、`continue`
- `function`、`setValue`、`addValue`（表达式）

### 1.2 已有内建函数，后续微调（6 条）

当前注册于 [src/data/event/registrations.ts](../src/data/event/registrations.ts)（共 7 个类，对应 6 条旧语句）：

- `setBlock`（`EventSetBlock`）— 按需补充楼层/图层指定或渐变选项
- `hide`（`EventRemoveBlock`）— 删除语义保留；若需「隐藏后可 `show` 恢复」，按第 3.2 节改为设置不透明度为 0 实现
- `move`（`EventMoveBlock`）— 按需补充时长/异步选项
- `moveAction`（`EventStepHero`）— 按需确认与移动钩子/录像暂停的衔接
- `moveHero`（`EventMoveHero`）— 按需确认时长/异步选项
- `insert`（`EventInsertEvents` + `EventInsertEvent`）— 已覆盖按 id 列表与原始语句块插入

### 1.3 已删除 / 暂不考虑（不再移植，9 条）

- 点怪物系列：`setEnemyOnPoint`、`resetEnemyOnPoint`、`moveEnemyOnPoint`
- 旧全局表：`setGlobalAttribute`、`setNameMap`
- 旧机制：`update`、`previewUI`
- WebGL2 下实现复杂暂不考虑：`setBlockFilter`
- 新版采用装备实例化语义，已有修改装备实例接口，不再需要修改模板的旧语句：`setEquip`

### 1.4 已删除（旧 Canvas2D 绘制原语，20 条）

- `clearMap`、`fillText`、`fillBoldText`、`fillRect`、`fillPolygon`、`strokeRect`、`strokePolygon`、`fillEllipse`、`strokeEllipse`、`fillArc`、`strokeArc`、`drawLine`、`drawArrow`、`setAttribute`、`setFilter`、`drawImage`、`drawIcon`、`drawSelector`、`drawBackground`、`drawTextContent`

---

## 2. 全局架构设计决策

### 2.1 数据端 vs 渲染端内建函数注册与无头桥接 — 【已完成】

- 已改造 `packages/anon-tokyo`（[interpreter.ts](../packages/anon-tokyo/src/interpreter.ts)、[compile.ts](../packages/anon-tokyo/src/compile.ts)、[type.ts](../packages/anon-tokyo/src/type.ts)）：
  - `AnonTokyoInterpreter` 新增 `registerBuiltInFunction` / `registerBuiltInFunctions` / `unregisterBuiltInFunction` / `hasBuiltInFunction` / `setFallback` / `getFallback`，并改为运行期动态查表分发（同步修复 JIT 常量参数拼装问题）。
  - `IGameEventSystem` 暴露对应注册与 `fallback` 方法；`ICoreStateConfig` 新增可选 `eventFallback`，`CoreState` 默认无头静默忽略，`ClientCore` 默认走告警码 `218`。

### 2.2 事件交互的被动录像协议（`ReplayCode`） — 【已完成】

- 已在 [packages-user/data-common/src/replay/types.ts](../packages-user/data-common/src/replay/types.ts) 新增被动指令码：`Choice`、`Confirm`、`Input`、`Wait`、`ShopBuy`、`ShopSell`。
- 已在 [src/data/replay/commands.ts](../src/data/replay/commands.ts) 与 [initialize.ts](../src/data/replay/initialize.ts) 注册 `ReplayPassiveCommand`，并在 [src/data/replay/passive.ts](../src/data/replay/passive.ts) 提供统一消费辅助 `consumePassiveReplay`。

### 2.3 异步任务管理与执行中止（`async` / `waitAsync` / `stopAsync`） — 【基础架构已完成】

- 核查 `anon-tokyo` 编译器后确认 `CallStatement.async` 本身就是是否 `await` 的开关，无需修改 CFG/JIT 结构即可支撑外围后台异步任务。
- 已在 [packages-user/data-system/src/event/async.ts](../packages-user/data-system/src/event/async.ts) 实现 `EventAsyncManager` 并挂载至 `IGameEventSystem.asyncManager`（`track` / `waitAll` / `stopAll` / `size`）。
- 已在 `AnonTokyoInterpreter`、`AnonTokyoExecutionContext`、`EventExecutor` 与 `IGameEventSystem` 补齐 `abortAll()`，支持事件中途强行中止与后台任务统一取消。

---

## 3. 分模块接口缺口与处理结论

### 3.1 渲染与特效系统

| 涉及事件 | 状态 / 优先级 | 结论与说明 |
| --- | --- | --- |
| `setCurtain` / `screenFlash` / `vibrate` | **已完成** | 已在 [src/client/effect/screen.ts](../src/client/effect/screen.ts) 实现 `ScreenEffectController`，在 [MainScene](../src/client/ui/main.tsx) 挂载幕布/闪屏/震屏层，并在 [src/client/event/effect.ts](../src/client/event/effect.ts) 注册内建函数（支持 `async`/`stopAsync`） |
| `setViewport` / `lockViewport` | **已完成（`lockViewport` 去留可后续微调）** | 已在 [src/client/effect/viewport.ts](../src/client/effect/viewport.ts) 实现 `MapViewportEventController`（换算 WebGL2 NDC 写入 `mainMapRenderer.transform`），并在 [src/client/event/effect.ts](../src/client/event/effect.ts) 注册 `setViewport` / `lockViewport` |
| `showImage` / `showTextImage` / `hideImage` / `showGif` / `moveImage` / `rotateImage` / `scaleImage` | **MARK：需单独设计** | 现有 `fx/image3d.ts` 仅是 3D 着色器，图片/立绘覆盖层、2D 变换与 GIF 管理需整体单独设计 |
| `animate` / `stopAnimate` | **MARK：需补播放器与管理器** | 当前已有动画解析工具，但缺少地图动画播放器与按 id 管理的运行时管理器 |
| `setWeather` | **MARK：需重构** | 现有 [WeatherController](../packages-user/client-modules/src/render/weather/controller.ts) 需重构：限定为**只能部署在地图渲染器的后处理接口（`IMapRendererPostEffect`）上**，不再提供给 2D 画布叠加天气的功能（避免画布上传带来的性能开销） |

### 3.2 地图与图块系统

| 涉及事件 | 状态 | 结论与说明 |
| --- | --- | --- |
| `show` / `hide`（隐藏与恢复语义） | **已定思路** | 通过**设置图块不透明度为 0** 来实现隐藏、恢复不透明度来实现 `show`，不引入独立隐藏图层数据（依赖 `setBlockOpacity` 的持久化） |
| `setBlockOpacity` | **MARK：透明度持久化缺失** | `IBlockStatus.setAlpha` 仅在渲染层有效，需补充数据层持久化与切层同步（同时支撑 `show`/`hide` 隐藏语义） |
| `showFloorImg` / `hideFloorImg` / `showBgFgMap` / `hideBgFgMap` | **MARK：实现缺失** | 补齐 `IGameMapHooks.onUpdateImages` + 楼层贴图渲染，以及 `IMapLayer` / `MapRenderer` 的图层可见性控制 |

### 3.3 勇士与实体状态

| 涉及事件 | 状态 | 结论与说明 |
| --- | --- | --- |
| `follow` / `unfollow` / `showHero` / `hideHero` / `setHeroOpacity` / `setHeroIcon` | **MARK：实现缺失** | `HeroFollower`、`HeroRendering` 与 `IMapHeroRenderer` 底层均已有雏形，缺失主状态挂载、存档持久化与数据到渲染的钩子同步 |
| `setFloor` | **MARK：单独待补** | 需补齐楼层元数据（含附着字段如 `bgm`、`canFlyTo` 等）的统一动态修改与存档同步接口 |

### 3.4 交互、文本、系统与音频（第五大类） — 【整体判定：实现缺失，无需大动设计】

以下均属于常规实现缺失，按现有架构直接补齐即可，无需大改设计：

- **`wait`**：补事件级输入等待器（监听地图点击/按键/超时并输出坐标与键码；注意区别于等 Promise 的 `src/client/ui/waitBox.tsx`）。
- **文本系统扩展**（`setText` / `autoText` / `moveTextBox` / `clearTextBox` / `scrollText`）：基于现有 `showTextbox`、`ITextboxManager`、`ScrollText` 补齐全局默认样式状态、自动翻页计时、运行中对话框位移/清空及 `ScrollText` 弹窗封装。
- **胜负与退出流程**（`win` / `lose` / `exit`）：补齐结算 UI、录像钩子与返回/重置流程（`restart` 已有 `CoreStateReseter` + `GameTitleUI`）。
- **禁止存档**（`forbidSave`）：在 `flags` 或 `ISaveSystem` 补禁存状态并在存档入口拦截。
- **状态栏显隐**（`showStatusBar` / `hideStatusBar`）：在 `MainScene` 补监听 `hideStatusBar` flag 变更实现响应式刷新。
- **商店事件**（`openShop`）：按新版商店插件接口接入（若需兼容经典加点商店，确认按 `choices` + 循环替代还是扩展商店模式）。
- **音频细分补齐**：按需在 `packages/audio` 补齐 `setBgmSpeed`、`loadBgm`（仅预载）、`playSound`（`pitch`）、`stopSound`（按名停止）、`setVolume`（渐变时长）。

---

## 4. 第一批与第二批事件封装清单 — 【已完成】

### 4.1 纯数据侧（已落地于 `src/data/event/`）

- 移动与位置：`moveBlock`、`jumpBlock`、`moveHero`、`stepHero`、`jumpHero`、`turnBlock`、`changeFloor`、`changePos`
- 地图与门：`setBlock`、`setBgFgBlock`、`removeBlock`、`openDoor`、`closeDoor`
- 道具、装备与战斗：`useItem`、`loadEquip`、`unloadEquip`、`battle`（`MainDataPlugin.awake` 动态注册）
- 商店、怪物与全局状态：`disableShop`（`MainDataPlugin.awake` 动态注册）、`setEnemy`、`setGlobalValue`、`setGlobalFlag`
- 事件与异步控制：`insertEvents`、`insertEvent`、`trigger`、`sleep`、`waitAsync`、`stopAsync`

### 4.2 渲染 / UI / 音频 / 特效侧（已落地于 `src/client/event/`，于 `MainClientPlugin.awake` 动态注册）

- 提示与对话：`tip`、`text`、`scrollText`（含 [src/client/ui/scrollText.tsx](../src/client/ui/scrollText.tsx)）
- 交互选择与输入：`choices`、`confirm`、`input`、`input2`（均已接入 `consumePassiveReplay` 录制与回放消费）
- 音频基础操作：`playBgm`、`pauseBgm`、`resumeBgm`、`freeBgm`、`playSound`、`stopSound`、`setVolume`
- 系统面板与流程：`callBook`、`callSave`、`callLoad`、`autoSave`、`restart`、`openShop`
- 画面特效与视口：`setCurtain`、`screenFlash`、`vibrate`、`setViewport`、`lockViewport`

---

## 5. 待办专题索引（已 MARK 项）

- **需深度设计 / 分析（3 项）**：
  1. 图片 / 立绘 / GIF 覆盖层系统设计
  2. 动画播放器与管理器设计（基于现有解析工具）
  3. 天气系统重构（仅部署至 `IMapRendererPostEffect`）
- **低复杂度确认项（1 项）**：
  5. `lockViewport` 是否仍需保留
- **常规实现缺失（5 项）**：
  6. 图块不透明度持久化（支撑 `setBlockOpacity` 与 `show`/`hide`）
  7. 楼层贴图渲染 + 背景/前景图层显隐
  8. `HeroFollower` 与 `HeroRendering` 挂载、存档及渲染同步
  9. `setFloor` 动态修改与存档同步
  10. 第五大类（`wait`、文本扩展、`win`/`lose`/`exit`、`forbidSave`、状态栏响应式、音频细分补齐）
