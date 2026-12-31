# 内置组件：基础

`@user/client-base` 里已经有一批常用的基础组件。它们和普通组件一样，在 TSX 里按名字使用，属性名写成 camelCase。下面每个组件都先说它解决什么问题，再给最小写法，常用参数跟着讲，最后接一个 live。除了基础绘图组件，本篇还补充素材图标 `Icon`、窗口皮肤 `Winskin` 与短提示 `Tip`。

## 前置知识

阅读本篇前，建议先读完：

- [什么是组件](./what-is-component.md)
- [图片与纹理](../basics/image-and-texture.md)

## Input

要接收用户文字输入，用 `Input`。

第一步：用 `v-model:value` 绑定一个字符串拿到输入内容，`loc` 给位置与大小，宽度决定输入区的宽度。

```tsx
import { ref } from 'vue';
import { Input } from '@user/client-base';

// setup
const name = ref('');

// 组件内容
<Input loc={[40, 56, 240, 32]} v-model:value={name.value} />;
```

输入框还没有内容时，想给一句提示，加 `placeholder`：

```tsx
<Input
    loc={[40, 56, 240, 32]}
    v-model:value={name.value}
    placeholder="输入名字"
/>
```

需要多行编辑就加 `multiline`，这时输入框允许换行，高度由 `loc` 的第四项决定：

```tsx
const note = ref('');

<Input
    loc={[40, 104, 320, 80]}
    v-model:value={note.value}
    multiline
    placeholder="多行备注"
/>;
```

常用参数都在 `loc` 与外观上：`loc` 给位置和大小，宽度决定输入区宽度；`placeholder` 是空内容时的提示；`border` 是边框颜色，默认 `'#ddd'`；`borderWidth` 是边框宽度，默认 `1`；`circle` 是边框圆角，写法与 `g-rectr` 一致，例如 `[4]`；`pad` 是文字与边框之间的内边距，默认 `4`。

`value` 就是 `v-model:value` 绑定的那个值。想知道每次输入的内容加 `onInput`，想只在确认时取值加 `onChange`，两者都收到当前字符串。

输入文字的显示参数沿用 `TextContent`（见[内置组件：文本](./builtin-text.md)）。`materials` 用来指定图标素材管理器，可以省略，省略时使用默认素材管理器。

全部参数：

| 属性          | 作用                                     | 默认或常用值 |
| ------------- | ---------------------------------------- | ------------ |
| `loc`         | 位置与大小，宽度决定输入区宽度           | 必填         |
| `value`       | 输入内容，配合 `v-model:value` 双向绑定  | `''`         |
| `placeholder` | 空内容时的提示文字                       | 无           |
| `multiline`   | 多行输入，高度由 `loc` 的第四项决定      | `false`      |
| `border`      | 边框颜色                                 | `'#ddd'`     |
| `borderWidth` | 边框宽度                                 | `1`          |
| `circle`      | 边框圆角，写法同 `g-rectr`               | 无           |
| `pad`         | 文字与边框之间的内边距                   | `4`          |
| `font`        | 输入文字的字体，排版参数同 `TextContent` | 默认字体     |
| `fillStyle`   | 文字颜色                                 | 白色         |
| `onInput`     | 每次输入都触发，收到当前字符串           | 无           |
| `onChange`    | 确认输入时触发，收到当前字符串           | 无           |

<ClientOnly>
  <RenderDemo :loader="inputLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

单行占位、填入内容与多行输入三种状态。

## Icons

要显示现成的图标，直接导入图标组件，按名字用，不用自己画。

每个图标只接受 `loc`：前两项是位置，后两项是宽高。

| 属性  | 作用             | 默认或常用值 |
| ----- | ---------------- | ------------ |
| `loc` | 图标的位置与大小 | 必填         |

```tsx
import { PlayIcon, PauseIcon, RollbackIcon } from '@user/client-base';

// 组件内容
<container loc={FULL_LOC}>
    <PlayIcon loc={[40, 40, 32, 32]} />
    <PauseIcon loc={[88, 40, 32, 32]} />
    <RollbackIcon loc={[136, 40, 32, 32]} />
</container>;
```

