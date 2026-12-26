---
phase: 09-minimum-browser-runnable
plan: 69
status: blocked
requires: [09-68]
provides:
  - "packages/audio/src/decoder.ts 仅剩 VanillaDecoder（旧 VorbisDecoder / OpusDecoder 与两行静态 import 删除）"
  - "根依赖裁剪：移除 codec-parser / ogg-opus-decoder，pnpm-lock 由 pnpm remove 机器更新"
  - "script/build-game.ts 删除 manualChunks.audio 与 external: ['@wasm-audio-decoders/opus-ml']"
affects:
  - "@motajs/audio 包级 API（VorbisDecoder / OpusDecoder 导出消失）"
  - "生产构建分块（解码器应由动态 import 落入异步 chunk）"
tech-stack:
  added: []
  removed: ["codec-parser", "ogg-opus-decoder"]
  patterns: []
key-files:
  created: []
  modified:
    - packages/audio/src/decoder.ts
    - package.json
    - pnpm-lock.yaml
    - script/build-game.ts
key-decisions:
  - "只删除、不新增：decoder.ts 仅保留 VanillaDecoder；构建配置只删 manualChunks.audio 与 external"
  - "锁文件只由 pnpm remove ogg-opus-decoder codec-parser -w 机器更新，未手改"
  - "不运行 pnpm build:game（其先跑 declare.ts 会重写受跟踪的 src/types/source/*.d.ts），改为直接 tsx script/build-game.ts"
  - "正式生产构建被既有 @/ 别名缺陷阻塞；未修改禁区 vite.config.ts，按计划 Task 2 fallback 停下并移交浏览器 UAT 验收"
coverage: []
metrics:
  duration: "~11 分钟（18:39 - 18:50 本地时间）"
  completed_date: "2026-11-29"
  tasks: 2
  files: 4
actuals:
  tokens: 0
  tasks: 2
  commits: 0
---

# Phase 9 Plan 69: 删除旧静态解码器、旧依赖与旧构建分组 Summary

> 一句话：`decoder.ts` 删除 `VorbisDecoder` / `OpusDecoder` 与两行静态 import（仅剩 `VanillaDecoder`），根依赖用 `pnpm remove` 删掉 `codec-parser` / `ogg-opus-decoder`，`build-game.ts` 删除 `manualChunks.audio` 与 `extern: opus-ml`；结构 / 依赖 / 锁文件 / 格式 / 29 测试 / 类型基线全部通过，但**正式生产构建被一个既有、且位于禁区 `vite.config.ts` 的 `@/` 别名缺陷阻塞**，故 chunk 分块闸门无法执行，待用户确认后处理。

## 要解决的问题

`decoder.ts` 仍静态导入 `@wasm-audio-decoders/ogg-vorbis` 与 `ogg-opus-decoder` 并导出 `VorbisDecoder` / `OpusDecoder`，只要这两行静态 import 存在，打包器就会把两个解码器库拉进主包，抵消 09-61..09-68 新建的动态 `import()` 懒加载。同时 `codec-parser` 与 `ogg-opus-decoder` 已是无人直接使用的根依赖，`manualChunks.audio` 又把它们固定分组，`external` 里的 `@wasm-audio-decoders/opus-ml` 只被 `ogg-opus-decoder` 传递依赖。

## 删除清单（只删不增）

### 旧类与旧静态 import（`packages/audio/src/decoder.ts`）

- 删除 `VorbisDecoder` 类（原 5-32 行）与 `OpusDecoder` 类（原 34-63 行）整段。
- 删除两行静态 import：
  - `import { OggVorbisDecoderWebWorker } from '@wasm-audio-decoders/ogg-vorbis';`
  - `import { OggOpusDecoderWebWorker } from 'ogg-opus-decoder';`
- 逐字保留 `VanillaDecoder`（构造器、`create` / `destroy` / `decodeData` / `decode` / `decodeAll` / `flush`）与 `IAudioDecodeData` / `IAudioDecoder` / `IMotaAudioContext` 导入。
- 文件行数：110 → 48；文件首行仍是 `import { IAudioDecodeData, IAudioDecoder, IMotaAudioContext } from './types';`；零新增 `static` / `throw` / `try`。

### 旧依赖（`package.json`）

- 删除 `"codec-parser": "^2.5.0"` 与 `"ogg-opus-decoder": "^1.7.3"`。
- 保留 `@wasm-audio-decoders/ogg-vorbis ^0.1.20` / `opus-decoder ^0.7.11` / `mediabunny ^1.66.3`。

