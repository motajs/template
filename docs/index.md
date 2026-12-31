---
layout: home

hero:
    name: HTML5 魔塔样板 3.0
    text: 双端分离架构的现代魔塔创作引擎
    tagline: 配合 MotaJS Toolkit 零代码可视化造塔，兼具强类型插件扩展、无头录像验证与 WebGL2 地图渲染
    actions:
        - theme: brand
          text: 快速开始（零代码）
          link: /beginner/getting-started
        - theme: alt
          text: 文档总览
          link: /overview/
        - theme: alt
          text: 中级教程
          link: /intermediate/data-vs-render
        - theme: alt
          text: Agent 参考
          link: /agent/architecture-quickref

features:
    - title: 零代码可视化造塔
      details: 借助 MotaJS Toolkit 与内建编辑器，无需命令行即可完成地图绘制、素材管理、怪物道具商店、积木事件与 LGPL 源码包构建。
      link: /beginner/getting-started
      linkText: 进入初级教程
    - title: 数据端与渲染端单向隔离
      details: 纯数据端 L0–L3 脱离浏览器独立运行，支持高速无头录像校验、分层快照回退与可追踪的录像一致性检查。
      link: /intermediate/data-vs-render
      linkText: 了解双端架构
    - title: 插件化分层扩展
      details: 数据端与渲染端共享拓扑依赖调度与三阶段生命周期，新玩法、后处理与存档迁移优先通过插件接入，降低升级成本。
      link: /advanced/
      linkText: 进入高级教程
    - title: WebGL2 地图与 TSX 画布 UI
      details: 实例化 WebGL2 地图渲染支持高图块、自动元件与 Ping-Pong FBO 后处理，复杂自定义 UI 可通过 Vue 3 画布渲染器编写。
      link: /render-guide/
      linkText: 查阅渲染指南
    - title: 15 个运行时包 API 参考
      details: 覆盖 @user/* 游戏业务层与 @motajs/* 核心与基础设施包，按层级速查导出类、接口、枚举与关联教程。
      link: /api/
      linkText: 浏览 API 参考
    - title: AI Agent 协作参考
      details: 面向 AI 编程助手的架构红线、任务路由表、内容契约与 ginka-mota-generator 造塔 Skill 协作指引。
      link: /agent/architecture-quickref
      linkText: 查看 Agent 参考
---