内置图标共 17 个，都从 `@user/client-base` 导入：

`RollbackIcon`、`RetweetIcon`、`ViewMapIcon`、`DanmakuIcon`、`ReplayIcon`、
`NumpadIcon`、`PlayIcon`、`PauseIcon`、`DoubleArrow`、`StepForward`、
`SoundVolume`、`Fullscreen`、`ExitFullscreen`、`ArrowLeftTailless`、
`ArrowRightTailless`、`ArrowUpTailless`、`ArrowDownTailless`。

图标内部的线条样式不在组件参数里展开，需要改的时候按 API 列表里的参数查找。

<ClientOnly>
  <RenderDemo :loader="iconsLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

九个图标按 `loc` 排在网格里，名字写在图标下方。

## Icon

要在界面上显示素材里的单个图块，用 `Icon`。它按图块数字或别名取一张图，把这张图铺进 `loc`；素材已经由素材管理器整理好，不需要自己准备贴图。

### 素材图标

`Icon` 只做一件事：把指定的图块画出来。图块是素材里一张可显示的小图，可能只有一帧，也可能有多帧；图块数字是图块的编号，图块别名是图块的字符串 id。素材管理器负责把数字或别名换成实际贴图。

`icon` 决定显示哪个图块：传数字按图块数字查找，传字符串按图块别名查找。省略 `icon` 时按 `0` 号图块取图。`loc` 给位置与大小，四项依次是 `x`、`y`、宽、高。`materials` 可以省略，省略时使用默认素材管理器；如果找不到图块，这个位置不显示内容。

下面的示例用数字和别名各显示一个图块：

```tsx
import { Icon } from '@user/client-base';

// setup
const materials = props.state.materials;

// 组件内容
<container loc={FULL_LOC}>
    <Icon loc={[40, 40, 64, 64]} icon={1} materials={materials} />
    <Icon loc={[136, 40, 64, 64]} icon="star" materials={materials} />
</container>;
```

这段示例演示 `icon` 的两种取值：数字 `1` 找 1 号图块，字符串 `"star"` 找别名为 `star` 的图块。`loc` 决定图标的位置和显示框大小，图块会按原始宽高比等比缩放并居中显示在框内，不会拉伸变形。默认关闭抗锯齿以保持像素清晰，需要平滑缩放时再传 `anti`。示例为了显示演示素材，显式传了 `materials`；实际项目里通常省略，组件会使用默认素材管理器。

<ClientOnly>
  <RenderDemo :loader="iconLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 左侧按数字取图，右侧按别名取图，两边使用同一个素材管理器。

### 动画与帧

多帧图块里的每一张画面叫一帧。图块有多帧时，可以让 `Icon` 播放这组帧，也可以固定显示其中一帧。只有多帧图块才会动；单帧图块即使打开 `animate` 也没有可见动画。

`animate` 控制是否循环播放图块动画（每 400 毫秒切一帧），省略时不播放。`frame` 用帧索引指定停在哪一帧；只要传入 `frame`，`animate` 就被忽略，图标固定显示这一帧。省略 `frame` 时使用图块自己的默认帧。

下面用同一个多帧图块对比播放与固定帧：

```tsx
import { Icon } from '@user/client-base';

// setup
// 假设 3 号图块有 4 帧
const materials = props.state.materials;

// 组件内容
<container loc={FULL_LOC}>
    <Icon loc={[40, 40, 64, 64]} icon={3} animate materials={materials} />
    <Icon loc={[136, 40, 64, 64]} icon={3} frame={1} materials={materials} />
</container>;
```

这段示例左边打开 `animate`，图块按帧播放；右边写 `frame={1}`，停在索引为 `1` 的帧。两边的 `icon` 相同，差别只在动画参数。

<ClientOnly>
  <RenderDemo :loader="iconAnimateLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 左边循环播放多帧动画，可以点按钮切换暂停与播放；右边固定在同一图块的第二帧。

全部参数：

