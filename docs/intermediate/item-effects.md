# 道具效果

道具的贴图、名称和分类在可视化编辑器里配置，而**拾取或使用时具体执行什么逻辑**写在 [src/content/item.ts](./src-tour.md) 里。这一篇讲怎么给宝石、血瓶、永久道具和消耗道具编写效果，以及编辑时如何配合热重载实时看到显伤变化。

## 道具效果模型

道具分为四类：`Pick`（即捡即用）、`Constant`（永久道具）、`Consumable`（一次性消耗道具）和 `Equipment`（装备，单独走装备系统，见[勇士装备](./hero-equipment.md)）。前三类道具的执行逻辑都放在 `src/content/item.ts` 中，按图块编号导出一个同名的 `ItemEffect` 对象：

```mermaid
flowchart LR
    T[图块编号 num] --> E["item.ts<br/>itemXXX"]
    E --> A[attrEffect<br/>纯属性增减]
    E --> U[useEffect<br/>自定义逻辑]
    E --> V[useEvent<br/>触发事件]
    E --> C[canUse<br/>可用性判断]
```

编号不足三位时前面补零，达到或超过三位则原样拼接——例如 `7` 号图块写成 `item007`，`71` 号图块（红宝石）写成 `item071`，`110` 号图块（生命魔杖）写成 `item110`，超过 `999` 的编号（如 `1234`）直接写成 `item1234`。在可视化编辑器的道具面板里选中某个道具后，点击「跳转到 item.ts」会直接定位并高亮对应的导出块。

在开发服务器（`pnpm dev`）运行期间，修改并保存 `src/content/item.ts` 会自动触发热重载，不需要刷新整页就能重新生效，并且会自动刷新当前楼层地图上的宝石与血瓶显伤数值。

## 效果字段

`IItemEffect`（在 `src/content/item.ts` 中别名为 `ItemEffect`）的所有字段都是可选的，按道具需要填写即可：

| 字段            | 生效类别                           | 作用                                                                |
| --------------- | ---------------------------------- | ------------------------------------------------------------------- |
| `attrEffect`    | `Pick` / `Constant` / `Consumable` | 纯勇士属性修改，会被宝石/血瓶显伤和数据统计无副作用模拟调用         |
| `useEffect`     | `Pick` / `Constant` / `Consumable` | 拾取或使用时执行任意数据端代码（可操作地图、旗标、道具、怪物等）    |
| `useEvent`      | `Pick` / `Constant` / `Consumable` | 拾取或使用时触发指定 id 的事件（可在可视化事件编辑器里编排）        |
| `canUse`        | `Constant` / `Consumable`          | 返回 `true` 才允许从道具栏使用；省略时默认允许使用                  |
| `manualConsume` | `Consumable`                       | 为 `true` 时不自动扣减数量，改由 `useEffect` 或 `useEvent` 自行扣减 |
| `getText`       | 全部非装备类别                     | 动态生成道具说明文本，返回值优先于编辑器里的静态说明                |

### 纯属性道具

血瓶、宝石这类只改勇士数值的道具，不要把加属性写在 `useEffect` 里，应该写在 `attrEffect(attr, ratio, item)` 中。因为地图显伤和统计系统会传进一个**隔离的临时属性对象**模拟调用 `attrEffect`，从而在地图上直接标出「+3」「+100」这类加成提示。

`attr` 是可修改属性对象（提供 `add` / `set` / `mul` / `div`，见[勇士属性](./hero-attribute.md)），`ratio` 是当前楼层配置的宝石与血瓶倍率。

```ts
// src/content/item.ts
// 71 号红宝石：攻击力增加 3 * 当前楼层倍率
export const item071: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('atk', 3 * ratio);
    }
};
```

如果某个道具不受楼层倍率影响（例如固定加 10 点攻击的铁剑），直接忽略 `ratio` 即可：

```ts
// src/content/item.ts
// 79 号固定加成道具：攻击力固定 +10
export const item079: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 10);
    }
};
```

### 代码型主动道具

破墙镐、炸弹、解毒药水这类需要检查周边地图、修改旗标或操作其他系统的道具，用 `canUse` 和 `useEffect` 配合完成。`canUse` 返回 `false` 时，道具栏里无法触发该道具，也不会消耗数量。

