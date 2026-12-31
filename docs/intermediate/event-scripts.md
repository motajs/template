# 事件表达式与函数事件

绝大多数对话、传送、开关门和条件分支都能在可视化事件编辑器里用积木直接拼出来。只有当你需要**复杂计算条件**（比如判断玩家输入的数量是否合法、动态拼接提示文字），或者需要**直接用 TypeScript 编写一整段异步剧情流程**时，才需要改 `src/content/event.ts`。

## 内容事件模型

`src/content/event.ts` 对外导出两张静态表，在游戏初始化时自动注册，并在开发期支持热重载：

```mermaid
flowchart LR
    J[事件积木 JSONC] -->|"$expr 键"| EX[eventExpressions<br/>同步表达式]
    M[地图与道具事件] -->|"事件 id"| CE[customEvents<br/>异步函数事件]
    EX --> S[数据端 state]
    CE --> S
```

两者的分工很明确：

- **`eventExpressions`**：无 `eval` 的表达式查表。可视化事件积木里选择「表达式」类型时，下拉框列出的就是这张表的键；执行事件时由引擎直接调用对应的 TypeScript 函数并取回结果。
- **`customEvents`**：整段用代码写的函数型事件。适合循环多次弹窗、批量操作地图或动态拼装选项等用积木写起来太繁琐的流程；注册后可以直接按事件 id 绑定到地图格子、图块或道具 `useEvent`。

## 编写事件表达式

当可视化积木里的条件分支、数值参数或提示文案需要做算术计算、边界检查或字符串拼接时，在 `eventExpressions` 中新增一项即可。

每个表达式函数接收当前执行作用域 `scope`，通过文件内已有的辅助函数 `getStateFromScope(scope)` 拿到数据端主对象 `state`，再返回布尔值、数字或字符串。

**目标**：新增两个表达式——判断勇士生命值是否低于 300，以及生成一句包含当前金币数的提示语。

**改哪里**：打开 `src/content/event.ts`，找到 `export const eventExpressions`。

**复制什么**：把下面两项加进 `eventExpressions` 对象内部：

```ts
    // 判断当前生命值是否低于 300，供条件积木使用
    'demo:isLowHp': scope => {
        const state = getStateFromScope(scope);
        return state.hero.attribute.getFinalAttribute('hp') < 300;
    },

    // 动态生成含金币数的提示文本，供提示或对话积木使用
    'demo:goldTip': scope => {
        const state = getStateFromScope(scope);
        const money = state.hero.attribute.getFinalAttribute('money');
        return `你目前持有 ${money} 金币。`;
    },
```

**改什么**：把键名 `'demo:isLowHp'` 和 `'demo:goldTip'` 改成你自己的命名（推荐用 `功能名:含义` 的前缀写法，方便在编辑器下拉框里按关键词搜索），再按需修改计算逻辑。

**怎么验证**：保存 `src/content/event.ts`，回到事件编辑器的条件积木或文本参数处，将类型切为「表达式」，下拉列表中会出现刚加的键；运行事件即可看到对应判断与文案生效。

## 编写函数型自定义事件

当一段事件流程包含循环、复杂分支或需要动态生成选项列表（例如战后逐点弹窗加点）时，用积木逐个拼会非常冗长。此时直接写一个异步函数并登记到 `customEvents` 中更清晰。

### 事件函数签名与注册结构

函数事件的函数体接收两个参数：

- `param`（`IBlockEventParam`）：触发时的上下文参数，包含触发坐标 `x`、`y`、楼层 `floorId` 以及调用方传入的 `custom` 附加数据；
- `env`（`IBlockEventEnv`）：执行环境，通过 `env.state` 获取主对象 `state`，通过 `env.system.executor.interpreter.exec(...)` 调用系统内置事件命令（如弹窗、选项框、音效等）。

在 `customEvents` 里登记时，每一项是一个 `IFunctionEventDefinition` 对象：

| 字段      | 作用                                                              | 默认值              |
| --------- | ----------------------------------------------------------------- | ------------------- |
| `handler` | 事件执行函数，可以是同步函数或 `async` 函数                       | 必填                |
| `trigger` | 触发器类型（如 `EventTrigger.OnTouch`、`EventTrigger.OnMove` 等） | `EventTrigger.None` |