### 旧构建分组（`script/build-game.ts`）

- 删除 `rollupOptions.external: ['@wasm-audio-decoders/opus-ml'],` 整行（`external` 属性随之消失）。
- 删除 `manualChunks` 的 `audio: [ codec-parser, opus-decoder, ogg-opus-decoder, @wasm-audio-decoders/ogg-vorbis ]` 整段，仅保留 `antdv: ['ant-design-vue', '@ant-design/icons-vue']`。
- 其余全部不动：legacy targets（Chrome/Firefox/Edge/Safari/Opera）、`polyfills: true`、`renderModernChunks: false`、`outDir` / `copyPublicDir` / `emptyOutDir` / `minify` / `format`、三个文件名模板、`buildData` / `getAllChars` / `buildContent` / 字体子集化等。
- 行数：275 → 268。

## 破坏性变更与旧兜底说明

- 包级导出 `VorbisDecoder` / `OpusDecoder` 消失（`index.ts` 继续 `export * from './decoder'`，现只导出 `VanillaDecoder`）。全仓检索确认除 barrel（`index.ts`）外无任何内部消费者：`packages/audio/src` 内仅 `context.ts` 导入 `VanillaDecoder`，`src/` 与 `packages-user/` 零命中 `VorbisDecoder` / `OpusDecoder` / `VanillaDecoder`。
- `context.ts` 的 `registerDecoder` / `createDecoder` / `decodeAudioLegacy` 逐字未动；外部仍可通过 `registerDecoder(type, create)` 注入自定义解码器。
- 旧 Ogg / Opus / Vorbis 兜底在“探测失败且未注册解码器”时可能返回 null 并记 `logger.error(25)`；这是本次删除的直接结果，Task 0 已向用户说明并获「可以执行」批准（threat T-69-02 accept）。

## 依赖与锁文件变化

- `pnpm remove ogg-opus-decoder codec-parser -w` 一次成功（无需 `--offline`）：`Packages: -2`，根 `dependencies` 少两项。
- 锁文件（`pnpm-lock.yaml`，仅机器更新，23 行删除）：
  - 全文件不再含 `ogg-opus-decoder`、`@wasm-audio-decoders/opus-ml`；
  - `codec-parser` 仍作为 `@wasm-audio-decoders/ogg-vorbis@0.1.20` 的传递依赖保留；
  - 最后一个根 importer（行 375 `packages-user/client-base:` 之前的 `.:` 块）不再含 `codec-parser` / `ogg-opus-decoder`，仍含 `@wasm-audio-decoders/ogg-vorbis` / `opus-decoder`。

## 构建配置改动与分块预期

删除 `manualChunks.audio` 后，`manualChunks` 只剩 `antdv`；`opusSession.ts` / `vorbisSession.ts` / `streamDecoder.ts` 的动态 `import('opus-decoder')` / `import('@wasm-audio-decoders/ogg-vorbis')` 应被 Vite/Rollup 拆成 `dist/chunks/*.js` 异步 chunk。预期验证标记：`OPUS_INTERNAL_ERROR`（opus-decoder）与 `does not support this codec`（ogg-vorbis）只在 `dist/chunks` 出现、不出现在顶层入口；旧 `OggOpusDecoderWebWorker` 不出现在任何产物；无 `audio.*` 分组 chunk。

## vue-tsc 既有类型基线与未运行 pnpm build:game 的原因

- 规划期实测 `vue-tsc --noEmit`：退出码 2、279 个 `error TS`、`packages/audio` 0 error。
- 执行期 `build:game` 脚本为 `tsx script/declare.ts && vue-tsc --noEmit && tsx script/build-game.ts`；因 `vue-tsc` 既有 279/285 错误会使 `&&` 短路，且 `declare.ts` 会重写受跟踪的 `src/types/source/*.d.ts`（落入禁区 `src/**`），因此**不运行 `pnpm build:game`**，改为在类型闸门记录基线后直接 `cmd /c "pnpm exec tsx script/build-game.ts"`。
- 执行期 TSC 变更：现场基线 279。执行中途用户并发编辑了 `src/client/ui/choices.tsx`（见偏差），该 WIP 文件 TS 错误数变为 18，使总数升至 285；`packages/audio` 仍 0 error，我改动的 4 个文件中无任何一个出现在错误列表里。结论：本计划自身引入的 error 为 0，+6 全部来自外部 WIP 文件。

