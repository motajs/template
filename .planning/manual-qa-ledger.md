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

---

## 批次 P1：旧引擎核心玩法功能补齐

> 自动化覆盖：已通过 `p1Features.test.ts` 与 `p1ClientFeatures.test.ts` 等单测；以下列出需要端到端进游戏实测的项。

### 1. 升级系统与 `hpmax` / `manamax` 上限钳制
- [ ] **血蓝上限钳制**：在 `core.jsonc` 或控制台设置 `hpmax > 0` / `manamax > 0`，吃血瓶或加魔力确认不超过上限；`hpmax <= 0` 时保持无上限。
- [ ] **自动升级与状态栏**：在 `core.jsonc` 配置 `levelUp` 表，打怪获得经验达标时确认自动升级、属性增加、弹出升级 Tip，且状态栏正确显示等级称号与升级模式下的下一级所需经验。
  - 涉及：[src/data/hero/levelUp.ts](../src/data/hero/levelUp.ts)、[src/client/ui/statusBar.tsx](../src/client/ui/statusBar.tsx)

### 2. 楼层传送与平面楼传
- [ ] **常规楼传（`G` 键与工具栏按钮）**：拾取楼层传送器后按 `G` 或点击工具栏楼传图标打开预览界面，方向键切换已到访楼层，按回车或点「传送至此」确认切层与落点正确；验证未到访楼层不可飞、禁止传送层及 `flyNearStair` 限制提示正确。
- [ ] **平面楼传（`flyRecordLocation: true`）**：切层离开后再飞回，确认落回离开时的历史坐标，且在楼传预览中可用方向键平移地图预览、`PageUp/PageDown` 切换楼层。
- [ ] **楼传录像回放**：含楼层传送的一局路线保存并回放，确认 `ReplayCode.Fly` 正常执行。
  - 涉及：[src/data/hero/fly.ts](../src/data/hero/fly.ts)、[src/client/ui/viewmap.tsx](../src/client/ui/viewmap.tsx)、[src/data/replay/commands.ts](../src/data/replay/commands.ts)

### 3. 内建经典道具效果
- [ ] **剑盾即捡即用**：拾取铁/银/骑士/圣/神圣剑盾确认直接加攻防且地图显伤立即生效。
- [ ] **地形/门墙/怪物道具**：依次实测大黄门钥匙（全层黄门开启）、破墙镐、破冰镐、冰冻徽章、地震卷轴、炸弹（普通怪可炸且触发战后事件、带特技 27 的不可轰炸怪无法使用）。
- [ ] **位移/恢复/解异常/技能道具**：依次实测中心对称飞行器、上/下楼器、跳跃靴、圣水（血量翻倍）、解毒/解衰/解咒/万能药水、钱袋（+500 金币）、生命魔杖（+100 生命）、二倍斩（开/关及 5 魔力门槛、伤害翻倍与战后自动扣蓝关闭）、幸运金币（战后金币翻倍）、道具栏点用怪物手册/楼层传送器。
  - 涉及：[src/data/hero/itemEffects.ts](../src/data/hero/itemEffects.ts)、[src/content/item.ts](../src/content/item.ts)、[public/content/item.jsonc](../public/content/item.jsonc)、[src/client/hook/item.ts](../src/client/hook/item.ts)

### 4. 快捷商店（`V`）与商店交易录像
- [ ] **快捷商店列表**：通过 `core.jsonc` 的 `init.quickShops` 或控制台注册道具商店/公共事件属性商店条目，按 `V` 或点工具栏商店按钮确认弹出列表，可分别进入道具商店 UI 或执行公共事件属性商店；禁止快捷商店楼层给出提示。
- [ ] **商店交易录像回放**：进行道具商店买卖或快捷商店事件选项后回放录像，确认 `ShopBuy` / `ShopSell` / `QuickShop` 还原一致。
  - 涉及：[src/data/plugin/shop/quickShop.ts](../src/data/plugin/shop/quickShop.ts)、[src/client/plugin/shop/quickShop.ts](../src/client/plugin/shop/quickShop.ts)、[src/data/misc/reseter.ts](../src/data/misc/reseter.ts)

