# 系统设置与界面改造

很多魔塔作者会有两类常见的界面需求：一是往「系统设置」面板里新增一条自己的开关或滑块（例如“简洁显伤模式”“关闭背景粒子”），二是想微调内置状态栏、标题页、怪物手册或装备栏里的文字与显示项。这一篇讲如何用 `SettingSystem` 新增持久化设置项，再给出全部内置界面的文件导览与改造建议。

## 系统设置模型

游戏的系统设置由客户端主对象上的 `state.mainSettings`（`ISettingSystem`）统一管理，注册逻辑集中在 `src/client/misc/setting.ts`。

```mermaid
flowchart LR
    Def[define*Setting<br/>定义设置项] --> Group[setGroup<br/>分组注册]
    Group --> UI[设置界面<br/>自动渲染控件]
    UI -->|玩家调整| Hook[onUpdateValue<br/>变更回调]
    Hook --> Effect[应用效果]
    Hook --> Save[写入全局存储]
```

你**不需要自己画设置界面的控件**：只要在 `src/client/misc/setting.ts` 里定义好设置项并放进分组，设置页面（`src/client/ui/setting.tsx`）就会自动为它生成对应的开关、滑块、数字输入框或子页面入口；调用 `persistSettings(state)` 后，设置值会跨存档全局保存，下次打开游戏自动恢复。

### 四种内置设置工厂函数

全部从 `@user/client-base` 导入：

| 工厂函数               | 对应控件   | 常用配置项                                               |
| ---------------------- | ---------- | -------------------------------------------------------- |
| `defineBooleanSetting` | 开关       | `id`、`name`、`description`、`defaultValue`（`boolean`） |
| `defineRangeSetting`   | 滑动条     | 在基础项上增加 `min`、`max`、`step`                      |
| `defineNumberSetting`  | 数值输入   | 在基础项上增加 `min`、`max`                              |
| `defineSubPageSetting` | 打开子界面 | `defaultValue: void 0`、`page`（目标 `GameUI`）、`props` |

### 新增一条自定义设置项

**目标**：在「显示与特效」分组里新增一个开关「显示楼层提示」，默认开启，开关变化时保存到全局设置，并能在其他代码里随时读取它的当前值。

**改哪里**：打开 `src/client/misc/setting.ts`。

**复制什么**：

第一步，在文件顶部的设置项 id 常量区补一行唯一 id：

```ts
/** 是否显示自定义楼层提示开关设置项 id */
export const SETTING_FLOOR_HINT = 'display.floorHint';
```

第二步，在 `initializeSettings(state)` 的 `//#region 显示与特效设置` 区域里定义设置项并挂上变更钩子：

```ts
const floorHint = defineBooleanSetting({
    id: SETTING_FLOOR_HINT,
    name: '显示楼层提示',
    description: '进入新楼层时在顶部弹出简要攻略提示',
    defaultValue: true
});
floorHint.addHook({
    onUpdateValue: () => {
        persistSettings(state);
    }
});
```

第三步，把 `floorHint` 加进底部的 `settings.setGroup('display', '显示与特效', [...])` 数组中（如果想新开一个独立分组，直接再调用一次 `settings.setGroup('custom', '拓展设置', [floorHint])`）。

**怎么读取设置值**：在任意拿到客户端主对象 `state` 的位置，按 id 读取当前值即可：

```ts
import { SETTING_FLOOR_HINT } from '@/client/misc';

// 读取设置项当前值，未初始化时回退默认值 true
const enabled =
    state.mainSettings.getValue<boolean>(SETTING_FLOOR_HINT) ?? true;
```

**怎么验证**：启动游戏打开系统设置 → 显示与特效，可以看到新增的「显示楼层提示」开关；切换后刷新浏览器重新打开游戏，开关状态会被自动保留。

### 影响玩法逻辑的设置项注意录像安全

如果某条设置项需要同步写入数据端 `state.flags`（例如内置的「单击瞬移」和「录像路线折叠」），因为玩家在设置页点开关属于偏好设置而非录像指令，写入 `state.flags` 前必须先调用 `ignoreCurrentReplaySafety()`（从 `@user/data-common` 导入），避免开发模式的录像安全检查报警告：

```ts
import { ignoreCurrentReplaySafety } from '@user/data-common';

myOption.addHook({
    onUpdateValue: value => {
        ignoreCurrentReplaySafety();
        state.flags.setFieldValue('myClientOption', value);
        persistSettings(state);
    }
});
```

## 内置界面文件导览