| 属性        | 作用                                 | 默认或省略时              |
| ----------- | ------------------------------------ | ------------------------- |
| `icon`      | 图块数字或别名                       | `0`                       |
| `materials` | 图块素材管理器                       | 默认素材管理器            |
| `animate`   | 循环播放多帧图块动画                 | `false`，不播放           |
| `frame`     | 固定显示第几帧，传入时忽略 `animate` | 使用图块的默认帧          |
| `anti`      | 开启图片抗锯齿                       | `false`（像素图默认清晰） |
| `noanti`    | 强制关闭抗锯齿                       | 无                        |
| `loc`       | 位置与显示框大小（图块等比居中缩放） | 位置 `0, 0`，大小 200×200 |

所有参数都可选，省略时走组件自己的分支。`Icon` 没有事件，也没有暴露方法。

## Arrow

要画一条带箭头的线，用 `Arrow`。

`arrow` 依次是起点 `x1`、`y1` 和终点 `x2`、`y2`；不用写 `loc`，位置由两端决定。

```tsx
import { Arrow } from '@user/client-base';

// 组件内容
<Arrow arrow={[40, 40, 400, 120]} />;
```

箭头头部想大一点，改 `head`，默认 `8`：

```tsx
<Arrow arrow={[40, 40, 400, 120]} head={18} />
```

想改线条和箭头的颜色，加 `color`：

```tsx
<Arrow arrow={[40, 40, 400, 120]} head={18} color="#f2b84b" />
```

| 属性    | 作用                                      | 默认或常用值 |
| ------- | ----------------------------------------- | ------------ |
| `arrow` | 起点与终点，依次是 `x1`、`y1`、`x2`、`y2` | 必填         |
| `head`  | 箭头头部的大小                            | `8`          |
| `color` | 线条与箭头的颜色                          | 描边默认色   |

<ClientOnly>
  <RenderDemo :loader="arrowLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

三条箭头分别把 `head` 改成 `8`、`18`、`30`，颜色也各不相同。

## Selection

要画一个选中框，用 `Selection`。

`Selection` 只负责画框，不处理点击；点击和选中状态放在外层容器上自己维护。

```tsx
import { ref } from 'vue';
import { Selection } from '@user/client-base';

// setup
const selected = ref(0);

// 组件内容
<container loc={[40, 40, 220, 32]} onClick={() => (selected.value = 1)}>
    <Selection loc={[0, 0, 220, 32]} color="#2f6fed" border="#7aa2ff" />
    <text loc={[12, 8]} text="被选中的项" fillStyle="#ffffff" />
</container>;
```

`loc` 是框的位置与大小，通常和外层容器一样大；`color` 是框内填充色，`border` 是边框颜色。框会自己闪烁，想改闪烁的深浅用 `alphaRange`，先低后高，默认 `[0.25, 0.55]`。

```tsx
<Selection
    loc={[0, 0, 220, 32]}
    color="#2f6fed"
    border="#7aa2ff"
    alphaRange={[0.4, 0.8]}
/>
```

需要现成的选中素材时，改用 `winskin` 指定素材名（带后缀，如 `winskin.png`），不再写颜色。

| 属性         | 作用                                            | 默认或常用值   |
| ------------ | ----------------------------------------------- | -------------- |
| `loc`        | 框的位置与大小                                  | 必填           |
| `color`      | 框内填充色                                      | 无             |
| `border`     | 边框颜色                                        | 无             |
| `winskin`    | 换成现成的选中素材，写素材名（带后缀）          | 无             |
| `circle`     | 非 `winskin` 模式下的圆角参数，写法同 `g-rectr` | `[4]`          |
| `borderSize` | 非 `winskin` 模式下的边框宽度                   | `2`            |
| `alphaRange` | 闪烁的不透明度范围，先低后高                    | `[0.25, 0.55]` |

`materials` 是贴图管理器，可以省略，省略时使用默认素材管理器。

<ClientOnly>
  <RenderDemo :loader="selectionLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

两组 `color` 与 `border` 画出的选中框，第二组用 `alphaRange` 调大了闪烁深浅，最后一行没有选中框。

## Progress

要显示进度，用 `Progress`。

