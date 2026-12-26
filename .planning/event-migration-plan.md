# 旧引擎事件移植方案与接口缺口记录

本文档以 [02-GAMEPLAY.md](./phases/09-minimum-browser-runnable/09-PARITY/02-GAMEPLAY.md) 第 7 节盘点的全部 129 条旧引擎 `events._action_*` 语句为基线，结合当前代码实测结果与逐项讨论结论，记录已确认的取舍决策、架构方向、需单独设计的专题项以及实现缺失清单。在方案全部确定前不开始编码实现。

---

## 1. 范围裁定汇总（总计 129 条）

| 分类 | 条数 | 状态 | 说明 |
| --- | --- | --- | --- |
| 1.1 `anon-tokyo` 语法替代 | 13 | 已确认：直接保留 | 由脚本语法本身承载，不单独写内建函数 |
| 1.2 已有事件内建函数 | 6 | 已确认：微调 | 已有基础实现，按后续方案做参数/语义微调 |
| 1.3 已废弃 / 暂不考虑 | 12 | 已确认：删除 | 不再移植（含 `setBlockFilter`、`setEquip`、`showTextImage`、`showGif`、`lockViewport`） |
| 1.4 旧 Canvas2D 绘制原语 | 20 | 已确认：删除 | 不再移植 |
| 1.5 待移植事件（数据侧 + 渲染侧） | 78 | **全部完成** | 第一~四批已全部落地并通过类型、Lint 与单测验证 |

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

### 1.3 已删除 / 暂不考虑（不再移植，12 条）

- 点怪物系列：`setEnemyOnPoint`、`resetEnemyOnPoint`、`moveEnemyOnPoint`
- 旧全局表：`setGlobalAttribute`、`setNameMap`
- 旧机制：`update`、`previewUI`
- WebGL2 下实现复杂暂不考虑：`setBlockFilter`
- 新版采用装备实例化语义，已有修改装备实例接口，不再需要修改模板的旧语句：`setEquip`
- 新版为统一 Canvas 渲染树，不再做文字转图片：`showTextImage`
- 动图演出统一由新版 `.animate`（编辑器一键转换）替代，引擎层不兼容 GIF：`showGif`
- 当前地图视角尚未与勇士耦合绑定，空开关无保留必要（待后续设计摄像机跟随系统时再独立考虑）：`lockViewport`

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

### 3.1 渲染与特效系统 — 【已完成】

| 涉及事件 | 状态 / 优先级 | 结论与说明 |
| --- | --- | --- |
| `setCurtain` / `screenFlash` / `vibrate` | **已完成** | 已在 [src/client/effect/screen.ts](../src/client/effect/screen.ts) 实现 `ScreenEffectController`，在 [MainScene](../src/client/ui/main.tsx) 挂载幕布/闪屏/震屏层，并在 [src/client/event/effect.ts](../src/client/event/effect.ts) 注册内建函数（支持 `async`/`stopAsync`） |
| `setViewport` | **已完成** | 已在 [src/client/effect/viewport.ts](../src/client/effect/viewport.ts) 实现 `MapViewportEventController`（换算 WebGL2 NDC 写入 `mainMapRenderer.transform`），并在 [src/client/event/effect.ts](../src/client/event/effect.ts) 注册 `setViewport`；`lockViewport` 已移除 |
| `showImage` / `hideImage` / `moveImage` / `rotateImage` / `scaleImage` | **已完成** | 已在 [src/client/effect/imageOverlay.ts](../src/client/effect/imageOverlay.ts) 实现 `ImageOverlayController`（`onMap` 区分地图层与屏幕覆盖层、默认中心旋转/缩放锚点补偿、`ISaveableContent` 持久化），在 [MainScene](../src/client/ui/main.tsx) 双层挂载 [ImageOverlayLayer](../src/client/ui/imageOverlay.tsx)，并在 [src/client/event/image.ts](../src/client/event/image.ts) 注册 5 条事件 |
| `animate` / `stopAnimate` | **已完成** | 已升级 [packages/render-anim](../packages/render-anim/src/parse.ts) 计算整段动画统一包围盒与原点；在 [packages-user/client-base/src/animation](../packages-user/client-base/src/animation/manager.ts) 实现 `AnimationManager` 与 `AnimationLayer`（挂至 `IClientBase`/`ClientCore`，支持 `Hero` 实时跟随、`Map` 与 `Screen` 三种目标、帧音效与切层自动清空）；在 [ClientLoaderHook](../src/client/loader.ts) 接入 `.animate` 加载，在 [src/client/event/animation.ts](../src/client/event/animation.ts) 注册 `animate`/`stopAnimate` |
| `setWeather` | **已完成** | 已重构 [WeatherController](../packages-user/client-modules/src/render/weather/controller.ts) 及全部 5 个独立 `.frag` 增强版 WebGL2 后处理着色器预设（`rain`/`snow`/`fog`/`cloud`/`sun`）至 `IMapRendererPostEffect`，支持多层天气叠加与默认优先级编排、挂载至 `ClientCore.weather`（`ISaveableContent` 持久化 + 按层 `keep` 切层语义），并注册 `setWeather` 事件（支持 `append`/`remove`/`priority`） |

