# 内置组件：布局

这一篇讲五个负责区域与列表的组件：`Scroll`、`Page`、`List`、`ListPage`、`ListSelector`。它们都先说要解决什么，再给最小写法，常用参数跟着讲，最后接一个 live。

## 前置知识

阅读本篇前，建议先读完：

- [什么是组件](./what-is-component.md)
- [内置组件：基础](./builtin-basic.md)

## Scroll

内容超过视口时，用 `Scroll` 给一块区域加滚动。

`loc` 是视口的位置与大小。总长度按**直接子元素**的包围盒计算，所以每一行都要直接挂在 `Scroll` 下面，不要先用一个大容器把所有内容包起来。

```tsx
import { Scroll } from '@user/client-base';

// setup
const rows = Array.from({ length: 12 }, (_, index) => `第 ${index + 1} 行`);

// 组件内容
<Scroll loc={[40, 40, 300, 220]}>
    {rows.map((row, index) => (
        <container key={row} loc={[0, index * 32, 280, 32]}>
            <text loc={[8, 8]} text={row} fillStyle="#e8f0ff" />
        </container>
    ))}
</Scroll>;
```

每一行的高度与顺序由子元素自己的 `loc` 决定。

想横向滚动，加 `hor`，子元素改为从左往右排：

```tsx
<Scroll loc={[40, 40, 300, 120]} hor>
    {rows.map((row, index) => (
        <container key={row} loc={[index * 120, 0, 120, 100]}>
            <text loc={[8, 8]} text={row} fillStyle="#e8f0ff" />
        </container>
    ))}
</Scroll>
```

滚动条默认可以手动滚；不想显示滚动条时，加 `noscroll`，滚轮与拖拽滚动仍然可用。

滚到末尾想多留一点空白，用 `padEnd` 给额外长度，默认 `0`。

参数汇总：

| 属性       | 作用                                                         | 默认或常用值 |
| ---------- | ------------------------------------------------------------ | ------------ |
| `loc`      | 视口的位置与大小（置于 `<row>`/`<column>`/`<grid>` 内时可省） | 选填         |
| `hor`      | 改为横向滚动                                                 | `false`      |
| `noscroll` | 隐藏滚动条                                                   | `false`      |
| `padEnd`   | 滚到末尾时额外填充的长度                                     | `0`          |
| `col`      | 为内部直接子元素启用竖排自动布局，同时保留虚拟滚动裁剪       | 选填         |
| `row`      | 为内部直接子元素启用横排 / 自动换行布局，同时保留虚拟滚动裁剪 | 选填         |
| `grid`     | 为内部直接子元素启用网格自动布局，同时保留虚拟滚动裁剪       | 选填         |

关于 `col` / `row` / `grid` 与 `<Scroll>` 配合的完整写法，见 [自动布局系统](./layout-system.md)。

<ClientOnly>
  <RenderDemo :loader="scrollLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

直接子元素从上往下排，右侧是滚动条。

## Page

内容分页用 `Page`。

`pages` 是总页数，`loc` 决定内容与页码条的位置和大小；当前页用 `v-model:page` 绑定。默认 slot 收到当前页索引，从 `0` 开始，按索引渲染对应内容。

```tsx
import { ref } from 'vue';
import { Page } from '@user/client-base';

// setup
const page = ref(0);
const pages = ['第一页内容', '第二页内容', '第三页内容'];

// 组件内容
<Page pages={3} v-model:page={page.value} loc={[40, 40, 300, 200]}>
    {(index: number) => (
        <text loc={[8, 8]} text={pages[index] ?? ''} fillStyle="#e8f0ff" />
    )}
</Page>;
```

页码条占 `loc` 的底部，内容只能放在剩下的高度里。

只有一页时页码条没有意义，加 `hideIfSingle` 隐藏它：

```tsx
<Page pages={1} hideIfSingle loc={[40, 40, 300, 200]}>
    {() => <text loc={[8, 8]} text="只有一页" fillStyle="#e8f0ff" />}
</Page>
```

参数汇总：

| 属性           | 作用                     | 默认或常用值 |
| -------------- | ------------------------ | ------------ |
| `pages`        | 总页数                   | 必填         |
| `loc`          | 内容与页码条的位置和大小 | 必填         |
| `page`         | 当前页索引，从 `0` 开始  | `0`          |
| `font`         | 页码字体                 | 默认字体     |
| `hideIfSingle` | 只有一页时隐藏页码条     | `false`      |

页码变化时触发 `pageChange`，同时用 `update:page` 同步 `v-model:page`。

