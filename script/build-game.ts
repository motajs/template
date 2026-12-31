import { build, loadConfigFromFile, mergeConfig, UserConfig } from 'vite';
import legacy from '@vitejs/plugin-legacy';
import { resolve } from 'path';
import { copy, emptyDir, ensureDir, pathExists } from 'fs-extra';
import { readdir, readFile, stat, writeFile } from 'fs/promises';
import { dataIsolationPlugin, replayDecoratorPlugin } from './build-plugin';
import { buildContent } from './build-resource';
import { buildSourceArchive, ISourceArchiveStats } from './build-source';
import { formatSize } from './utils';

/** 打包调试 */
const DEBUG_BUILD = false;
/** 录像验证调试 */
const DEBUG_REPLAY = false;

const ansi = {
    clear: '\x1b[2J\x1b[0f'
};

const distDir = resolve(process.cwd(), 'dist');
const contentSourceDir = resolve(process.cwd(), 'public/content');

const enum ProgressStatus {
    Success,
    Fail,
    Working,
    Warn
}

/**
 * 输出构建步骤
 * @param step 步骤数
 * @param final 最后一步的状态
 * @param includeSource 是否包含源码打包步骤
 */
function logProgress(
    step: number,
    final: ProgressStatus,
    includeSource: boolean = true
) {
    const list = [
        `1. 构建前准备`,
        `2. 构建渲染端`,
        `3. 构建数据端`,
        `4. 处理 content`,
        includeSource
            ? `5. 打包源码`
            : `5. 打包源码（已通过 --no-source 跳过）`,
        `6. 收尾`
    ];

    const str = list.reduce((prev, curr, idx) => {
        if (idx > step) {
            return prev;
        } else if (idx === step) {
            switch (final) {
                case ProgressStatus.Fail:
                    return prev + `❌  ${curr}\r\n错误信息：\r\n`;
                case ProgressStatus.Success:
                    return prev + `✅  ${curr}\r\n`;
                case ProgressStatus.Working:
                    return prev + `🔄  ${curr}\r\n`;
                case ProgressStatus.Warn:
                    return prev + `⚠️   ${curr}\r\n`;
            }
        } else if (idx === 4 && !includeSource) {
            return prev + `⚠️   ${curr}\r\n`;
        } else {
            return prev + `✅  ${curr}\r\n`;
        }
    }, '');

    process.stdout.write(ansi.clear);
    process.stdout.write(str);
}

/**
 * 构建渲染端代码，以 index.html 为默认入口输出到 dist
 * @param outDir 输出目录
 */
async function buildClient(outDir: string) {
    const configFile = resolve(process.cwd(), 'vite.config.ts');
    const config = await loadConfigFromFile(
        { command: 'build', mode: 'production' },
        configFile
    );
    const resolved = mergeConfig(config?.config ?? {}, {
        plugins: [
            replayDecoratorPlugin(),
            legacy({
                targets: [
                    'Chrome >= 56',
                    'Firefox >= 52',
                    'Edge >= 79',
                    'Safari >= 15',
                    'Opera >= 43'
                ],
                polyfills: true,
                renderModernChunks: false
            })
        ],
        build: {
            outDir,
            copyPublicDir: false,
            emptyOutDir: false,
            minify: !DEBUG_BUILD,
            rollupOptions: {
                input: resolve(process.cwd(), 'index.html'),
                external: ['@wasm-audio-decoders/opus-ml'],
                output: {
                    format: 'es',
                    entryFileNames: '[name].[hash].js',
                    chunkFileNames: 'chunks/[name].[hash].js',
                    assetFileNames: 'assets/[name].[hash][extname]',
                    manualChunks: {
                        audio: [
                            'opus-decoder',
                            '@wasm-audio-decoders/ogg-vorbis'
                        ]
                    }
                }
            }
        }
    } satisfies UserConfig);

    return build({
        ...resolved,
        configFile: false
    });
}

/**
 * 以库模式构建数据端代码，入口产物固定为 dist/data.js
 * @param outDir 输出目录
 * @param entry 数据端入口文件
 */
async function buildData(outDir: string, entry: string) {
    const configFile = resolve(process.cwd(), 'vite.config.ts');
    const config = await loadConfigFromFile(
        { command: 'build', mode: 'production' },
        configFile
    );
    const resolved = mergeConfig(config?.config ?? {}, {
        plugins: [dataIsolationPlugin(), replayDecoratorPlugin()],
        build: {
            outDir,
            copyPublicDir: false,
            emptyOutDir: false,
            minify: !DEBUG_REPLAY,
            lib: {
                entry,
                fileName: 'data',
                formats: ['es']
            },
            rollupOptions: {
                output: {
                    entryFileNames: 'data.js',
                    chunkFileNames: 'data/[name].[hash].js',
                    assetFileNames: 'data/[name].[hash][extname]'
                }
            }
        }
    } satisfies UserConfig);

    return build({
        ...resolved,
        configFile: false
    });
}

