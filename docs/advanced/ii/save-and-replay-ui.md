# 存读档与录像回放

数据端的[可存档内容](../i/saveable-content.md)和[录像系统底层](../iii/replay-internals.md)解决了「状态怎么序列化成 `Map`」「操作怎么编成二进制录像」两个底层问题。放到真实游玩环境里，客户端还要把这些数据持久化到浏览器本地存储、支持撤销/重做自动存档、在录像播放中途支持任意步数回退，以及在独立无头沙箱里做全量录像校验。

本篇介绍客户端围绕持久化与录像提供的三套机制：`ISaveSystem`（Dexie / IndexedDB 存储）、`replayRewind`（分层降采样回放回退控制器）以及 `ReplayVerify`（无头录像验证弹窗）。

## 持久化存档系统

`state.save`（`ISaveSystem`）基于 Dexie 封装了浏览器 IndexedDB，把存储划分为三类互不干扰的区域：

| 区域     | 典型接口                                                                    | 用途                                                   |
| -------- | --------------------------------------------------------------------------- | ------------------------------------------------------ |
| 手动槽位 | `save`、`load`、`deleteSave`、`iterateSaves`、`getLastSlot` / `setLastSlot` | 玩家手动存取的多页存档（含缩略图与元信息）             |
| 自动存档 | `autosave`、`saveAutosaveToDB`、`undoAutosave`、`redoAutosave`              | 战前/步前自动快照，支持撤销与重做                      |
| 全局存储 | `getGlobal`、`setGlobal`、`startGlobalTransaction`                          | 跨存档生效的数据（系统设置、按键绑定、成就、通关记录） |

全局存储独立于任何单局存档，不会因为玩家读档、重开游戏或删档而丢失。例如系统设置（`GLOBAL_SETTINGS_KEY`）和自定义按键都保存在全局存储中。如果需要在全局存储里原子性地读改多个键（例如「累加总通关次数并写入最佳成绩」），使用事务接口：

```ts
import { IClientCore } from '@user/client-modules';

/** 在一次 IndexedDB 事务中更新全局通关统计 */
export async function recordGlobalClear(
    state: IClientCore,
    score: number
): Promise<void> {
    await state.save.startGlobalTransaction(async tx => {
        const prevCount = Number((await tx.get('clearCount')) ?? 0);
        const prevBest = Number((await tx.get('bestScore')) ?? 0);
        await tx.set('clearCount', prevCount + 1);
        if (score > prevBest) {
            await tx.set('bestScore', score);
        }
    });
}
```

使用手动存档或自动存档时，渲染端只负责把 `state.saveState(compression)` 产出的 `Map` 写入数据库，以及把读出的 `Map` 交给 `state.loadState(data, compression)` 恢复。状态迁移与兼容性逻辑仍应放在数据端可存档对象或 `ISaveableExecutor` 中。

## 录像回放控制与步间停顿

录像播放状态由数据端的 `state.replaySystem.sandbox`（`IReplaySandbox`）维护，客户端在 `src/client/misc/replayRewind.ts` 中封装了一组供工具栏与快捷键共用的公共控制函数：

| 函数                                | 作用                                                               |
| ----------------------------------- | ------------------------------------------------------------------ |
| `toggleReplayPlayPause(state)`      | 在播放、暂停与继续之间切换                                         |
| `stopReplay(state)`                 | 终止回放并释放沙箱，切回手操模式                                   |
| `stepReplayForward(state)`          | 仅在暂停态下单步前进一格（未暂停时发出顶部提示）                   |
| `stepReplaySpeedUp` / `Down(state)` | 按 `REPLAY_SPEEDS`（`[0.2, 0.5, 1, 2, 3, 6, 12, 24]`）升降一档倍速 |
| `setReplaySpeed(state, speed)`      | 直接跳到指定倍速（如数字键 `1`–`6` 对应的 `REPLAY_PRESET_SPEEDS`） |

在连播录像时，行走与开门本身带有动画时长，但像飞楼层（`Fly`）、瞬移（`Teleport`）、使用道具（`UseItem`）、穿脱装备（`Equip` / `Unequip`）、快捷商店（`QuickShop`）等瞬时录像步在数据端会瞬间完成。如果不加节流，玩家看录像时这些步会一闪而过。

为此，`ReplayRewindController` 在 `REPLAY_STEP_PACING_MS` 中为这些瞬时指令配置了 1x 倍速下 `500ms` 的基础视觉停顿，通过 `waitReplayPacing` 绑定到 `state.gameExcitation`（随倍速自动缩放），且同时监听 `onPauseRequest`、`onPauseReplay`、`onStopReplay` 钩子：玩家一旦按下暂停或停止，停顿会立即打断；单步前进、回退补跑以及无头验证模式（`state.verifyMode`）会自动跳过该停顿。

## 分层降采样回放回退

