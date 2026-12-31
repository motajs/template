# 内置对话

剧情里的对话框由渲染端的管理器统一创建和推进，常规入口是事件系统与事件编辑器。这一篇讲管理器是什么、特殊代码从哪里取得它，以及创建、写入、显示和清理的主流程；事件脚本怎么写、选项怎么弹、素材和皮肤怎么制作不在本篇。

## 前置知识

阅读本篇前，建议先读完：

- [内置组件：文本](./builtin-text.md) 的 `Textbox` 小节
- 已经知道游戏里用事件来写剧情；事件系统本身见[事件系统](../../advanced/iii/event-system.md)

## 系统模型

剧情对话属于游戏的剧情流程，不属于普通 UI 面板。事件的触发与台词内容由数据端决定，渲染端只负责把对话框画出来并推进文字；这两边通过主状态对象上的管理器衔接。

```mermaid
flowchart LR
    E[事件系统 / 事件编辑器] --> S[主状态对象]
    S --> M[mainTextboxManager]
    M --> I[文本框信息]
    I --> V[实例]
    I --> T[打字机]
    V --> B[Textbox]
    T --> B
```

### 管理器职责

管理器负责创建、查找、显示、隐藏和删除对话框。创建对话框后，它返回一份文本框信息，里面有实例与打字机：实例负责显示和隐藏，打字机负责写入文字和推进打字。它不负责剧情脚本、台词数据来源和选项分支。

### 常规入口与主状态

常规剧情不需要手写 TSX。`mainTextboxManager` 服务游戏剧情与对话流程，平时由事件系统与事件编辑器驱动；只有在特殊或高级代码里，才直接从主状态对象取得它。

主状态对象是渲染端保存主管理器、素材等入口的对象。在 UI 组件里通过 `props.state` 访问；在其它特殊代码里，用调用方已经拿到的同一个主状态对象。不要自己 `new TextboxManager`，素材也不需要由调用方补齐。

### 编号与叠放顺序

`code` 是对话框的编号，必须给。同一个编号只对应一个对话框，重复创建返回已有的那个，不会新建第二个。编号同时决定叠放顺序：数字越大越靠上，需要多个对话框叠放时用不同编号控制前后。

## 创建与外观

### 最小创建

`createTextbox(code, props?)` 创建对话框并返回文本框信息。第二个参数可选，不传时使用 `Textbox` 的默认外观。

```ts
import { IClientBase } from '@user/client-base';

export function playOpening(state: IClientBase) {
    const textbox = state.mainTextboxManager;
    const info = textbox.createTextbox(1);

    info.typer.setText('这是第一句台词。');
    info.typer.type();
}
```

这段示例从主状态取得管理器，用编号 `1` 创建对话框，然后写入并显示第一句。`createTextbox` 只负责建立对话框，不负责写入文字；文字要通过返回的 `info.typer` 写入。重复执行同一个编号不会出现第二个对话框。

### 外观参数

创建时传入的第二个参数沿用 `Textbox` 的外观参数。标题、背景色、边框颜色、素材皮肤、图标与内边距都在这里给；所有参数都可选，不传时走 `Textbox` 的省略分支。参数含义见[内置组件：文本](./builtin-text.md)的 `Textbox` 小节。

```ts
const info = textbox.createTextbox(2, {
    title: '神秘人',
    backColor: '#101820',
    strokeColor: '#f2b84b',
    icon: 1
});
```

这一段给编号 `2` 的对话框加了标题、背景、边框颜色与图标。素材由主状态提供，不需要在这里补 `materials`。

### 打字机选择

不传 `typer` 时，管理器使用默认打字机，默认间隔为 `0`；调用开始打字会直接显示全文。需要逐字效果时，在创建参数里传一个配置过间隔的打字机：

```ts
import { markRaw } from 'vue';
import { TextContentTyper } from '@user/client-base';

const typer = markRaw(new TextContentTyper({ interval: 36 }));
const info = textbox.createTextbox(3, { typer, title: '旁白' });
```

一个打字机只服务一个对话框，不要把同一个打字机交给多个对话框。创建后也可以通过返回的 `info.typer` 修改配置。

## 剧情推进

### 台词写入

`setText(text)` 把一句台词写进打字机，并重置上一句的打字进度；它只准备内容，不负责显示。`type()` 才让文字进入画面。

### 逐字与立刻显示

打字机间隔大于 `0` 时文字逐字出现；间隔为 `0` 时一次显示全文。逐字过程中想跳过剩余文字，用 `info.typer.typeAll()`；不在打字过程中调用它不会产生效果。

再次调用 `type()` 不会重播已经显示的文字；要重播就先重新 `setText`。

### 结束与下一句

一句打完后，用 `info.typer.addHook({ onTypeEnd })` 得到通知。`addHook` 返回一个钩子控制器，不再需要通知时调用它的 `unload()`。

下面按顺序播放三句台词，每句结束后自动进入下一句，最后清理对话框。这里沿用上一节配置好间隔的 `typer`：

```ts
const textbox = state.mainTextboxManager;
const info = textbox.createTextbox(1, { typer });
const lines = ['第一句台词。', '第二句台词。', '第三句台词。'];
let index = 0;

const showNext = () => {
    const line = lines[index];
    if (line === undefined) {
        hook.unload();
        textbox.deleteTextbox(1);
        return;
    }
    index += 1;
    info.typer.setText(line);
    info.typer.type();
};

const hook = info.typer.addHook({ onTypeEnd: showNext });
showNext();
```