`loc` 前两项是位置，第三项是进度条长度；`progress` 是完成比例，`0` 是空、`1` 是满。

```tsx
import { ref } from 'vue';
import { Progress } from '@user/client-base';

// setup
const progress = ref(0.6);

// 组件内容
<Progress loc={[40, 40, 300, 10]} progress={progress.value} />;
```

默认已完成部分是绿色、未完成部分是灰色；想换颜色，用 `success` 给已完成部分、`background` 给未完成部分：

```tsx
<Progress
    loc={[40, 40, 300, 10]}
    progress={progress.value}
    success="#7ee787"
    background="#26364d"
/>
```

| 属性         | 作用                         | 默认或常用值 |
| ------------ | ---------------------------- | ------------ |
| `loc`        | 进度条的位置与宽度           | 必填         |
| `progress`   | 完成比例，`0` 是空，`1` 是满 | 必填         |
| `success`    | 已完成部分的颜色             | `green`      |
| `background` | 未完成部分的颜色             | `gray`       |
| `lineWidth`  | 线条宽度                     | `2`          |

<ClientOnly>
  <RenderDemo :loader="progressLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

`progress` 分别取 `0.3`、`0.6` 与 `1`。

## Background

要画一块背景框，用 `Background`。

`loc` 给位置与大小，`color` 是填充色，`border` 是边框颜色。

```tsx
import { Background } from '@user/client-base';

// 组件内容
<Background loc={[24, 24, 432, 272]} color="#1d2b45" border="#3a5a8c" />;
```

想用现成的背景素材，就只写 `winskin`（写素材名，带后缀），不再写 `color` / `border`：给了 `winskin` 就画素材，否则按颜色画圆角矩形。

```tsx
<Background loc={[24, 24, 432, 272]} winskin="winskin.png" />
```

| 属性          | 作用                                                       | 默认或常用值 |
| ------------- | ---------------------------------------------------------- | ------------ |
| `loc`         | 背景的位置与大小                                           | 必填         |
| `color`       | 填充色                                                     | 无           |
| `border`      | 边框颜色                                                   | 无           |
| `winskin`     | 换成现成的背景素材，写素材名（带后缀）                     | 无           |
| `borderWidth` | 边框宽度；使用 `winskin` 时默认 `32`，按颜色绘制时默认 `2` | 见左         |
| `circle`      | 非 `winskin` 模式下的圆角参数，写法同 `g-rectr`            | `[4]`        |

`materials` 是贴图管理器，可以省略，省略时使用默认素材管理器。

<ClientOnly>
  <RenderDemo :loader="backgroundLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

同一块背景换两组 `color` 与 `border`。

## Winskin

要在界面里画一块 RPG Maker 窗口皮肤，用 `Winskin`。它只负责把 `winskin` 素材铺进 `loc`，内容需要你自己放在同一容器里。

### 窗口皮肤

窗口皮肤是整套窗口外观，由 `winskin` 素材提供。`Winskin` 把它画成任意大小的窗口，边框不会跟着拉伸变形。

`winskin` 写素材名，带后缀，例如 `winskin.png`；`borderSize` 控制边框宽度，默认 `32`。`loc` 决定窗口的位置与大小。`materials` 可以省略，省略时使用默认素材管理器；省略 `winskin` 又没传 `texture` 时，组件没有可画的皮肤，这个位置不显示内容。

下面用两个不同的 `borderSize` 画同一块皮肤：

```tsx
import { Winskin } from '@user/client-base';

// setup
const materials = props.state.materials;

// 组件内容
<container loc={FULL_LOC}>
    <Winskin
        loc={[40, 40, 180, 160]}
        winskin="winskin.png"
        borderSize={16}
        materials={materials}
    />
    <Winskin
        loc={[260, 40, 180, 160]}
        winskin="winskin.png"
        borderSize={32}
        materials={materials}
    />
</container>;
```

这段示例用同一张 `winskin` 素材画两块窗口；`borderSize` 越大，边框越厚。`loc` 改变窗口大小时，边框不会跟着拉伸变形。