### 完整示例

**目标**：新增一个名为 `healStation` 的自定义事件：如果玩家金币不少于 50，弹出确认框询问是否花 50 金币恢复 400 生命；确认后扣钱回血并提示，金币不足时直接提示。

**改哪里**：打开 `src/content/event.ts`，在 `customEvents` 上方新增处理函数，再把它加入 `customEvents` 对象。顶部通常已有 `StatementType`、`ICoreState`、`IBlockEventEnv`、`IBlockEventParam` 的 import，若编辑器报缺少其中某项再在顶部补齐。

**复制什么**：

```ts
// 付费回复点：确认后花 50 金币回血 400
async function handleHealStation(
    _param: IBlockEventParam,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const money = state.hero.attribute.getFinalAttribute('money');
    if (money < 50) {
        state.emitTip('金币不足，需要 50 金币');
        return;
    }

    // 调用内置确认框事件，结果会写入指定的 flagKey
    await env.system.executor.interpreter.exec(
        [
            {
                type: StatementType.Call,
                functionName: 'confirm',
                builtIn: true,
                async: true,
                parameters: {
                    text: '是否花费 50 金币恢复 400 点生命？',
                    flagKey: 'healStationConfirm',
                    yesText: '恢复',
                    noText: '取消'
                }
            }
        ],
        {},
        env
    );

    const agreed = state.flags.getFieldValue<boolean>('healStationConfirm');
    if (!agreed) return;

    const attr = state.hero.getModifiableAttribute();
    attr.add('money', -50);
    attr.add('hp', 400);
    state.emitTip('生命恢复 400 点');
}
```

然后在文件底部的 `customEvents` 中注册它：

```ts
export const customEvents: Record<string, IFunctionEventDefinition> = {
    addPoint: { handler: handleAddPoint },
    healStation: {
        trigger: EventTrigger.OnTouch,
        handler: handleHealStation
    },
    ...sampleMapEvents,
    ...sampleTestMapEvents
};
```

**改什么**：根据需要调整金币门槛、回血量与确认文案；如果希望玩家走上去而不是撞击触发，把 `EventTrigger.OnTouch` 改为 `EventTrigger.OnMove`。如果该事件仅通过其他事件或道具调用，可以省略 `trigger`。

**怎么验证**：在地图编辑器里选中某个图块或格子的点事件，绑定事件 id `healStation`，进游戏触碰该格子即可弹出确认框并完成扣钱回血。

## 何时选 event.ts 还是自定义内建函数

很多作者容易把 `src/content/event.ts` 和[自定义事件](./events.md)里的内建函数（`BuiltInFunction`）混淆，按下面的规则选就不会错：

| 需求                                       | 推荐方式                                                        |
| ------------------------------------------ | --------------------------------------------------------------- |
| 给可视化积木加一个动态条件或计算公式       | `src/content/event.ts` 的 `eventExpressions`                    |
| 写一段只用于某几个格子/NPC/道具的复杂剧情  | `src/content/event.ts` 的 `customEvents`                        |
| 新增一种可在所有事件积木里反复调用的新指令 | `src/data/event/` 自定义内建函数（见[自定义事件](./events.md)） |

## 边界与注意

- **表达式必须是同步纯查询**：`eventExpressions` 在解析语句参数时同步求值，不能写成 `async` 函数，也不要在表达式里修改游戏状态。
- **录像一致性**：自定义函数事件里直接操作 `state.hero`、`state.maps`、`state.flags` 时，如果结果受玩家在弹窗里的选择影响，务必通过内置的 `choices` / `confirm` / `input` 等事件指令获取输入，不要直接调用浏览器原生的 `window.prompt` 或 `window.confirm`，否则录像回放无法复现。
- **不要误删内置事件名**：`addPoint` 是默认战后加点事件的注册键，如果仍在使用系统的加点机制，不要删掉它。

下一篇[客户端总览](./client-overview.md)开始介绍渲染端主对象 `IClientCore` 与 `src/client/` 的常用能力。
