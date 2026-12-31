# 客户端架构与热重载

[CoreState 组装与初始化](./core-state.md)拆解了数据端 L0–L3 四层的构造与启动顺序。真正运行在浏览器里的游戏主对象 `ClientCore`（位于 `@user/client-modules`）继承自 `CoreState`，在数据端之外再包上 L4 与 L5 两层客户端架构，并在开发模式下接入基于差异比对的内容热重载（HMR）。

本篇解释客户端如何在不破坏双端隔离的前提下装配所有渲染、音频、UI 与时钟子系统，以及开发期修改 `.jsonc`、`item.ts` 或 `event.ts` 后热重载是如何安全生效的。

## 六层架构与单向依赖

整个运行时的包分层严格遵循**客户端单向依赖数据端**的原则：

| 层级   | 包 / 目录                   | 核心接口 / 类                | 职责                                                                               |
| ------ | --------------------------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| L0–L3  | `@user/data-*`              | `CoreState`                  | 纯数据逻辑、地图、战斗、事件、存档序列化、录像与无头验证                           |
| L4     | `@user/client-base`         | `IClientBase`                | 存档库、音频、素材、渲染树根、双时钟、地图渲染器、双 UI 控制器、按键、设置、对话框 |
| L5     | `@user/client-modules`      | `ClientCore` / `IClientCore` | 装配所有 L4 实例、挂载 Vue 渲染器、管理 `weather` 与渲染端插件生命周期             |
| 应用层 | `src/client/` 与 `src/dev/` | `MainClientPlugin` 等        | 具体魔塔界面、默认客户端事件与钩子、视口适配、开发期热重载                         |

```mermaid
flowchart TD
    A["src/client/ 应用层<br/>界面与默认扩展"] --> B["L5 @user/client-modules<br/>ClientCore 装配"]
    B --> C["L4 @user/client-base<br/>渲染 / 音频 / 存档接口"]
    C --> D["L0–L3 @user/data-*<br/>CoreState 数据端"]
```

这条单向边界的工程意义在于：**数据端永远不引入任何浏览器渲染 API 或客户端模块**。因此无头录像校验（`verifyReplay`）只需要实例化到 L3（`CoreState`），不需要创建 WebGL2 画布、Vue 实例或 AudioContext，既能跑在后台切片里，也能直接跑在 Node 测试环境中。

## 启动链与 Vue 自定义渲染器

浏览器的真实启动入口是 `index.html` 加载的 `src/bootstrap.ts`：

1. **创建与同步唤醒**：调用 `src/client/entry.ts` 的 `createClientCore(new WebLoadStarter())`。内部先调用 `syncViewportFromWindow()` 计算当前视口与辅助渲染器物理尺寸，拼装 `IClientCoreConfig`（自动把 `MainClientPlugin` 放在 `clientPlugins` 首位，并展开 `createCoreStateConfig(starter)`），随后 `new ClientCore(config)` 并执行 `state.awake()`。
2. **挂载 Vue 渲染树**：在 `ClientCore` 构造函数内，通过 `@motajs/render-vue` 的 `createRendererFor(this.renderer)` 创建基于画布渲染树（而非浏览器 DOM）的 Vue 应用，把 `config.createInitialComponent(this)` 挂载到 `MotaRenderer`，并通过 `vueApp.provide(...)` 注入五个全局依赖键：
    - `@default/materials`（`ITextureManager`）
    - `@default/expandMapRenderer`（`IMapRenderer`）
    - `@default/mainMapTextManager`（`IMapTextManager`）
    - `@default/maps`（`IMapManager`）
    - `@default/state`（`ClientCore`）
3. **打开加载场景**：`src/bootstrap.ts` 将实例挂到 `window.mainClient`（以及 `window.logReplaySafetyDetail` 调试辅助函数），随后调用 `client.sceneController.open(LoadSceneUI, {})`。`LoadSceneUI` 驱动 `for await (const progress of client.load())` 依次执行数据端与渲染端的 `initialize`、资源加载以及 `afterLoad`。
4. **开发期挂载热重载**：当 `import.meta.env.DEV` 为真时，异步导入 `src/dev/hotReload.ts` 并调用 `attachDevHotReload(client)`。

## 双时钟激励管道

客户端动画并不是各自调用 `requestAnimationFrame` 或 `setTimeout`，而是统一由 `@motajs/animate` 的激励源（Excitation）驱动。`ClientCore` 提供三条相关时钟：

