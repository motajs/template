import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import vuejsx from '@vitejs/plugin-vue-jsx';
import path from 'path';
import postcssPresetEnv from 'postcss-preset-env';
import * as glob from 'glob';
import { createEditorFsPlugin } from './script/vite-plugin-editor-fs';

const custom = [
    'container', 'custom', 'text', 'image', 'shader', 'comment', 'container-custom',
    'row', 'column', 'grid',
    'map-render', 'animated', 'animate', 'damage', 'graphics', 'icon', 'winskin',
];

const isCustomElement = (tag: string) => {
    return custom.includes(tag) || tag.startsWith('g-');
};

const aliases = glob.sync('packages/*/src').map((srcPath) => {
    const packageName = path.basename(path.dirname(srcPath));
    return {
        find: `@motajs/${packageName}`,
        replacement: path.resolve(__dirname, srcPath),
    };
});

const aliasesUser = glob.sync('packages-user/*/src').map((srcPath) => {
    const packageName = path.basename(path.dirname(srcPath));
    return {
        find: `@user/${packageName}`,
        replacement: path.resolve(__dirname, srcPath),
    };
});

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [
        createEditorFsPlugin(),
        vue({
            template: {
                compilerOptions: {
                    isCustomElement
                }
            }
        }),
        vuejsx({
            isCustomElement
        })
    ],
    optimizeDeps: {
        entries: ['index.html', 'editor.html'],
        exclude: ['@motajs/react-monaco-editor'],
        include: [
            '@motajs/editor-impl > @motajs/react-monaco-editor > onigasm',
            '@motajs/editor-impl > @motajs/react-monaco-editor > monaco-textmate',
            '@motajs/editor-impl > @motajs/react-monaco-editor > monaco-editor-textmate',
            'react',
            'react-dom',
            'react/jsx-runtime'
        ]
    },
    base: `./`,
    esbuild: {
        supported: {
            decorators: false
        }
    },
    resolve: {
        alias: [
            ...aliases,
            ...aliasesUser,
            {
                find: '@',
                replacement: path.resolve(__dirname, 'src')
            }
        ]
    },
    test: {
        testTimeout: 30000,
        hookTimeout: 30000,
        server: {
            deps: {
                inline: [/@motajs\/editor-/]
            }
        }
    },
    css: {
        preprocessorOptions: {
            less: {
                javascriptEnabled: true
            }
        },
        postcss: {
            plugins: [postcssPresetEnv()]
        }
    },
    server: {
        watch: {
            ignored: ['**/public/**']
        },
    }
});
