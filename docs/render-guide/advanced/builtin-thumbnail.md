# 内置组件：地图缩略图

要把某一层地图，或地图里的一块区域，直接画进 UI 面板，用内置的 `Thumbnail` 与 `ThumbnailCell`。它们把地图渲染器画好的图像摆进元素，不需要自己准备画布或贴图。这一篇先说明两个组件的分工和地图渲染器的关系，再分别给出整层、局部、缩放、自适应与单区块的写法。

## 前置知识

阅读本篇前，建议先读完：

- [什么是组件](./what-is-component.md)
- [UI 通用模板（TSX）](../basics/ui-template.md)
- [容器与坐标](../basics/container-and-coordinates.md)
- [内置组件：基础](./builtin-basic.md)
- [地图结构](../../intermediate/map-structure.md)

## 系统模型

缩略图组件不自己解析图块。它把楼层和地图渲染器交给绘制过程，拿到图像后放进元素。`Thumbnail` 面向一块矩形区域，`ThumbnailCell` 面向一个区块。两个组件的属性都是可选的，省略时按各自的分支处理。

### 缩略图与地图渲染器

地图渲染器（`IMapRenderer`）是负责把一层地图画成图像的对象。缩略图组件只决定画哪一层、画哪一块、画多大，真正出图的是地图渲染器。

`renderer` 属性用来指定一个地图渲染器。它可选，省略时使用主对象上的辅助地图渲染器，通常不需要传；只有确实要换一个渲染器时才写它。

没有可画的地图时，两个组件走不同分支：`ThumbnailCell` 走黑底白字占位分支，`Thumbnail` 不产生区块，只留下背景。没有可用的地图渲染器时也一样。

```mermaid
flowchart LR
    A[楼层数据<br/>floorId 与 maps] --> C[缩略图组件]
    B[地图渲染器<br/>renderer 可省略] --> C
    C --> D[元素里的地图图像]
```

图里 `floorId` 决定画哪一层；`maps` 与 `renderer` 在正常 GameUI 环境下都会自动使用默认注入对象，只有需要替换来源时才显式传入。

### 楼层与坐标

楼层是地图的一层，用 `floorId` 标识；楼层集合是保存所有楼层、能按 id 取楼层的数据对象，即 `maps`（`IMapState`）。组件用 `maps.getMap(floorId)` 拿到楼层。正常 GameUI 环境中省略 `maps` 会自动使用默认楼层集合；拿不到楼层时，没有可画的地图。

`area` 与 `origin` 用的单位不同：

| 属性     | 所在组件        | 单位 | 写法                                         |
| -------- | --------------- | ---- | -------------------------------------------- |
| `area`   | `Thumbnail`     | 格子 | `[起始列, 起始行, 宽, 高]`，可写小数表示半格 |
| `origin` | `ThumbnailCell` | 区块 | `[区块列, 区块行]`，写小数会向下取整         |

区块是缩略图分块绘制时的一块，一个区块由一个 `ThumbnailCell` 画。一个区块包含多少格由地图渲染器决定，组件不要求你换算。`size` 是显示比例，改的是像素大小，不是格子数量。

### 组件分工

`Thumbnail` 负责把矩形区域拆成区块、画好后再裁成区域大小，还能填充空白。`ThumbnailCell` 只画一个区块，画哪个区块由 `origin` 指定。

```mermaid
flowchart LR
    A[Thumbnail 收到 area] --> B[找出覆盖的区块]
    B --> C[每个区块交给一个 ThumbnailCell]
    C --> D[画好的区块拼回一块]
    D --> E[按 area 裁出最终图像]
```

```mermaid
flowchart TD
    A[要在 UI 里显示地图] --> B{要显示整层或任意矩形区域吗}
    B -- 是 --> C[用 Thumbnail]
    B -- 否 --> D{要自己按区块排布吗}
    D -- 是 --> E[用 ThumbnailCell]
    D -- 否 --> C
```

要整层预览、只显示一块矩形区域，或希望空白由组件填好，用 `Thumbnail`。要自己按区块排布、做分页、只刷新某一块，用 `ThumbnailCell`。

同一张地图的多个区块使用相同的 `zIndex`，可以减少渲染器在地图之间切换。`zIndex` 是元素的叠放顺序，值大的画在上面。不同地图的区块不要交错排布。

## Thumbnail

`Thumbnail` 接收楼层与区域，把区域拆成区块交给地图渲染器，再拼回一块图。调用方只需要回答三件事：画哪层、画哪块、画多大。

### 整层预览

要显示整层地图，最简单的写法是只传 `floorId` 并省略 `area`：`Thumbnail` 在未指定 `area` 时会自动按整层宽高 `[0, 0, map.width, map.height]` 绘制。`loc` 决定预览框在面板里的位置与大小。