<ClientOnly>
  <RenderDemo :loader="pageLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

点底部的页码或两侧箭头切换三页内容。

## List

要显示一列可选择项，用 `List`。

`list` 是 `[id, 文本]` 数组，每项第一项是 id、第二项是列表里显示的文字。`loc` 是列表视口的位置与大小，内容超出时由内部的 `Scroll` 滚动。`selected` / `v-model:selected` 是当前选中项的 id，初值取列表第一项。`List` 自身没有默认 slot，行文字完全来自 `list`。

`lineHeight` 是每行的固定高度，默认 `24`，**不会随字体自动调整**；改了 `font` 的字号后必须同时设置合适的 `lineHeight`，否则行与文字可能重叠。

`font` 控制行文字；`winskin`、`color`、`border`、`circle`、`borderSize`、`alphaRange` 控制选中光标，分别指定光标图片、填充色、边框色、圆角、边框宽度与闪烁的不透明度范围。

```tsx
import { ref } from 'vue';
import { List } from '@user/client-base';

// setup
const items: [string, string][] = [
    ['basic', '基础设置'],
    ['sound', '声音'],
    ['key', '按键']
];
const selected = ref(items[0][0]);

// 组件内容
<List
    loc={[40, 40, 300, 160]}
    list={items}
    lineHeight={32}
    v-model:selected={selected.value}
/>;
```

选中某一行时触发 `update` 与 `update:selected`，参数都是该行的 id。

参数汇总：

| 属性         | 作用                                      | 默认或常用值   |
| ------------ | ----------------------------------------- | -------------- |
| `list`       | `[id, 文本][]`，id 用于选中，文本用于显示 | 必填           |
| `loc`        | 列表视口的位置与大小                      | 必填           |
| `selected`   | 当前选中项的 id，支持 `v-model:selected`  | 第一项 id      |
| `lineHeight` | 每行固定高度，不随字号自动调整            | `24`           |
| `font`       | 行文字字体                                | 默认字体       |
| `winskin`    | 用作选中光标的图片                        | 无             |
| `color`      | 选中光标的填充色                          | 默认填充       |
| `border`     | 选中光标的边框色                          | 默认描边       |
| `circle`     | 选中光标的圆角参数，写法同 `g-rectr`      | `[4]`          |
| `borderSize` | 选中光标的边框宽度                        | `2`            |
| `alphaRange` | 选中光标闪烁的不透明度范围                | `[0.25, 0.55]` |

<ClientOnly>
  <RenderDemo :loader="listLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

四项列表，选中项高亮，点击任意一行切换。

## ListPage

左边列表、右边详情，用 `ListPage`。

`list` 是 `[id, 文本]` 数组，每项第一项是 id、第二项是列表里显示的文字；`loc` 是整个组件的位置与大小。当前选中项用 `v-model:selected` 绑定，默认 slot 收到选中的 id，按 id 渲染右侧内容。

```tsx
import { ref } from 'vue';
import { ListPage } from '@user/client-base';

// setup
const items: [string, string][] = [
    ['basic', '基础设置'],
    ['sound', '声音'],
    ['key', '按键']
];
const detail: Record<string, string> = {
    basic: '这里放基础设置的说明。',
    sound: '这里放音量与音效的说明。',
    key: '这里放按键改绑的说明。'
};
const selected = ref(items[0][0]);

// 组件内容
<ListPage
    loc={[40, 40, 400, 240]}
    list={items}
    v-model:selected={selected.value}
>
    {(key: string) => (
        <text
            loc={[16, 16]}
            text={detail[key] ?? '没有内容'}
            fillStyle="#e8f0ff"
        />
    )}
</ListPage>;
```

`selected` 的初值取列表第一项的 id，左侧高亮和右侧内容才会从同一项开始。

左侧列表默认占整宽的 `0.3`；想改比例用 `basis`：

```tsx
<ListPage
    loc={[40, 40, 400, 240]}
    list={items}
    basis={0.4}
    v-model:selected={selected.value}
>
    {(key: string) => (
        <text
            loc={[16, 16]}
            text={detail[key] ?? '没有内容'}
            fillStyle="#e8f0ff"
        />
    )}
</ListPage>
```

想把列表放到右侧，加 `right`。需要关闭按钮时加 `close`，按钮位置用 `closeLoc` 给，相对于 `loc`：

