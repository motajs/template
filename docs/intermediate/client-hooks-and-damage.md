# 客户端钩子与显伤

数据端在战斗、获得道具、使用道具、切换楼层或属性变化时，只负责把数值和地图算对，不直接画动画、不播音效、也不改界面。所有「数据一变，画面和声音跟着响应」的逻辑，都集中在 `src/client/hook/` 里通过钩子实现。这一篇讲内置客户端钩子的分工，以及怎么修改战斗演出、道具反馈和地图显伤。

## 客户端钩子模型

客户端启动加载完成后，`src/client/hook/initialize.ts` 中的 `initializeClientHooks(state)` 会统一挂载六组业务钩子：

```mermaid
flowchart LR
    D[数据端事件<br/>战斗 / 道具 / 切层] --> H1[ClientCombatHooks<br/>战斗动画与音效]
    D --> H2[ClientHeroItemHooks<br/>道具音效与弹窗]
    D --> H3[ClientFloorChangeHooks<br/>切层过渡与 BGM]
    D --> H4[ClientMapDamageDisplay<br/>地图显伤与临界]
    D --> H5[ClientFgBlurHooks<br/>前景自动虚化]
    D --> H6[ClientAutosaveHooks<br/>自动存档]
```

与[钩子](./hooks.md)里的数据端钩子一样，如果你不怎么懂代码，优先直接改 `src/client/config.ts` 的配置表或微调 `src/client/hook/` 里已有的类；确实需要独立扩展时再新增钩子类并在 `initializeClientHooks` 中挂接。

## 通过 config.ts 调整常见表现

很多高频视觉和声音调整不需要动钩子逻辑，直接修改 `src/client/config.ts` 即可生效：

| 配置项                                                      | 作用                                                           |
| ----------------------------------------------------------- | -------------------------------------------------------------- |
| `DEFAULT_COMBAT_ANIMATION` / `DEFAULT_COMBAT_SOUND`         | 未装备自定义动画武器时的默认战斗特效与音效                     |
| `DEFAULT_MAP_DAMAGE_ANIMATION` / `DEFAULT_MAP_DAMAGE_SOUND` | 触发领域/激光/夹击等地图伤害时的默认特效与音效                 |
| `GEM_ITEM_IDS` / `POTION_ITEM_IDS`                          | 决定哪些道具拾取时播宝石音效或回血音效                         |
| `ITEM_USE_SOUNDS`                                           | 各类主动道具使用时播放的音效映射表                             |
| `DEFAULT_DAMAGE_COLOR_CONFIG`                               | 怪物伤害显伤颜色分档（无伤、负伤、1/3 血、2/3 血、致命）       |
| `DEFAULT_ITEM_DETAIL_COLOR_CONFIG`                          | 宝石、血瓶与装备加成显伤的各属性文字颜色                       |
| `ITEM_DETAIL_ATTR_KEYS`                                     | 参与道具显伤统计与堆叠顺序的勇士属性列表                       |
| `defaultEnemyDamageSuffixResolver`                          | 怪物伤害右侧的特殊属性符号后缀（自爆 `+`、退化 `-`、吸血 `^`） |
| `FG_BLUR_ALPHA` / `FG_EVENT_BLUR_ALPHA`                     | 勇士走到前景下方或事件格重叠时的前景虚化不透明度               |

### 自定义怪物显伤后缀符号

如果你新增了一个危险的自定义特殊属性（例如编号 `40` 的「诅咒」），希望在地图上直接给带该属性的怪物伤害后面加一个 `*` 符号提醒玩家，改 `defaultEnemyDamageSuffixResolver` 即可。

**目标**：当怪物拥有 40 号特殊属性时，在地图怪物伤害数字后面追加 `*`。

**改哪里**：打开 `src/client/config.ts`，找到 `defaultEnemyDamageSuffixResolver`。

**复制什么**：在函数返回前补充一行判断：

```ts
export function defaultEnemyDamageSuffixResolver(
    enemy: IReadonlyEnemy<IEnemyAttr>
): string {
    let suffix = '';
    if (enemy.hasSpecial(17)) suffix += '+';
    if (enemy.hasSpecial(19)) suffix += '-';
    if (enemy.hasSpecial(9)) suffix += '^';
    // 新增：40 号自定义特殊属性在伤害末尾标 *
    if (enemy.hasSpecial(40)) suffix += '*';
    return suffix;
}
```

**改什么**：把特殊属性编号 `40` 和符号 `'*'` 换成你自己的约定。

**怎么验证**：在编辑器中给某只怪物加上 40 号特殊属性，进入游戏查看地图显伤，该怪物左下角的伤害数字末尾会出现 `*`。

### 调整伤害颜色分档与道具显伤

想改怪物伤害颜色阈值（例如希望伤害低于四分之一血显示白色、低于一半显示黄色），直接改 `src/client/config.ts` 中的 `DEFAULT_DAMAGE_COLOR_CONFIG.tiers`（按 `ratio` 升序排列，命中第一个满足 `damage < heroHp * ratio` 的条目）：

