# 内容文件与目录契约

MotaJS 3.0 将魔塔的「数据与素材内容」拆分为 `public/content/`（配置、地图、事件与资源文件）与 `src/content/`（TypeScript 脚本入口）两部分。AI Agent 读写内容文件时必须严格遵守以下目录、命名与清单契约，否则可能引发热重载失效、编辑器识别失败或构建产物缺素材。

## `public/content/` 与 `src/content/` 的分工

| 目录              | 文件类型                               | 参与方式                                                                                                                     |
| ----------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `public/content/` | `.jsonc`、图片、音频、`.animate`、字体 | 开发期由 Vite 静态提供并支持 `mota:content-hmr` 差异热更；构建期经 `script/build-resource.ts` 压缩裁剪输出到 `dist/content/` |
| `src/content/`    | `item.ts`、`event.ts`                  | 由 TypeScript 编译打包进数据端（`dist/data.js`）与客户端；开发期支持无副作用模块热替换                                       |

## `public/content/` 文件清单与格式

常见核心路径如下：

| 路径                          | 内容说明                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `public/content/core.jsonc`   | 游戏标题、`name`、`version`、初始状态 `init`、商店、难度选择、经验升级、地图分区 |
| `public/content/client.jsonc` | 状态栏启用项 `statusBarItems`、界面文案、勇士贴图列表等客户端配置                |
| `public/content/tile.jsonc`   | 图块编号、ID、名称、类别、通行性与默认事件表                                     |
| `public/content/enemy.jsonc`  | 全部怪物数值属性与特殊属性表（不与 `defaults/enemy.jsonc` 运行时合并）           |
| `public/content/item.jsonc`   | 全部道具/装备定义表（`category`、`equip`、`useEvent` 等）                        |
| `public/content/defaults/`    | 编辑器新建条目与校验使用的默认模板（构建期始终全量保留）                         |
| `public/content/map/`         | 各楼层 `.jsonc` 与 `.list.jsonc` 楼层清单                                        |
| `public/content/events/`      | 公共事件与地图事件 `.jsonc` 及 `.list.jsonc` 清单                                |
| `public/content/texture/`     | 图片、序列帧、自动元件、Tileset 及 `.list.jsonc`                                 |
| `public/content/audio/`       | BGM 与音效文件及 `.list.jsonc`                                                   |
| `public/content/animation/`   | `.animate` 特效文件及 `.list.jsonc`                                              |
| `public/content/font/`        | 字体文件及 `.list.jsonc`                                                         |

### JSONC 系统前缀协议

`public/content/` 下的 `.jsonc` 文件通常带有以 `//` 开头的系统声明头和 `// ---` 分隔行（由 `PrefixedJSONCProcessor` 解析、供编辑器识别 Schema 类型）。修改这类文件时：

- **保留顶部系统声明行与分隔标记**，不要把文件改成失去元信息的裸 JSON；
- **只使用 `//` 行注释**（不要写 `/* ... */` 块注释）：生产构建脚本 `minifyJSONC` 按行过滤 `line.trim().startsWith('//')` 后直接 `JSON.parse`，行尾注释或块注释会导致构建期解析失败。
- **`.schema.jsonc` 仅服务于编辑器**：构建期会被自动跳过，不要在游戏运行时代码里读取它。

### `.list.jsonc` 清单白名单规则

除 `public/content/` 根目录和 `defaults/` 目录外，凡是子目录下存在 `.list.jsonc` 文件，`script/build-resource.ts` 在构建时**只保留完整文件名或去扩展名主文件名出现在清单字符串里的文件**（`.list.jsonc` 自身始终保留）。

因此 AI Agent 通过脚本向 `map/`、`events/`、`texture/`、`audio/`、`animation/`、`font/` 写入新文件时，**必须同步把新文件名登记进该目录的 `.list.jsonc`**。

## `src/content/` 脚本命名契约

### `src/content/item.ts`（道具使用效果）

引擎按图块数字解析道具效果导出键，规则固定为：

```ts
const key = `item${num.toString().padStart(3, '0')}`;
```

- 编号小于 `1000` 时左侧补零到 3 位（如编号 `21` → `item021`）；
- 编号达到或超过 `1000` 时直接拼接，不截断（如编号 `1234` → `item1234`）。

详见[道具效果](../intermediate/item-effects.md)。开发期修改保存 `item.ts` 后，热重载会自动重绑道具函数并刷新当前楼层宝石/血瓶显伤。

### `src/content/event.ts`（自定义表达式与函数事件）

集中导出自定义事件表达式表（供事件积木里 `$expr:<name>` 下拉框直接选用）和自定义函数事件（`FunctionGameEvent`）。避免在事件 JSON 里硬编码不可校验的脚本字符串，复杂计算优先抽成 `src/content/event.ts` 中的命名表达式或函数，详见[事件表达式与函数事件](../intermediate/event-scripts.md)。

## 生产构建与源码归档契约

运行 `pnpm run build:game` 时：

- `script/build-resource.ts` 会将 `public/content/` 压缩裁剪输出到 `dist/content/`，并扫描渲染产物与非 Schema `.jsonc` 字符集对字体做 `fontmin` 子集化。
- `script/build-source.ts` 默认打包 `dist/source.zip`（包含 `src/`、`packages/`、`packages-user/`、`script/`、根目录配置文件与 `vendor/`，不含 `public/content/`、`node_modules/`、`dist/`、`__test__/`），满足 LGPL-3.0 开源分发要求；仅当传 `--no-source` 时跳过并打印合规警告。
