# 客户端事件与画面特效

数据端事件负责改数值、改地图和控流程（见[自定义事件](./events.md)），而在浏览器里才会出现的**画面幕布、闪屏、震屏、立绘覆盖层、天气、弹窗与音画表现**，由客户端注册的特效控制器与客户端事件接管。这一篇讲如何在代码里直接触发常用画面特效，以及如何新增一条客户端内建事件。

## 特效控制器模型

主客户端插件 `MainClientPlugin` 在启动时创建了四个特效控制器，并把需要持久化的数据（幕布颜色、视口偏移、在屏立绘图片）自动接入存档系统，重启或读档时都会保持一致：

```mermaid
flowchart LR
    MP[MainClientPlugin] --> SE[screenEffect<br/>幕布 / 闪屏 / 震屏]
    MP --> VP[viewportController<br/>视口与镜头跟随]
    MP --> IO[imageOverlay<br/>立绘与图片层]
    MP --> BT[blockTransition<br/>图块渐变过渡]
    CE[client/event<br/>客户端事件] --> MP
```

平时在可视化事件编辑器里用积木就能直接调用这些效果。当你需要在自定义插件、客户端钩子或新的客户端事件里直接控制画面时，先从 `state` 上拿到主客户端插件：

```ts
import { MAIN_CLIENT_PLUGIN_ID } from '@/client/constant';
import { IMainClientPlugin } from '@/client/initialize';

// 获取主客户端插件上的各个特效控制器
const mainPlugin = state.getClientPlugin<IMainClientPlugin>(
    MAIN_CLIENT_PLUGIN_ID
);
if (!mainPlugin) return;

const { screenEffect, viewportController, imageOverlay } = mainPlugin.plugin;
```

## 画面特效

`screenEffect`（`IScreenEffectController`）负责全屏色调幕布、闪屏、震屏和切层黑屏过渡，所有动画方法都返回 `Promise<void>`，可以直接 `await` 等它播完，也可以忽略返回值让它异步播放。

### 幕布、闪屏与震屏

```ts
import { VibrateDirection } from '@/client/effect';

// 1. 幕布色调：600ms 内把画面压暗成半透明深蓝，keep=true 表示切层后不自动清除
await screenEffect.setCurtain('rgba(10, 20, 48, 0.55)', 600, true);

// 清除幕布：颜色传空字符串或 'transparent'，300ms 淡出
await screenEffect.setCurtain('', 300);

// 2. 闪屏：白色、峰值不透明度 0.7、单次 250ms、连续闪 2 次
await screenEffect.screenFlash('#ffffff', 0.7, 250, 2);

// 3. 震屏：持续 400ms、最大振幅 6 像素、仅水平震动
await screenEffect.vibrate(400, 6, VibrateDirection.Horizontal);
```

玩家在系统设置里关闭「闪屏与震动特效」（`display.screenEffectEnabled`）后，`screenEffect.setEffectsEnabled(false)` 会自动屏蔽剧烈闪屏与震屏，调用方无需自己重复判断设置项。

常用中止方法：`stopCurtain()`、`stopFlash()`、`stopVibrate()` 可以随时打断正在进行的动画，`reset()` 会一次性清零所有画面效果。

### 大地图视口与镜头跟随

地图尺寸大于屏幕可视区域时，`viewportController`（`IMapViewportEventController`）默认处于自动跟随勇士居中的状态。如果剧情需要把镜头摇向远处的 Boss 或机关，调用 `setViewport(...)` 即可（会自动暂停跟随）；演出结束后再调用 `resumeFollow()` 恢复跟随勇士：

```ts
// 800ms 内把视口平滑移动到格子坐标 (18, 12)
await viewportController.setViewport(18, 12, 800);

// 剧情演出结束后，恢复镜头自动跟随勇士
viewportController.resumeFollow();
```

`setViewport(x, y, time?, relative?, pixel?, curve?)` 默认按**格子坐标**和绝对位置计算；想相对当前位置偏移把 `relative` 设为 `true`，想直接按像素坐标移动把 `pixel` 设为 `true`。

### 图片与立绘覆盖层

需要在屏幕上显示角色立绘、CG 插画或局部提示图并做移动、旋转、缩放时，使用 `imageOverlay`（`IImageOverlayController`）。每张在屏图片通过唯一的 `code`（数字或字符串）管理：

```ts
// 显示 1 号立绘：贴图别名先在素材面板登记，300ms 淡入
await imageOverlay.showImage({
    code: 1,
    image: 'heroine.png',
    x: 240,
    y: 180,
    anchor: [0.5, 0.5],
    opacity: 1,
    time: 300
});

// 400ms 内把 1 号立绘向右移动并微调透明度
await imageOverlay.moveImage(1, {
    x: 300,
    opacity: 0.9,
    time: 400
});

// 旋转与缩放（默认绕图片中心 [0.5, 0.5] 变换）
await imageOverlay.rotateImage(1, { angle: 15, time: 200 });
await imageOverlay.scaleImage(1, { scaleX: 1.1, scaleY: 1.1, time: 200 });

// 隐藏并移除 1 号立绘（不传 code 则隐藏全部覆盖层图片）
await imageOverlay.hideImage(1, 300);
```