录像本身是前向指令流，无法直接「逆执行」一条指令；要实现任意回退 $N$ 步，只能从某个更早的完整状态快照恢复，再把差额步骤补跑过去。如果每一步都存一份全量快照，几万步的塔会瞬间撑爆内存；如果只存起播点，回退一步就要从第 0 步重新跑几万步。

`ReplayRewindStack`（位于 `src/client/misc/replayRewind.ts`）采用**分层降采样策略**解决这一矛盾：

```mermaid
flowchart LR
    A["索引 0<br/>起播基线永留"] --> B["早期区间<br/>按最小步距稀疏保留"]
    B --> C["最近 denseCount 步<br/>密集全保留"]
```

- **起播基线永久保留**：索引 `0`（起播点）永远不会被裁剪，确保任何时候都能回退到起点。
- **末尾密集窗口**：最近 `denseCount` 个检查点（默认随最大容量 `DEFAULT_REWIND_STACK_SIZE = 50` 自动推算为 `min(10, max(2, floor(maxSize / 3)))`）全量保留，保证玩家微调回退几步时直接零补跑或极少步命中。
- **早期贪心降采样**：超出总容量 `maxSize` 时，在早期区间内寻找相邻步距 `entries[i + 1].stepIndex - entries[i - 1].stepIndex` 最小的快照移除，使早期检查点在整段录像上大致均匀分布。

执行 `rewindReplay(state, steps)` 时的完整流程如下：

1. **暂停并定位主动边界**：若正在播放则先 `await sandbox.pause()`；随后调用 `findRewindTargetIndex` 从当前索引向前数 `steps` 个**主动录像步**（`ReplayCommandType.Active`），自动跳过被动录像步（`Choice`、`Confirm`、`Input` 等在主动指令中途消费的步骤不可作为检查点，否则会还原到半执行态）。
2. **恢复最近检查点并重建沙箱**：通过 `stack.findNearest(target)` 找到不晚于目标步的最近快照，停止当前动画与行走动画，调用 `state.loadState(checkpoint.snapshot, SaveCompression.NoCompression)`，再从 `checkpoint.stepIndex` 重建 `IReplaySandbox`。
3. **无动画高速补跑差额**：如果 `checkpoint.stepIndex < target`，依次对 `heroRenderer`、`doorRenderer`、`dynamicTileRenderer` 调用 `setSkipAnimate(true)`，执行 `await nextSandbox.playTo(target)` 补跑差额步，最后在 `finally` 中恢复动画开关并记录目标步快照。

`MainClientPlugin` 启动时会自动调用 `attachReplayRewindController(state)` 挂载控制器（幂等），不需要业务代码手动初始化；如果需要在设置项中同步回退栈容量，可调用 `setReplayRewindMaxSize(state, maxSize)`。

## 无头录像验证界面

除了在主画面里边看动画边播放录像，客户端还在 `src/client/ui/replayVerify.tsx` 提供了独立无头验证弹窗：

```ts
import { openReplayVerify } from '@/client/ui/replayVerify';
import { IClientCore } from '@user/client-modules';
import { IReplayArraySnapshot } from '@user/data-common';

/** 在弹窗中启动独立无头录像校验 */
export function startHeadlessVerify(
    state: IClientCore,
    snapshot: IReplayArraySnapshot
): void {
    openReplayVerify(state.mainUIController, snapshot, '录像验证');
}
```

`ReplayVerify` 内部调用 `src/data/replay` 的 `verifyReplay(route, options)`：

- 它会单独创建一个**只包含数据端**的无头实例来重放整段录像，完全不干扰当前正在游玩的主画面与状态。
- 通过 `yieldIntervalMs: 16` 按帧切片让出主线程，避免校验长录像时浏览器假死，同时通过 `onProgress` 更新进度条、通过 `onTip` 收集最多 `2000` 条提示日志供展开排查。
- 弹窗关闭或组件卸载时会把 `canceled` 标志置为 `true`，下一个时间片即可中止校验。

## 边界与注意

- **不要在被动录像步上记录回退快照**：被动指令只能在对应主动指令执行期间通过 `getPassive()` 消费。如果在被动步位置强行建快照并从该索引重启沙箱，不仅会还原出半成品状态，还会触发录像引擎异常告警。
- **回退期间避免并发重入**：`ReplayRewindController` 内部用 `rewinding` 和 `rebuildingSandbox` 标志防止并发回退以及重建沙箱时误清空快照栈；自定义回放工具栏直接调用 `rewindReplay(state, steps)` 即可，不要自行销毁并重建沙箱。
- **无动画补跑必须成对恢复开关**：自行调用 `setSkipAnimate(true)` 时务必放进 `try...finally` 恢复为 `false`，否则异常抛出后玩家手操移动和开门动画会永久消失。
- **IndexedDB 存储并非同步**：`state.save` 的全部数据库方法均返回 `Promise`，在切层或关闭页面前保存设置或自动存档时要正确 `await`。

返回[高级 II 导览](./index.md)。
