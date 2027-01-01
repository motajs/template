# 任务路由表

当 AI Agent 收到用户的改塔或开发需求时，先查下表快速定位**该读哪些文件、改哪里、调哪些接口、跑什么验证**，避免在 16 个包之间盲目翻找。

## 玩法与内容需求路由

| 用户需求                         | 首选改动位置                                                                                                                                                     | 关键参考文档 / 接口                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 设计魔塔地图结构或规划数值平衡   | **先询问用户是否使用 `ginka-mota-generator` 造塔 Skill**                                                                                                         | [魔塔地图与数值设计参考](./game-design-reference.md)                                                            |
| 新增或修改道具使用效果           | `src/content/item.ts`（`item${num.padStart(3, '0')}`）                                                                                                           | [道具效果](../intermediate/item-effects.md)                                                                     |
| 新增事件表达式或函数事件         | `src/content/event.ts`                                                                                                                                           | [事件表达式与函数事件](../intermediate/event-scripts.md)                                                        |
| 新增内置可视化事件指令           | `src/data/event/` 或 `src/client/event/` + `src/editor/eventCommands.ts`                                                                                         | [自定义事件](../intermediate/events.md)、[客户端事件与画面特效](../intermediate/client-events-and-effects.md)   |
| 新增怪物特殊属性（特技）         | `src/data/enemy/special.ts`、`calculator.ts`、`aura.ts`                                                                                                          | [怪物特殊属性](../intermediate/enemy-specials.md)、[伤害计算](../intermediate/enemy-calculator.md)              |
| 修改伤害公式、临界或地图显伤     | `src/data/enemy/calculator.ts`、`src/client/hook/damage.ts`                                                                                                      | [伤害计算](../intermediate/enemy-calculator.md)、[客户端钩子与显伤](../intermediate/client-hooks-and-damage.md) |
| 新增勇士属性                     | `packages-user/data-common/src/types.ts`、`data-state/src/shared.ts`、`public/content/core.jsonc`、`src/data/enemy/calculator.ts`、`src/client/ui/statusBar.tsx` | [新增勇士属性](../advanced/ii/adding-hero-attribute.md)                                                         |
| 新增怪物属性                     | `packages-user/data-common/src/types.ts`、`public/content/{defaults/,}enemy.jsonc`、`src/data/enemy/calculator.ts`、`src/client/ui/{enemyOne,bookDetail}.tsx`    | [新增怪物属性](../advanced/ii/adding-enemy-attribute.md)                                                        |
| 新增商店、难度选择、经验升级配置 | `public/content/core.jsonc`（或通过编辑器「配置」面板）                                                                                                          | [全局与玩法配置](../beginner/game-config.md)                                                                    |

## 系统与客户端扩展路由

| 用户需求                             | 首选改动位置                                                                                         | 关键参考文档 / 接口                                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 新增独立玩法系统（带状态与存档）     | `src/data/plugin/<name>/` + 注册进 `src/data/plugin/list.ts`                                         | [插件系统](../advanced/i/plugin-system.md)、[可存档内容](../advanced/i/saveable-content.md)                                       |
| 新增客户端扩展、后处理或配套 UI      | `src/client/plugin/<name>/` + 注册进 `src/client/plugin/list.ts`                                     | [渲染端插件](../advanced/i/client-plugins.md)                                                                                     |
| 新增可录像回放的玩家操作             | `packages-user/data-common/src/replay/types.ts`（追加 `ReplayCode`）+ `src/data/replay/commands.ts`  | [自定义录像指令](../advanced/ii/custom-replay-command.md)、[录像一致性](../advanced/i/replay-consistency.md)                      |
| 修改自动寻路通行性、代价或瞬移       | `src/data/path/`                                                                                     | [自动寻路](../advanced/ii/pathfinding.md)、[通行性谓词与寻路原理](../advanced/iii/passability-and-pathfinding.md)                 |
| 修改音频播放、BGM 切换或音量设置     | `src/client/misc/`、`src/client/event/`、`public/content/audio/`                                     | [音频与音效](../intermediate/audio.md)                                                                                            |
| 新增系统设置项或微调内置 UI 布局     | `src/client/misc/setting.ts`、`src/client/ui/`、`src/client/viewport.ts`                             | [系统设置与界面改造](../intermediate/settings-and-ui-customization.md)、[自动布局系统](../render-guide/advanced/layout-system.md)、[视口适配与双布局](../advanced/ii/viewport-and-layout.md) |
| 从零开发复杂自定义画布 UI 组件       | `src/client/ui/<name>.tsx` + 注册 `GameUI`                                                           | [自动布局系统](../render-guide/advanced/layout-system.md)（`<row>`/`<column>`/`<grid>`、`size` 简写、纯函数）、[渲染指南](../render-guide/) |
| 调整图块缩放、覆盖层或 WebGL2 后处理 | `src/client/plugin/`、`state.mainMapRenderer`                                                        | [地图渲染器与扩展](../advanced/ii/map-renderer-and-extensions.md)                                                                 |
| 修改存读档、全局存储或回放回退       | `state.save`、`src/client/misc/replayRewind.ts`、`src/client/ui/replayVerify.tsx`                    | [存读档与录像回放](../advanced/ii/save-and-replay-ui.md)                                                                          |
| 调整开发期内容 HMR 或构建/源码包     | `src/dev/hotReload.ts`、`script/build-game.ts`、`script/build-resource.ts`、`script/build-source.ts` | [客户端架构与热重载](../advanced/iii/client-architecture.md)、[素材管理与自动元件](../advanced/ii/materials-and-autotile.md)      |

## 常用校验命令

修改完成后，按涉及范围运行以下最小验证集：

```bash
# 类型检查（涉及任意 .ts / .tsx 改动必跑）
pnpm check:type

# 单元测试（涉及数据端、战斗、存档、录像、脚本改动必跑）
pnpm test:ci

# 循环依赖检测（新增模块或跨目录 import 时跑）
pnpm check:circular

# 完整生产构建验证（涉及打包、资源清单或入口改动时跑）
pnpm run build:game
```

涉及无头数据端逻辑（战斗、事件、录像、存档）时，优先补一个针对性的 Vitest 用例验证，确保录像回放结果一致。
