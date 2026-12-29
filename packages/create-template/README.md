# @motajs/create-template

用于快速创建 MotaJS 3.0 HTML5 魔塔样板项目的官方脚手架（零运行时依赖、内置样板文件）。

## 环境要求

- Node.js >= 24.0.0
- pnpm >= 12.0.0

## 使用方式

```bash
# 交互式创建
pnpm create @motajs/template

# 指定目录名
pnpm create @motajs/template my-tower

# 预发布版本
pnpm create @motajs/template@prerelease my-tower

# 非交互一键创建并安装依赖
pnpm create @motajs/template my-tower --title "我的魔塔" --install -y
```

## 常用参数

- `--name <id>`：工程标识（写入 `package.json` 与 `public/content/core.jsonc`）
- `--title <title>`：游戏标题（写入 `public/content/core.jsonc`、`index.html` 与 `editor.html`）
- `-y, --yes`：非交互模式，全部使用默认值
- `-f, --force`：目标目录非空时直接清空覆盖
- `--install` / `--no-install`：创建后自动执行或跳过 `pnpm install`

## 启动开发与编辑器

创建完成后进入项目目录：

```bash
pnpm install

# 启动本地开发服务（游戏页 / 与编辑器页 /editor.html）
pnpm dev

# 启动开发服务并直接打开可视化编辑器
pnpm run editor

# 打包发布游戏到 dist/
pnpm run build:game
```
