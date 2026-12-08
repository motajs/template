# UI 接口对齐缺口记录

本文档记录在对齐 `src/client/ui` 与新架构接口过程中，因底层数据层、系统层或渲染层接口尚未提供或设计存在缺口而无法自行完成的内容，供后续接口设计与调整参考。

---

## 1. 存档系统接口缺口

涉及文件：`src/client/ui/save.tsx`、`src/client/ui/toolbar.tsx`、`src/client/ui/menu.tsx`

1. **缺少存档缩略图与元信息提取方案**
   - `ISaveSystem.load(id)` 返回 `ISaveRead`（仅包含 `compression` 与 `data: Map<string, unknown>`）。
   - 新版 `Thumbnail`（`packages-user/client-base/src/components/thumbnail.tsx`）依赖 `maps: IMapState` 与 `floorId: string`。
   - 当前缺少从 `ISaveRead.data` 解析存档元信息（勇士属性、时间戳、楼层 ID）及在不污染当前运行状态的前提下构建/预览存档楼层缩略图的标准接口。
   - 同时缺少读取/更新最近存档槽位（原 `core.saves.saveIndex`）及读取自动存档槽位展示数据的统一接口。

2. **缺少统一存读档与撤回/重做的状态映射接口**
   - `ISaveSystem.save(id, state)`、`undoAutosave(current)`、`redoAutosave(current)` 需要传入 `Map<string, ISaveableContent<unknown>>`。
   - `CoreState`（`packages-user/data-state/src/core.ts`）中的 `saveables` 为 `private`，`ICoreState` 未暴露获取全部可存档对象映射、执行完整存档保存或完整读档恢复的公共方法。
   - 因此 `save.tsx` 中的 `saveSave`、`saveLoad` 以及 `toolbar.tsx` 中的 `undo`、`redo` 均无法直接接入。

3. **缺少存档管理与批量操作接口**
   - `menu.tsx` 中的同步存档、清空所有存档（原 `clearLocalForage` / 逐条删除）及导出/导入存档数据，在 `ISaveSystem` 中尚无遍历所有已存槽位或清空数据库的接口。

---

## 2. 录像系统与交互框接口缺口

涉及文件：`src/client/ui/choices.tsx`、`src/client/ui/menu.tsx`、`src/client/ui/toolbar.tsx`、`src/client/ui/title.tsx`

1. **选择框与确认框的录像指令协议未定**
   - `choices.tsx` 中的 `routedConfirm` 与 `routedChoices` 原先依赖 `core.status.replay.toReplay` 与 `core.status.route`。
   - 新版 `IReplaySystem`（`packages-user/data-common/src/replay/types.ts`）采用 `ReplayCode` 数值指令码与 `IReplaySandbox.getPassive()` 机制。
   - 需明确：选择/确认框在 `ReplayCode` 中的指令码定义、参数格式，以及 `routedConfirm` / `routedChoices` 的函数签名是否需要新增 `state: IClientBase` 参数。

2. **标题界面与菜单中的录像及开局入口缺失**
   - `title.tsx` 中的 `core.chooseReplayFile()`、`core.startGame(hard)`。
   - `toolbar.tsx`（`ReplayingToolbar`）中的 `core.rewindReplay()`。
   - `menu.tsx` 中的从头回放录像、从存档开始回放、接续播放剩余录像、播放存档剩余录像、下载当前录像、返回标题（原 `core.restart()`）等。
   - 上述流程在 `IClientBase` 与 `ICoreState` 上尚无对应公共入口，需明确归属于核心接口还是独立插件。

---

## 3. 游戏逻辑、配置与插件入口缺口

涉及文件：`src/client/ui/statistics.tsx`、`src/client/ui/viewmap.tsx`、`src/client/ui/statusBar.tsx`、`src/client/ui/title.tsx`、`src/client/ui/toolbar.tsx`、`src/client/ui/menu.tsx`

1. **统计模块重构方案缺失（`statistics.tsx`）**
   - 旧版通过 `Proxy` 劫持 `core.status.hero` 并直接调用 `item.itemEffectFn?.()` 统计血瓶/宝石收益，同时引用了已标记重构的 `ItemState`。
   - 新版道具效果通过 `IHeroState.getModifiableAttribute()` 修改属性，且 `viewmap.tsx` 的单层统计信息也依赖 `calculateStatisticsOne`。
   - 需明确是否通过克隆或沙盒化的 `IHeroState` 模拟执行道具效果来完成统计。

2. **楼层传送接口缺失（`viewmap.tsx`、`toolbar.tsx`）**
   - `data-base`、`data-system`、`data-state` 及现有插件中均未提供楼层传送（原 `core.flyTo` / `core.useFly`）接口，需明确传送逻辑的归属模块与调用方式。

3. **难度选择配置缺失（`title.tsx`）**
   - `ICoreStateCoreConfig`（`packages-user/data-state/src/common.ts`）及 `src/content/core.jsonc` 中目前不包含 `levelChoose` 难度列表配置，需明确难度列表的存储位置与类型定义。

4. **状态栏配置项与升级经验接口缺失（`statusBar.tsx`）**
   - 原 `core.flags.statusBarItems`（控制显示哪些状态栏属性）在新版 `ICoreStateFlagConfig` 与 `IFlagSystem` 中无对应字段。
   - 升级模式下的下一级所需经验（`getNextLevelUpNeed`）在 `IHeroAttribute` 中暂无对应接口。

5. **设置系统实例与游戏信息/杂项入口缺失（`toolbar.tsx`、`title.tsx`、`menu.tsx`）**
   - `IClientBase` 上未挂载 `ISettingSystem` 实例，导致 `toolbar.tsx` 无法打开 `SettingUI`、`title.tsx` 无法读写声音开关（原 `mainSetting`）、`menu.tsx` 无法打开系统设置。
   - `toolbar.tsx` 打开 `EquipBoxUI` 时需要传入的 `attributes`（`IHeroAttrItem[]`）列表未统一定义。
   - `toolbar.tsx` 与 `menu.tsx` 中的快捷商店（原 `core.openQuickShop`）、虚拟键盘（原 `getVitualKeyOnce`）以及 `menu.tsx` 整体（主菜单、游戏信息面板等）的公共入口尚未在 `IClientBase` 或插件中暴露。
