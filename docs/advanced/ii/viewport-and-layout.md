# 视口适配与双布局

魔塔玩家同时分布在桌面浏览器和手机竖屏环境中：桌面端习惯左侧状态栏 + 右侧主地图的横屏排布，移动端竖屏则需要顶部状态栏 + 中间主地图 + 底部工具栏的纵向排布。客户端在 `src/client/viewport.ts` 中维护了一套响应式视口模型，让渲染画布尺寸、缩放比例和弹窗定位自动在横屏与竖屏之间切换。

:::tip 阅读说明
本篇聚焦客户端现有的布局体系、坐标辅助函数与场景流程控制，适合改造常规界面位置或适配横竖屏。如果你需要从零设计全新的底层画布组件或自定义渲染管线，可以进一步参考[渲染指南](../../render-guide/)——该部分学习门槛较高，若无深度视觉定制需求不必深入钻研，复杂定制也可以直接交由 AI Agent 完成。
:::

## 横竖屏双布局模型

`src/client/viewport.ts` 定义了三种布局模式（`LayoutMode`）：

| 枚举值                 | 值  | 行为                                                        |
| ---------------------- | --- | ----------------------------------------------------------- |
| `LayoutMode.Auto`      | `0` | 按窗口宽高比自动判断（`innerHeight > innerWidth` 时进竖屏） |
| `LayoutMode.Landscape` | `1` | 强制横屏（左侧状态栏 + 右侧主地图）                         |
| `LayoutMode.Portrait`  | `2` | 强制竖屏（顶部状态栏 + 中间主地图 + 底部工具栏）            |

两种布局的逻辑坐标系互不混淆：

- **横屏模式**：逻辑尺寸固定为 `RENDER_WIDTH × RENDER_HEIGHT`（左侧为状态栏与工具栏区域，右侧为地图区域）。
- **竖屏模式**：逻辑宽度固定为 `PORTRAIT_MAIN_WIDTH`（等于主地图宽度），逻辑高度为 `PORTRAIT_MAIN_HEIGHT = TOP_STATUS_BAR_HEIGHT (192) + MAP_HEIGHT + BOTTOM_TOOLBAR_HEIGHT (128)`，形成上中下三段。

```mermaid
flowchart LR
    subgraph 横屏["横屏 Landscape"]
        L1["左侧状态栏<br/>含工具栏"] --- L2["右侧主地图"]
    end
    subgraph 竖屏["竖屏 Portrait"]
        P1["顶部状态栏 192"] --> P2["中间主地图"] --> P3["底部工具栏 128"]
    end
```

## 响应式视口对象与缩放同步

`viewport` 是一个全局响应式对象，组件和布局函数可以直接读取其中的 Vue `Ref`：

- `viewport.width` / `viewport.height`：当前逻辑画布宽高；
- `viewport.halfWidth` / `viewport.halfHeight`：当前逻辑画布中心点坐标；
- `viewport.isPortrait`：当前是否处于竖屏模式；
- `viewport.layoutMode`：当前选定的 `LayoutMode`。

`MainClientPlugin.awake()` 会监听 `viewport.width`、`viewport.height` 与浏览器窗口的 `resize` 事件，自动调用 `syncViewportFromWindow()` 计算逻辑尺寸与 CSS 缩放比：

```ts
// 逻辑尺寸变化时调整主渲染器画布
state.renderer.size(renderW, renderH);
// 按窗口内切比例等比缩放，保证完整显示不裁切
const scale = Math.min(viewW / renderW, viewH / renderH);
state.renderer.setScale(scale);
```

切换横竖屏模式只需调用 `setLayoutMode(mode)`（系统设置界面里的「画面布局」选项即调用此函数），`viewport` 的所有响应式字段与主渲染器画布会同步刷新，无需刷新页面。

## 布局定位辅助函数

如果在每个界面组件里手写 `if (viewport.isPortrait.value)` 去算坐标，不仅代码重复，还容易在切屏时遮挡顶部状态栏或底部工具栏。`src/client/viewport.ts` 提供了一组统一的定位辅助函数，所有内置 UI 都通过它们计算 `ElementLocator`（`[x, y, width, height]`）：

