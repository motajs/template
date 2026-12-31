# src 导览

想在游戏里加点自己的东西，第一件事往往是：我该改哪个文件？游戏的入口代码都在 `src` 下，而中级教程绝大多数时候只会碰到其中几个目录。本篇带你走一遍 `src`——先弄清每个目录在做什么，最后用一张表回答「它到底该不该改」。

如果还不清楚数据端与渲染端的分工，先看一眼[数据端与渲染端](./data-vs-render.md)。

## 包从哪来：src、packages-user 与 packages

本项目的代码分三层，示例里 `import` 语句用的包名与这三层一一对应：

- `src/`：你的**游戏本体**，入口代码与游戏内容都放这里。它对应的包名是 `@user/main`，但教程几乎不会在 `import` 里写出它；
- `packages-user/`：**用户工程包**，包名以 `@user/` 开头（如 `@user/data-base`、`@user/data-system`）。它是引擎面向游戏的二次封装，改动这里相当于扩展引擎；
- `packages/`：**核心引擎包**，包名以 `@motajs/` 开头（如 `@motajs/common`；[自定义事件](./events.md)里 `BuiltInFunction` 来自的 `@motajs/anon-tokyo` 也在这一层，它负责解释执行事件脚本）。它由引擎作者维护，一般不需要改。

依赖方向是单向的：`src` → `packages-user` → `packages`。也就是说，`src` 可以引用 `@user/*` 与 `@motajs/*`，`packages-user` 只能引用 `@motajs/*`，反过来不行。所以看到示例里 `import ... from '@user/xxx'` 或 `'@motajs/xxx'`，照抄即可——这些包都已随项目安装好，不需要你手动创建。

## src/data：数据端

凡是「游戏世界里发生了什么」——勇士剩多少血、怪物怎么被打、地图如何读取——都由 `src/data` 里的代码决定。它是本教程后续的重点，常见子目录：

- `src/data/enemy/`：怪物相关逻辑，如特殊属性（`special.ts`）、光环（`aura.ts`）、伤害计算（`calculator.ts`）等；
- `src/data/event/`：地图事件的内建函数；
- `src/data/hero/`：勇士移动、通行性等实现；
- `src/data/hook/`：数据端内置钩子的实现与注册（见[钩子](./hooks.md)）；
- `src/data/loader/`、`src/data/plugin/`、`src/data/replay/`：加载、数据端插件、录像指令等。

数据端的入口是 `entry.ts`，它负责装配并创建数据端主对象 `state`；`initialize.ts` 中的 `MainDataPlugin` 则承担主要的初始化工作。你通常不需要改这两个文件，但值得知道「一切是从这里搭起来的」。

## src/client：渲染端

凡是「玩家看到什么、听到什么、点了什么」——画面、音效、特效、设置与界面——都由 `src/client` 负责。常见子目录：

- `src/client/config.ts`：渲染端业务配置表（默认战斗音效与动画、显伤配色、快捷道具顺序）；
- `src/client/hook/`：客户端响应钩子（战斗演出、道具反馈、地图显伤、切层、自动存档）；
- `src/client/event/` 与 `src/client/effect/`：客户端内建事件以及幕布、闪屏、震屏、视口与立绘控制器；
- `src/client/misc/`：系统设置、音频音量、快捷键与录像回退辅助；
- `src/client/plugin/`：渲染端插件（如光照、商店界面）；
- `src/client/ui/`：全部内置界面（状态栏、怪物手册、标题页、存档页等）；
- `src/client/entry.ts` 与 `src/client/initialize.ts`：渲染端入口与主插件（一般不需要改）。

两侧如何分工、各自负责什么，见[数据端与渲染端](./data-vs-render.md)与[客户端总览](./client-overview.md)。

## public/content 与 src/content：内容层

游戏的内容数据和内容脚本分成两个位置存放：

- **`public/content/`**（配置数据，主要在可视化编辑器内修改）：
    - `core.jsonc`：核心配置，如游戏标题、勇士初始属性、商店、难度与升级配置；
    - `enemy.jsonc`、`item.jsonc`、`tile.jsonc`：怪物、道具、图块定义；
    - `maps/`：楼层地图与楼层列表；
    - `events/`：可视化编排的公共事件；
    - `images/`、`audio/`、`fonts/`、`animates/`：贴图、音频、字体与动画素材。
- **`src/content/`**（内容层代码脚本，支持开发期热重载）：
    - `item.ts`：宝石、血瓶、永久与消耗道具的效果实现（见[道具效果](./item-effects.md)）；
    - `event.ts`：供事件积木查表的表达式与函数型自定义事件（见[事件表达式与函数事件](./event-scripts.md)）。

`public/content/` 里的 `.jsonc` 文件主要通过可视化编辑器修改；了解其中 `num`、`id` 等字段的含义，有助于在代码里正确定位它们（例如配合 `state.tileStore` 换算图块数字）。

## 其余文件与目录（通常不用改）

下面这些文件各有职责，但绝大多数需求都碰不到它们，知道它们在哪、干什么就够了：

- `src/constant.ts`：底层核心常量（如 `CORE_URL`、`HERO_FACE`、`RENDER_CANVAS`），一般不动；
- `src/dataEntry.ts`：纯数据端构建入口，仅在 Node 录像验证时运行；
- `src/bootstrap.ts`：浏览器启动入口，创建渲染端主对象并打开加载界面；
- `src/editor/`：内置可视化编辑器的项目适配层，一般不动；
- `src/dev/`：开发期热重载接入代码，一般不动；
- `src/package.json`：入口包的依赖声明；
- `src/styles.less`：全局样式。

## 该不该改

把上面几节收成一张表，动手前对照一下：

| 路径                      | 用途                   | 是否通常需要改动             |
| ------------------------- | ---------------------- | ---------------------------- |
| `src/data/`               | 数据端逻辑与结果       | 是，本教程重点               |
| `src/client/`             | 渲染端音画、设置与界面 | 视需求，表现与设置类需求会改 |
| `src/content/`            | 道具效果与事件脚本     | 是，自定义道具/表达式时改    |
| `public/content/`         | 地图、实体与素材配置   | 主要在可视化编辑器内修改     |
| `src/constant.ts`         | 底层核心常量           | 否，一般不动                 |
| `src/dataEntry.ts`        | 纯数据端构建入口       | 否，一般不动                 |
| `src/bootstrap.ts`        | 浏览器启动入口         | 否，一般不动                 |
| `src/editor/`、`src/dev/` | 编辑器适配与热重载     | 否，一般不动                 |
| `src/package.json`        | 入口包依赖声明         | 否，一般不动                 |
| `src/styles.less`         | 全局样式               | 否，一般不动                 |

想先补齐读写这些文件所需的语法与类型知识，见[代码基础](./code-basics.md)。
