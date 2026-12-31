# 素材管理与自动元件

在魔塔里，图片素材并不是简单地 `new Image()` 后直接画到画布上：WebGL2 地图渲染器需要把成百上千张图块、动画帧、自动元件和外部图集打包进统一的纹理图集（Texture Atlas），并维护图块数字到贴图区域的映射；打包发布时，构建脚本还要按清单裁剪未使用的素材并压缩字体。本篇讲解客户端的素材管理体系（`ITextureManager`）、自动元件拼接规则（`IAutotileProcessor`）以及构建期素材处理流程。

## 素材管理器的五类注册入口

`state.materials`（`ITextureManager`）是客户端统一的贴图与图集入口，位于 `@user/client-base`。它把不同排布格式的图片统一转成可帧动画化的素材数据（`IMaterialFramedData`）：

| 方法            | 适用素材格式                 | 典型用途                         |
| --------------- | ---------------------------- | -------------------------------- |
| `addGrid`       | 按固定行列切分的网格图       | 地形、道具、通用静态图块         |
| `addRowAnimate` | 按行排列、每行多帧的序列帧图 | 怪物、NPC、门、火焰等动画图块    |
| `addAutotile`   | 2×3 或 3×4 排布的自动元件图  | 墙壁、水面、岩浆、草地边缘拼接   |
| `addTileset`    | 外部整张图块集（Tileset）    | 地图编辑器导入的大型场景图集     |
| `addImage`      | 独立单张图片（带别名 alias） | 状态栏图标、立绘、界面皮肤、背景 |

在 `src/client/loader.ts`（`ClientLoaderHook`）中，引擎会依据 `public/content/material/` 下的配置与 `.list.jsonc` 清单自动完成上述注册；业务代码最常用的是按别名读取图片，或在自定义插件中动态追加素材：

```ts
import { IClientCore } from '@user/client-modules';

/** 读取已注册的界面图标，用于状态栏或自定义组件 */
export function getStatusIcon(state: IClientCore, alias: string) {
    // 别名一般与 public/content/images/ 中的文件名一致
    return state.materials.getImageByAlias(alias);
}
```

## 图集打包与追踪数据

WebGL2 实例化地图渲染器无法在一帧内绑定上百张零散纹理，因此 `ITextureManager` 内部通过 `IAssetBuilder` 将已注册图块打包为若干张图集纹理，并暴露为 `state.materials.trackedAsset`（`ITrackedAssetData`）。

```mermaid
flowchart LR
    A["addGrid / addRowAnimate<br/>addAutotile / addTileset"] --> B["ITextureManager<br/>素材注册表"]
    B --> C["buildAssets<br/>IAssetBuilder 打包"]
    C --> D["trackedAsset<br/>ITrackedAssetData"]
    D --> E["mainMapRenderer<br/>useAsset 绑定"]
```

在扩展地图渲染或制作自定义特效时，需要留意两个与图集强相关的机制：

- **Tileset 编号预留**：`IClientCoreConfig` 中的 `tilesetReserve` 与 `tilesetUnit` 决定了普通图块编号区间与每个 Tileset 占用的槽位数，修改这两个常量会改变外部图块集对应的图块数字映射，切勿在已有地图的工程中随意调整。
- **缓存与按需重建**：`cacheTileset` 和 `cacheAutotile` 会把高频图块预先切分缓存；如果你在游戏运行期间动态向 `materials` 新增图块并交给地图覆盖层使用，应尽量在 `afterLoad` 阶段一次性注册并完成 `buildAssets`，避免在战斗或走路帧里触发整张图集重建。

## 自动元件与邻接拼接

自动元件（Autotile）允许作者只画一小张模板图，引擎在渲染时根据上下左右及四个对角相邻格子是否为同类图块，自动把 1 个格子拆成 4 个象限子块拼出平滑的边界与拐角。

`@user/client-base` 支持两种标准 RPG Maker 自动元件版式（`AutotileType`）：