```tsx
<ListPage
    loc={[40, 40, 400, 240]}
    list={items}
    right
    close
    closeLoc={[360, 8]}
    v-model:selected={selected.value}
>
    {(key: string) => (
        <text
            loc={[16, 16]}
            text={detail[key] ?? '没有内容'}
            fillStyle="#e8f0ff"
        />
    )}
</ListPage>
```

`ListPage` 的列表部分复用 `List` 的参数 `list`、`selected`、`lineHeight`、`font`、`winskin`、`color`、`border` 与 `alphaRange`，并额外提供列表比例、排列方向与关闭按钮：

| 属性         | 作用                                          | 默认或常用值   |
| ------------ | --------------------------------------------- | -------------- |
| `list`       | `[id, 文本][]`，id 用于选中，文本用于列表显示 | 必填           |
| `loc`        | 整个组件的位置与大小                          | 必填           |
| `selected`   | 当前选中项的 id，支持 `v-model:selected`      | 第一项 id      |
| `lineHeight` | 每行固定高度，不随字号自动调整                | `24`           |
| `font`       | 列表与关闭按钮的字体                          | 默认字体       |
| `winskin`    | 用作选中光标的图片                            | 无             |
| `color`      | 选中光标的填充色                              | 默认填充       |
| `border`     | 选中光标的边框色                              | 默认描边       |
| `alphaRange` | 选中光标闪烁的不透明度范围                    | `[0.25, 0.55]` |
| `basis`      | 列表占整宽的比例                              | `0.3`          |
| `right`      | 列表排在右侧                                  | `false`        |
| `close`      | 显示关闭按钮                                  | `false`        |
| `closeLoc`   | 关闭按钮位置，相对于 `loc`                    | 无             |

列表项点击同样触发 `update` 与 `update:selected`；点关闭按钮触发 `close`。默认 slot 收到选中项 id，也可以按 id 写具名 slot，选中哪项就优先用哪项的 slot。

<ClientOnly>
  <RenderDemo :loader="listPageLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

左侧是三项列表，选中项高亮，右侧显示对应说明。

## ListSelector

只有一列、需要让当前选中的那一项停在中间时，用 `ListSelector`。这一项叫选中项；它和 `List` 都是纵向列表：`List` 从顶部开始排，选中项高亮；`ListSelector` 把整列放在中间，点击某一项后该项滚到中间，上下两侧逐渐淡出。

### 基本用法

`ListSelector` 接收 `list` 与 `now`。`list` 是 `[id, 文本]` 数组，第一项是 id，第二项是显示文字；`now` 是当前选中项的 id，不是索引。省略 `list` 时使用默认占位项；省略 `now` 时从第一项开始选中；`loc` 给组件的位置与大小。

用 `v-model:now` 把选中 id 同步回调用方。点击某一项后，组件把该项滚到中间，并触发两个事件：`update(id, index)` 给出新的 id 与索引，`update:now(id)` 只给出新的 id。索引是该项在 `list` 中的位置，具体数值会随列表顺序变化；正文不写死数值，直接在 live 里观察。

下面的示例用四项设置列表绑定 `v-model:now`，并记录最近一次 `update` 的参数：

```tsx
import { ref } from 'vue';
import { ListSelector } from '@user/client-base';

// setup
const items: [string, string][] = [
    ['basic', '基础设置'],
    ['sound', '声音'],
    ['key', '按键'],
    ['about', '关于']
];
const now = ref(items[1][0]);
const lastUpdate = ref('等待选择');

const onUpdate = (id: string, index: number) => {
    lastUpdate.value = `update: ${id} / ${index}`;
};

// 组件内容
<container loc={FULL_LOC}>
    <text loc={[40, 40]} text={`当前 id：${now.value}`} fillStyle="#e8f0ff" />
    <text loc={[40, 72]} text={lastUpdate.value} fillStyle="#8b98a8" />
    <ListSelector
        loc={[280, 40, 160, 240]}
        list={items}
        v-model:now={now.value}
        onUpdate={onUpdate}
    />
</container>;
```

这段示例把 `now` 初始化为第二项；挂载时组件按这个 id 选中并触发一次事件。点击任意一项后，该项滚到中间，`now` 变成新的 id，`lastUpdate` 记录 `update` 给出的 id 与索引。

<ClientOnly>
  <RenderDemo :loader="listSelectorLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 打开时选中第二项；点击任意一项后，该项滚到中间，左侧显示当前 id、`update:now` 与最近一次 `update` 的参数。

结构关系：

```mermaid
flowchart LR
    L[list：id 与文本] --> S[ListSelector]
    N[now：选中 id] --> S
    S --> U[update id, index]
    S --> V[update:now id]
    U --> C[调用方]
    V --> C
```

