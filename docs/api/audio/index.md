# `@motajs/audio`

- **源码路径**：`packages/audio`
- **架构层级**：基础设施层（音频引擎）
- **核心职责**：基于 Web Audio API 封装 BGM 播放（含循环与淡入淡出）、多路并发音效播放、Ogg Vorbis / Opus 流式解码（突破浏览器原生编解码差异）以及可串联的音频滤镜路由。

## 上下文与播放器（`context` / `bgm` / `sound`）

| 导出符号                                 | 类型              | 说明                                                   |
| ---------------------------------------- | ----------------- | ------------------------------------------------------ |
| `MotaAudioContext` / `IMotaAudioContext` | Class / Interface | 音频上下文总管（自动解锁、主音量与解码器注册管理）     |
| `BGMPlayer` / `IBGMPlayer`               | Class / Interface | 背景音乐播放器（播放、暂停、切换、淡入淡出与循环控制） |
| `SoundPlayer` / `ISoundPlayer`           | Class / Interface | 短音效播放器（并发叠加、按名称播放与音量控制）         |

## 音源、路由与滤镜效果（`source` / `route` / `effect`）

| 导出符号                                                                                               | 类型              | 说明                                                |
| ------------------------------------------------------------------------------------------------------ | ----------------- | --------------------------------------------------- |
| `AudioBufferSource` / `AudioStreamSource` / `AudioElementSource`                                       | Class             | 内存解码缓冲、流式分块解码与 `<audio>` 元素三种音源 |
| `AudioRoute` / `IAudioRoute` / `IAudioRouteHooks`                                                      | Class / Interface | 连接音源与输出节点的音效管道路由                    |
| `AudioEffect` / `VolumeEffect` / `StereoEffect` / `ChannelVolumeEffect` / `DelayEffect` / `EchoEffect` | Class             | 音量、立体声声像、分声道音量、延迟与回声效果节点    |

## 解码器与格式探测（`decoder` / `streamDecoder` / `probe` / `support`）

| 导出符号                                                                      | 类型              | 说明                                         |
| ----------------------------------------------------------------------------- | ----------------- | -------------------------------------------- |
| `AudioDecoderRegistry` / `VanillaDecoder` / `AudioStreamDecoder`              | Class             | 解码器注册中心、浏览器原生解码与流式解码驱动 |
| `OpusCodecDecoder` / `OpusDecodeSession` / `VorbisDecodeSession`              | Class             | WASM Opus 与 Ogg Vorbis 跨浏览器解码会话     |
| `AudioPcmScheduler` / `IAudioPcmScheduler`                                    | Class / Interface | 流式 PCM 采样块无缝衔接调度器                |
| `probeAudioSource` / `createMediaInput` / `isAudioSupport` / `guessTypeByExt` | Function          | 容器与编解码格式探测及浏览器能力检测         |
| `AudioType` / `AudioStatus` / `AudioContainer` / `AudioCodec`                 | Enum              | 音频类型、播放状态与容器/编码枚举            |

## 关联教程

- [音频与音效](../../intermediate/audio.md)
- [客户端事件与画面特效](../../intermediate/client-events-and-effects.md)