这段示例先写入第一句，之后每次 `onTypeEnd` 都写入下一句。最后一句结束后移除钩子并删除对话框；玩家点击时还可以调用 `info.typer.typeAll()` 跳过剩余文字。

```mermaid
flowchart LR
    A[createTextbox] --> B[setText]
    B --> C[type]
    C --> D{间隔大于 0}
    D -->|是| E[逐字显示]
    D -->|否| F[立刻显示全文]
    E --> G[onTypeEnd]
    F --> G
    G --> H[下一句]
    H --> B
    G --> I[隐藏或删除]
```

## 显示、隐藏与清理

### 显示与隐藏

用 `hideTextbox(code)` 隐藏、`showTextbox(code)` 重新显示，也可以用返回的 `info.instance.hide()` 与 `info.instance.show()`。隐藏不会删除文字，重新显示后内容仍在。`hideAllTextbox()` 与 `showAllTextbox()` 对全部对话框操作。

### 删除与重建

`deleteTextbox(code)` 删除指定对话框并从管理器移除；`deleteAllTextbox()` 删除全部。删除后文字与外观都不再保留，再次用同一个编号创建会得到新的空对话框。`getTextboxInfo(code)` 用于查找当前信息，不存在时返回 `null`。

```ts
const manager = state.mainTextboxManager;

manager.hideTextbox(1);
manager.showTextbox(1);

manager.deleteTextbox(1);
const info = manager.createTextbox(1, { title: '新的对话框' });
```

这段示例先隐藏再显示编号 `1`，然后删除并用同一个编号重建。重建得到的是新对话框，原来的文字不会回来。

```mermaid
stateDiagram-v2
    [*] --> 已创建: createTextbox(code)
    已创建 --> 显示: show / type
    显示 --> 隐藏: hide
    隐藏 --> 显示: show
    显示 --> 已删除: deleteTextbox
    隐藏 --> 已删除: deleteTextbox
    已删除 --> 已创建: 用同一 code 重新创建
```

### 失败与清理

对不存在的编号调用显示、隐藏或删除不会产生效果，也不会报错；查找返回 `null`；重复创建同一个编号返回已有对话框。剧情结束或离开场景时，删除不再使用的对话框；需要一次清空时用 `deleteAllTextbox()`。

### 默认样式与移动

需要统一修改后续对话的默认外观时，用 `setDefaultStyle(style, reset?)` 写入默认样式（包含 `loc`、`anc`、`winskin`、`backColor`、`borderColor`、`titleFill`、`padding`、`interval`），`reset` 为 `true` 时先重置再写入；`getDefaultStyle()` 读取当前默认样式，`resetDefaultStyle()` 清空恢复初始状态。

需要平滑移动已有对话框的位置或大小时，调用 `moveTextbox(code, loc?, anc?, time?, curve?)`：`time` 是过渡时长（毫秒，为 `0` 时瞬间到位），`curve` 是速率曲线（默认线性），返回在过渡完成或被中止时兑现的 `Promise`。中途想立即结束移动，调用 `stopTextboxMove(code?, snapToTarget?)`（省略 `code` 时停止全部对话框移动，`snapToTarget` 默认 `true` 表示直接贴到目标位置）。

## 参数与接口

`ITextboxInfo` 有两项：`instance` 提供 `show()` 与 `hide()`，`typer` 提供 `setText()`、`type()`、`typeAll()` 与 `addHook()`。

| 方法                                           | 作用                                              |
| ---------------------------------------------- | ------------------------------------------------- |
| `createTextbox(code, props)`                   | 创建并返回文本框信息；同编号返回已有对话框        |
| `deleteTextbox(code)`                          | 删除指定编号的对话框                              |
| `deleteAllTextbox()`                           | 删除全部对话框                                    |
| `getTextboxInfo(code)`                         | 取得文本框信息，不存在时返回 `null`               |
| `hideTextbox(code)`                            | 隐藏指定对话框                                    |
| `showTextbox(code)`                            | 显示指定对话框                                    |
| `hideAllTextbox()`                             | 隐藏全部对话框                                    |
| `showAllTextbox()`                             | 显示全部对话框                                    |
| `setDefaultStyle(style, reset?)`               | 设置对话框默认样式，`reset` 为 `true` 时先清空    |
| `getDefaultStyle()`                            | 获取当前默认样式配置                              |
| `resetDefaultStyle()`                          | 重置默认样式为初始状态                            |
| `moveTextbox(code, loc?, anc?, time?, curve?)` | 移动对话框位置或锚点，`time > 0` 时按曲线平滑过渡 |
| `stopTextboxMove(code?, snapToTarget?)`        | 停止指定或全部对话框的位移动画                    |

## 边界与注意

- `code` 同时是叠放顺序；编号越大越靠上。
- 重复创建同一个编号返回已有对话框，新参数不会覆盖已有外观。
- 隐藏不等于删除；隐藏保留文字，删除会移除对话框。
- 默认打字机间隔为 `0`，不配置就是一次显示全文。
- 一个打字机只服务一个对话框，多个对话框共用会互相覆盖文字与进度。
- 对不存在的编号做显示、隐藏或删除不会发生任何变化，不需要用异常处理。
- 系统组件的参数都可选，不传时走组件自身的省略分支；素材由主状态提供。
- 剧情结束或离开场景时清理不再使用的对话框，避免留下不可见的残留框。

下一篇[自定义组件](./custom-components.md)接着讲怎么把自己的 UI 拆成可复用组件。
