# 渲染端插件

数据端插件只管状态、规则与计算；当一个功能同时需要画面表现、地图后处理、自定义 UI 或客户端事件指令时，就需要把它拆出渲染端部分，做成渲染端插件。渲染端插件与数据端插件共享同一套三阶段生命周期和拓扑排序机制，但运行在更外层的 `IClientCore` 上，可以安全访问地图渲染器、素材管理器、音频、对话框和 UI 控制器。

阅读本篇前，建议先读完[插件系统](./plugin-system.md)和[客户端总览](../../intermediate/client-overview.md)。

## 数据端与渲染端插件的分工

两类插件在运行时由同一个主对象托管（`ClientCore` 继承自 `CoreState`），但职责边界非常明确：

| 维度       | 数据端插件（`IDataPluginDefine`）      | 渲染端插件（`IClientPluginDefine`）       |
| ---------- | -------------------------------------- | ----------------------------------------- |
| 宿主对象   | `ICoreState`                           | `IClientCore`                             |
| 可声明依赖 | `dataDeps`（仅限数据端插件）           | `dataDeps` 与 `clientDeps`（两端均可）    |
| 录像验证   | 会完整运行                             | 不运行（无头校验只实例化数据端）          |
| 典型职责   | 数值规则、存档状态、数据事件、录像指令 | 后处理特效、UI 弹窗、音频、客户端事件指令 |
| 注册位置   | `src/data/plugin/list.ts`              | `src/client/plugin/list.ts`               |

这条分工意味着：玩法状态与不依赖玩家新输入的规则联动必须留在数据端插件里；渲染端插件负责「把状态画出来」「保存纯视觉状态（例如光照配置）」，以及把玩家在界面上的操作转成对**数据端可录像回放接口**的调用。

## 生命周期与依赖顺序

`ClientCore` 在执行 `awake`、`initialize`、`afterLoad` 三个阶段时，都会先调用 `super` 完成全部数据端插件的同一阶段，再按拓扑序执行所有渲染端插件。这意味着渲染端插件在任意阶段里，都能放心读取数据端插件在该阶段注册好的对象。

```mermaid
flowchart TD
    A["CoreState.awake<br/>数据插件同步初始化"] --> B["注册渲染端内置存档<br/>hero-render / weather"]
    B --> C["渲染插件 awake<br/>按 clientDeps 拓扑序"]
    C --> D["CoreState.initialize<br/>数据插件异步初始化"]
    D --> E["渲染插件 initialize<br/>按 clientDeps 拓扑序"]
    E --> F["资源加载完成<br/>CoreState.afterLoad"]
    F --> G["渲染插件 afterLoad<br/>按 clientDeps 拓扑序"]
```

需要注意两点顺序约束：

- **渲染端内置存档项的注册时机**：`ClientCore.awake()` 会在 `super.awake()` 之后立即注册 `hero-render` 和 `weather`，随后再依次执行渲染端插件的 `awake()`。因此在渲染端插件 `awake()` 中调用 `state.addSaveableContent(...)` 注册的视觉存档项，在读档时一定排在数据端 `@system/hero`（含切层）之后恢复，不会被切层逻辑意外清空。
- **循环与缺失依赖的处理**：构造 `ClientCore` 时会按 `clientDeps` 建图排序。若存在循环依赖，所有位于环上的渲染端插件都不会进入初始化，并输出错误日志；若依赖了未注册的插件 ID，也会报错，但自身仍会按剩余依赖继续排序。

## 接口结构

渲染端插件实现 `@user/client-modules` 导出的 `IClientPluginDefine`：

```ts
export interface IClientPluginDefine extends IPluginBase {
    /** 依赖的数据端插件 ID 列表 */
    readonly dataDeps: readonly string[];
    /** 依赖的渲染端插件 ID 列表，不允许循环依赖 */
    readonly clientDeps: readonly string[];

    awake(
        state: IClientCore,
        dataDeps: IDataPlugin<IDataPluginDefine>[],
        clientDeps: IClientPlugin<IClientPluginDefine>[]
    ): void;

    initialize(
        state: IClientCore,
        dataDeps: IDataPlugin<IDataPluginDefine>[],
        clientDeps: IClientPlugin<IClientPluginDefine>[]
    ): Promise<void>;

    afterLoad(
        state: IClientCore,
        dataDeps: IDataPlugin<IDataPluginDefine>[],
        clientDeps: IClientPlugin<IClientPluginDefine>[]
    ): Promise<void>;
}
```

三个阶段的分工与数据端插件一致：

- **`awake`**：同步执行。适合注册加载器钩子、客户端事件、地图后处理、可存档视觉状态以及重置钩子（`state.reseter.addResetHook`）。此时资源尚未加载，不能读取图片、地图或内容配置。
- **`initialize`**：异步执行，资源加载前调用。适合准备异步依赖或读取客户端局部持久化信息；该阶段会阻塞后续依赖此插件的渲染端插件。
- **`afterLoad`**：异步执行，全部资源与内容配置加载完成后调用。适合读取 `state.materials`、`state.loader.getCoreConfig('client')` 或绑定依赖素材与楼层的渲染扩展。

## 内置渲染端插件示例

样板在 `src/client/plugin/list.ts` 中默认导出了两个渲染端插件，它们展示了最常见的两类用法：

