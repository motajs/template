# 自动布局系统

在手写画布界面时，最容易出错的往往不是绘制本身，而是连环坐标计算：改一个标题栏高度，下面的列表、分割线、底栏都要跟着改 `y`；多行描述文本变高时容易和下一行重叠；横竖屏切换要维护两套坐标公式。

`@motajs/layout` 提供了一套面向游戏 UI 的极简双层布局方案，只覆盖最常用的 **横排、竖排、自动换行、网格** 四种排布，且默认**绝不自动压缩子元素**：

- **声明式标签（`<row>` / `<column>` / `<grid>`）**：零手算坐标，自动感知文字与多行富文本高度，支持条件折叠与 `<Scroll>` 虚拟滚动。
- **纯函数工具（`layoutRow` / `layoutCol` / `layoutWrap` / `layoutGrid`）**：沿 `adjustGrid` 思路，直接产出 `ElementLocator`（`[x, y, w, h]`），零容器嵌套，适合平铺列表或与旧组件配合。

两种方式共享同一套底层求解器，按界面复杂度自由选用或混用。主客户端入口（`src/client/initialize.ts`）已自动调用 `registerLayoutElements(state.renderer)` 完成标签注册，在 `src/client/ui/` 中可直接使用。

## 前置知识

阅读本篇前，建议先读完：

- [容器与坐标](../basics/container-and-coordinates.md)
- [内置组件：布局](./builtin-layout.md)

## 声明式标签：`<row>`、`<column>`、`<grid>`

### 三个容器标签

| 标签       | 作用                 | 常用属性                                                               |
| ---------- | -------------------- | ---------------------------------------------------------------------- |
| `<row>`    | 从左到右横排         | `gap`、`padding`、`align`、`justify`、`center`、`wrap`（超宽自动换行） |
| `<column>` | 从上到下竖排         | `gap`、`padding`、`align`、`justify`、`center`                         |
| `<grid>`   | 二维网格             | `cols`、`rows`、`rowHeight`、`gap`、`padding`、`align`                 |

三个容器均直接继承 `Container`，默认关闭离屏缓存（`enableCache = false`），需要整块静态缓存时可直接写 `cache` 强制开启；同时也支持以下轻量盒样式与裁剪属性（不传时零额外绘制开销）：

| 属性          | 说明                                                   | 默认值  |
| ------------- | ------------------------------------------------------ | ------- |
| `bg`          | 背景填充色或渐变                                       | 无      |
| `border`      | 边框描边色                                             | 无      |
| `borderWidth` | 边框线宽                                               | `1`     |
| `radius`      | 圆角半径（用于背景、边框与 `clip` 裁剪）               | `0`     |
| `clip`        | 是否按容器边界裁剪溢出内容                             | `false` |
| `onLayout`    | 每次排版写回完成后的回调，参数含内容总宽与内容总高     | 无      |

### 常用参数速查

- **`gap`**：单值（行列同距）或 `[行距, 列距]`。
- **`padding` / `margin`**：遵循 CSS 1/2/3/4 值简写规则：
  - `12` 或 `[12]`：四边相同
  - `[8, 12]`：`[上下, 左右]`
  - `[8, 12, 16]`：`[上, 左右, 下]`
  - `[8, 16, 12, 4]`：`[上, 右, 下, 左]`
- **`align`**：`'start' | 'center' | 'end' | 'stretch'`（默认 `'stretch'`）。
- **`justify`**：`'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'`（默认 `'start'`）。
- **`center`**：布尔简写，等价于 `justify="center" align="center"`（显式传入 `align` 或 `justify` 时以显式值为准）。
- **`cols` / `rows`**：传数字 `N` 等价于 `N` 等分（如 `cols={3}`），或传轨道数组（如 `cols={[36, '1fr']}`，支持像素、`'auto'`、`'Nfr'`）。未传 `rows` 且未传 `rowHeight` 时，容器有定高则行等分占满，容器自适应高度则按内容撑开。

### 子项拍平布局属性与 `size` 简写