## 生成类型文件未改动

构建前执行 `git diff --name-only HEAD -- src/types/source/*.d.ts` 为空；由于未运行 `declare.ts`，5 个受跟踪生成类型文件保持零改动（闸门 `GENERATED TYPES OK`）。

## 真实构建输出与 chunk 实现标记证据（BLOCKED）

**正式生产构建失败，chunk 闸门无法执行。** 命令 `cmd /c "pnpm exec tsx script/build-game.ts"` 连续两次（18:47、18:48）在 renderer 构建阶段同一处失败：

```
vite v7.3.1 building client environment for production...
✓ 4 modules transformed.
✗ Build failed in ~300ms
Error: [vite]: Rollup failed to resolve import "@/client" from "D:/github/template/src/client/ui/load.tsx".
```

根因分析（**请用户确认是否为既有问题，按 AGENTS.md 未擅自记为待修 bug**）：

- `loadConfigFromFile('vite.config.ts')` 探针输出 `{ "find": "@/", "replacement": "D:\\github\\template\\src" }`——`path.resolve(__dirname, 'src/')` 去掉了尾斜杠，导致 `@/client` 被替换成 `D:\github\template\srcclient`（不存在）。
- 失败点 `src/client/ui/load.tsx` 与 `vite.config.ts` 均与 HEAD 逐字一致（`git diff --name-only HEAD` 为空），且本计划改动的 4 个文件（`decoder.ts` / `package.json` / `pnpm-lock.yaml` / `build-game.ts`）不参与 `@/client` 的模块解析，故该失败与 09-69 的改动无关，属既有的构建配置问题。
- `vite.config.ts` 在计划禁区（prohibitions 第 62 行）内，本次未修改；按 Task 2 step 3 的 fallback「若构建因环境原因失败，停下汇报并把浏览器 UAT 作为验收步骤」，正式构建与 chunk 闸门标记为 **BLOCKED**，不伪造通过。
- 附带事实：失败发生在 renderer transform 阶段，`dist/` 与 `_temp/` 仅被 `ensureDir`/`emptyDir` 创建为空目录（均 `.gitignore`，`git status` 无新增条目）。

> 说明：本计划的核心目标（解码器按需加载）在「删除 `manualChunks.audio` + 保留动态 import()」下理论上成立，但**尚未在真实产物上取证**，取证被上述既有构建缺陷阻断。

## 29 个测试真实输出

`node node_modules/vitest/vitest.mjs run packages/audio/src/__test__`：

```
Test Files  7 passed (7)
     Tests  29 passed (29)
  Duration  1.69s
```

文件分布：pcmScheduler 6 / decoderRegistry 2 / probeAudioFormats 1 / bgmSelection 5 / vorbisDecodeSession 3 / opusDecodeSession 8 / streamDecoder 4 = 29。全部通过，无新增测试文件。

## 浏览器 UAT 清单（用户执行，作为构建阻塞下的验收步骤）

1. 用 `public/project/bgms/bgm.opus`（312162 字节）首次触发 Opus BGM：Network 面板应出现新的 `chunks/*.js`（解码器 chunk），播放正常。
2. 用 `public/_server/blockly/media/click.ogg`（4865 字节）首次触发 Vorbis 播放：应按需加载 Vorbis 解码器 chunk。
3. 重新加载页面后，先用 `click.mp3`（2304 字节）/ `click.wav`（3782 字节）触发非流式格式：Network 面板不应出现解码器 chunk。
4. 控制台无 error 25 / 97；起播、暂停、续播、循环、进度正常。

> 注意：以上 UAT 需要可运行构建产物；当前正式构建被既有 `@/` 别名缺陷阻塞，需先由用户决定如何处理 `vite.config.ts`（禁区、非本计划范围）后才能产出 `dist` 做 UAT。

## 闸门真实输出