### 5. 切层视觉表现与大地图卷屏
- [ ] **楼层天气与色调**：进入带 `weather`（如 `sample1` 的雪）或 `color` 的楼层，确认自动应用天气与画面色调；切到无天气/无色调楼层后自动清理恢复。
- [ ] **切层过渡动画**：正常上下楼确认出现黑屏 + 居中楼层名淡入淡出；静默切层或录像回放时自动跳过。
- [ ] **大地图跟随与视角切换**：在宽高大于 `MAP_BLOCK_WIDTH`/`MAP_BLOCK_HEIGHT` 的大地图上行走，确认摄像机随勇士平滑居中卷屏且点击寻路坐标不偏移；事件调用 `setViewport` 时暂停跟随，调用 `resetViewport` 或切层后恢复跟随。
  - 涉及：[src/client/hook/floor.ts](../src/client/hook/floor.ts)、[src/client/effect/viewport.ts](../src/client/effect/viewport.ts)、[src/client/effect/screen.ts](../src/client/effect/screen.ts)、[src/client/ui/main.tsx](../src/client/ui/main.tsx)

### 6. 音频解锁、音效覆盖与 BGM 持久化
- [ ] **Autoplay 自动解锁**：刷新页面直接进标题页（不提前点页面），再点击任意按钮或按键，确认受策略拦截的 `titleBGM` 立即自动恢复播放。
- [ ] **UI 与道具音效**：确认打开界面（`open_ui`）、存读档（`save`/`load`）、取消/报错（`cancel`/`error`）、商店交易（`shop`）、破墙/破冰/炸弹/跳跃/楼传（`pickaxe`/`icePickaxe`/`bomb`/`jump`/`centerFly`）均播放对应音效。
- [ ] **BGM 存档与流式变速**：事件切换临时 BGM 或调整 `setBgmSpeed` 后存档再读档，确认 BGM 与播放速率完整恢复。
  - 涉及：[packages/audio/src/context.ts](../packages/audio/src/context.ts)、[packages/audio/src/bgm.ts](../packages/audio/src/bgm.ts)、[packages/audio/src/pcmScheduler.ts](../packages/audio/src/pcmScheduler.ts)、[src/client/initialize.ts](../src/client/initialize.ts)

---

## 批次 P2：战斗规则完善、地形/UI/加载器细节补齐

> 自动化覆盖：已通过 `p2Features.test.ts` 与 `enemyCombination.test.ts` 等单测；以下列出需要端到端进游戏实测的项。

### 1. 战斗公式、特殊能力开关与装备战斗特效
- [ ] **反击/坚固/模仿/吸血/夹击实测**：对照怪物手册与地图显伤，验证反击怪 1 回合击杀亦计算 1 次反击、坚固/模仿怪不显示假临界、吸血按最终血量计算、夹击仅同类怪触发且按 `Math.floor(hp/2)` 扣血。
- [ ] **战斗与地图伤害开关**：在控制台依次开关 `noBattle`、`poisonAdd`、`no_zone`、`no_between`、`no_repulse`、`no_laser`、`no_ambush`，确认战斗拦截、中毒叠加与各地图伤害即时生效。
- [ ] **装备战斗动画**：装备带 `equip.animate` 配置的武器后与怪物战斗，确认播放武器专属动画而非默认 `hand`。
  - 涉及：[src/data/enemy/calculator.ts](../src/data/enemy/calculator.ts)、[src/data/enemy/mapDamage.ts](../src/data/enemy/mapDamage.ts)、[src/data/enemy/hook.ts](../src/data/enemy/hook.ts)、[src/data/enemy/script.ts](../src/data/enemy/script.ts)、[src/client/hook/combat.ts](../src/client/hook/combat.ts)

