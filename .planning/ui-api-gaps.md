# UI 接口对齐缺口记录

本文档记录在对齐 `src/client/ui` 与新架构接口过程中，因底层数据层、系统层或渲染层接口尚未提供或设计存在缺口而无法自行完成的内容，供后续接口设计与调整参考。

---

## 1. 存档系统接口缺口

涉及文件：`src/client/ui/save.tsx`、`src/client/ui/toolbar.tsx`、`src/client/ui/menu.tsx`

1. **存档预览的剩余细节**
    - `save.tsx` 已采用临时 `MapState` + `fromRaw` + `compareWith` + `loadState` 的方式接入 `Thumbnail` 预览，并通过 `@system/meta` 读取保存时间。
    - 仍缺：缩略图上层的勇士位置绘制（新版 `Thumbnail` 不再内置 `hero` 绘制）。

2. **存档导出/导入与云端同步已完成**
    - `ISaveSystem` 已补充 `iterateSaves`、`deleteSave`、`deleteSaves` 与 `clearSaves`；CBOR 编解码接口已挂载在 `IDataCommon.cbor`（`CBOREncoder`）。
    - 本地文件导出/导入（[src/client/misc/func.ts](file:///d:/github/template/src/client/misc/func.ts)）、云端同步上传/加载（[src/client/misc/sync.ts](file:///d:/github/template/src/client/misc/sync.ts)）以及清空当前游戏存档均已在 `menu.tsx` 中接入完成。

---

## 2. 录像系统与交互框接口缺口

涉及文件：`src/client/ui/choices.tsx`、`src/client/ui/menu.tsx`、`src/client/ui/toolbar.tsx`、`src/client/ui/title.tsx`

1. **选择框与确认框的录像指令协议未定**
    - `choices.tsx` 中的 `routedConfirm` 与 `routedChoices` 原先依赖 `core.status.replay.toReplay` 与 `core.status.route`。
    - 新版 `IReplaySystem`（`packages-user/data-common/src/replay/types.ts`）采用 `ReplayCode` 数值指令码与 `IReplaySandbox.getPassive()` 机制。
    - 需明确：选择/确认框在 `ReplayCode` 中的指令码定义、参数格式，以及 `routedConfirm` / `routedChoices` 的函数签名是否需要新增 `state: IClientBase` 参数。

2. **标题界面与菜单中的录像及开局入口缺失**
    - 已在 `src/data/misc/reseter.ts` 实现 `CoreStateReseter` 并挂载到 `MainDataPlugin.reseter`，并在 `IReplaySystem` / `IReplaySystemSave` 中补充 `replayIndex`；`menu.tsx` 中的全部录像回放选项（从头回放、从存档开始回放、接续播放剩余录像、播放存档剩余录像、选择本地录像回放、下载当前录像）均已完成接入。
    - 仍缺：
        - `title.tsx` 中的开局流程（`core.startGame(hard)`）与录像回放接入（可复用 `importLocalReplay`）。
        - `toolbar.tsx`（`ReplayingToolbar`）中的录像回退（原 `core.rewindReplay()`）。

---

## 3. 游戏逻辑、配置与插件入口缺口

涉及文件：`src/client/ui/statistics.tsx`、`src/client/ui/viewmap.tsx`、`src/client/ui/statusBar.tsx`、`src/client/ui/title.tsx`、`src/client/ui/toolbar.tsx`、`src/client/ui/menu.tsx`

1. **统计模块重构已完成（`statistics.tsx`）**
    - 已在 `IItemEffect` 中新增纯属性效果 `attrEffect(attr, ratio, item)`，并在 `HeroItems` 拾取/使用时自动调用；[src/content/item.ts](file:///d:/github/template/src/content/item.ts) 宝石/血瓶已迁移至 `attrEffect` 并挂载到 `itemStore`。
    - `statistics.tsx` 已通过 `state.hero.getIsolatedAttribute()` 无副作用模拟统计并接入 `menu.tsx` 与 `viewmap.tsx`。

2. **楼层传送接口缺失（`viewmap.tsx`、`toolbar.tsx`）**
    - `data-base`、`data-system`、`data-state` 及现有插件中均未提供楼层传送（原 `core.flyTo` / `core.useFly`）接口，需明确传送逻辑的归属模块与调用方式。

3. **难度选择配置缺失（`title.tsx`）**
    - `ICoreStateCoreConfig`（`packages-user/data-state/src/common.ts`）及 `src/content/core.jsonc` 中目前不包含 `levelChoose` 难度列表配置，需明确难度列表的存储位置与类型定义。

4. **状态栏配置项与升级经验接口缺失（`statusBar.tsx`）**
    - 原 `core.flags.statusBarItems`（控制显示哪些状态栏属性）在新版 `ICoreStateFlagConfig` 与 `IFlagSystem` 中无对应字段。
    - 升级模式下的下一级所需经验（`getNextLevelUpNeed`）在 `IHeroAttribute` 中暂无对应接口。

5. **设置项接入、平台判断实现与杂项入口缺失（`toolbar.tsx`、`title.tsx`、`menu.tsx`）**
    - `IClientBase.mainSettings`（`ISettingSystem`）已挂载，`menu.tsx` 已接入 `SettingPageUI`；`title.tsx` 中声音开关设置项读写仍待对接具体的设置项 key。
    - `IClientBase.isPC` 字段已添加到接口并在 `menu.tsx` 中接入，具体运行平台判断逻辑仍待实现。
    - `toolbar.tsx` 打开 `EquipBoxUI` 时需要传入的 `attributes`（`IHeroAttrItem[]`）列表未统一定义。
    - `toolbar.tsx` 中的快捷商店（原 `core.openQuickShop`）尚未在 `IClientBase` 或插件中暴露。
    - （虚拟键盘已在 `client-base` 重写为 `VirtualKeyboard` / `getVirtualKeyOnce`，`menu.tsx` 与 `toolbar.tsx` 均已接入；`menu.tsx` 中的操作帮助选项已移除。）