```tsx
import { defineComponent } from 'vue';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import { DefaultProps } from '@motajs/render-vue';
import { IGameUIPropsBase, Thumbnail } from '@user/client-base';
import { FULL_LOC } from '@/client';

interface MapPreviewProps extends IGameUIPropsBase, DefaultProps {}

const mapPreviewProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<MapPreviewProps>;

const MapPreview = defineComponent<MapPreviewProps>(props => {
    return () => (
        <container loc={FULL_LOC}>
            <Thumbnail
                loc={[24, 24, 432, 272]}
                floorId="floor-1"
                maps={props.state.maps}
            />
        </container>
    );
}, mapPreviewProps);

export const MapPreviewUI = new GameUI('map-preview', MapPreview);
```

这段示例省略 `area`，组件直接画出 `floor-1` 整层。`loc` 决定预览框的位置与大小；地图按自身像素大小绘制，不会自动缩放去适配框。楼层比框大时，把 `size` 调小或改用后面的 `autoSize`；框比楼层大时，多出的地方由 `padStyle` 填充。在正常 GameUI 里 `maps` 也可以省略，组件会使用默认注入的楼层集合；示例显式传入便于在任意环境下独立阅读。

### 指定区域

只显示一块区域时，把 `area` 写成那块区域的格子范围。四项依次是起始列、起始行、宽、高。起始列写小数可以显示半格。

```tsx
// 组件内容
<Thumbnail
    loc={[24, 24, 320, 240]}
    floorId="floor-1"
    maps={props.state.maps}
    area={[2.5, 3, 8, 6]}
/>
```

这段示例从第 2.5 列、第 3 行开始，取 8 格宽、6 格高。左侧从半格处开始裁，所以画面会以半个格子为起点。`area` 超出地图范围的部分不画地图，空出来的地方由 `padStyle` 填充。

`area` 的宽高可以大于或小于 `loc`。地图按 `area` 与 `size` 绘制，不会为了适配 `loc` 而缩放；要让元素贴合内容，用后面的 `autoSize`。

整层与局部只差在 `area` 的数值：

| 目标         | `area`                                |
| ------------ | ------------------------------------- |
| 整层预览     | 省略，或 `[0, 0, 楼层宽度, 楼层高度]` |
| 一块矩形区域 | `[起始列, 起始行, 宽, 高]`            |

### 缩放与自适应

`size` 控制显示比例，默认 `1`；大于 `1` 放大，小于 `1` 缩小。它改的是像素大小，`area` 仍然决定显示多少格。

```tsx
// setup
const area: [number, number, number, number] = [0, 0, 12, 9];

// 组件内容
<container loc={FULL_LOC}>
    <Thumbnail
        loc={[16, 24, 140, 120]}
        floorId="floor-1"
        maps={props.state.maps}
        area={area}
        size={0.5}
    />
    <Thumbnail
        loc={[172, 24, 140, 120]}
        floorId="floor-1"
        maps={props.state.maps}
        area={area}
        size={1}
    />
    <Thumbnail
        loc={[328, 24, 140, 120]}
        floorId="floor-1"
        maps={props.state.maps}
        area={area}
        size={2}
    />
</container>;
```

三个框大小相同；`size` 越大，同一块区域画出的像素尺寸越大。`size` 只改像素大小，能显示多少格始终由 `area` 决定。

`autoSize` 打开后，元素宽高不再取 `loc` 的第三、四项，而是由 `area` 与 `size` 算出。地图正好铺满元素，不会为了填满一个固定框而留出多余空白。

关掉或省略 `autoSize` 时，元素按 `loc` 的大小摆放，地图画在左上角，剩余部分由 `padStyle` 填充。

| `autoSize`     | 元素尺寸            | 地图位置 | 空白                           |
| -------------- | ------------------- | -------- | ------------------------------ |
| 省略或 `false` | 取 `loc` 的宽高     | 左上角   | `loc` 更大时由 `padStyle` 填充 |
| `true`         | 按 `area` 与 `size` | 铺满元素 | `area` 在地图内时没有          |

```tsx
// 组件内容
<container loc={FULL_LOC}>
    <Thumbnail
        loc={[24, 24, 200, 160]}
        floorId="floor-1"
        maps={props.state.maps}
        area={[0, 0, 8, 6]}
    />
    <Thumbnail
        loc={[260, 24]}
        floorId="floor-1"
        maps={props.state.maps}
        area={[0, 0, 8, 6]}
        autoSize
    />
</container>
```

左边是固定 200 x 160 的框，右边交给 `autoSize` 按 8 x 6 格与 `size` 算尺寸。`loc` 的前两项仍然是位置；后两项在 `autoSize` 下不生效。

`Thumbnail` 没有尺寸回调。想让元素跟着内容改大小就用 `autoSize`；想固定大小就自己给 `loc`。

