# Content 与加载系统接口缺口记录

本文档记录在对照 `public/project/` 检查 `src/content/` 数据并编写 `src/` 加载与装配逻辑过程中，发现的类型定义与接口设计缺口。

---

## 1. `core.jsonc` 缺失内容（对照 `public/project/data.js`）

`ICoreStateCoreConfig`（`packages-user/data-state/src/common.ts`）与 `src/content/core.jsonc` 目前仅补充了 `init.hero.attribute.hpmax`，以下旧版配置尚未有对应接口：

1. `main.levelChoose`：难度选择列表（难度名称、代号、颜色、前置动作）。
2. `firstData.levelUp`：升级配置表（每级所需经验、称号、是否清空经验、升级动作）。
3. `values`：全局数值表（如 `lavaDamage`、`poisonDamage`、`weakValue`、`redGem`、`blueGem`、`greenGem`、`redPotion`、`bluePotion`、`yellowPotion`、`greenPotion`、`breakArmor`、`counterAttack`、`purify`、`hatred`、`animateSpeed`、`floorChangeTime` 等）。
4. `flags.statusBarItems`：状态栏显示项开关列表。
5. `main.styles`：全局样式配置（`floorChangingStyle`、`statusBarColor`、`borderColor`、`selectColor`、`font`）。

---

## 2. `enemy.jsonc` 缺失内容（对照 `public/project/enemys.js`）

`IEnemyRawData`（`packages-user/data-common/src/store/types.ts`）及 `src/content/enemy.jsonc` 暂时无法补全以下字段：

1. `notBomb`：是否不可被炸弹/圣锤击杀。
2. `bigImage`：大怪物贴图配置。
3. `faceIds`：多朝向怪物图块映射（如 `bearDown` / `bearLeft` / `bearRight` / `bearUp`）。

---

## 3. 地图接口与额外字段

- `IMapRawData`（`packages-user/data-common/src/store/types.ts`）与 `GameMap`（`packages-user/data-base/src/map/gameMap.ts`）已补充 `title` 等基础字段，但 `GameMap` / `IGameMap` 上尚未消费或暴露 `name`、`canFlyTo`、`canFlyFrom`、`canUseQuickShop`、`cannotViewMap`、`defaultGround`、`ratio`、`bgm`、`images`、`weather` 等楼层运行期属性。

---

## 4. 渲染端资源列表类型定义缺口（`.list.jsonc`）

1. **`IClientTextureListConfig`（`packages-user/client-modules/src/common.ts`）无法表达现有纹理需求**：
   - 缺少 `Autotile` 类型的配置字段（`identifier: number` 与 `autotileType: AutotileType`），`TextureReadType` 与 `TextureUsage` 中也无对应枚举值。
   - 缺少 `Tileset` 类型的配置字段（`identifier: IIndexedIdentifier`、`cellWidth`、`cellHeight`）。
   - 缺少将单张大图（如 `icons.png`）按网格切分并批量注册为具名图片别名（如 `icon-hp.png`、`icon-book.png`）的配置结构。
   - 目前 `src/content/texture/.list.jsonc` 保留了原有的 `{ textures: [...] }` 结构并在 `src/client/loader.ts` 中兼容解析。
2. **`animation/.list.jsonc` 与 `font/.list.jsonc` 缺少类型定义与运行时管理器**：
   - `packages-user/client-modules/src/common.ts` 中未定义动画列表与字体列表的配置接口。
   - `IClientBase` 上目前没有对应的动画资源管理器或字体加载注册入口，因此 `src/client/loader.ts` 暂未加载 `animation/` 与 `font/` 下的资源。
3. **`tile.jsonc` 缺少 `translucence` 字段**：
   - `ITileRawData`（`packages-user/data-common/src/store/types.ts`）声明了 `translucence: boolean`，但 `src/content/tile.jsonc` 与 `src/content/defaults/tile.jsonc` 中尚未包含该字段。
