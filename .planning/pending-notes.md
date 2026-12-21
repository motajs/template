# 后续待办备忘

记录开发过程中明确暂缓、后续需回补的事项。

## 录像回放倍速与极速跳过动画
- **现状**：`MapHeroRenderer` 与 `MapDynamicTileRenderer` 当前均直接挂载在 `rafExcitation` 上，`sandbox.setSpeed(speed)` 尚未接入 `ExcitationVariator` 变速，因此高倍速回放时勇士与阻击/捕捉/图块移动动画仍按原速播放（等待链条闭环、不会炸，但回放速度不随倍率加快）。
- **后续处理**：
  1. 将 `MapHeroRenderer`、`MapDynamicTileRenderer`（及按需 `MapDoorRenderer`）的动画时钟统一接入受 `sandbox.setSpeed` 控制的 `ExcitationVariator`。
  2. 若引入类似旧版 24 倍速的极速无动画回放模式，在极速回放时将动画时长置为 `0`（`lineTo(..., 0)` 同步落位并立即兑现），保持等待链条与数据状态完全一致。

## 战斗特效按装备栏首格装备读取
- **位置**：[src/client/hook/combat.ts](../src/client/hook/combat.ts)
- **现状**：`ClientCombatHooks.onBeforeCombat` 当前默认播放 `hand` 动画，已标记 `TODO`。
- **后续处理**：装备栏系统与装备特效配置补齐后，优先读取第一个装备栏装备配置的战斗动画名，未装备或未配置时回退至 `hand`。
