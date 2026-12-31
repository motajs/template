# 音频与音效

背景音乐（BGM）和音效（SE）由客户端主对象上的两个独立播放器负责：`state.bgmPlayer` 管长音频背景音乐，`state.soundPlayer` 管短音效。这一篇讲如何在代码里播放、切换、淡入淡出和调音量，以及为什么要区分“玩家音量设置”和“剧情事件临时音量”。

## 音频播放模型

音频资源先在可视化编辑器的素材面板里登记（推荐 `.opus` 格式，体积小、浏览器兼容性好，引擎也内置了音频解码支持）。加载完成后，游戏内的播放分工如下：

```mermaid
flowchart LR
    U[玩家设置音量<br/>mainSettings] --> M[有效音量<br/>两者相乘]
    E[事件临时音量<br/>audioVolume] --> M
    M --> BGM[bgmPlayer<br/>单曲背景音乐]
    M --> SE[soundPlayer<br/>可叠放音效]
```

两者的定位不同：

- **`state.bgmPlayer`**（`IBGMPlayer`）：同一时刻只播一首主背景音乐，支持平滑切歌、预载、倍速和自动缓存淘汰（防止长音频吃光内存）。
- **`state.soundPlayer`**（`ISoundPlayer`）：面向短音效（砍怪、捡宝石、开门、按钮点击等），同一时刻可以同时播放多个音效，互不打断。

## 背景音乐

当需要在自定义逻辑里切歌、暂停或提前预载 Boss 战音乐时，直接调用 `state.bgmPlayer`。传入的 `id` 是素材文件名（带后缀，例如 `'bgm.opus'`）。

```ts
// 播放指定背景音乐（如果正在播另一首，会自动按过渡时长切过去）
state.bgmPlayer.play('boss.opus');

// 从第 12 秒开始播放
state.bgmPlayer.play('boss.opus', 12);

// 暂停、继续与停止
state.bgmPlayer.pause();
state.bgmPlayer.resume();
state.bgmPlayer.stop();
```

### 常用控制方法

| 方法                                | 作用                                                        |
| ----------------------------------- | ----------------------------------------------------------- |
| `play(id, when?)`                   | 播放指定 BGM，`when` 为起始秒数，默认从头播放               |
| `pause()` / `resume()`              | 暂停与继续当前 BGM                                          |
| `stop()`                            | 停止当前 BGM                                                |
| `loadBgm(id)`                       | 预载指定 BGM 但不立即播放，适合在进 Boss 房前提前缓冲       |
| `setTransitionTime(time)`           | 设置切歌时的音量过渡时长                                    |
| `setSpeed(speed, preserve?)`        | 设置播放倍速（`1` 为原速），第二参数控制是否保持原音调      |
| `blockChange()` / `unblockChange()` | 临时屏蔽/恢复切歌（例如剧情演出期间不让普通切层把音乐切走） |

读取当前状态用 `state.bgmPlayer.playing`（是否在播放）和 `state.bgmPlayer.playingBGM`（当前曲目名称）。

### 跨层保持剧情音乐

默认情况下，玩家切换楼层时，切层钩子会自动切换到目标楼层配置的 `bgm`。如果你在代码里手动切了一首剧情专用音乐，希望玩家走楼梯时不要被新楼层的默认音乐覆盖，可以打开事件 BGM 跨层保持开关：

```ts
import { setEventBgmKeep } from '@/client/misc';

// 切到 Boss 音乐，并在跨层期间保持不切回楼层默认 BGM
state.bgmPlayer.play('boss.opus');
setEventBgmKeep(state, true);

// 剧情结束后恢复正常的按楼层切歌行为
setEventBgmKeep(state, false);
```

## 音效播放

音效不需要手动管理切换，直接按文件名调用 `state.soundPlayer.play(id)` 即可；它会返回一个数字型的播放句柄，用于单独停止或等待该次音效播完。

```ts
// 播放一次普通音效
state.soundPlayer.play('door.opus');

// 稍微提高音调/速度播放（第四参数 pitch 默认 1）
const handle = state.soundPlayer.play(
    'attack.opus',
    undefined,
    undefined,
    1.15
);

// 等待这次音效播放结束
await state.soundPlayer.waitSound(handle);
```

需要中途打断音效时，有三种粒度可选：

- `state.soundPlayer.stop(handle)`：只停某一次播放；
- `state.soundPlayer.stopByName('attack.opus')`：停掉所有正在播的同名音效；
- `state.soundPlayer.stopAllSounds()`：立刻停掉全部音效。

### 修改内置战斗与道具音效

很多常见动作的默认音效不用写钩子，直接改 [src/client/config.ts](./src-tour.md) 里的配置常量就能替换：

- `DEFAULT_COMBAT_SOUND`：默认战斗音效（`'attack.opus'`）
- `DEFAULT_MAP_DAMAGE_SOUND`：默认地图伤害音效（`'zone.opus'`）
- `GEM_ITEM_IDS` / `POTION_ITEM_IDS`：决定哪些道具拾取时播 `'gem.opus'` 或 `'recovery.opus'`
- `ITEM_USE_SOUNDS`：道具使用音效映射表（如 `pickaxe: 'pickaxe.opus'`）

新增一个自定义道具并想给它配使用音效时，直接在 `ITEM_USE_SOUNDS` 里补一行即可：

```ts
// src/client/config.ts
export const ITEM_USE_SOUNDS: Readonly<Record<string, string>> = {
    // 保留已有条目，在末尾补充新道具的音效
    myScroll: 'recovery.opus'
};
```

## 音量控制与渐变

游戏里的音量由**两部分相乘**决定：

1. **玩家在系统设置里调的偏好音量**（保存在全局设置 `audio.bgmVolume` / `audio.soundVolume` 中，跨存档持久化）；
2. **剧情或代码临时设置的相对音量倍率**（范围为 `0` 到 `1`，默认 `1`，会随游戏存档保存）。

因此在剧情或自定义逻辑里想把音乐暂时压低（例如弹重要对话时背景音降到一半并在 500 毫秒内平滑渐变），**不要**直接调用 `state.bgmPlayer.setVolume(...)`，那样会覆盖玩家自己的音量设置；应该用 `src/client/misc` 提供的 `setEventAudioVolume`：

```ts
import { setEventAudioVolume } from '@/client/misc';

// 500ms 内把 BGM 相对音量平滑降到 0.4，音效音量传 undefined 表示保持不变
setEventAudioVolume(state, 0.4, undefined, 500);

// 剧情结束后，在 300ms 内恢复到正常相对音量 1
setEventAudioVolume(state, 1, undefined, 300);
```

这样既能实现淡入淡出，又始终尊重玩家在设置界面调好的音量上限，而且存档/读档会自动保留这段相对音量状态。

## 边界与注意

- **浏览器自动播放限制**：浏览器禁止页面在首次点击或按键之前发声。音频上下文会在玩家第一次交互后自动解锁，不需要自己手写监听。
- **不要直接覆盖玩家设置音量**：只有系统设置面板改用户偏好时才直接改 `mainSettings`；所有剧情和玩法脚本一律走 `setEventAudioVolume`。
- **大体积 BGM 注意内存**：一段三分钟、48kHz 的音频解码后约占 33MB 内存。如果游戏曲目非常多，可以在启动阶段通过 `state.bgmPlayer.setMaxCacheSize(128)`（范围 32–512 MB，默认 256 MB）控制缓存上限。

下一篇[客户端事件与画面特效](./client-events-and-effects.md)介绍如何控制幕布色调、闪屏、震屏、立绘覆盖层以及注册自定义客户端事件。
