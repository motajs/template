# 实测账本（Manual QA Ledger）

集中记录各批次改动中需要进游戏手动验证的交互与链路，待基本功能全部收工后统一过一遍。

状态约定：`- [ ]` 待实测，`- [x]` 已通过，`- [!]` 实测异常（附问题说明）。

---

## 批次 P0：阻断级缺陷修复与占位符注册表

> 自动化覆盖：已通过 `p0Fixes.test.ts`、`equipment.test.ts`、`replay/system.test.ts`、`hotkey/system.test.ts` 等单测；以下列出需要端到端进游戏实测的项。

### 1. 文本占位符与道具说明
- [ ] **对话/提示中的占位符展开**：在事件或控制台触发含 `${hero:hp}` / `${item:yellowKey}` / `${flag:xxx}` / `${floor:title}` / `${fn:name:arg}` / `\${hero:hp}` 的文本（`tip` / `text` / `autoText` / `scrollText` / `choices` / `confirm` / `input`），确认正确替换为实时值且转义字面量保留原样。
  - 涉及：[src/data/misc/text.ts](../src/data/misc/text.ts)、[src/client/event/ui.ts](../src/client/event/ui.ts)、[packages-user/client-base/src/components/textboxTyper.ts](../packages-user/client-base/src/components/textboxTyper.ts)
- [ ] **宝石/血瓶与道具栏描述**：拾取红/蓝/绿宝石、各血瓶以及打开道具栏（`T`）/ 装备栏（`E`）/ 商店查看道具描述，确认不再出现原始 `${core.values.*}` 文本或报错。
  - 涉及：[public/content/item.jsonc](../public/content/item.jsonc)、[src/client/hook/item.ts](../src/client/hook/item.ts)、[src/client/ui/toolbox.tsx](../src/client/ui/toolbox.tsx)

### 2. 点击寻路与切层同步
- [ ] **地图点击寻路移动**：在初始楼层点击远处可达空地，确认勇士能正确寻路移动过去。
- [ ] **切层/读档后寻路不串层**：上下楼或读档后立即点击新楼层的空地，确认寻路目标图层已同步为当前楼层事件层，不会按旧楼层障碍卡死或穿墙。
  - 涉及：[src/data/initialize.ts](../src/data/initialize.ts)、[src/data/hook/path.ts](../src/data/hook/path.ts)

### 3. 商店系统
- [ ] **打开/买卖/关闭商店**：通过事件或控制台打开一个带库存与价格的商店，确认大数值价格正常格式化（不报 `core.formatBigNumber` 错误）、买入扣除金币和商店库存并增加勇士背包、卖出反向生效、按退出键（`Esc`）或关闭界面时正确关闭商店状态。
  - 涉及：[src/data/plugin/shop/plugin.ts](../src/data/plugin/shop/plugin.ts)、[src/data/plugin/shop/system.ts](../src/data/plugin/shop/system.ts)、[src/data/plugin/shop/manager.ts](../src/data/plugin/shop/manager.ts)、[src/client/plugin/shop/shop.tsx](../src/client/plugin/shop/shop.tsx)

### 4. 衰弱、瞬移中毒与勇士死亡
- [ ] **衰弱跨读档与重开**：触发衰弱后确认攻防下降；存档 -> 读档后衰弱依然生效；解除衰弱或重新开始游戏后攻防恢复正常且不残留。
- [ ] **中毒状态点击寻路瞬移**：中毒状态下点击远处格子瞬移过去，确认掉血量为 `步数 * 中毒伤害`（而非只扣 `步数 * 1`）。
- [ ] **血量归零自动战败**：通过地图伤害、中毒或战斗把勇士生命降到 `<= 0`，确认自动触发战败流程（停止移动、弹出战败提示、重置并回到标题界面），且不会重复触发多次。
  - 涉及：[src/data/enemy/hook.ts](../src/data/enemy/hook.ts)、[packages-user/data-base/src/hero/attribute.ts](../packages-user/data-base/src/hero/attribute.ts)、[src/client/initialize.ts](../src/client/initialize.ts)、[src/client/event/ui.ts](../src/client/event/ui.ts)

### 5. 录像录制、回放与暂停停止
- [ ] **常规移动与选择/确认录像回放**：游玩一段包含移动、选择框、确认框的流程后回放录像，确认能正常进入回放态并在播完后退出回放态（不再卡在非回放或无法释放状态）。
- [ ] **回放工具栏操作**：实测播放/暂停、单步（`step`）、停止（尤其在暂停状态下点停止）、打开手册/存档等图标显示与进度条（0 步不出现 `NaN%`）。
- [ ] **装备穿脱录像回放**：在流程中穿戴/卸下装备并回放，确认回放时能按正确槽位恢复装备。
  - 涉及：[packages-user/data-common/src/replay/system.ts](../packages-user/data-common/src/replay/system.ts)、[packages-user/data-common/src/replay/sandbox.ts](../packages-user/data-common/src/replay/sandbox.ts)、[src/client/ui/choices.tsx](../src/client/ui/choices.tsx)、[src/client/ui/toolbar.tsx](../src/client/ui/toolbar.tsx)

### 6. 装备栏、工具栏与快捷键持久化
- [ ] **装备穿脱与预览**：拾取 `破旧的剑` / `破旧的盾` 后打开装备栏（快捷键或从道具栏切换），确认左侧显示默认属性列表与增减预览、双击/拖拽到 `武器`/`盾牌` 槽位可穿戴与卸下、描述与槽位名正常显示。
- [ ] **工具栏按钮与撤回/重做**：点击主界面底部工具栏各按钮，确认未实现项（楼传/快捷商店/录像回退）弹出 Tip 而非崩溃；点击撤回/重做按钮确认状态恢复且弹出对应 Tip。
- [ ] **右侧状态栏开关**：确认 `ENABLE_RIGHT_STATUS_BAR` 开关与事件隐藏状态栏同时生效、不互相覆盖。
- [ ] **改键持久化**：在快捷键设置界面修改某个按键后刷新页面，确认修改后的键位保留生效。
  - 涉及：[src/client/ui/equipbox.tsx](../src/client/ui/equipbox.tsx)、[packages-user/data-base/src/hero/equipment.ts](../packages-user/data-base/src/hero/equipment.ts)、[src/client/ui/main.tsx](../src/client/ui/main.tsx)、[src/client/ui/toolbar.tsx](../src/client/ui/toolbar.tsx)、[src/client/ui/hotkey.tsx](../src/client/ui/hotkey.tsx)

### 7. 输入与防卡键
- [ ] **切窗/失焦防卡键**：按住方向键移动期间 `Alt+Tab` 切到其他窗口或切换浏览器标签页再切回，确认勇士停止移动、不再持续卡键。
- [ ] **触摸端操作（可选，DevTools 模拟触屏）**：在触屏模拟模式下点击/滑动地图与按钮，确认抬手后触摸状态正常释放且不触发页面滚动。
  - 涉及：[packages/system/src/hotkey/system.ts](../packages/system/src/hotkey/system.ts)、[packages/render/src/core/render.ts](../packages/render/src/core/render.ts)
