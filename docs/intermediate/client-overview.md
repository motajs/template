# 客户端总览

数据端负责算逻辑，客户端（渲染端）负责把画面画出来、播放音频与特效、管理存档与设置，以及把玩家的操作传给数据端。这一篇对照[数据端总览](./data-state-overview.md)，介绍客户端主对象 `IClientCore` 上挂着哪些常用系统，以及 `src/client/` 各个文件夹分别管什么。

## 客户端主对象

在客户端代码中，你会经常看到一个同样叫 `state` 的对象，它的类型是 `IClientCore`（扩展自 `IClientBase` 与数据端 `ICoreState`）。

```mermaid
flowchart TB
    Core[ICoreState<br/>数据端全部成员]
    Base[IClientBase<br/>音频 / 素材 / 地图 / UI]
    Client[IClientCore<br/>天气与渲染插件]
    Core --> Base --> Client
```

这意味着在客户端里拿到的 `state` **同时包含数据端和客户端的全部成员**：既可以像数据端一样读 `state.hero`、`state.flags`，也可以直接调用 `state.bgmPlayer`、`state.soundPlayer`、`state.mainSettings` 等客户端能力。

### 常见获取方式

- **客户端钩子**：`src/client/hook/` 中的钩子类都在构造时收到 `state: IClientCore`，通过 `this.state` 访问。
- **客户端事件**：`src/client/event/` 中的内建事件类在构造时收到 `state: IClientCore`，以及画面特效、视口、图片覆盖层等控制器。
- **渲染端插件**：`awake(state, ...)`、`initialize(state, ...)`、`afterLoad(state, ...)` 的第一个参数就是 `state: IClientCore`。
- **界面组件**：`GameUI` 组件通过 `props.state` 拿到 `IClientBase`。

## 常用成员速查

拿到客户端主对象 `state` 后，最常打交道的客户端成员如下表所示（数据端成员见[数据端总览](./data-state-overview.md)）：

| 成员                  | 类型                 | 常用用途                                     |
| --------------------- | -------------------- | -------------------------------------------- |
| `bgmPlayer`           | `IBGMPlayer`         | 播放、暂停、切换背景音乐与调节速度/音量      |
| `soundPlayer`         | `ISoundPlayer`       | 播放与停止音效（SE）                         |
| `audioContext`        | `IMotaAudioContext`  | 音频总上下文与底层路由（一般只需用上面两个） |
| `materials`           | `ITextureManager`    | 按编号或别名读取图块与图片贴图               |
| `animationManager`    | `IAnimationManager`  | 播放战斗、地图或全屏帧动画                   |
| `mainTextboxManager`  | `ITextboxManager`    | 创建、显示与管理剧情对话框                   |
| `mainSettings`        | `ISettingSystem`     | 读写与注册游戏系统设置项                     |
| `save`                | `ISaveSystem`        | 管理存档槽位、自动存档与全局持久化数据       |
| `hotkey`              | `IClientHotkey`      | 客户端快捷键系统                             |
| `weather`             | `IWeatherController` | 切换雨、雪、雾等后处理天气效果               |
| `mainMapRenderer`     | `IMapRenderer`       | 主画面地图渲染器                             |
| `expandMapRenderer`   | `IMapRenderer`       | 浏览地图与缩略图使用的副地图渲染器           |
| `mainMapTextManager`  | `IMapTextManager`    | 地图显伤文字层（怪物伤害、临界、宝石加成）   |
| `heroRenderer`        | `IMapHeroRenderer`   | 控制勇士显示、透明度、行走动画与跟随者       |
| `sceneController`     | `IUIController`      | 主场景层级控制器（标题页与游戏主场景切换）   |
| `mainUIController`    | `IUIController`      | 游戏内弹出界面的 UI 栈控制器（手册、背包等） |
| `isPC`                | `boolean`            | 判断当前是否为桌面端                         |
| `getClientPlugin(id)` | 方法                 | 获取已加装的渲染端插件实例                   |

另外，画面幕布/闪屏/震屏、大地图视口和立绘图片覆盖层挂在主客户端插件 `MainClientPlugin` 上，按插件 id 取出即可：

```ts
import { MAIN_CLIENT_PLUGIN_ID } from '@/client/constant';
import { IMainClientPlugin } from '@/client/initialize';

// 获取主客户端插件上的特效、视口与图片覆盖层控制器
const mainPlugin = state.getClientPlugin<IMainClientPlugin>(
    MAIN_CLIENT_PLUGIN_ID
);
if (mainPlugin) {
    const { screenEffect, viewportController, imageOverlay } =
        mainPlugin.plugin;
    void screenEffect.vibrate(300, 6);
}
```

## src/client 目录分工

做中级定制时，大部分修改都落在 `src/client/` 下的几个清晰位置：

| 路径                     | 负责内容                                           | 常见修改场景                                |
| ------------------------ | -------------------------------------------------- | ------------------------------------------- |
| `src/client/config.ts`   | 渲染端业务配置表                                   | 改战斗默认动画/音效、显伤配色、快捷道具顺序 |
| `src/client/hook/`       | 客户端响应钩子（战斗、道具、显伤、切层、自动存档） | 改显伤内容、加拾取/战斗特效与音效           |
| `src/client/event/`      | 客户端内建事件（音频、特效、立绘、UI、勇士表现）   | 给事件系统新增客户端表现指令                |
| `src/client/effect/`     | 幕布、闪屏、震屏、视口跟随、图片覆盖层控制器       | 调整特效参数或编写新画面效果                |
| `src/client/misc/`       | 系统设置、音频音量、快捷键、录像回退等辅助模块     | 新增游戏设置项或快捷键                      |
| `src/client/plugin/`     | 渲染端插件（如光照 `light`、商店界面 `shop`）      | 编写独立的渲染端扩展功能                    |
| `src/client/ui/`         | 全部内置游戏界面（状态栏、手册、标题页、存档页等） | 微调内置界面文案或布局                      |
| `src/client/viewport.ts` | 横竖屏逻辑画布尺寸与双布局切换                     | 调整画布分辨率与横竖屏策略                  |

## 关于自定义界面与渲染指南

> [!IMPORTANT]
> 本教程后续几篇会带你掌握音频、特效、客户端钩子、系统设置和内置界面的常规调整。**这些日常需求都不需要深入学习渲染指南**。
>
> 站点另有一套独立的[渲染指南](../render-guide/)，专门讲解底层渲染树、TSX 组件编写、响应式与动画系统。它的学习门槛明显高于中级教程——如果你没有深度定制全新界面的需求，不建议专门花大量时间研究它；真遇到复杂界面定制需求时，除了按需查阅渲染指南，也可以直接把界面需求交给 AI Agent（配合 Agent 参考文档）来编写。

## 边界与注意

- **不要在客户端里改影响成绩的数据**：客户端代码只在浏览器运行，节点录像验证时不跑 `src/client/`。如果在客户端钩子或界面里偷偷改了勇士属性、地图或旗标，录像验证一定会失配；任何影响玩法结果的状态修改必须放在数据端（或通过录像指令触发）。
- **回放期间跳过纯演出**：在客户端钩子里播放动画、弹首次拾取说明框等演出时，通常先判断 `if (state.replaySystem.replaying) return;`（参考 `src/client/hook/item.ts`），避免快进录像时被大量动画和弹窗卡住。

下一篇[音频与音效](./audio.md)介绍如何播放和切换 BGM、播放 SE 音效，以及如何正确调节音量而不覆盖玩家设置。
