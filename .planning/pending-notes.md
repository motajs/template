# 后续待办备忘

记录开发过程中明确暂缓、后续需回补的事项。

## 录像系统深度能力（专门阶段实现）
- **倍速与极速回放**：`MapHeroRenderer`、`MapDynamicTileRenderer`（及按需 `MapDoorRenderer`）当前均直接挂载在 `rafExcitation` 上，`sandbox.setSpeed(speed)` 尚未接入 `ExcitationVariator` 变速，高倍速回放时动画仍按原速播放。后续需：
  1. 将上述渲染器的动画时钟统一接入受 `sandbox.setSpeed` 控制的 `ExcitationVariator`。
  2. 引入极速无动画回放模式，在极速回放时将动画时长置为 `0`（同步落位并立即兑现），保持等待链条与数据状态完全一致。
- **录像回退与终态校验**：补齐 `rewindReplay`（回退至指定步并无缝切回手操）与 `verifyReplay`（全量静默回放并校验终态）。
- **路线压缩与录制细节**：补齐 `enableRouteFolding`（路线折叠）、`enableTeleportMerge`（瞬移合并）、`turnHero` 转向录制、避免撞墙记入录像、事件换装禁录及中途停放后重录被动指令。