```mermaid
flowchart LR
    A["rafExcitation<br/>原始浏览器帧率"] --> B["gameExcitation<br/>IExcitationVariator"]
    A --> C["excitationDivider<br/>IExcitationDivider"]
    A --> D["weather<br/>环境天气不受倍速影响"]
    B --> E["heroRenderer / doorRenderer<br/>dynamicTileRenderer / 动画 / 对话"]
```

- **`rafExcitation`**：直接对应浏览器的 `requestAnimationFrame` 时间轴（支持通过 `IClientCoreConfig.excitation` 注入外部测试时钟）。像天气粒子（`weather`）这类纯环境表现直接绑定它，不随录像倍速畸变。
- **`gameExcitation`**（`IExcitationVariator`）：基于 `rafExcitation` 派生的变速时钟。录像回放调整倍速时，只需改动 `gameExcitation` 的速率，绑定其上的 `heroRenderer`、`doorRenderer`、`dynamicTileRenderer`、`animationManager`、`mainTextboxManager` 以及瞬时步视觉停顿（`waitReplayPacing`）就会整体同比例加减速。
- **`excitationDivider`**：分频器，主要供 `MainClientPlugin.awake()` 里的渲染调试开关（`DEBUG_VARIATOR`、`DEBUG_DIVIDER`）及渲染树帧率控制使用。

如果自定义动画需要跟随录像倍速缩放，应订阅 `state.gameExcitation`；如果希望始终按现实时间流畅运行（如菜单光标闪烁或背景雪花），应订阅 `state.rafExcitation`。

## 开发期内容热重载原理

在编辑地图、调整道具效果或修改自定义事件时，整页刷新会丢掉当前的测试站位和状态。`src/dev/hotReload.ts` 中的 `DevHotReloadController` 在开发服务器下监听 Vite 自定义事件 `mota:content-hmr`（`CONTENT_HMR_EVENT`）以及模块热替换回调，实现无刷新增量更新：

1. **安全闸门**（`canHotReload`）：若当前处于无头验证模式（`state.verifyMode`）或正在播放录像（`state.replaySystem.replaying`），热重载会跳过执行，避免在回放过程中篡改地图或道具定义导致状态撕裂。
2. **无副作用代码模块热更**：
    - 修改 `src/content/item.ts` 时触发 `reloadItemEffects()`，重新登记道具使用函数，并主动刷新当前楼层的宝石/血瓶地图显伤；
    - 修改 `src/content/event.ts` 时触发 `reloadCustomEvents()`，重新绑定自定义函数事件与表达式表。
3. **JSONC 内容与地图差异重载**：
    - 当 `public/content/` 下的配置或楼层 `.jsonc` 发生保存时，Vite 插件把变更路径推入 `enqueueContentPaths(paths)` 串行队列；
    - 对当前已加载楼层，控制器会拉取新版楼层定义，并与当前游玩中的楼层状态调用 `compareWith` 做差异比对——只把内容定义中真正改动过的格子与属性同步过来，尽量保留玩家已经打掉的怪物、开过的门和拿过的道具；
    - 同步完成后调用 `syncCurrentFloorVisuals()` 重建怪物上下文并通知 `mainMapRenderer` 与显伤层刷新画面。

## 边界与注意

- **不要让数据端反向依赖客户端**：任何位于 `packages-user/data-*` 或 `src/data/` 的代码都禁止 `import` `@user/client-*` 或 `src/client/`。需要向界面发消息或播放演出时，使用钩子、`emitTip` 或数据端事件回调。
- **不要在 `awake()` 里依赖 `vueApp` 已经渲染完首帧**：`ClientCore` 构造阶段就会 `mount(this.renderer)`，但此时资源与内容配置均未加载；依赖素材、楼层或客户端配置的组件逻辑应等 `LoadSceneUI` 完成 `state.load()` 后再触发。
- **热重载仅用于开发提效，不能替代读档兼容性测试**：`DevHotReloadController` 只在 `import.meta.env.DEV` 下加载，生产构建会自动摇树剔除。涉及数据结构变更（如新增勇士/怪物属性字段）后，仍应刷新页面并用旧档实测迁移逻辑。
- **自定义渲染底层组件边界**：如果需要深入理解 `MotaRenderer`、`@motajs/render` 元素树与 `@motajs/render-vue` 的自定义渲染器实现，可进一步阅读[渲染指南](../../render-guide/)（难度较高，常规业务开发不需要改动渲染树内核，复杂自定义组件也可以交由 AI Agent 实现）。

返回[高级 III 导览](./index.md)。
