# 颜色、渐变与图案样式

在画布渲染元素（`<g-rect>`、`<g-rectr>`、`<text>` 等）以及布局容器（`<row>`、`<column>`、`<grid>` 的 `bg` / `border`）中，凡是接受 `CanvasStyle` 的属性，除了直接写 CSS 颜色字符串外，还支持 `@motajs/render` 提供的样式描述对象：**`Color`**、**`LinearGradient`**、**`RadialGradient`** 与 **`Pattern`**。

这样做主要解决三个实际问题：

1. **老浏览器兼容**：4 位 `#RGBA` 与 8 位 `#RRGGBBAA` 十六进制透明色在旧版 WebView 上可能失效；渲染层会自动把这类字符串与 `Color` 对象规范化为全平台通用的 `rgb(...)` / `rgba(...)`。
2. **跨画布安全与自动缓存**：原生 `CanvasGradient` / `CanvasPattern` 绑定于创建它的 `ctx`，跨离屏画布复用存在未定义风险，且元素尺寸变动后需要手动失效重建。描述对象本身不持有画布，绘制时按目标 `ctx` 与当前宽高通过 `WeakMap` 独立缓存并自动回收。
3. **声明式适配布局**：渐变默认使用 `0..1` 相对比例坐标，直接传给 `<column bg={...}>` 或 `<g-rect fillStyle={...}>`，元素被布局系统缩放时渐变会自动贴合。

## 前置知识

阅读本篇前，建议先读完：

- [基础图形](./basic-shapes.md)
- [文字与字体](./text.md)

## Color：不可变颜色对象

普通静态颜色（如 `'#ffffff'`、`'gold'`、`'rgba(255, 255, 255, 0.14)'`）直接写字符串即可；需要动态改透明度、颜色插值或解析颜色字符串时，使用 `Color`：

```tsx
import { Color } from '@motajs/render';

// 1. 静态预置色（采用标准 CSS RGB 值，不可变，可安全链式派生）
const maskBg = Color.black.alpha(0.5);
const divider = Color.white.alpha(0.14);
const highlight = Color.gold;

// 2. 工厂与解析
const c1 = Color.rgb(47, 111, 235, 0.9);
const c2 = Color.hsl(210, 80, 55);
const c3 = Color.hex('#ff8800cc');
const c4 = Color.parse('hsl(120 100% 50% / 50%)');

// 3. 混合与导出
const mid = Color.white.mix(Color.black, 0.3);
const css = mid.string(); // 'rgb(179,179,179)'
```

内置静态预置色包括：`transparent`、`black`、`white`、`gray`、`silver`、`red`、`green`、`lime`、`blue`、`yellow`、`cyan`、`magenta`、`orange`、`gold`、`purple`、`pink`。

即使不构造 `Color`，直接传 `'#ff000080'` 或 `'#0f08'` 这类 `#RGBA` / `#RRGGBBAA` 字符串给任意 `fillStyle` / `strokeStyle` / `bg` / `border`，渲染层也会在绘制前自动转换为 `rgba(...)`。

## LinearGradient 与 RadialGradient

渐变对象建议提取到组件外部或模块常量中复用（不可变对象，内部按 `WeakMap<ctx, ...>` 自动缓存）：

```tsx
import { Color, LinearGradient, RadialGradient } from '@motajs/render';

// 垂直双色渐变（默认 units = 'ratio'，随元素高度自动拉伸）
const panelBg = LinearGradient.vertical('#1f2a44', '#141923');

// 水平渐变与角度渐变（0=自下向上，90=自左向右，180=自上向下）
const hpBar = LinearGradient.horizontal('#3fb950', '#7ee787');
const diagonal = LinearGradient.angle(135, [
    [0, '#243a5e'],
    [0.5, '#1b263b'],
    [1, '#111622']
]);

// 多色标渐隐遮罩（参考 src/client/ui/viewmap.tsx 与 listSelector.tsx）
const fadeMask = new LinearGradient(0, 0, 0, 1, [
    [0, Color.black],
    [0.75, Color.black.alpha(0.5)],
    [1, Color.transparent]
]);

// 中心径向光晕（radius 默认 0.5，按较长边比例换算）
const glow = RadialGradient.center(Color.gold.alpha(0.35), Color.transparent);

// 直接用于声明式元素与布局容器
<column bg={panelBg} border="#4b5a78" radius={8} padding={12}>
    <g-rect fill fillStyle={hpBar} height={10} />
</column>;
```

如果渐变坐标确实需要固定像素而不随元素缩放，把构造函数最后一个参数传为 `'px'`：

```tsx
const fixedTopFade = new LinearGradient(
    0,
    0,
    0,
    64,
    [
        [0, Color.black],
        [1, Color.transparent]
    ],
    'px'
);
```

## Pattern：图片与纹理平铺

`Pattern` 支持原生图片源以及 `@motajs/render` 的 `ITexture`。如果传入的是从素材图集裁切出来的子纹理（如单个地砖），`Pattern` 会自动抽离出单格离屏画布，确保只平铺该图块而不是整张图集：

```tsx
import { Pattern } from '@motajs/render';

const tileTex = state.materials.getImageByAlias('ground.png');
const groundPattern = tileTex ? new Pattern(tileTex, 'repeat') : '#181e2b';

<column loc={[0, 0, 400, 300]} bg={groundPattern} radius={8} />;
```

## 在自绘 `<custom>` 中复用统一解析

如果你在 `<custom render={...} />` 里手动操作 `ctx`，建议用 `resolveCanvasStyle` 解析外部传入的 `CanvasStyle`，就能自动兼容 `Color`、`#RGBA`、渐变与图案：

```tsx
import { MotaOffscreenCanvas2D, resolveCanvasStyle } from '@motajs/render';

const render = (canvas: MotaOffscreenCanvas2D) => {
    const { ctx, width, height } = canvas;
    ctx.fillStyle = resolveCanvasStyle(ctx, props.fillStyle, width, height);
    ctx.fillRect(0, 0, width, height);
};
```
