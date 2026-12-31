import { defineConfig } from 'vitepress';
import { MermaidMarkdown, MermaidPlugin } from 'vitepress-plugin-mermaid';
import vuejsx from '@vitejs/plugin-vue-jsx';
import { join } from 'path';
import apiSidebar from './apiSidebar';

/** 文档站内的自定义渲染标签，与主站 vite.config.ts 保持一致 */
const custom = [
    'container',
    'custom',
    'text',
    'image',
    'shader',
    'comment',
    'custom-container',
    'container-custom',
    'map-render',
    'animated',
    'animate',
    'damage',
    'graphics',
    'icon',
    'winskin'
];

/** 判断一个标签是否为自定义渲染标签 */
function isCustomElement(tag: string): boolean {
    return custom.includes(tag) || tag.startsWith('g-');
}

// https://vitepress.dev/reference/site-config
export default defineConfig({
    title: 'HTML5 魔塔样板 3.0',
    description: 'HTML5 魔塔样板 3.0 帮助文档',
    base: '/_docs/',
    markdown: {
        math: true,
        config(md) {
            md.use(MermaidMarkdown);
        }
    },
    outDir: join(process.cwd(), 'public', '_docs'),
    themeConfig: {
        // https://vitepress.dev/reference/default-theme-config
        outline: [2, 3],
        nav: [
            { text: '总览', link: '/overview/' },
            { text: '初级教程', link: '/beginner/getting-started' },
            { text: '中级教程', link: '/intermediate/data-vs-render' },
            { text: '高级教程', link: '/advanced/' },
            { text: '渲染指南', link: '/render-guide/' },
            { text: 'API 参考', link: '/api/' },
            { text: '错误码', link: '/logger/' },
            { text: 'Agent 参考', link: '/agent/architecture-quickref' }
        ],
        sidebar: {
            '/overview/': [
                {
                    text: '文档总览',
                    items: [
                        { text: '总览与阅读路径', link: '/overview/' },
                        {
                            text: '初级教程（零代码）',
                            link: '/beginner/getting-started'
                        },
                        {
                            text: '中级教程',
                            link: '/intermediate/data-vs-render'
                        },
                        { text: '高级教程', link: '/advanced/' },
                        { text: '渲染指南', link: '/render-guide/' },
                        { text: 'API 参考', link: '/api/' },
                        {
                            text: 'Agent 参考',
                            link: '/agent/architecture-quickref'
                        }
                    ]
                }
            ],
            '/beginner/': [
                {
                    text: '初级教程（零代码造塔）',
                    collapsed: false,
                    items: [
                        {
                            text: '快速开始',
                            link: '/beginner/getting-started'
                        },
                        {
                            text: '编辑器导览',
                            link: '/beginner/editor-overview'
                        },
                        {
                            text: '地图绘制与楼层管理',
                            link: '/beginner/map-editing'
                        },
                        {
                            text: '图块与素材管理',
                            link: '/beginner/tiles-and-assets'
                        },
                        {
                            text: '怪物、道具与商店配置',
                            link: '/beginner/enemies-and-items'
                        },
                        {
                            text: '可视化事件积木',
                            link: '/beginner/visual-events'
                        },
                        {
                            text: '全局与玩法配置',
                            link: '/beginner/game-config'
                        },
                        {
                            text: '打包发布、源码包与录像校验',
                            link: '/beginner/build-and-publish'
                        }
                    ]
                }
            ],
            '/intermediate/': [
                {
                    text: '中级教程',
                    collapsed: false,
                    items: [
                        {
                            text: '概念与导航',
                            collapsed: false,
                            items: [
                                {
                                    text: '数据端与渲染端',
                                    link: '/intermediate/data-vs-render'
                                },
                                {
                                    text: 'src 导览',
                                    link: '/intermediate/src-tour'
                                },
                                {
                                    text: '代码基础',
                                    link: '/intermediate/code-basics'
                                },
                                { text: '钩子', link: '/intermediate/hooks' }
                            ]
                        },
                        {
                            text: '基础接口',
                            collapsed: false,
                            items: [
                                {
                                    text: '数据端总览',
                                    link: '/intermediate/data-state-overview'
                                },
                                {
                                    text: '勇士属性',
                                    link: '/intermediate/hero-attribute'
                                },
                                {
                                    text: '勇士道具',
                                    link: '/intermediate/hero-items'
                                },
                                {
                                    text: '勇士装备',
                                    link: '/intermediate/hero-equipment'
                                },
                                {
                                    text: '勇士位置',
                                    link: '/intermediate/hero-location'
                                },
                                {
                                    text: '地图结构',
                                    link: '/intermediate/map-structure'
                                },
                                {
                                    text: '地图图块',
                                    link: '/intermediate/map-tiles'
                                },
                                {
                                    text: '图块存储',
                                    link: '/intermediate/tile-store'
                                },
                                {
                                    text: 'Flag 变量',
                                    link: '/intermediate/flags'
                                }
                            ]
                        },
                        {
                            text: '战斗',
                            collapsed: false,
                            items: [
                                {
                                    text: '战斗总览',
                                    link: '/intermediate/combat-overview'
                                },
                                {
                                    text: '怪物特殊属性',
                                    link: '/intermediate/enemy-specials'
                                },
                                {
                                    text: '光环',
                                    link: '/intermediate/enemy-aura'
                                },
                                {
                                    text: '查询效果',
                                    link: '/intermediate/enemy-query'
                                },
                                {
                                    text: '最终属性',
                                    link: '/intermediate/enemy-final'
                                },
                                {
                                    text: '伤害计算',
                                    link: '/intermediate/enemy-calculator'
                                },
                                {
                                    text: '地图伤害',
                                    link: '/intermediate/enemy-map-damage'
                                },
                                {
                                    text: '战斗脚本',
                                    link: '/intermediate/enemy-combat-script'
                                },
                                {
                                    text: '状态钩子',
                                    link: '/intermediate/enemy-status-hooks'
                                }
                            ]
                        },
                        {
                            text: '内容与客户端',
                            collapsed: false,
                            items: [
                                {
                                    text: '道具效果',
                                    link: '/intermediate/item-effects'
                                },
                                {
                                    text: '事件表达式与函数事件',
                                    link: '/intermediate/event-scripts'
                                },
                                {
                                    text: '客户端总览',
                                    link: '/intermediate/client-overview'
                                },
                                {
                                    text: '音频与音效',
                                    link: '/intermediate/audio'
                                },
                                {
                                    text: '客户端事件与画面特效',
                                    link: '/intermediate/client-events-and-effects'
                                },
                                {
                                    text: '客户端钩子与显伤',
                                    link: '/intermediate/client-hooks-and-damage'
                                },
                                {
                                    text: '系统设置与界面改造',
                                    link: '/intermediate/settings-and-ui-customization'
                                }
                            ]
                        },
                        {
                            text: '其他',
                            collapsed: false,
                            items: [
                                {
                                    text: '自定义事件',
                                    link: '/intermediate/events'
                                },
                                {
                                    text: '录像指令',
                                    link: '/intermediate/replay-commands'
                                },
                                {
                                    text: '数据插件',
                                    link: '/intermediate/data-plugins'
                                }
                            ]
                        }
                    ]
                }
            ],
            '/advanced/': [
                { text: '高级教程总导览', link: '/advanced/' },
                {
                    text: '高级 I · 扩展基础',
                    collapsed: false,
                    items: [
                        { text: '高级 I 导览', link: '/advanced/i/' },
                        {
                            text: '声明式 vs 命令式接口',
                            link: '/advanced/i/declarative-vs-imperative'
                        },
                        {
                            text: '插件系统',
                            link: '/advanced/i/plugin-system'
                        },
                        {
                            text: '渲染端插件',
                            link: '/advanced/i/client-plugins'
                        },
                        {
                            text: '可存档内容',
                            link: '/advanced/i/saveable-content'
                        },
                        {
                            text: '录像一致性',
                            link: '/advanced/i/replay-consistency'
                        },
                        {
                            text: 'data-common 的 Store',
                            link: '/advanced/i/data-stores'
                        },
                        {
                            text: '钩子深入',
                            link: '/advanced/i/hooks-in-depth'
                        },
                        { text: '移动 Mover', link: '/advanced/i/mover' },
                        {
                            text: 'FaceHandler 系列',
                            link: '/advanced/i/face-handler'
                        }
                    ]
                },
                {
                    text: '高级 II · 深入定制',
                    collapsed: false,
                    items: [
                        { text: '高级 II 导览', link: '/advanced/ii/' },
                        {
                            text: '自定义范围对象',
                            link: '/advanced/ii/custom-range'
                        },
                        {
                            text: '静态图块与动态图块',
                            link: '/advanced/ii/static-vs-dynamic-tiles'
                        },
                        {
                            text: '点事件与图块事件',
                            link: '/advanced/ii/point-and-tile-events'
                        },
                        {
                            text: '勇士的装备系统',
                            link: '/advanced/ii/equipment-system'
                        },
                        {
                            text: '自定义录像指令',
                            link: '/advanced/ii/custom-replay-command'
                        },
                        {
                            text: '自动寻路',
                            link: '/advanced/ii/pathfinding'
                        },
                        {
                            text: '新增勇士属性',
                            link: '/advanced/ii/adding-hero-attribute'
                        },
                        {
                            text: '新增怪物属性',
                            link: '/advanced/ii/adding-enemy-attribute'
                        },
                        {
                            text: '怪物上下文与战斗深入',
                            link: '/advanced/ii/enemy-context-and-combat'
                        },
                        {
                            text: '地图渲染器与扩展',
                            link: '/advanced/ii/map-renderer-and-extensions'
                        },
                        {
                            text: '素材管理与自动元件',
                            link: '/advanced/ii/materials-and-autotile'
                        },
                        {
                            text: '存读档与录像回放',
                            link: '/advanced/ii/save-and-replay-ui'
                        },
                        {
                            text: '视口适配与双布局',
                            link: '/advanced/ii/viewport-and-layout'
                        }
                    ]
                },
                {
                    text: '高级 III · 原理与架构',
                    collapsed: false,
                    items: [
                        { text: '高级 III 导览', link: '/advanced/iii/' },
                        {
                            text: '加载系统',
                            link: '/advanced/iii/loading-system'
                        },
                        {
                            text: '录像系统底层',
                            link: '/advanced/iii/replay-internals'
                        },
                        {
                            text: '事件系统',
                            link: '/advanced/iii/event-system'
                        },
                        {
                            text: '通行性谓词与寻路原理',
                            link: '/advanced/iii/passability-and-pathfinding'
                        },
                        {
                            text: 'CoreState 组装与初始化',
                            link: '/advanced/iii/core-state'
                        },
                        {
                            text: '客户端架构与热重载',
                            link: '/advanced/iii/client-architecture'
                        },
                        {
                            text: '插件内部机制',
                            link: '/advanced/iii/plugin-internals'
                        }
                    ]
                }
            ],
            '/render-guide/': [
                {
                    text: '渲染基础',
                    collapsed: false,
                    items: [
                        {
                            text: 'UI 通用模板（TSX）',
                            link: '/render-guide/basics/ui-template'
                        },
                        {
                            text: 'UI 入门',
                            link: '/render-guide/basics/ui-basics'
                        },
                        {
                            text: '第一个静态界面',
                            link: '/render-guide/basics/first-static-ui'
                        },
                        {
                            text: '容器与坐标',
                            link: '/render-guide/basics/container-and-coordinates'
                        },
                        {
                            text: '基础图形',
                            link: '/render-guide/basics/basic-shapes'
                        },
                        {
                            text: '文字',
                            link: '/render-guide/basics/text'
                        },
                        {
                            text: '图片与纹理',
                            link: '/render-guide/basics/image-and-texture'
                        },
                        {
                            text: '自绘元素与自定义容器',
                            link: '/render-guide/basics/custom-and-container-custom'
                        },
                        {
                            text: '通用参数',
                            link: '/render-guide/basics/common-props'
                        },
                        {
                            text: '层级、变换与性能',
                            link: '/render-guide/basics/layer-transform-performance'
                        }
                    ]
                },
                {
                    text: '渲染进阶',
                    collapsed: false,
                    items: [
                        {
                            text: '响应式',
                            link: '/render-guide/advanced/reactivity'
                        },
                        {
                            text: '事件与交互',
                            link: '/render-guide/advanced/events'
                        },
                        {
                            text: '条件渲染与循环渲染',
                            link: '/render-guide/advanced/conditional-and-list-rendering'
                        },
                        {
                            text: '按键与快捷键',
                            link: '/render-guide/advanced/hotkey-in-ui'
                        },
                        {
                            text: '什么是组件',
                            link: '/render-guide/advanced/what-is-component'
                        },
                        {
                            text: '内置组件：基础',
                            link: '/render-guide/advanced/builtin-basic'
                        },
                        {
                            text: '内置组件：布局',
                            link: '/render-guide/advanced/builtin-layout'
                        },
                        {
                            text: '内置组件：地图缩略图',
                            link: '/render-guide/advanced/builtin-thumbnail'
                        },
                        {
                            text: '内置组件：文本',
                            link: '/render-guide/advanced/builtin-text'
                        },
                        {
                            text: '内置对话',
                            link: '/render-guide/advanced/builtin-dialogue'
                        },
                        {
                            text: '自定义组件',
                            link: '/render-guide/advanced/custom-components'
                        },
                        {
                            text: '动画',
                            link: '/render-guide/advanced/animation'
                        },
                        {
                            text: 'UI 系统',
                            link: '/render-guide/advanced/ui-system'
                        },
                        {
                            text: 'UI 性能',
                            link: '/render-guide/advanced/ui-performance'
                        },
                        {
                            text: '示例（一）目标与骨架',
                            link: '/render-guide/advanced/inventory-example-1-skeleton'
                        },
                        {
                            text: '示例（二）道具网格',
                            link: '/render-guide/advanced/inventory-example-2-grid'
                        },
                        {
                            text: '示例（三）详情区',
                            link: '/render-guide/advanced/inventory-example-3-detail'
                        },
                        {
                            text: '示例（四）滚动与列表',
                            link: '/render-guide/advanced/inventory-example-4-scroll'
                        },
                        {
                            text: '示例（五）交互与状态',
                            link: '/render-guide/advanced/inventory-example-5-state'
                        },
                        {
                            text: '示例（六）动画、拆分与注册',
                            link: '/render-guide/advanced/inventory-example-6-animation-and-register'
                        }
                    ]
                },
                {
                    text: '渲染底层',
                    collapsed: false,
                    items: [
                        {
                            text: '动画曲线',
                            link: '/render-guide/internals/animation-curves'
                        },
                        {
                            text: '动画激励',
                            link: '/render-guide/internals/animation-excitation'
                        },
                        {
                            text: '动画执行器',
                            link: '/render-guide/internals/animation-runner'
                        },
                        {
                            text: '渐变执行器',
                            link: '/render-guide/internals/animation-transition'
                        }
                    ]
                }
            ],
            '/api/': apiSidebar,
            '/logger/': [
                { text: '错误码与警告码参考', link: '/logger/' },
                {
                    text: '错误码（Error）',
                    collapsed: false,
                    items: [
                        { text: '错误码 1–49', link: '/logger/error/error1' },
                        { text: '错误码 50–97', link: '/logger/error/error2' },
                        {
                            text: '错误码 2001–2008',
                            link: '/logger/error/error41'
                        }
                    ]
                },
                {
                    text: '警告码（Warning）',
                    collapsed: false,
                    items: [
                        { text: '警告码 1–49', link: '/logger/warn/warn1' },
                        { text: '警告码 50–99', link: '/logger/warn/warn2' },
                        { text: '警告码 100–149', link: '/logger/warn/warn3' },
                        { text: '警告码 150–199', link: '/logger/warn/warn4' },
                        { text: '警告码 200–218', link: '/logger/warn/warn5' },
                        {
                            text: '警告码 1001–1002',
                            link: '/logger/warn/warn21'
                        }
                    ]
                }
            ],
            '/agent/': [
                {
                    text: 'AI Agent 参考',
                    collapsed: false,
                    items: [
                        {
                            text: '架构速查与红线约束',
                            link: '/agent/architecture-quickref'
                        },
                        {
                            text: '任务路由表',
                            link: '/agent/task-routing'
                        },
                        {
                            text: '内容文件与目录契约',
                            link: '/agent/content-conventions'
                        },
                        {
                            text: '魔塔地图与数值设计参考',
                            link: '/agent/game-design-reference'
                        }
                    ]
                }
            ]
        },
        socialLinks: [
            { icon: 'github', link: 'https://github.com/unanmed/HumanBreak' }
        ],
        search: {
            provider: 'local',
            options: {
                locales: {
                    zh: {
                        translations: {
                            button: {
                                buttonText: '搜索文档',
                                buttonAriaLabel: '搜索文档'
                            },
                            modal: {
                                noResultsText: '无法找到相关结果',
                                resetButtonTitle: '清除查询条件',
                                footer: {
                                    selectText: '选择',
                                    navigateText: '切换'
                                }
                            }
                        }
                    }
                }
            }
        }
    },
    locales: {
        root: {
            lang: 'zh',
            label: '中文'
        }
    },
    vue: {
        template: {
            compilerOptions: {
                isCustomElement
            }
        }
    },
    vite: {
        // @ts-expect-error 类型错误
        plugins: [MermaidPlugin(), vuejsx({ isCustomElement })],
        esbuild: {
            supported: {
                decorators: false
            }
        },
        resolve: {
            alias: [
                {
                    find: /^@motajs\/(.+)$/,
                    replacement: `${process.cwd()}/packages/$1/src`
                },
                {
                    find: /^@user\/(.+)$/,
                    replacement: `${process.cwd()}/packages-user/$1/src`
                }
            ],
            dedupe: ['vue']
        },
        optimizeDeps: {
            include: ['mermaid']
        },
        ssr: {
            noExternal: ['mermaid']
        }
    }
});