<ClientOnly>
  <RenderDemo :loader="winskinBorderLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 用同一张素材画两块窗口，左边 `borderSize` 为 `16`，右边为 `32`。

### 内容叠放

`Winskin` 只画皮肤，不接收内容。文字、按钮等内容要写成和 `Winskin` 同一个容器里的兄弟元素，按先后顺序叠在皮肤上方；需要更明确的层级时再加 `zIndex`。

容器决定整体位置；`Winskin` 通常铺满容器，内容再用自己的 `loc` 放在边框以内。内边距没有单独参数，由内容的坐标自己控制。

下面在窗口皮肤上放标题和按钮：

```tsx
import { ref } from 'vue';
import { Winskin } from '@user/client-base';

// setup
const count = ref(0);
const materials = props.state.materials;

// 组件内容
<container loc={[40, 40, 400, 220]}>
    <Winskin
        loc={[0, 0, 400, 220]}
        winskin="winskin.png"
        borderSize={24}
        materials={materials}
    />
    <text loc={[32, 28]} text="窗口标题" fillStyle="#e8f0ff" />
    <text
        loc={[32, 64]}
        text={`点击次数：${count.value}`}
        fillStyle="#e8f0ff"
    />
    <container loc={[32, 112, 120, 32]} onClick={() => (count.value += 1)}>
        <g-rectr loc={[0, 0, 120, 32]} circle={[4]} fillStyle="#2f6fed" />
        <text loc={[60, 16]} anc={[0.5, 0.5]} text="点我" fillStyle="#ffffff" />
    </container>
</container>;
```

这段示例把皮肤铺在容器底层，标题、计数和按钮都是它的兄弟元素。按钮在皮肤之后声明，所以画在皮肤上方；点击按钮只改计数，不会影响皮肤。

<ClientOnly>
  <RenderDemo :loader="winskinContentLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 在窗口皮肤上叠了标题、计数和按钮，点击按钮会更新计数。

全部参数：

| 属性         | 作用                   | 默认或省略时                |
| ------------ | ---------------------- | --------------------------- |
| `winskin`    | 窗口皮肤素材名，带后缀 | 无；没有 `texture` 时不绘制 |
| `borderSize` | 边框宽度               | `32`                        |
| `materials`  | 素材管理器             | 默认素材管理器              |
| `loc`        | 位置与大小             | 位置 `0, 0`，大小 200×200   |

也可以直接传 `texture`，传入后会忽略 `winskin` 与 `materials` 的取图结果。所有参数都可选。

## Slider

要让用户拖拽调数值，用 `Slider`。

`loc` 给位置与大小，`value` 是当前值；拖动时用 `v-model:value` 双向绑定。

```tsx
import { ref } from 'vue';
import { Slider } from '@user/client-base';

// setup
const volume = ref(40);

// 组件内容
<Slider loc={[40, 80, 240, 24]} v-model:value={volume.value} />;
```

`min` / `max` 给范围，`step` 给每次变化的最小差值：

```tsx
<Slider
    loc={[40, 80, 240, 24]}
    v-model:value={volume.value}
    min={0}
    max={100}
    step={5}
/>
```

右侧默认显示当前值；不想显示就写 `showValue={false}`：

```tsx
<Slider
    loc={[40, 80, 240, 24]}
    v-model:value={volume.value}
    min={0}
    max={100}
    step={5}
    showValue={false}
/>
```

移动端拖动滑动条不方便，建议在它旁边再放两个按钮，分别增减数值：

```tsx
const decrease = () => (volume.value = Math.max(0, volume.value - 5));
const increase = () => (volume.value = Math.min(100, volume.value + 5));

// 组件内容
<container loc={FULL_LOC}>
    <Slider
        loc={[40, 80, 240, 24]}
        v-model:value={volume.value}
        min={0}
        max={100}
        step={5}
    />
    <container loc={[40, 120, 64, 28]} onClick={decrease}>
        <g-rectr loc={[0, 0, 64, 28]} circle={[4]} fillStyle="#2f6fed" />
        <text loc={[32, 14]} anc={[0.5, 0.5]} text="-" fillStyle="#ffffff" />
    </container>
    <container loc={[116, 120, 64, 28]} onClick={increase}>
        <g-rectr loc={[0, 0, 64, 28]} circle={[4]} fillStyle="#3a2f5f" />
        <text loc={[32, 14]} anc={[0.5, 0.5]} text="+" fillStyle="#ffffff" />
    </container>
</container>;
```