任意渲染元素（`<text>`、`<image>`、`<g-rect>`、`<Scroll>`、嵌套布局容器等）都可直接写以下拍平属性，无需套包装对象：

| 属性        | 作用                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------- |
| `size`      | 尺寸简写：`[w, h]`、`n`（正方形 `[n, n]`）、`[w]`（仅宽）或 `[undefined, h]`（仅高）     |
| `grow`      | 占满剩余空间的权重；布尔 `grow` 等价于 `grow={1}`                                        |
| `alignSelf` | 覆盖父容器交叉轴对齐方式                                                                 |
| `colSpan`   | 在 `<grid>` 中横跨的列数，默认 `1`                                                       |
| `rowSpan`   | 在 `<grid>` 中纵跨的行数，默认 `1`                                                       |
| `gridCol`   | 在 `<grid>` 中显式指定的起始列（从 1 开始）                                              |
| `gridRow`   | 在 `<grid>` 中显式指定的起始行（从 1 开始）                                              |
| `margin`    | 外边距（同样支持 CSS 1/2/3/4 简写）                                                      |
| `inset`     | 脱离流并相对父容器外框贴边定位或铺满；支持 1/2/3/4 元组，可用 `undefined` 跳过单边约束   |
| `collapse`  | 为 `true` 时退出布局并自动隐藏，后方兄弟自动补位（与仅视觉隐藏的 `hidden` 区分）         |

示例：一个典型弹窗（顶栏 + 自动折行标签 + 等分网格 + 底栏）：

```tsx
<column loc={[120, 80, 400, 320]} gap={10} padding={14} bg="#181e2b" border="#4b5a78" radius={8}>
    <row justify="between" align="center">
        <text text="怪物详情" font={titleFont} fillStyle="#ffffff" />
        <text text="困难" font={labelFont} fillStyle="#ff7b72" />
    </row>

    <g-rect fill fillStyle="#303b52" height={1} />

    {/* 横排自动换行标签流 */}
    <row wrap gap={[6, 8]}>
        {tags.map(tag => (
            <row key={tag} center height={24} padding={[0, 10]} bg="#243047" radius={10}>
                <text text={tag} font={smallFont} fillStyle="#c9d7ee" />
            </row>
        ))}
    </row>

    {/* 2x2 网格自动占满中间剩余高度 */}
    <grid cols={2} rows={2} gap={8} grow>
        {stats.map(item => (
            <row key={item.name} center bg="#202738" radius={6}>
                <text text={`${item.name} ${item.value}`} font={labelFont} fillStyle={item.color} />
            </row>
        ))}
    </grid>

    {/* 底栏按钮 */}
    <row justify="end" gap={8}>
        <row center size={[84, 28]} bg="#2f6feb" radius={6} cursor="pointer" onClick={close}>
            <text text="确认" font={labelFont} fillStyle="#ffffff" noevent />
        </row>
    </row>
</column>
```

### 尺寸与保护规则

- **不写尺寸即为 `auto`**：未传 `width` / `height` / `size` / `loc` 时不会使用 `RenderItem` 默认的 `200x200`，嵌套容器会按子内容自动撑开，或在 `align="stretch"` 下铺满父容器。
- **固有几何图元保护**：`<text>`、`<g-circle>`、`<g-ellipse>`、`<g-line>`、`<g-bezier>`、`<g-quad>`、`<g-path>` 只由布局改写位置（自动补偿 `anc` 锚点），绝不强行拉伸其 `size()`。
- **贴底分割线示例**：`<g-rect fill fillStyle="#444" height={1} inset={[undefined, 12, 0]} noevent />` 会脱离流并贴在父容器底部、左右各缩进 12px。

## 与 `Scroll` 虚拟滚动配合

`<Scroll>` 原生支持 `col`、`row`、`grid` 三个属性，将布局控制器直接挂载到内部滚动内容区，**保持直接子元素平铺，完整保留虚拟滚动裁剪**，滚动动画期间零重排、零 Vue 重渲染：

