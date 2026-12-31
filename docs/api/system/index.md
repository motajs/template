# `@motajs/system`

- **源码路径**：`packages/system`
- **架构层级**：应用系统框架层
- **核心职责**：提供画布 UI 栈管理（`UIController` / `GameUI` / `UIInstance` / `UIContainer`）以及带作用域隔离与组合键支持的快捷键系统（`HotkeySystem`）。

## UI 栈系统（`ui`）

| 导出符号                                                                               | 类型                  | 说明                                                                   |
| -------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------- |
| `GameUI` / `IGameUI`                                                                   | Class / Interface     | 把名称与 Vue 画布组件绑定成可打开的界面定义对象                        |
| `UIController` / `IUIController`                                                       | Class / Interface     | 界面栈控制器（`open`、`close`、`closeAll`、显示策略与基础 Props 注入） |
| `UIInstance` / `IUIInstance`                                                           | Class / Interface     | 每次 `open` 生成的独立界面实例句柄（传回 `close` 精准关闭）            |
| `UIContainer` / `IUIContainerProps`                                                    | Component / Interface | 将 `UIController` 栈内活跃界面挂载到渲染树的容器组件                   |
| `SetupComponentOptions` / `UIComponent` / `IUIDefaultPropsBase` / `UIPropsBaseCreator` | Type / Interface      | 强类型 `props` 声明辅助与基础属性注入契约                              |
| `IUICustomStrategy` / `IKeepController`                                                | Interface             | 自定义界面叠层显隐与常驻保活策略接口                                   |

## 快捷键系统（`hotkey`）

| 导出符号                                                    | 类型              | 说明                                               |
| ----------------------------------------------------------- | ----------------- | -------------------------------------------------- |
| `HotkeySystem` / `IHotkeySystem` / `IHotkeySystemHooks`     | Class / Interface | 全局快捷键分组、作用域栈、按键绑定持久化与派发系统 |
| `HotkeyCommand` / `IHotkeyCommand` / `IHotkeyCommandInit`   | Class / Interface | 单条快捷键指令定义（默认键位、分组与触发模式）     |
| `HotkeyEmitMode` / `IHotkeyEmitContext` / `IHotkeyEmitInfo` | Enum / Interface  | 按下、抬起、长按连发触发模式与触发上下文           |
| `KeyCode` / `ScanCode` / `KeyMod` / `KeyChord`              | Enum / Function   | 跨平台键码、物理扫描码、修饰键与组合键构造辅助     |

## 关联教程

- [渲染指南 · UI 系统](../../render-guide/advanced/ui-system.md)
- [渲染指南 · 按键与快捷键](../../render-guide/advanced/hotkey-in-ui.md)
- [视口适配与双布局](../../advanced/ii/viewport-and-layout.md)