### 2. 门配置（`doorInfo`）、特殊地形与楼层触发器
- [ ] **图块 `doorInfo` 驱动开门**：验证内置门（含 `steelDoor`/`tallSteelDoor` 与 `specialDoor`）按 [tile.jsonc](../public/content/tile.jsonc) 的 `doorInfo` 校验钥匙与 `canOpen`；可试配 `requireKeys`（不消耗钥匙）、`time`（每帧间隔）与 `openSound`/`closeSound` 确认均生效。
- [ ] **岩浆、毒衰咒网与冰面/推箱子**：踩 `lava`/`blueLava`/`lavaNet`/`poisonNet`/`weakNet`/`curseNet` 确认扣血/异常/消网与 `amulet` 免疫；踩 `ski` 冰面自动滑行；推 `box` 到 `flower` 变为 `boxed` 并在全消后触发 `afterPushBox`；`allowDeadZone` 为 `false` 时禁止直接踏入致死地图伤害格。
- [ ] **楼层配置开关与钩子**：配置 `cannotMoveDirectly` 楼层点击寻路时弹出提示；配置 `eachArrive` 楼层每次进入都触发事件；配置 `upFloor`/`downFloor` 附着坐标时楼梯切层落至指定坐标；开启/关闭 `ignoreChangeFLoor` 时寻路分别穿过或绕开途经楼梯。
  - 涉及：[src/data/hero/door.ts](../src/data/hero/door.ts)、[src/data/hero/moverImpl.ts](../src/data/hero/moverImpl.ts)、[src/data/hero/predicate.ts](../src/data/hero/predicate.ts)、[src/data/hero/floor.ts](../src/data/hero/floor.ts)、[src/client/ui/main.tsx](../src/client/ui/main.tsx)

### 3. 浏览地图显伤、缩略图、怪物手册排序与统计页
- [ ] **浏览地图跨层显伤与怪物手册**：打开浏览地图（`X`）切换到非当前楼层，确认该楼层直接显示怪物显伤，且按 `X`/点手册按钮打开的是预览楼层的怪物列表与详情。
- [ ] **缩略图显伤与勇士标记**：启用 `Thumbnail` 的 `damage` / `heroLoc` 时，确认按缩略比例叠加绘制显伤文本与勇士标记框。
- [ ] **怪物手册排序**：打开怪物手册确认按战斗伤害升序排列、不可击败怪排在末尾。
- [ ] **统计界面三标签**：打开统计界面确认总览展示步数与战斗次数，切换至「楼层」「怪物」标签可滚动浏览各楼层与各怪物击杀统计。
  - 涉及：[src/client/ui/viewmap.tsx](../src/client/ui/viewmap.tsx)、[packages-user/client-base/src/components/thumbnail.tsx](../packages-user/client-base/src/components/thumbnail.tsx)、[src/client/ui/book.tsx](../src/client/ui/book.tsx)、[src/client/ui/bookDetail.tsx](../src/client/ui/bookDetail.tsx)、[src/client/ui/statistics.tsx](../src/client/ui/statistics.tsx)

### 4. 装备栏交互、存档边界、输入细节与回标题清理
- [ ] **装备栏完整交互与道具栏互切**：装备栏内支持方向键上下选择 + 确认键穿戴、双击已装备槽位卸下、穿脱时播放 `equip.opus` 音效并触发字符串 `loadEvent`/`unloadEvent`；装备栏与道具栏来回切换后按 `Esc` 能正常回到主地图不卡死。
- [ ] **存档界面左键回绕**：在存档界面第 1 格按左方向键确认选中最后一格而非越界空白。
- [ ] **数字键修饰与等待输入**：触控数字小键盘勾选 `Ctrl`/`Shift`/`Alt` 后点击数字键确认生效；`waitInput` 屏蔽长按重复按键并在隐藏状态栏模式下点击坐标对齐。
- [ ] **回标题清理**：游玩过程中触发切屏特效/图片覆盖/动画/对话框时选择「返回标题」，确认所有视觉残留清空并干净回到标题界面。
  - 涉及：[src/client/ui/equipbox.tsx](../src/client/ui/equipbox.tsx)、[src/client/ui/save.tsx](../src/client/ui/save.tsx)、[src/client/ui/waitInput.tsx](../src/client/ui/waitInput.tsx)、[src/client/ui/toolbar.tsx](../src/client/ui/toolbar.tsx)、[src/client/ui/main.tsx](../src/client/ui/main.tsx)

### 5. 字体加载、默认配置合并与半透明图块
- [ ] **自定义字体与默认配置**：在 `font-list` 中放置字体文件确认自动注册进 `document.fonts`；在 `defaults/*.jsonc` 中填写缺省属性确认自动补齐到地图/图块/怪物/道具对象。
- [ ] **半透明图块渲染**：将某图块配置 `translucence: true` 并放入地图，确认正确走半透明混合管线（不遮挡后方图层）。
  - 涉及：[src/client/loader.ts](../src/client/loader.ts)、[src/data/loader/hook.ts](../src/data/loader/hook.ts)、[src/data/initialize.ts](../src/data/initialize.ts)、[packages-user/client-base/src/map/vertex.ts](../packages-user/client-base/src/map/vertex.ts)