/**
 * 递归收集目录下的文件
 * @param dir 待遍历目录
 * @param output 收集结果
 * @param extension 需要保留的扩展名
 * @param ignored 需要跳过的目录
 */
async function collectFiles(
    dir: string,
    output: string[],
    extension: string,
    ignored: string[] = []
) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) {
            if (ignored.includes(full)) continue;
            await collectFiles(full, output, extension, ignored);
        } else if (entry.name.endsWith(extension)) {
            output.push(full);
        }
    }
}

/**
 * 收集渲染端产物与 content 中出现的全部字符，用于字体子集化
 */
async function getAllChars(): Promise<string> {
    const chars = new Set<string>();
    const files: string[] = [];

    await collectFiles(distDir, files, '.js', [
        resolve(distDir, 'data'),
        resolve(distDir, 'content')
    ]);
    await collectFiles(contentSourceDir, files, '.jsonc');

    for (const file of files) {
        if (file.endsWith('.schema.jsonc')) continue;
        const text = await readFile(file, 'utf-8');
        for (const char of text) chars.add(char);
    }

    return [...chars].join('');
}

/**
 * 递归统计目录体积
 * @param dir 待统计目录
 */
async function getDirectorySize(dir: string): Promise<number> {
    const entries = await readdir(dir, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) {
            total += await getDirectorySize(full);
        } else {
            total += (await stat(full)).size;
        }
    }
    return total;
}

async function buildGame() {
    const includeSource = !process.argv.slice(2).includes('--no-source');

    logProgress(0, ProgressStatus.Working, includeSource);

    await ensureDir(distDir);
    await emptyDir(distDir);

    logProgress(1, ProgressStatus.Working, includeSource);

    await buildClient(distDir);

    logProgress(2, ProgressStatus.Working, includeSource);

    await buildData(distDir, resolve(process.cwd(), 'src/dataEntry.ts'));

    logProgress(3, ProgressStatus.Working, includeSource);

    const chars = await getAllChars();
    const content = await buildContent({
        sourceDir: contentSourceDir,
        outputDir: resolve(distDir, 'content'),
        chars
    });

    let sourceStats: ISourceArchiveStats | null = null;
    if (includeSource) {
        logProgress(4, ProgressStatus.Working, includeSource);
        sourceStats = await buildSourceArchive({
            rootDir: process.cwd(),
            outputPath: resolve(distDir, 'source.zip')
        });
    } else {
        logProgress(4, ProgressStatus.Warn, includeSource);
    }

    logProgress(5, ProgressStatus.Working, includeSource);

    await copy(resolve(process.cwd(), 'LICENSE'), resolve(distDir, 'LICENSE'));

    const mainJsSource = resolve(process.cwd(), 'public/main.js');
    const mainJsDest = resolve(distDir, 'main.js');
    if (await pathExists(mainJsSource)) {
        await copy(mainJsSource, mainJsDest);
    } else {
        await writeFile(mainJsDest, '', 'utf-8');
    }

    logProgress(5, ProgressStatus.Success, includeSource);

    const dataStats = await stat(resolve(distDir, 'data.js'));
    const totalSize = await getDirectorySize(distDir);

    process.stdout.write(`✅  构建已完成！\r\n`);
    process.stdout.write(
        `数据端入口：data.js（${formatSize(dataStats.size)}）\r\n`
    );
    process.stdout.write(
        `content：${content.files} 个文件，其中 ${content.jsonc} 个 jsonc、${content.fonts} 个字体\r\n`
    );
    if (sourceStats) {
        process.stdout.write(
            `源码包：source.zip（${sourceStats.files} 个文件，${formatSize(sourceStats.size)}）\r\n`
        );
    } else {
        process.stdout.write(
            `⚠️   已通过 --no-source 跳过源码打包（未生成 dist/source.zip）。\r\n`
        );
        process.stdout.write(
            `⚠️   本样板采用 LGPL-3.0 协议，公开发布构建产物时请务必通过其他途径（如公开源码仓库链接）提供对应源码与构建脚本，避免违反协议。\r\n`
        );
    }
    process.stdout.write(`dist 体积：${formatSize(totalSize)}\r\n`);
    process.stdout.write(`游戏已经输出至 dist 文件夹\r\n`);
}

// Execute
buildGame().catch(reason => {
    process.stderr.write(String(reason));
    process.exit(1);
});