### 空白填充

非 `autoSize` 时，`loc` 比地图实际占用大，多出来的部分用 `padStyle` 填充，默认黑色。缩略图不会把地图拉伸去填满 `loc`；要改像素大小请用 `size`。

```tsx
// 组件内容
<container loc={FULL_LOC}>
    <Thumbnail
        loc={[24, 24, 200, 160]}
        floorId="floor-1"
        maps={props.state.maps}
        area={[0, 0, 4, 3]}
        padStyle="#1d2b45"
    />
    <Thumbnail
        loc={[260, 24, 200, 160]}
        floorId="floor-1"
        maps={props.state.maps}
        area={[0, 0, 4, 3]}
        padStyle="#3a2a1a"
    />
</container>
```

两块区域一样，只是 `padStyle` 不同；地图占左上角，其余部分被填成指定颜色。

`autoSize` 时元素按内容大小生成；`area` 在地图范围内就不会出现空白，`padStyle` 看不到效果。`area` 超出地图时，超出的那段仍按 `padStyle` 填充。

| 情况            | 地图部分           | 空出来的地方                                    |
| --------------- | ------------------ | ----------------------------------------------- |
| `area` 在地图内 | 按 `area` 完整画出 | 非 `autoSize` 且 `loc` 更大时由 `padStyle` 填充 |
| `area` 超出地图 | 只画地图内的部分   | 超出部分由 `padStyle` 填充                      |

### 参数

`Thumbnail` 的属性全部可选，省略时按表中的分支处理。

| 属性          | 作用                                               | 默认或省略时                         |
| ------------- | -------------------------------------------------- | ------------------------------------ |
| `floorId`     | 楼层 id，决定画哪一层                              | 省略时没有可画的地图                 |
| `maps`        | 楼层集合（`IMapState`），按 `floorId` 取楼层       | 省略时使用默认注入的楼层集合         |
| `renderer`    | 地图渲染器（`IMapRenderer`）                       | 省略时使用辅助地图渲染器             |
| `area`        | 要显示的格子区域，四项依次是起始列、起始行、宽、高 | 省略时默认渲染整层地图               |
| `size`        | 显示比例，改像素大小                               | `1`                                  |
| `autoSize`    | 按区域与 `size` 决定元素大小                       | `false`；省略时用 `loc` 的宽高       |
| `padStyle`    | 非自适应时空白区域的填充样式                       | `'black'`                            |
| `loc`         | 位置与大小                                         | 省略时位置为 `0, 0`，大小为 200×200  |
| `damage`      | 在地图上叠加绘制伤害数字                           | `false`                              |
| `textManager` | 显伤文字管理器，启用 `damage` 时生效               | 省略时使用默认注入的主地图文字管理器 |
| `heroLoc`     | 勇士格子坐标 `{ x, y }`，落在区域内时画标记框      | 无                                   |

`loc` 也可以拆成 `x`、`y`、`width`、`height`，写法见[容器与坐标](../basics/container-and-coordinates.md)。`Thumbnail` 没有实例方法，也没有对外暴露的实例接口（expose），不需要用 `ref` 取实例。

## ThumbnailCell

`ThumbnailCell` 画一个区块。它不负责拼接、裁剪或空白填充，这些由调用方或外层的 `Thumbnail` 负责。`floorId`、`maps`、`renderer`、`size`、`autoSize` 与 `Thumbnail` 同义。

### 单个区块

`origin` 给区块坐标，`[0, 0]` 是左上角第一块。省略 `origin` 时不会默认画第一块，组件进入占位分支：没有区块可画，只留黑底占位；如果同时打开 `autoSize`，元素会按空区块算得很小。

`floorId` 或 `maps` 省略时也没有可画的地图，同样走占位分支。

建议打开 `autoSize`，让单元格按区块实际大小决定尺寸，不用手算像素。

```tsx
// 组件内容
<ThumbnailCell
    loc={[24, 24]}
    floorId="floor-1"
    maps={props.state.maps}
    origin={[0, 1]}
    autoSize
/>
```

`origin={[0, 1]}` 是第 0 列、第 1 行区块；`autoSize` 让元素大小等于这个区块的像素尺寸。`loc` 的前两项仍然是位置。

不写 `autoSize` 时，元素大小由 `loc` 第三、四项决定；地图画在左上角，剩余部分透明。

### 尺寸回调

`autoSize` 打开后，区块尺寸会随渲染器与 `size` 变化。要在尺寸变化时更新布局，用 `updateSize` 事件。

`updateSize(width, height)` 只在 `autoSize` 打开且实际渲染尺寸变化时触发；没有打开 `autoSize` 不会触发。`Thumbnail` 没有这个回调。