| 函数                          | 适用界面                                     | 布局特点                               |
| ----------------------------- | -------------------------------------------- | -------------------------------------- |
| `getViewportFullLoc()`        | 覆盖整个逻辑画布的背景或遮罩                 | `[0, 0, width, height]`                |
| `getViewportModalLoc()`       | 怪物手册、存读档、道具栏、设置等全屏模态面板 | 自动留出合理边距，横竖屏均完整容纳内容 |
| `getViewportMenuLoc()`        | 标题菜单、设置二级菜单等居中列表             | 居中对齐且宽度随横竖屏自适应           |
| `getViewportInputLoc()`       | 文本输入与确认弹窗                           | 避开移动端虚拟键盘与底部工具栏         |
| `getViewportKeyboardLayout()` | 移动端软键盘或快捷键提示布局                 | 返回适合当前屏宽的键位排布参数         |

编写自定义 `GameUI` 时，用 `computed` 包裹这些函数即可实现横竖屏无缝切换：

```tsx
import { ElementLocator, Font } from '@motajs/render';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import { Background, IGameUIPropsBase, useKey } from '@user/client-base';
import { computed, defineComponent } from 'vue';
import { getViewportModalLoc } from '@/client/viewport';

const TITLE_FONT = Font.defaults({ size: 18, weight: 700 });

const demoProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<IGameUIPropsBase>;

/** 一个自动适配横竖屏的模态面板骨架 */
export const ResponsivePanel = defineComponent<IGameUIPropsBase>(props => {
    // 响应横竖屏切换，自动重算面板位置与宽高
    const modalLoc = computed<ElementLocator>(() => getViewportModalLoc());
    const localBack = computed<ElementLocator>(() => [
        0,
        0,
        modalLoc.value[2],
        modalLoc.value[3]
    ]);

    const close = () => props.controller.close(props.instance);
    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', close);

    return () => (
        <container loc={modalLoc.value}>
            <Background
                loc={localBack.value}
                color="rgba(20, 24, 32, 0.96)"
                border="#8899aa"
            />
            <text
                text="自定义面板"
                loc={[modalLoc.value[2] / 2, 24]}
                anc={[0.5, 0.5]}
                font={TITLE_FONT}
                fillStyle="#ffffff"
            />
        </container>
    );
}, demoProps);

export const ResponsivePanelUI = new GameUI(
    'responsive-panel',
    ResponsivePanel
);
```

注意容器内的子元素应当使用**相对当前容器左上角的坐标**（例如 `localBack` 的 `[0, 0, w, h]`），而不是直接写死屏幕绝对坐标，这样面板在横竖屏切换移动位置时内部内容会整体跟随。

## 双 UI 控制器与场景流转

客户端把界面分为两层控制器，挂载在 `IClientBase` 上：

- **`sceneController`**：管理顶层大场景（加载界面 `LoadSceneUI`、标题界面、游戏主场景 `MainSceneUI`），通常同一时刻只活跃一个主场景。
- **`mainUIController`**：管理游戏进行中的叠层弹窗（怪物手册、存读档、道具栏、楼层传送器、设置、商店、录像验证等），支持多层打开与逐层返回。

当玩家在游戏过程中选择「返回标题」或发生不可恢复的重置时，不要只关闭单个弹窗，而应调用 `src/client/ui/sceneFlow.ts` 中的 `resetSceneToTitle(state)`：它会统一中止录像回放、清空对话框与特效队列、关闭 `mainUIController` 中残留的所有弹窗、触发 `state.reseter` 重置状态，并切回标题场景，避免旧局的模态窗口或异步事件残留在标题页上。

## 边界与注意

- **不要在组件顶层一次性读取 `viewport.width.value`**：在 `setup` 顶层只读一次数值会导致用户切换横竖屏或旋转手机时界面卡死在旧尺寸；务必放在 `computed` 或渲染函数 `return () => (...)` 内读取。
- **不要直接修改 `state.renderer.setScale`**：主渲染器的尺寸与缩放由 `MainClientPlugin.awake()` 里的 `applyViewportLayout` 统一接管，外部私自覆盖会在下一次窗口 `resize` 时被冲掉。
- **辅助地图渲染器不随视口重设尺寸**：`expandMapRenderer` 会在初始化阶段按当前设备像素比（上限 `3x`）冻结固定画布尺寸，切屏时仅调整展示它的容器组件 `loc`，不要去改它底层的画布宽高。
- **涉及复杂交互组件时再查阅渲染指南**：如果只需要在现有弹窗框架里增删展示字段或调整布局位置，照本篇和[系统设置与界面改造](../../intermediate/settings-and-ui-customization.md)修改即可；涉及自定义渲染元素、滚动裁剪或复杂动画曲线时再翻[渲染指南](../../render-guide/)。

返回[高级 II 导览](./index.md)。
