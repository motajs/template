# 架构速查与红线约束

本页为 AI Agent 提供 MotaJS 3.0 的最小高密度架构地图与不可违反的工程红线。动手修改代码前，先确认目标改动落在哪一层、允许依赖哪些包、必须遵守哪些存档与录像不变式。

## 六层架构与包依赖方向

MotaJS 3.0 严格实行**数据端与客户端单向隔离**：客户端包（L4–L5 与 `src/client/`）单向依赖数据端（L0–L3 与 `src/data/`），数据端**绝对禁止**引入任何客户端或浏览器渲染模块。无头录像校验（`verifyReplay`）只实例化到 L3（`CoreState`）。

```mermaid
flowchart TD
    A["src/client/ 与 src/editor/<br/>界面 / 客户端事件 / 编辑器"] --> B["L5 @user/client-modules<br/>ClientCore 与天气插件"]
    B --> C["L4 @user/client-base<br/>地图渲染 / 素材 / 存档 / 组件"]
    C --> D["L3 @user/data-state<br/>CoreState 与数据加载"]
    D --> E["L2 @user/data-system<br/>战斗 / 事件 / 寻路系统"]
    E --> F["L1 @user/data-base<br/>勇士 / 怪物 / 地图 / Flag"]
    F --> G["L0 @user/data-common<br/>Store / 录像 / 序列化 / Mover"]
    G --> H["@motajs/* 基础与渲染内核"]
```

## 运行时包速查（16 个包）

仓库内包含 16 个运行时工作区包（`packages/create-template` 为独立脚手架 CLI，不参与运行时）：

| 分层 | 包名                   | 核心职责                                                                                        |
| ---- | ---------------------- | ----------------------------------------------------------------------------------------------- |
| L0   | `@user/data-common`    | 5 个只读内容 Store、录像数组与沙箱、CBOR 序列化、`ObjectMover`、`FaceManager`                   |
| L1   | `@user/data-base`      | 勇士状态/属性/道具/装备、怪物模板与特技、地图与动静图块、`FlagSystem`                           |
| L2   | `@user/data-system`    | 战斗流程、怪物上下文与伤害计算、事件执行器、自动寻路图与求解器                                  |
| L3   | `@user/data-state`     | `CoreState` 主装配、数据端插件拓扑调度、`MotaDataLoader`、`PrefixedJSONCProcessor`              |
| L4   | `@user/client-base`    | WebGL2 地图渲染器、素材图集与自动元件、IndexedDB 存档、内置组件、按键与设置                     |
| L5   | `@user/client-modules` | `ClientCore`（继承 `CoreState`）、渲染端插件调度、`WeatherController`、`RenderLoaderHooks`      |
| 渲染 | `@motajs/render`       | `MotaRenderer` 画布渲染树、图形/文字/图片/Shader 元素、纹理切分与图集打包                       |
| 渲染 | `@motajs/render-vue`   | Vue 3 自定义画布渲染器（`createRendererFor`）、TSX 标签类型与动画 Composables、`useBoxSize`     |
| 渲染 | `@motajs/layout`       | 游戏 UI 极简双层布局：纯函数（`layoutRow`/`Col`/`Wrap`/`Grid`）与 `<row>`/`<column>`/`<grid>` |
| 渲染 | `@motajs/render-anim`  | `.animate` 特效动画解析与帧播放器                                                               |
| 动画 | `@motajs/animate`      | `RafExcitation`、`ExcitationVariator`、`ExcitationDivider`、`Animater`、`Transition` 与曲线函数 |
| 系统 | `@motajs/system`       | `UIController` / `GameUI` 栈管理、`HotkeySystem` 快捷键作用域                                   |
| 基础 | `@motajs/audio`        | `MotaAudioContext`、`BGMPlayer`、`SoundPlayer`、Ogg/Opus 流式解码与音效滤镜                     |
| 基础 | `@motajs/loader`       | `LoadManager`、`LoadTask`、`WebLoadStarter` 流式资源加载框架                                    |
| 基础 | `@motajs/common`       | `Hookable` 钩子基类、脏标记追踪器、范围对象（`RectRange` 等）、`logger`                         |
| 基础 | `@motajs/anon-tokyo`   | 事件脚本编译器与解释器（`AnonTokyoInterpreter`、`BuiltInFunction`）                             |

## `src/` 目录分工

| 目录 / 文件        | 归属与用途                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `src/bootstrap.ts` | 浏览器主入口：创建 `ClientCore`、打开 `LoadSceneUI`、开发期挂载热重载                       |
| `src/dataEntry.ts` | 独立数据端构建入口（打包为 `dist/data.js`，供无头录像验证）                                 |
| `src/data/`        | 数据端应用代码：伤害计算器、特技、光环、内置事件、数据插件列表 `plugin/list.ts`             |
| `src/client/`      | 客户端应用代码：视口适配、状态栏/手册/设置/存读档 UI、显伤、音效、渲染插件 `plugin/list.ts` |
| `src/content/`     | 开发者脚本内容：`item.ts`（道具使用效果）与 `event.ts`（事件表达式与函数事件）              |
| `src/editor/`      | 内置可视化编辑器面板与适配器（仅开发期经 `editor.html` 加载）                               |
| `src/dev/`         | 开发期内容热重载控制器 `DevHotReloadController`                                             |
| `public/content/`  | 全部数据与素材资产：`.jsonc` 配置、楼层地图、事件 JSON、图片、音频、动画、字体              |

## AI Agent 不可违反的工程红线

1. **禁止打破双端单向边界**：`src/data/` 与 `packages-user/data-*` 中绝不 `import` 任何 `@user/client-*`、`src/client/`、`vue` UI 或浏览器 DOM/Canvas API。
2. **修改玩法数据必须走可录像回放接口**：客户端界面或渲染端插件可以响应用户操作去变更游戏状态，但必须调用数据端已接入录像记录的入口（或自定义录像指令），禁止绕过录像直接改写属性、道具、Flag 或地图；禁止把影响通关结果的规则联动写在客户端钩子里（无头验证不会运行客户端）。
3. **数据端状态修改方法必须审查 `@shouldReplay`**：新增会改状态且可由玩家触发的数据端方法要加 `@shouldReplay` 并确保产生录像记录；内部被动流程复用录制方法时，成对使用 `replaySystem.disable()` / `revert()`，切勿用 `@ignoreReplay` 掩盖漏记。
4. **可存档对象满足三约束**：`saveState` 只存重建必需的纯数据且返回独立副本（引擎不深拷贝）；`loadState` 必须先清空旧状态再重建；读档后迁移优先通过 `bindSaveableExecuter` 完成。
5. **优先插件与注册，少改底层包**：新系统优先写成数据端插件（`src/data/plugin/list.ts`）或渲染端插件（`src/client/plugin/list.ts`），只有修改公共接口类型（如 `IHeroAttr` / `IEnemyAttr`）或追加 `ReplayCode` 时才改动 `packages-user/`。
6. **避免把 `.list.jsonc` 漏掉**：向 `public/content/` 子目录新增素材文件时，若该目录有 `.list.jsonc`，必须同步登记，否则生产构建会将其裁掉。
7. **校验命令**：代码改动后按范围执行 `pnpm check:type`、`pnpm test:ci` 与 `pnpm check:circular`（检查循环依赖）。

延伸阅读：[任务路由表](./task-routing.md)、[内容文件与目录契约](./content-conventions.md)、[API 参考](../api/)。