### 3.2 地图与图块系统 — 【已完成】

| 涉及事件 | 状态 | 结论与说明 |
| --- | --- | --- |
| `show` / `hide` / `setBlockOpacity` | **已完成** | 已在 [mapLayer.ts](../packages-user/data-base/src/map/mapLayer.ts) 补齐 `setBlockAlpha`/`getBlockAlpha`/`iterateBlockAlphas`/`blockAlphas` 存档持久化，在 [MapRenderer](../packages-user/client-base/src/map/renderer.ts) 同步图块透明度，并在 [src/data/event/map.ts](../src/data/event/map.ts) 注册 `setBlockOpacity`/`show`/`hide`（`hide` 默认透明度 0，支持 `remove: true` 删除） |
| `showBgFgMap` / `hideBgFgMap` / `showFloorImg` / `hideFloorImg` | **已完成** | 已补齐 `IMapLayer.visible`/`setVisible`/`onUpdateVisible` 与 `MapRenderer` 同步，补齐 `IMapImageData.disabled`、`IGameMapHooks.onUpdateImages`，由 [MapRenderer.syncMapBackground](../packages-user/client-base/src/map/renderer.ts) 接入 `bg` 楼层贴图渲染（前景贴图暂不启用），并在 [src/data/event/map.ts](../src/data/event/map.ts) 注册对应事件 |

### 3.3 勇士与实体状态 — 【已完成】

| 涉及事件 | 状态 | 结论与说明 |
| --- | --- | --- |
| `follow` / `unfollow` / `showHero` / `hideHero` / `setHeroOpacity` / `setHeroIcon` | **已完成** | 勇士渲染与跟随者全量收归渲染端：由 [MapHeroRenderer](../packages-user/client-base/src/map/extension/hero.ts) 统一管理 `visible`/`alpha`/`icon` 及跟随者并实现 `ISaveableContent`，在 [ClientCore](../packages-user/client-modules/src/client.ts) 注册 `hero-render` 持久化，删除数据端冗余 `rendering.ts`/`follower.ts`；在 [src/client/event/hero.ts](../src/client/event/hero.ts) 注册全部 6 个渲染端事件 |
| `setFloor` | **已完成** | 已将 [src/data/map/attached.ts](../src/data/map/attached.ts) 升级为 `setSaveableAttachedData` 可存档附加数据并提供 `setMapAttachedField`，在 [src/data/event/gameplay.ts](../src/data/event/gameplay.ts) 注册 `setFloor` 统一修改楼层内建与附加属性 |

### 3.4 交互、文本、系统与音频（第五大类） — 【已完成】

均已按现有架构补齐：

- **`wait`**：新增 [src/client/ui/waitInput.tsx](../src/client/ui/waitInput.tsx)（`WaitInputMaskUI` / `waitEventInput`）与 `EventWait`，接入 `consumePassiveReplay(ReplayCode.Wait)` 录像录制与回放消费，并回写 `type`/`x`/`y`/`px`/`py`/`keycode` 标志位。
- **文本系统扩展**（`setText` / `autoText` / `moveTextBox` / `clearTextBox` / `scrollText`）：为 [showTextbox](../src/client/ui/textbox.tsx) 补充 `autoCloseTime` 自动关闭计时，在 [src/client/event/ui.ts](../src/client/event/ui.ts) 注册共享文本样式 `IEventTextStyle` 与 4 个扩展文本事件。
- **胜负与退出流程**（`win` / `lose` / `exit`）：在 [src/client/event/ui.ts](../src/client/event/ui.ts) 实现 `EventWin`、`EventLose`、`EventExit`（通过 `abortAll()` 中止事件并走结算/回标题流程）。
- **禁止存档**（`forbidSave`）：在 [src/data/event/gameplay.ts](../src/data/event/gameplay.ts) 注册 `forbidSave`，在 [save.tsx](../src/client/ui/save.tsx) 提供 `isSaveForbidden` 并在 `MainScene`、`toolbar.tsx` 与 `EventCallSave` 统一拦截。
- **状态栏显隐**（`showStatusBar` / `hideStatusBar`）：在 [src/data/event/gameplay.ts](../src/data/event/gameplay.ts) 注册事件，在 [MainScene](../src/client/ui/main.tsx) 监听 `flags` 中 `hideStatusBar` 字段实现响应式刷新。
- **音频细分补齐**：已在 `packages/audio` 补齐 `VolumeEffect.setVolume(vol, time?)`、`AudioElementSource.preload()`/`setPlaybackRate`、`AudioBufferSource.setPlaybackRate`、`SoundPlayer.play(..., pitch?)`/`stopByName`、`BGMPlayer.setSpeed`/`getSpeed`/`loadBgm`，并在 [src/client/event/audio.ts](../src/client/event/audio.ts) 注册 `loadBgm`/`setBgmSpeed` 及扩展 `playSound`/`stopSound`/`setVolume`。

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

## 5. 收尾状态

全部 129 条旧引擎事件语句（13 条语法承载 + 6 条微调保留 + 32 条裁定删除 + 78 条数据侧与渲染侧移植实现）已全部收口完成，所有 MARK 专题项均已落地。