| 枚举值                  | 模板排布    | 说明                                             |
| ----------------------- | ----------- | ------------------------------------------------ |
| `AutotileType.Small2x3` | 2 列 × 3 行 | 精简版（经典 RMXP 风格拆分，尺寸紧凑）           |
| `AutotileType.Big3x4`   | 3 列 × 4 行 | 标准完整版（支持内角与外角独立纹理，表现更精细） |

邻接关系由 `AutotileConnection` 位掩码描述，地图渲染器内部的 `renderer.autotile`（`IAutotileProcessor`）在生成静态分块顶点数据时，会自动查询当前图层的 8 邻域并计算四个象限的纹理偏移。当某个自动元件被改写或相邻格子发生变化时，渲染器会同时把周围受影响的格子一并标脏重算，不需要手动刷新邻居。

如果你需要在自定义工具或预览组件中判断两格自动元件是否连通，优先复用地图像素的同类判定规则，避免为每一种变体单独拆出静态图块。

## 构建期素材打包与裁剪

开发模式下，Vite 直接从 `public/content/` 提供原始 `.jsonc`、图片、音频和字体文件；执行生产构建（`pnpm build`）时，`script/build-resource.ts` 中的 `buildContent` 会对 `public/content/` 做四项自动化处理，再写入构建输出目录：

1. **按 `.list.jsonc` 清单裁剪**：除根目录和 `defaults/` 目录外，凡是子目录下存在 `.list.jsonc` 清单文件，只有完整文件名或去扩展名主文件名出现在清单里的文件才会被打包（`.list.jsonc` 本身始终保留并压缩输出）。未登记在清单里的废弃素材不会打进最终产物。
2. **剔除编辑器 Schema**：`.schema.jsonc`、`*.schema.jsonc`、`.schema.json` 等仅服务于编辑器的模式定义文件会自动跳过。
3. **压缩 `.jsonc`**：`minifyJSONC` 会按行去掉 `//` 注释并将内容压缩为单行纯 JSON，减小加载体积。
4. **字体字形子集化**：扫描工程文本收集已使用字符，通过 `fontmin` 对 `.ttf`、`.otf`、`.woff`、`.woff2` 字体做字形子集化；若某个字体文件子集化失败，脚本会打印提示并自动降级为原样拷贝，不中断构建。

```mermaid
flowchart TD
    A["public/content/"] --> B{"是否 .schema.*"}
    B -- 是 --> C["跳过不输出"]
    B -- 否 --> D{"子目录有 .list.jsonc<br/>且非 defaults?"}
    D -- 不在清单 --> C
    D -- 在清单或无清单 --> E{"文件类型"}
    E -- ".jsonc" --> F["minifyJSONC<br/>去注释压缩"]
    E -- "字体文件" --> G["fontmin 子集化<br/>失败则原样拷贝"]
    E -- "图片 / 音频等" --> H["原样拷贝"]
```

## 边界与注意

- **新增素材后别忘登记清单**：把新图片、音频或自动元件放进 `public/content/` 子目录后，如果该目录存在 `.list.jsonc`，必须把文件名登记进去（推荐直接通过内置编辑器导入），否则开发模式能手动加载、打包构建后会被自动裁掉。
- **不要在 `defaults/` 目录放废弃大文件**：`defaults/` 目录被硬编码为全量输出，不参与 `.list.jsonc` 过滤。
- **动态文本字符与字体子集化**：如果游戏在运行期会动态拼出某些未在静态剧情与配置里出现过的生僻字，并且依赖自定义字体展示，需把这些字符放进配置或保留系统回退字体，避免字形子集化后缺字。
- **在 `afterLoad` 之前不要读取素材**：`state.materials` 在 `awake` 阶段尚未完成加载，获取到的图片对象会是 `null`；所有素材读取逻辑应放在插件的 `afterLoad` 或已挂载的界面组件里。

返回[高级 II 导览](./index.md)。
