# HTML5 魔塔样板 (3.0-prerelease)

基于 HTML5 / WebGL2 / Vue 3 打造的全新架构魔塔样板，完整拆分数据端与渲染端，支持全平台游玩与独立无头录像验证。

## 环境要求

- Node.js >= 24.0.0（推荐 24.21.0）
- pnpm >= 12.0.0

## 常用命令

```bash
# 安装依赖
pnpm install

# 启动本地开发服务（Vite）
pnpm dev

# 类型检查
pnpm run check:type

# 运行单元测试
pnpm run test:ci

# 打包发布游戏到 dist/（含渲染端、独立数据端 data.js 与裁剪压缩后的 content/）
pnpm run build:game

# 预览打包后的 dist/
pnpm preview

# 打包可分发的样板目录与压缩包
pnpm run pack:template
```

## 目录结构

- `packages/`：引擎底层通用包（渲染、动画、音频、加载、输入/UI 系统、事件脚本引擎 `anon-tokyo`）
- `packages-user/`：魔塔领域数据端与渲染端基础包
- `public/content/`：地图、怪物、道具、图块、贴图、音频、动画与字体资源
- `src/content/`：自定义事件与道具效果脚本
- `src/data/`：数据端业务逻辑（战斗、寻路、移动、钩子、插件与事件）
- `src/client/`：渲染端 UI、地图渲染、特效与交互控制
- `script/`：构建、检查与样板打包脚本