全部参数：

| 属性          | 作用                                  | 默认或常用值    |
| ------------- | ------------------------------------- | --------------- |
| `loc`         | 位置与大小                            | 必填            |
| `value`       | 当前值，配合 `v-model:value` 双向绑定 | `min`           |
| `min`         | 最小值                                | `0`             |
| `max`         | 最大值                                | `0`             |
| `step`        | 每次变化的最小差值                    | `1`             |
| `showValue`   | 右侧是否显示当前值                    | `true`          |
| `valueWidth`  | 右侧数值区域的宽度                    | `40`            |
| `font`        | 右侧数值的字体                        | `12` 号默认字体 |
| `lineWidth`   | 滑动条的线宽                          | `2`             |
| `padding`     | 线两端距容器边缘的距离                | `4`             |
| `filledStyle` | 控制点左侧（已选部分）的颜色          | `'#0ff'`        |
| `emptyStyle`  | 控制点右侧（未选部分）与描边的颜色    | `'#888'`        |
| `radius`      | 控制点的半径                          | `4`             |

<ClientOnly>
  <RenderDemo :loader="sliderLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

拖动滑动条或点两侧按钮，右侧数值会跟着变。

## Tip

要在界面上显示一条会自动消失的短提示，用 `Tip`。它先挂在界面里，再通过 `ref` 调用 `drawTip` 把文字放进提示框；适合“已保存”“无法使用”这类即时反馈。

### 最小用法

`Tip` 是常驻组件，提示内容由 `drawTip` 临时写入。`loc` 给提示框的位置与高度，实际宽度会随文字与图标的长度自动调整；`drawTip(text, icon?)` 是组件通过 `ref` 暴露的方法，必须在组件挂载后调用。`icon` 省略或传 `0` 时只显示文字；`pad`、`corner`、`font`、`materials` 都可以省略。

下面的示例用按钮触发一条纯文字提示：

```tsx
import { ref } from 'vue';
import { Tip, TipExpose } from '@user/client-base';

// setup
const tip = ref<TipExpose>();
const materials = props.state.materials;

const show = () => tip.value?.drawTip('已保存');

// 组件内容
<container loc={FULL_LOC}>
    <container loc={[40, 40, 120, 32]} onClick={show}>
        <g-rectr loc={[0, 0, 120, 32]} circle={[4]} fillStyle="#2f6fed" />
        <text
            loc={[60, 16]}
            anc={[0.5, 0.5]}
            text="显示提示"
            fillStyle="#ffffff"
        />
    </container>
    <Tip ref={tip} loc={[40, 96, 360, 36]} materials={materials} />
</container>;
```

这段示例先创建 `Tip` 并用 `ref` 保存实例；点击按钮后调用 `drawTip`，提示框显示“已保存”。示例显式传了素材管理器；实际使用时通常省略 `materials`，组件会使用默认素材管理器。

<ClientOnly>
  <RenderDemo :loader="tipTextLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 点击按钮后显示纯文字提示，约 3 秒后自动淡出。

### 图标与圆角

`drawTip` 的第二个参数是图标，接受图块数字或别名；传 `0` 或不传时不显示图标。图标和文字共用同一个提示框，图标按提示框高度缩放。

`pad` 是文字与边框之间的内边距，默认 `[4, 4]`，两个值分别是横向和纵向。`corner` 是提示框的圆角，默认 `4`。`font` 省略时按提示框高度的一半取默认字号。

下面显示带图标的提示：