**目标**：做一个消耗道具（假设编号为 `120`），仅当勇士当前拥有至少 100 金币时可用；使用后扣除 100 金币并回复 500 生命，同时弹出提示。

**改哪里**：打开 `src/content/item.ts`，在文件末尾 `// --- SYSTEM ITEM END --- //` 之前新增导出块。

**复制什么**：

```ts
// --- SYSTEM ITEM SPLIT --- //

export const item120: ItemEffect = {
    // 仅在金币不少于 100 时允许使用
    canUse(_item, state) {
        return state.hero.attribute.getFinalAttribute('money') >= 100;
    },

    // 扣减金币并恢复生命，再向渲染端发出提示
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        attr.add('money', -100);
        attr.add('hp', 500);
        state.emitTip('消耗 100 金币，恢复 500 生命');
    }
};
```

**改什么**：把 `item120` 改成你自己的图块编号，把金币门槛 `100` 和回血量 `500` 改成目标数值。

**怎么验证**：在编辑器中给地图放一个 120 号消耗道具，进游戏拾取后按 `T` 打开道具栏：金币不足 100 时无法使用，凑够金币后使用会扣钱、回血并自动消耗 1 个该道具。

### 钥匙与禁止使用

黄钥匙、蓝钥匙等道具是在撞门时由门锁系统消耗的，不应该允许玩家在道具栏直接点击使用。把 `canUse` 固定返回 `false` 即可：

```ts
// src/content/item.ts
// 65 号黄钥匙：禁止从道具栏直接使用
export const item065: ItemEffect = {
    canUse() {
        return false;
    }
};
```

### 事件型道具与手动扣减

有些道具使用时需要弹输入框、给选项或走复杂剧情（例如「生命魔杖」先让玩家输入要使用几个，确认后再批量消耗）。这时在 `item.ts` 里不需要自己写弹窗代码，直接指定 `useEvent` 指向可视化编辑器里编排好的公共事件，再把 `manualConsume` 设为 `true`，由事件自己决定扣几个：

```ts
// src/content/item.ts
// 110 号生命魔杖：交给事件 useLifeWand 处理，并由事件自行扣减数量
export const item110: ItemEffect = {
    manualConsume: true,
    useEvent: 'useLifeWand'
};
```

如果道具只是简单使用一次就扣 1 个，同时想接一个事件，省略 `manualConsume` 即可（默认 `false`，系统会自动扣减 1 个）。

### 动态说明文本

当道具的效果会随当前状态变化（例如回血量等于当前防御力的两倍），可以提供 `getText(item, state)` 返回实时文本，覆盖编辑器里的静态描述：

```ts
// --- SYSTEM ITEM SPLIT --- //

export const item121: ItemEffect = {
    useEffect(_item, state) {
        const def = state.hero.attribute.getFinalAttribute('def');
        state.hero.getModifiableAttribute().add('hp', def * 2);
    },

    // 在道具栏和首次拾取提示中显示实时计算后的回复量
    getText(_item, state) {
        const def = state.hero.attribute.getFinalAttribute('def');
        return `使用后回复双倍防御力的生命（当前可回复 ${def * 2} 点）。`;
    }
};
```

## 边界与注意

- **保留分隔注释**：`src/content/item.ts` 中的 `// --- SYSTEM ITEM PREFIX --- //`、`// --- SYSTEM ITEM SPLIT --- //` 和 `// --- SYSTEM ITEM END --- //` 用于辅助编辑器定位道具区块，不要随意删除。
- **`attrEffect` 不能带副作用**：地图显伤计算会频繁在隔离属性对象上试跑 `attrEffect`，里面只能调用 `attr` 的数值修改方法，不要在这里改 Flag、改地图或弹出提示。
- **需要界面配合的永久道具**：像怪物手册（`book`）和楼层传送器（`fly`），`item.ts` 只负责在 `canUse` 里校验当前能不能打开；真正打开界面的动作由渲染端道具钩子接管，见[客户端钩子与显伤](./client-hooks-and-damage.md)。
- **复用复杂道具逻辑**：如果某个消耗道具的逻辑较长（比如破墙镐、中心对称飞行器），建议把核心函数放在 `src/data/hero/` 下，再由 `item.ts` 调用，保持 `item.ts` 简洁易读。

下一篇[事件表达式与函数事件](./event-scripts.md)接着讲如何在 `src/content/event.ts` 中编写供事件积木调用的表达式和自定义异步事件。