游戏里所有内置界面都放在 `src/client/ui/` 下。先搞清楚每个界面在哪个文件，就能快速定位轻量修改：

| 界面               | 文件路径                                                   | 常见轻量修改内容                                 |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------ |
| 标题与难度选择页   | `src/client/ui/title.tsx`                                  | 改按钮文案、标题样式或背景布局                   |
| 主状态栏           | `src/client/ui/statusBar.tsx`                              | 调整属性显示格式、增减状态栏条目                 |
| 底部工具栏         | `src/client/ui/toolbar.tsx`                                | 调整快捷按钮顺序或提示文案                       |
| 怪物手册与详情页   | `src/client/ui/book.tsx`、`bookDetail.tsx`                 | 增减怪物属性列、调整排序或详情字段               |
| 道具栏与使用交互   | `src/client/ui/toolbox.tsx`、`itemInteract.tsx`            | 改道具分类标签、说明排版                         |
| 装备栏与快捷换装   | `src/client/ui/equipbox.tsx`、`quickEquip.tsx`             | 改装备槽展示、属性对比列                         |
| 存档与读档页       | `src/client/ui/save.tsx`、`load.tsx`                       | 调整存档摘要信息（楼层、属性、缩略图）           |
| 浏览地图与楼传页   | `src/client/ui/viewmap.tsx`                                | 改楼层列表排序、地图预览信息                     |
| 系统设置与按键设置 | `src/client/ui/setting.tsx`、`hotkey.tsx`                  | 改设置页排版或快捷键分组展示                     |
| 对话、选项与输入框 | `src/client/ui/textbox.tsx`、`choices.tsx`、`inputBox.tsx` | 改默认对话框样式与选项布局                       |
| 统计与帮助页       | `src/client/ui/statistics.tsx`、`help.tsx`                 | 自定义帮助文档文本或通关统计项                   |
| 界面公共常量       | `src/client/uiConstant.ts`                                 | 统一调整字体（如 `DAMAGE_FONT`）、颜色与常用尺寸 |

### 优先走配置，不必直接改界面代码

在动手改 `.tsx` 界面文件前，先确认目标是不是已经有现成配置：

- **显示/隐藏状态栏项目**（如开启等级、魔力、绿钥匙、毒衰咒显示）：直接在可视化编辑器的全局配置里勾选 `statusBarItems`，不用改 `statusBar.tsx`；
- **新增标题页难度选项、商店、升级配置**：在可视化编辑器对应的专用配置界面编辑即可；
- **改显伤配色、数值进位单位（`w`/`e`）、战斗音效**：直接改 `src/client/config.ts`；
- **改单个提示或对话外观**：直接用事件积木里的「设置对话样式」或 `mainTextboxManager.setDefaultStyle`。

## 什么时候看渲染指南

> [!IMPORTANT]
> 本引擎的界面基于自研画布渲染树与 TSX 组件编写，对应的[渲染指南](../render-guide/)涵盖渲染树、坐标锚点、响应式、自定义组件与动画执行器，**整体学习难度明显高于中级教程**。
>
> - **只是改文案、改配色、加设置项、开关状态栏条目**：照本篇和可视化编辑器就能完成，**不需要**专门研究渲染指南。
> - **想大改界面布局或从零做一套全新自定义面板**：如果你不想花大量时间系统学习渲染指南，**完全可以直接把你的界面布局、交互和数据需求描述清楚，交给 AI Agent（配合 Agent 参考文档）来编写**，再进游戏预览验收微调。
> - **如果你本身有前端/图形开发兴趣、希望彻底掌握界面写法**：可以从[渲染指南](../render-guide/)的 [UI 通用模板（TSX）](../render-guide/basics/ui-template.md) 起步。

## 边界与注意

- **设置项 id 不要随意改名**：`persistSettings` 按设置项的 `id` 把值存进浏览器的全局 IndexedDB 存储；已发布的游戏改掉 `id` 会导致老玩家的该条设置恢复成默认值。
- **修改内置 `.tsx` 后注意横竖屏兼容**：样板内置界面同时适配横屏和竖屏两种布局（通过 `src/client/viewport.ts` 的响应式尺寸计算），微调坐标或宽高时记得把浏览器窗口拉窄检查一遍竖屏效果。
- **避免把玩法结果耦合进纯表现设置**：全局设置不随单个存档切换而改变；会实质改变游戏难度的规则开关（例如是否开启困难机制）应该放进难度配置或可存档的 `state.flags` 里，而不是系统设置。