---

## 批次 P3：设置扩展、便利功能与视觉增强

> 自动化覆盖：已通过 `p3Features.test.ts` 等单测；移动端适配已记入 [pending-notes.md](./pending-notes.md) 延后单独阶段实现。

### 1. 设置系统扩展（旧版常用 + 新引擎专属）
- [ ] **操作设置**：在系统设置 -> 操作设置调整「移动步时」确认勇士移动速度立即变化；开关「血瓶绕路」确认寻路自动避开加血道具；开关「单击瞬移」确认点击远处格子在逐步/瞬移间切换。
- [ ] **显示与特效设置**：调整「切层过渡时长」（含设为 0 关闭过渡）；切换「画面抗锯齿」确认像素/平滑渲染生效；开关「天气后处理特效」确认雨雪等天气可即时暂停与恢复；关闭「闪屏与震动特效」确认震屏与闪屏被屏蔽。
- [ ] **系统设置**：在「系统设置」调整「撤回步数上限」确认设置持久保存并生效。
  - 涉及：[src/client/misc/setting.ts](../src/client/misc/setting.ts)、[src/client/hook/floor.ts](../src/client/hook/floor.ts)、[packages-user/client-modules/src/render/weather/controller.ts](../packages-user/client-modules/src/render/weather/controller.ts)

### 2. 快捷套装、调试穿墙、存档收藏/笔记与关于页
- [ ] **快捷套装（`Alt+1..0`）**：穿戴装备后按 `Alt+1` 保存套装 1，更换装备后再按 `Alt+1` 确认一键切换回来；按 `Shift+Alt+1` 确认强制覆盖保存。
- [ ] **调试穿墙（`F8`）**：开发模式下按 `F8` 开启调试穿墙，确认可直接穿过墙体/怪物/门；再按 `F8` 关闭恢复正常碰撞。
- [ ] **存档收藏与笔记**：在存档界面点击「收藏」切换星标显示、点击「笔记」输入自定义说明，重新打开存档界面及刷新页面后确认星标、笔记与勇士位置标记均保留。
- [ ] **关于游戏页**：在主菜单 -> 游戏信息 -> 关于游戏，确认弹出游戏标题、工程标识与引擎信息。
  - 涉及：[src/client/ui/main.tsx](../src/client/ui/main.tsx)、[src/client/ui/save.tsx](../src/client/ui/save.tsx)、[src/client/ui/menu.tsx](../src/client/ui/menu.tsx)、[src/data/hero/predicate.ts](../src/data/hero/predicate.ts)

### 3. 缓动曲线、图片镜像、特效持久化、动画查询与图块渐变
- [ ] **图片镜像与速率曲线**：通过事件调用 `showImage`/`moveImage` 传入 `flipX`/`flipY` 和 `curve`（`ICurveConfig` 或 `ExcitationCurve`），以及 `setViewport` 传入 `curve`，确认镜像翻转与 `@motajs/animate` 速率曲线生效。
- [ ] **幕布/视口/灯光存档持久化**：事件设置幕布、自定义视口与 `drawLight` 灯光遮罩后存档再读档，确认三者均完整恢复。
- [ ] **图块渐变显隐（`animateSetBlock`）**：调用 `animateSetBlock` 在空白格渐现、替换图块或设为 `0` 渐隐移除，确认过渡平滑。
  - 涉及：[src/client/effect/easing.ts](../src/client/effect/easing.ts)、[src/client/effect/screen.ts](../src/client/effect/screen.ts)、[src/client/effect/viewport.ts](../src/client/effect/viewport.ts)、[src/client/effect/imageOverlay.ts](../src/client/effect/imageOverlay.ts)、[src/data/event/map.ts](../src/data/event/map.ts)

### 4. 多背景贴图、前景自动虚化与灯光遮罩
- [ ] **多张 `bg` 贴图坐标叠加**：楼层配置多张带 `(x, y)` 坐标的 `bg` 贴图，确认均按坐标正确合图渲染。
- [ ] **前景自动虚化（`blurFg`）**：勇士走到 `fg` / `fg2` 前景图块下方时确认前景格自动变半透明，离开后恢复不透明。
- [ ] **灯光视野遮罩（`drawLight`）**：调用 `drawLight` 确认主地图覆盖暗幕且以勇士为中心随移动实时开出径向光圈，传 `clear: true` 后清除。
  - 涉及：[packages-user/client-base/src/map/renderer.ts](../packages-user/client-base/src/map/renderer.ts)、[src/client/hook/floor.ts](../src/client/hook/floor.ts)、[src/client/ui/main.tsx](../src/client/ui/main.tsx)