```ts
export const DEFAULT_DAMAGE_COLOR_CONFIG: IDamageColorConfig = {
    fatal: '#ff2222',
    negative: '#77ff77',
    zero: '#22ff22',
    tiers: [
        { ratio: 0.25, color: '#ffffff' },
        { ratio: 0.5, color: '#ffff44' },
        { ratio: 1, color: '#ff9933' }
    ],
    overflow: '#ff2222'
};
```

如果你在[新增勇士属性](../advanced/ii/adding-hero-attribute.md)里加了新数值属性，并希望宝石或装备在地图上显示这个属性的加成，把属性名加进 `ITEM_DETAIL_ATTR_KEYS` 并在 `DEFAULT_ITEM_DETAIL_COLOR_CONFIG.attributes` 中配好颜色即可。

## 自定义道具与战斗表现钩子

当配置表满足不了需求（例如使用某个自定义永久道具时打开自己的界面，或在战胜特定 Boss 后触发一次闪屏与祝贺音效），可以直接扩展 `src/client/hook/item.ts` 或 `src/client/hook/combat.ts`。

### 永久道具打开自定义界面

`src/content/item.ts` 里的 `book`（怪物手册）和 `fly`（楼层传送器）只写 `canUse`，真正打开界面是在 `src/client/hook/item.ts` 的 `ClientHeroItemHooks.onUseItem` 里完成的：

```ts
// src/client/hook/item.ts
    onUseItem(num: number): void {
        const state = this.state;
        const id = state.tileStore.numberToId(num) ?? '';
        const sound = ITEM_USE_SOUNDS[id];
        if (sound) {
            state.soundPlayer.play(sound);
        }

        // 录像回放期间不弹出交互界面
        if (state.replaySystem.replaying) return;
        if (id === 'book') {
            state.mainUIController.open(BookUI, {});
        } else if (id === 'fly') {
            openFlyUI(state.mainUIController, state, getViewportFullLoc());
        } else if (id === 'myGuide') {
            // 示例：使用自定义永久道具 myGuide 时打开对应面板
            state.mainUIController.open(HelpUI, {});
        }
    }
```

### 战后附加客户端演出

**目标**：在击败拥有 Boss 标记（假设特殊属性编号 `30`）的怪物后，额外播放一次闪屏和胜利音效。

**改哪里**：打开 `src/client/hook/combat.ts`，在 `ClientCombatHooks` 类中新增 `onAfterCombat` 方法。

**复制什么**：

```ts
    async onAfterCombat(
        info: IEnemyDamageInfo<IEnemyAttr, IHeroAttr>
    ): Promise<void> {
        const state = this.state;
        // 录像回放期间跳过纯视觉演出
        if (state.replaySystem.replaying) return;
        if (!info.handler.enemy.hasSpecial(30)) return;

        state.soundPlayer.play('levelup.opus');
        const mainPlugin = state.getClientPlugin<IMainClientPlugin>(
            MAIN_CLIENT_PLUGIN_ID
        );
        await mainPlugin?.plugin.screenEffect.screenFlash('#ffee88', 0.4, 300);
    }
```

**改什么**：把特殊属性编号 `30`、音效名 `'levelup.opus'` 和闪屏颜色改成你的实际需求；如果顶部缺少 `MAIN_CLIENT_PLUGIN_ID` 或 `IMainClientPlugin` 导入，在文件顶部补上即可。

**怎么验证**：进游戏击败带 30 号特殊属性的怪物，战斗结束瞬间会听到音效并出现金色闪屏。

## 地图显伤刷新触发条件

`ClientMapDamageDisplay`（`src/client/hook/damage.ts`）会自动监听勇士属性变化、道具/装备变化、怪物上下文刷新、楼层切换和设置开关变化，不需要手动刷新显伤。

只有一种情况需要留意：如果你的伤害计算公式依赖了某个**自定义 Flag 变量**（例如 `flags.darkMode` 开启时全体怪物攻击翻倍），地图显伤系统默认不知道这个 Flag 会影响伤害，需要把这个 Flag 的名称加进 `src/data/config.ts` 中的 `DAMAGE_AFFECTING_FLAGS`，显伤层才会监听它并在 Flag 变化时自动重算：

```ts
// src/data/config.ts
export const DAMAGE_AFFECTING_FLAGS: readonly string[] = [
    // 在此补充会影响战斗伤害或显伤的自定义 Flag 名称
    'darkMode'
];
```

## 边界与注意

- **注册顺序不要颠倒**：`src/client/hook/initialize.ts` 中，`ClientFloorChangeHooks` 必须先于 `ClientMapDamageDisplay` 注册，确保切换楼层时主地图渲染器先完成分块重建，显伤文字层再重算绘制。
- **钩子注销**：如果在 `initializeClientHooks` 里自己挂载了新钩子，记得把它的卸载调用放进函数末尾返回的清理函数中，保持热重载与销毁时无残留监听。
- **永远不要在客户端钩子里改数据端状态**：客户端钩子只负责声音、动画、显伤、自动存档和打开 UI。把加血、加旗标等逻辑写进客户端钩子会导致纯数据端录像校验失败。

下一篇[系统设置与界面改造](./settings-and-ui-customization.md)介绍如何新增自己的游戏系统设置项，以及如何在不深入底层渲染的前提下定位和微调内置界面。