```tsx
<column loc={viewport.fullLoc.value}>
    {/* 竖排滚动列表，可直接简写 col，或传对象配置 gap / padding */}
    <Scroll col={{ gap: 6, padding: [8, 16, 12, 8] }} grow>
        {items.map(item => (
            <row key={item.id} justify="between" align="center" height={44} padding={[0, 12]} bg="#1d2433" radius={6}>
                <text text={item.name} font={labelFont} />
                <text text={item.desc} font={smallFont} fillStyle="#9fb0cc" />
            </row>
        ))}
    </Scroll>

    <row justify="end" align="center" height={36} padding={[0, 16]}>
        <text text="退出" cursor="pointer" onClick={exit} />
    </row>
</column>
```

双列网格或横向滚动只需切换对应属性：

```tsx
<Scroll grid={{ cols: 2, rowHeight: 56, gap: 6 }} grow>{cards}</Scroll>
<Scroll hor row={{ gap: 8 }} height={40}>{pills}</Scroll>
```

**`hidden` 与 `collapse` 的区别**：`Scroll` 虚拟滚动会给离屏子项调用 `hide()`，因此布局系统约定 `hidden` 只做视觉隐藏、**保留原占位**；若要在布局中真正折叠某一行并让下方内容上移补位，使用 `collapse={true}`。

## 纯函数布局工具（零嵌套）

对于结构简单、固定行高或希望保持完全平铺 JSX 的场景，可以直接调用纯函数算出 `ElementLocator`（`[x, y, w, h]`）传给 `loc`，不引入任何额外容器节点：

```tsx
import {
    insetBox,
    layoutCol,
    layoutGrid,
    layoutRow,
    layoutWrap,
    measureTextBox
} from '@motajs/layout';

// 1. 具名竖排分区：支持固定像素与 '1fr' 剩余空间
const page = layoutCol(
    [0, 0, 400, 320],
    { header: 36, list: '1fr', footer: 40 },
    { gap: 8, padding: 12 }
);
// page.slots.header / page.slots.list / page.slots.footer 均为 [x, y, w, h]

// 2. 在底栏区域内继续横排拆分
const footer = layoutRow(
    page.slots.footer,
    { hint: '1fr', confirm: 84 },
    { gap: 8 }
);

// 3. 网格（支持列数或混合列宽、跨格）
const grid = layoutGrid(page.slots.list, {
    cols: [40, '1fr', '1fr'],
    rows: 3,
    gap: 6
});

// 4. 自动换行（配合 measureTextBox 测量文字宽）
const widths = tags.map(t => measureTextBox(t, smallFont).width + 20);
const wrapped = layoutWrap(360, widths, { rowHeight: 24, gap: [6, 8] });

// 5. 矩形内缩
const inner = insetBox(page.slots.list, [4, 8]);
```

## 编写建议与现成范例

1. **按复杂度选形态**：简单固定列表直接用 `layoutCol` / `layoutGrid`（参考 `src/client/ui/help.tsx`）；存在条件显隐、变高内容、多栏网格或横竖屏联动时优先用 `<column>` / `<row>` / `<grid>`。
2. **控制 JSX 缩进**：用声明式标签遇到两层以上列表循环时，把单行或子块拆成同文件内的局部渲染函数（如 `renderKeyBox`、`renderCommandRow`），保持每段不超过 4~5 层缩进。
3. **复合组件适配**：自定义 Vue 复合组件若希望同时兼容传统 `loc` 和父级布局动态分配尺寸，在组件内用 `@motajs/render-vue` 提供的 `useBoxSize(elRef, props)` 读取实时宽高。
4. **仓库内置真实范例**：
   - 状态栏横竖屏双布局：`src/client/ui/statusBar.tsx`
   - 怪物详情页（条件折叠 + 变高多行富文本滚动 + 临界网格）：`src/client/ui/bookDetail.tsx`
   - 怪物手册与 3x3 嵌套网格卡片：`src/client/ui/book.tsx`、`src/client/ui/enemyOne.tsx`
   - 变高多键位设置页与设置列表：`src/client/ui/hotkey.tsx`、`src/client/ui/setting.tsx`
   - 纯函数平铺列表：`src/client/ui/help.tsx`