1. **配套数据端插件**（`ClientShopPlugin`）：位于 `src/client/plugin/shop/plugin.ts`。它通过 `dataDeps` 依赖数据端的商店插件，把「打开商店界面」这类客户端事件与 UI 弹窗接到数据端 `ShopSystem` 上，实现数据与界面解耦。
2. **纯渲染扩展**（`ClientLightPlugin`）：位于 `src/client/plugin/light/plugin.ts`。它不需要独立的数据端玩法逻辑，直接在 `awake` 中完成四件事：
    - 注册 5 个内置光照事件指令，供可视化事件编辑器直接调用；
    - 通过 `state.addSaveableContent('client-light', ...)` 让光源状态随存档保存与恢复；
    - 通过 `state.mainMapRenderer.addPostEffect(effect, LIGHT_POST_EFFECT_PRIORITY)`（优先级 `200`）向地图渲染器挂接 WebGL2 光照后处理；
    - 通过 `state.reseter.addResetHook(...)` 在新开游戏或重置状态时清空场景光源。

除用户插件列表外，`src/client/entry.ts` 会自动把 `MainClientPlugin` 放在 `clientPlugins` 数组首位，负责初始化视口适配、默认按键、设置系统、客户端事件、显伤与界面场景。用户自定义插件如果依赖主插件初始化出的控制器（例如 `screenEffect` 或 `viewportController`），可以直接在 `clientDeps` 中声明依赖 `MAIN_CLIENT_PLUGIN_ID`。

## 编写与注册自定义渲染端插件

下面的示例实现一个「楼层标题横幅提醒」渲染端插件：在 `awake` 中挂接位置钩子与重置钩子，在 `afterLoad` 中读取配置，并把实例挂到插件列表中。

```ts
import { IClientCore, IClientPluginDefine } from '@user/client-modules';
import { IHeroLocationHooks } from '@user/data-base';
import { MAIN_CLIENT_PLUGIN_ID } from '@/client/constant';

export const FLOOR_BANNER_PLUGIN_ID = '@user/floor-banner';

export class FloorBannerPlugin implements IClientPluginDefine {
    readonly id = FLOOR_BANNER_PLUGIN_ID;
    readonly dataDeps: readonly string[] = [];
    // 依赖主客户端插件，确保事件与主界面控制器已完成装配
    readonly clientDeps: readonly string[] = [MAIN_CLIENT_PLUGIN_ID];

    private lastFloorId: string | null = null;
    private locationHook: IHeroLocationHooks | null = null;

    awake(state: IClientCore): void {
        // 注册重置钩子：回到标题或新开游戏时清空记录
        state.reseter.addResetHook({
            onReset: () => {
                this.lastFloorId = null;
            }
        });
    }

    async initialize(): Promise<void> {
        // 本插件无需资源加载前的异步准备
    }

    async afterLoad(state: IClientCore): Promise<void> {
        // 资源就绪后监听切层，在顶部弹出进入楼层提示
        this.locationHook = {
            onSetFloor: map => {
                if (!map) return;
                if (this.lastFloorId === map.id) return;
                this.lastFloorId = map.id;
                state.emitTip(`进入 ${map.title}`);
            }
        };
        state.hero.location.addHook(this.locationHook);
    }
}
```

把插件加入 `src/client/plugin/list.ts` 即可生效：

```ts
import { IClientPluginDefine } from '@user/client-modules';
import { ClientLightPlugin } from './light';
import { ClientShopPlugin } from './shop';
import { FloorBannerPlugin } from './floorBanner';

export const clientPlugins: IClientPluginDefine[] = [
    new ClientShopPlugin(),
    new ClientLightPlugin(),
    new FloorBannerPlugin()
];
```

其他模块若需要读取已注册的渲染端插件实例，调用 `state.getClientPlugin<FloorBannerPlugin>(FLOOR_BANNER_PLUGIN_ID)`，再从返回对象的 `.plugin` 字段取出插件实例即可。

## 边界与注意

- **修改玩法数据必须经过数据端的可录像回放接口**：渲染端插件（例如商店弹窗、自定义交互界面）可以响应玩家操作去触发玩法数据变更，但必须调用数据端已接入录像记录的接口（或自定义录像指令），不要在客户端回调或客户端钩子里直接绕过录像修改战斗、属性、道具或事件分支；因为无头录像校验不加载 `IClientPluginDefine`，直接改动或依赖客户端钩子的规则联动在校验时都不会执行。
- **渲染端插件的状态重置不要遗漏**：新开游戏、读档失败回退标题或录像重播前都会触发 `state.reseter`。持有本地缓存或视觉特效的插件，务必在 `awake` 中注册 `reseter.addResetHook` 并在重置时清理。
- **避免修改插件数组里的内置顺序**：`src/client/entry.ts` 默认将 `MainClientPlugin` 放在首位；自定义插件应当统一追加到 `src/client/plugin/list.ts`，依赖关系显式写在 `clientDeps` 与 `dataDeps` 中。
- **深度自定义 UI 界面时的取舍**：如果插件只需要弹窗提示、复用内置 `GameUI` 或注册地图后处理，按本篇即可完成；若要从零手写复杂的 TSX 画布组件，可再查阅[渲染指南](../../render-guide/)（该部分面向底层渲染机制，学习门槛较高，不打算深度定制界面时可直接交给 AI Agent 实现）。

返回[高级 I 导览](./index.md)。