```tsx
import { ref } from 'vue';
import { ThumbnailCell } from '@user/client-base';

// setup
const cellSize = ref<[number, number]>([0, 0]);

// 组件内容
<container loc={FULL_LOC}>
    <ThumbnailCell
        loc={[24, 24]}
        floorId="floor-1"
        maps={props.state.maps}
        origin={[0, 0]}
        autoSize
        onUpdateSize={(width, height) => (cellSize.value = [width, height])}
    />
    <text
        loc={[24, 220]}
        text={`单元格尺寸：${cellSize.value[0]} x ${cellSize.value[1]}`}
        fillStyle="#e8f0ff"
    />
</container>;
```

这段示例在尺寸变化时把宽高写进 `cellSize`，再显示到面板上。可以用它测量单元格尺寸，再安排相邻区块。`ThumbnailCell` 没有实例方法，不需要 `ref`。

### 多区块排布

`Thumbnail` 已经把矩形区域拆成多个区块。只有当你已经按区块组织界面，例如分页浏览或只刷新某一块时，才直接使用 `ThumbnailCell`。

自己排布时，每个区块给不同的 `origin`，位置由调用方决定。同一张地图的多个区块使用相同 `zIndex`，避免渲染器在地图之间切换；不同地图的区块不要交错排布。

```mermaid
flowchart LR
    subgraph same[同一张地图]
        A["origin [0, 0]"] --- B["origin [1, 0]"]
        C["origin [0, 1]"] --- D["origin [1, 1]"]
    end
```

四个区块的 `origin` 不同，但都属于同一张地图，`zIndex` 写同一个值。

### 参数

`ThumbnailCell` 的属性同样全部可选，省略时按表中的分支处理。

| 属性          | 作用                                         | 默认或省略时                         |
| ------------- | -------------------------------------------- | ------------------------------------ |
| `floorId`     | 楼层 id，决定画哪一层                        | 省略时没有可画的地图                 |
| `maps`        | 楼层集合（`IMapState`），按 `floorId` 取楼层 | 省略时使用默认注入的楼层集合         |
| `renderer`    | 地图渲染器（`IMapRenderer`）                 | 省略时使用辅助地图渲染器             |
| `origin`      | 区块坐标，`[区块列, 区块行]`                 | 省略时进入占位分支，不会默认画第一块 |
| `size`        | 显示比例，改像素大小                         | `1`                                  |
| `autoSize`    | 按区块实际大小决定元素尺寸                   | `false`；省略时用 `loc` 的宽高       |
| `loc`         | 位置与大小                                   | 省略时位置为 `0, 0`，大小为 200×200  |
| `damage`      | 同 `Thumbnail`                               | `false`                              |
| `textManager` | 同 `Thumbnail`                               | 省略时使用默认注入的主地图文字管理器 |
| `heroLoc`     | 同 `Thumbnail`                               | 无                                   |

事件只有 `updateSize(width, height)`，在 `autoSize` 打开且实际渲染尺寸变化时触发。`ThumbnailCell` 没有实例方法，也没有对外暴露的实例接口（expose）。

## 运行与观察

把示例放进自己的 GameUI 面板，打开游戏后逐项观察：

- 整层预览是否完整；如果不完整，检查 `loc`、`area` 与 `size` 是否匹配。
- 区域起点是否落在预期的半格位置，宽高是否是想要的范围。
- 改 `size` 时，格子像素是否变大或变小，显示范围是否仍由 `area` 决定。
- 打开 `autoSize` 后，元素框是否贴合地图内容，`loc` 的宽高是否不再生效。
- 区域小于框时，空白颜色是否来自 `padStyle`。
- 省略 `renderer` 与 `maps` 时是否仍能画出地图。
- 省略 `floorId` 时，`Thumbnail` 是否只剩背景，`ThumbnailCell` 是否显示占位。
- 省略 `origin` 时，`ThumbnailCell` 是否进入占位分支。

## 边界与注意

- `Thumbnail` 省略 `area` 时默认渲染整层地图；`ThumbnailCell` 省略 `origin` 不会默认画第一块，而是进入占位分支。
- `autoSize` 打开时 `loc` 宽高无效，元素大小由内容决定。
- `size` 改像素大小，不改显示范围，缩略图不会拉伸填满 `loc`。
- `origin` 是区块坐标，写小数会向下取整；`area` 是格子坐标，可写小数表示半格。
- `area` 超出地图的部分不画地图，空出的地方由 `padStyle` 填充。
- 同一张地图的多个区块用相同 `zIndex`；不同地图的区块不要交错排布。
- `renderer`、`maps` 与 `textManager` 在正常 GameUI 环境下都会自动使用默认注入对象；拿不到楼层或渲染器时，`Thumbnail` 只剩背景，`ThumbnailCell` 显示占位。

下一篇[内置组件：文本](./builtin-text.md)接着讲折行、滚动文字与对话框。