如果希望图片贴在地图坐标系里并随着大地图摄像机一起移动，在 `showImage` 时把 `onMap` 设为 `true`。

### 帧动画与天气

另外两类常见表现直接挂在客户端主对象 `state` 上：

- **帧动画**：`state.animationManager.play({ name, target, x, y })`，支持在地图格子、勇士位置或屏幕层播放已登记的帧动画；`state.animationManager.stopAll()` 停止全部动画。
- **天气后处理**：`state.weather`（`IWeatherController`），用于开启或清除雨、雪、雾等 WebGL2 画面天气效果。

## 新增客户端内建事件

数据端与渲染端共用同一套事件解释器。无头数据端会先为弹窗、音频、特效等客户端事件注册空壳占位（`HEADLESS_UI_EVENT_NAMES`），浏览器启动时 `src/client/event/registrations.ts` 的 `registerClientEvents` 会把它们替换成完整的客户端实现，并注册其余客户端专属指令。

当你需要**新增一种带画面或音频表现的事件指令**（例如「闪烁一下再震屏并播音效」的组合特效 `bossRoar`）时，在 `src/client/event/` 下写一个实现 `BuiltInFunction` 的类，再注册到 `registerClientEvents` 即可。

**目标**：新增一条名为 `bossRoar` 的客户端事件指令，支持传参 `{ sound?: string, async?: boolean }`，触发一次红光闪屏、震屏并播放指定音效。

**改哪里**：

1. 在 `src/client/event/types.ts` 中新增参数接口；
2. 在 `src/client/event/effect.ts` 末尾新增事件类；
3. 在 `src/client/event/registrations.ts` 的 `state.eventSystem.registerBuiltIns([...])` 数组中注册实例。

**复制什么**：

第一步，在 `src/client/event/types.ts` 末尾补上参数接口：

```ts
export interface IBossRoarEventParam {
    /** 咆哮音效文件名，默认 'zone.opus' */
    readonly sound?: string;
    /** 是否异步执行（不阻塞后续事件语句） */
    readonly async?: boolean;
}
```

第二步，在 `src/client/event/effect.ts` 末尾补上事件类（顶部已有 `BuiltInFunction`、`IClientCore`、`IBlockEventEnv`、`IScreenEffectController` 等导入，若缺 `IBossRoarEventParam` 在顶部补入）：

```ts
export class EventBossRoar implements BuiltInFunction<
    IBossRoarEventParam,
    IBlockEventEnv
> {
    name: string = 'bossRoar';

    constructor(
        private readonly state: IClientCore,
        private readonly screenEffect: IScreenEffectController
    ) {}

    func(param: IBossRoarEventParam, env: IBlockEventEnv) {
        this.state.soundPlayer.play(param.sound ?? 'zone.opus');
        const task = Promise.all([
            this.screenEffect.screenFlash('#ff3333', 0.45, 300, 1),
            this.screenEffect.vibrate(450, 7)
        ]).then(() => undefined);

        // 异步模式交给 asyncManager 托管，事件中断时能干净中止特效
        if (param.async) {
            env.system.asyncManager.track(task, () => {
                this.screenEffect.stopFlash();
                this.screenEffect.stopVibrate();
            });
            return;
        }
        return task;
    }
}
```

第三步，在 `src/client/event/registrations.ts` 的 `registerBuiltIns([...])` 中加入：

```ts
        new EventBossRoar(state, screenEffect),
```

**改什么**：把指令名 `bossRoar`、闪屏颜色 `#ff3333` 与时长参数改成你需要的演出效果。

**怎么验证**：在任意自定义函数事件或事件语句里调用 `functionName: 'bossRoar'`，进入游戏触发该事件，可以看到红光闪屏、震屏与音效同步生效；如果该指令只在客户端生效且需要在纯 Node 录像验证环境里不报错跳过，记得同步把 `'bossRoar'` 加入 `src/data/event/` 的无头事件占位列表。

## 边界与注意

- **异步特效必须托管给 `asyncManager`**：在自定义客户端事件里支持 `param.async` 时，务必像内置特效事件那样调用 `env.system.asyncManager.track(task, stopFn)`，确保玩家读档、重开或退出事件时不会残留半截动画。
- **录像验证兼容性**：纯 Node 跑录像验证时不会执行 `registerClientEvents`。如果你新增的客户端事件会被写进关卡事件脚本里，一定要确保无头数据端对它有空实现占位，否则录像验证执行到该事件时会报找不到内建函数。
- **切层与幕布保持**：`setCurtain` 第三参数 `keep` 默认是 `false`，切层时切层钩子会应用目标楼层的默认色调覆盖掉临时幕布；需要跨层保留剧情色调时显式传 `true`。

下一篇[客户端钩子与显伤](./client-hooks-and-damage.md)介绍客户端如何响应战斗、拾取道具、切换楼层，以及如何自定义地图显伤颜色和怪物伤害后缀。