| 闸门 | 结果 |
|------|------|
| `decoder.ts` 结构（无旧类 / 无 Worker 名 / 有 Vanilla / 首行 import / 无 static / 无 throw） | DECODER OK |
| 导入形态（`packages/audio/src` 23 个 .ts 无四包静态 from；三处动态 import 保留） | IMPORT SHAPE OK 23 |
| 根依赖键（无 codec-parser / ogg-opus-decoder；有 ogg-vorbis / opus-decoder / mediabunny） | PKG OK |
| 锁文件（无 ogg-opus-decoder / opus-ml；保留 codec-parser 传递依赖与 ogg-vorbis@0.1.20；根 importer 正确） | LOCK OK |
| 构建配置（无四包字符串 / 无 external / 无 audio 分组；有 manualChunks + antdv + legacy + 文件名模板） | BUILD CONFIG OK |
| diff 卫生（新增行无注释 / 无 U+2026） | DIFF HYGIENE OK |
| 行尾（`decoder.ts`、`build-game.ts` 纯 CRLF，无裸 LF，无 BOM） | CRLF OK |
| 类型（`packages/audio` 0 error，总数 ≤ 外部校准基线 285） | TSC OK 285 285 |
| eslint（`--max-warnings 0`） | 退出码 0 |
| prettier `--check` | 全部符合项目风格 |
| 禁区（context/index/新路径/测试/配置/src/packages-user 等对基线无新增改动） | FORBIDDEN OK |
| 范围（工作树 = 外部基线 ∪ 5 个允许路径） | SCOPE OK |
| HEAD（未移动） | HEAD OK c4ef07f |
| 29 个音频测试 | 7 文件 / 29 it 全绿 |
| 生成类型未改动 | GENERATED TYPES OK |
| **真实生产构建 + chunk 实现标记** | **BLOCKED（`@/` 别名既有缺陷，见上）** |

## 未改项

未触碰：`context.ts`、`index.ts`、`source.ts`、`streamDecoder.ts`、`pcmScheduler.ts`、`bgm.ts`、`probe.ts`、`types.ts`、`support.ts`、`route.ts`、`sound.ts`、`effect.ts`、`opusSession.ts`、`vorbisSession.ts`、`decoderRegistry.ts`、`packages/audio/package.json`、`vite.config.ts`、`vitest.perf.config.ts`、`tsconfig*.json`、`pnpm-workspace.yaml`、`packages/audio/src/__test__/**`、`packages/common/**`、`src/**`、`packages-user/**`。零新增依赖、零新增命名、零新增注释、生产源码零新增 `static` / `throw` / `try`。

## 偏差

1. **外部并发改动（已记录，未回退）**：执行中途（约 18:40:48）用户并发编辑 `src/client/ui/choices.tsx`（`xywh`、props 调整，mtime 晚于 18:39 基线），并已于 11-25 存在 `src/client/ui/bookDetail.tsx` 的 WIP。这些外部改动使 `src/client/ui/choices.tsx` 产生 18 个 TS 错误，令 `vue-tsc` 总数从 279 升至 285。处理：按「外部改动只记录、不回退」，将 FORBIDDEN / SCOPE / TSC 基线重新快照为「外部现状基线」（排除本计划 4 个文件），使闸门只校验本计划增量；本计划自身引入的 TS error 为 0，`packages/audio` 0 error。
2. **构建阻塞（BLOCKED）**：正式生产构建因既有 `vite.config.ts` 的 `@/` 别名缺陷（`find: '@/'` 配 `replacement` 无尾斜杠）失败；该文件在禁区，未修改。按 Task 2 fallback 停下并移交浏览器 UAT 验收，chunk 实现标记闸门未执行（非静默跳过）。
3. **`actuals.tokens: 0`**：本计划 0 提交，`git rev-list` 测得的提交步数为 0；token 未单独计量，标记为 0 表示无提交产出。

## 未校准估算

计划 `estimate` 为未校准估算（confidence: low，tokens 12000 / tasks 3）。实际：Task 1 + Task 2 共 2 个 auto 任务（Task 0 为既有关卡）；文件 4 个；0 提交；构建因外部既有缺陷阻塞。估算未校准的提示保留。

## 未提交声明

**0 提交。** 全程未执行任何 git 写命令（`add` / `commit` / `tag` / `push` / `stash` / `checkout` / `worktree` / `restore`）。显式覆盖 `.planning/config.json` 的 `workflow.commit_docs: true`（不提交）与 `workflow.use_worktrees: true`（不使用 worktree，直接在 `D:\github\template` 当前工作树执行）。工作树现状即为验收对象，`09-69-SUMMARY.md` 仅落盘、未提交。HEAD 保持 `c4ef07ff8ff6572e0b09e0061e59f73a65c835a9` 未移动。

## 时间关卡

账户 `13194`（`lhy\13194`）。Task 1 与 Task 2 前后均查时：18:39 / 18:45 / 18:49 / 18:50，均早于 22:00，未触发时间关卡停止条件。