```tsx
import { ref } from 'vue';
import { Tip, TipExpose } from '@user/client-base';

// setup
const tip = ref<TipExpose>();
const materials = props.state.materials;

const show = () => tip.value?.drawTip('获得星星', 'star');

// 组件内容
<container loc={FULL_LOC}>
    <container loc={[40, 40, 120, 32]} onClick={show}>
        <g-rectr loc={[0, 0, 120, 32]} circle={[4]} fillStyle="#2f6fed" />
        <text
            loc={[60, 16]}
            anc={[0.5, 0.5]}
            text="显示提示"
            fillStyle="#ffffff"
        />
    </container>
    <Tip ref={tip} loc={[40, 96, 360, 36]} materials={materials} />
</container>;
```

这段示例把 `star` 作为图标别名传给 `drawTip`；提示框里先画图标，再排文字。

<ClientOnly>
  <RenderDemo :loader="tipIconLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 的提示左侧带一个图块图标，图标按提示框高度缩放。

下面把内边距和圆角调大：

```tsx
import { ref } from 'vue';
import { Tip, TipExpose } from '@user/client-base';

// setup
const tip = ref<TipExpose>();
const materials = props.state.materials;

const show = () => tip.value?.drawTip('圆角与内边距更大');

// 组件内容
<container loc={FULL_LOC}>
    <container loc={[40, 40, 120, 32]} onClick={show}>
        <g-rectr loc={[0, 0, 120, 32]} circle={[4]} fillStyle="#2f6fed" />
        <text
            loc={[60, 16]}
            anc={[0.5, 0.5]}
            text="显示提示"
            fillStyle="#ffffff"
        />
    </container>
    <Tip
        ref={tip}
        loc={[40, 96, 360, 40]}
        pad={[16, 8]}
        corner={18}
        materials={materials}
    />
</container>;
```

这段示例同时改 `pad` 与 `corner`：文字离左右边框更远，四角更圆。提示文字始终在提示框内垂直居中，`pad` 的纵向值控制图标上下留白以及图标与文字之间的间距。

<ClientOnly>
  <RenderDemo :loader="tipCornerLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 的提示框内边距和圆角都更大，可以直接和上一条对比。

### 提示时长

提示不是常驻的。调用 `drawTip` 后，提示先显示，约 3 秒后开始淡出并隐藏；淡出期间再次调用 `drawTip`，会重新显示并重新计时。

```mermaid
timeline
    title 一次 drawTip 的时间线
    0 秒 : 显示提示
    3 秒 : 开始淡出
    3.5 秒 : 完全隐藏
```

时间轴只说明大致顺序，实际时长以组件运行为准。

全部参数与暴露方法：

| 属性 / 方法            | 作用                               | 默认或省略时              |
| ---------------------- | ---------------------------------- | ------------------------- |
| `loc`                  | 提示框位置与高度，宽度随内容自适应 | 位置 `0, 0`，大小 200×200 |
| `pad`                  | 文字与边框的内边距                 | `[4, 4]`                  |
| `corner`               | 提示框圆角                         | `4`                       |
| `font`                 | 提示文字字体                       | 按高度的一半取默认字号    |
| `materials`            | 图标素材管理器                     | 默认素材管理器            |
| `drawTip(text, icon?)` | 显示提示，`icon` 可省略            | 无                        |

所有参数都可选；`Tip` 没有事件，`drawTip` 通过 `ref` 调用。

基础组件到这里结束。下一篇[内置组件：布局](./builtin-layout.md)接着讲区域、分页、列表与选择器。

<script setup>
import RenderDemo from '../../.vitepress/components/renderDemo.vue';

const inputLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-input-demo.tsx');
const iconsLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-icons-demo.tsx');
const arrowLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-arrow-demo.tsx');
const selectionLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-selection-demo.tsx');
const progressLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-progress-demo.tsx');
const backgroundLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-background-demo.tsx');
const sliderLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-slider-demo.tsx');
const iconLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-icon-demo.tsx');
const iconAnimateLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-icon-animate-demo.tsx');
const winskinBorderLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-winskin-border-demo.tsx');
const winskinContentLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-winskin-content-demo.tsx');
const tipTextLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-tip-text-demo.tsx');
const tipIconLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-tip-icon-demo.tsx');
const tipCornerLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-tip-corner-demo.tsx');
</script>