---

## 批次 录像系统深度能力：二次录制、回放作用域、倍速时钟、分层回退与无头验证

> 自动化覆盖：已通过 `replayDeep.test.ts`、`replayClient.test.ts`、`sandbox.test.ts`、`replayPlayback.test.ts`、`nodeTracer.test.ts` 等全量单测；以下列出需进浏览器端到端实测的项。

### 1. 二次录制一致性与路线折叠
- [ ] **移动接被动交互 + 中途停放续玩**：走过去触发带选择框/确认框的 NPC，再轻按拾取、原地转向（`Z`）、楼传、商店交易；从头回放到中途点停止并继续手操，再重新从头回放确认全部步骤（含被动选项、转向、轻按、楼传、商店）100% 一致。
- [ ] **接续播放录像中途存档**：优化前半段路线后使用「接续播放剩余录像」在中途存档；分别实测「普通读档手操」（不应混入未播未来步、且保住优化前缀）与「播放存档剩余录像」（无缝续播剩余尾段）。
- [ ] **撞墙不录 & 路线折叠开关**：对着墙按方向键确认不污染录像；在「系统设置 -> 录像路线折叠」打开开关后，实测空地左右来回空走被折叠，而踩道具/扣血/触发事件后的折返不被误折。
  - 涉及：[packages-user/data-common/src/replay/system.ts](../packages-user/data-common/src/replay/system.ts)、[packages-user/data-base/src/hero/mover.ts](../packages-user/data-base/src/hero/mover.ts)、[src/data/replay/commands.ts](../src/data/replay/commands.ts)、[src/data/replay/passive.ts](../src/data/replay/passive.ts)、[src/data/replay/folding.ts](../src/data/replay/folding.ts)

### 2. 回放专属快捷键与统一倍速时钟
- [ ] **回放独立按键作用域**：进入录像回放后实测 `Space/Enter`（播放/暂停）、`Esc`（停止）、`Left/Right`（减/加速）、`Down/Up`（单步/回退）、点击主地图（切换播放/暂停），以及期间打开 `X` 怪物手册 / `S` 存档 / 浏览地图后关闭仍回到回放控制；在按键设置中可自定义 `@replay` 分组键位。
- [ ] **统一倍速时钟联动**：回放期调高/调低倍速（`0.2x ~ 24x`），确认勇士行走、开门动画、阻击/捕捉动态图块位移、战斗/地图特效与事件 `sleep` 全部同步变速，停止回放后立即恢复 1x。
  - 涉及：[packages-user/client-modules/src/client.ts](../packages-user/client-modules/src/client.ts)、[packages-user/client-base/src/map/extension/door.ts](../packages-user/client-base/src/map/extension/door.ts)、[src/client/misc/hotkey.ts](../src/client/misc/hotkey.ts)、[src/client/ui/main.tsx](../src/client/ui/main.tsx)、[src/client/ui/toolbar.tsx](../src/client/ui/toolbar.tsx)

### 3. 录像回退（分层快照栈）与独立无头验证
- [ ] **录像回退（工具栏按钮 / `Up` / `A`）**：回放数十步后连续点回退（及先暂停再回退），确认近期微调回退瞬间响应、长距离回退也能准确恢复到目标步并停在暂停态，之后继续播放或停止接手操均衔接无误。
- [ ] **独立无头录像验证**：在录像菜单分别点「验证当前录像」与「导入录像验证」，确认进度条实时刷新、展开「Tip 日志」能看到行为记录、完成后展示终态楼层/坐标/属性摘要与耗时，且主游戏状态完全不受影响。
  - 涉及：[src/client/misc/replayRewind.ts](../src/client/misc/replayRewind.ts)、[src/data/replay/verify.ts](../src/data/replay/verify.ts)、[src/client/ui/replayVerify.tsx](../src/client/ui/replayVerify.tsx)、[src/client/ui/menu.tsx](../src/client/ui/menu.tsx)