图里 `now` 是 id，不是索引；两个事件都把选择结果交回调用方。

### 行高与对齐

`interval` 控制每行的行高，默认 `24`；行高是每一项占用的垂直高度，行距也跟着它变。`font` 是每行文字的字体，省略时按行高的一半取默认字号。`alignRight` 把文字和左侧竖线一起靠右。

下面是一个较高行高、右对齐的版本：

```tsx
import { ref } from 'vue';
import { ListSelector } from '@user/client-base';

// setup
const items: [string, string][] = [
    ['basic', '基础设置'],
    ['sound', '声音'],
    ['key', '按键'],
    ['about', '关于']
];
const now = ref(items[1][0]);

// 组件内容
<ListSelector
    loc={[280, 40, 160, 240]}
    list={items}
    interval={36}
    alignRight
    v-model:now={now.value}
/>;
```

这段示例把行高改成 `36`，文字随之变大；`alignRight` 让文字贴右侧，竖线也移到右边。省略 `font` 时，字号由 `interval` 推导，不需要另外写。

<ClientOnly>
  <RenderDemo :loader="listSelectorStyleLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 并排放默认、`interval={36}` 与 `alignRight` 三个实例，可以直接比较行高、字号与对齐差异。

### 反向顺序

需要从下往上排列时，加 `reverse`，不要自己反转 `list`。`reverse` 只反转显示顺序，`list` 里的 id 与文本对应不变；初始 `now`、点击和两个事件的行为都与正向一致。

下面把楼层 id 作为列表 id，并放一个正向、一个反向的实例：

```tsx
import { ref } from 'vue';
import { ListSelector } from '@user/client-base';

// setup
const floors: [string, string][] = [
    ['floor-1', '一层'],
    ['floor-2', '二层'],
    ['floor-3', '三层'],
    ['floor-4', '四层']
];
const forward = ref(floors[1][0]);
const reversed = ref(floors[1][0]);

// 组件内容
<container loc={FULL_LOC}>
    <ListSelector
        loc={[40, 40, 160, 240]}
        list={floors}
        v-model:now={forward.value}
    />
    <ListSelector
        loc={[280, 40, 160, 240]}
        list={floors}
        reverse
        v-model:now={reversed.value}
    />
</container>;
```

这段示例左侧按正向显示，右侧加 `reverse` 后从下往上显示；两边初始选中的都是二层。点击后中间项改变，`v-model:now` 仍然拿到楼层 id，可以直接交给后续逻辑。

<ClientOnly>
  <RenderDemo :loader="listSelectorReverseLoader" :width="480" :height="320" />
  <template #fallback>
    渲染示例需要浏览器环境。
  </template>
</ClientOnly>

live 的左右两个实例使用同一份楼层列表，只差 `reverse`；点击后中间项改变，旁边显示当前 id 与最近一次 `update` 的参数。

### 参数与事件

| 属性 / 事件         | 作用                              | 默认或省略时              |
| ------------------- | --------------------------------- | ------------------------- |
| `list`              | `[id, 文本][]`                    | 默认占位项                |
| `now`               | 当前选中项 id，支持 `v-model:now` | 第一项                    |
| `interval`          | 每行行高                          | `24`                      |
| `alignRight`        | 文字与竖线靠右                    | `false`                   |
| `font`              | 行文字字体                        | 按行高的一半取默认字号    |
| `reverse`           | 反转显示顺序                      | `false`                   |
| `loc`               | 位置与大小                        | 位置 `0, 0`，大小 200×200 |
| `update(id, index)` | 选中项改变时触发                  | 无                        |
| `update:now(id)`    | 选中 id 改变时触发                | 无                        |

所有参数都可选。`ListSelector` 没有暴露方法，不需要用 `ref` 调实例方法。

本篇的布局组件到这里结束。下一篇[内置组件：地图缩略图](./builtin-thumbnail.md)讲怎样把整层或局部地图画进界面。

<script setup>
import RenderDemo from '../../.vitepress/components/renderDemo.vue';

const scrollLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-scroll-demo.tsx');
const pageLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-page-demo.tsx');
const listLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-list-demo.tsx');
const listPageLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-listpage-demo.tsx');
const listSelectorLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-listselector-demo.tsx');
const listSelectorStyleLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-listselector-style-demo.tsx');
const listSelectorReverseLoader = () =>
    import('../../.vitepress/components/demos/ui/builtin-listselector-reverse-demo.tsx');
</script>
