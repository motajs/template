/* eslint-disable no-console */
import archiver from 'archiver';
import { createWriteStream } from 'fs';
import { copy, emptyDir, ensureDir } from 'fs-extra';
import { readdir, readFile, stat, writeFile } from 'fs/promises';
import { basename, dirname, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import { minifyJSONC } from './build-resource';
import { formatSize } from './utils';

const base = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultTemplateDir = resolve(base, 'template');

/** 样板包需要保留的构建脚本（剔除内部开发、迁移与测试脚本） */
const TEMPLATE_SCRIPTS = [
    'script/build-game.ts',
    'script/build-resource.ts',
    'script/build-plugin.ts',
    'script/build-source.ts',
    'script/verify-replay.ts',
    'script/utils.ts',
    'script/vite-plugin-editor-fs.ts'
];

/** 样板包根目录需要原样复制的文件（.gitignore、pnpm-workspace.yaml 与 pnpm-lock.yaml 单独处理） */
const TEMPLATE_ROOT_FILES = [
    '.madgerc',
    '.nvmrc',
    '.prettierignore',
    '.prettierrc',
    'editor.html',
    'eslint.config.js',
    'index.html',
    'LICENSE',
    'public/main.js',
    'tsconfig.json',
    'vite.config.ts'
];

/** 本地开发期指向兄弟仓库的编辑器依赖包前缀 */
const LOCAL_EDITOR_PACK_PREFIX = 'file:../motajs-monorepo/.local-packs/';

/** 打包到样板目录内的编辑器依赖包目录（相对样板根目录） */
const VENDOR_EDITOR_DIR = 'vendor/motajs-editor';
const VENDOR_EDITOR_PREFIX = `file:${VENDOR_EDITOR_DIR}/`;

/** 匹配引用本地编辑器 tarball 的路径 */
const LOCAL_EDITOR_PACK_PATTERN =
    /file:\.\.\/motajs-monorepo\/\.local-packs\/([^'"\s(),]+?\.tgz)/g;

/** 样板包需要原样复制的目录（packages 单独按子包复制以支持输出到 packages/create-template/template） */
const TEMPLATE_DIRS = [
    '.vscode',
    'docs',
    'packages-user',
    'public/content',
    'src'
];

/** 复制目录时需跳过的路径片段与测试文件后缀 */
const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', '__test__']);
const TEST_FILE_PATTERN = /\.(?:test|perf)\.tsx?$/;

export interface IPackTemplateDirectoryOptions {
    /** 将 `.gitignore` 与 `pnpm-lock.yaml` 重命名为带下划线前缀的文件，避免 npm/pnpm publish 改名或过滤 */
    readonly renameForPublish?: boolean;
}

export interface IPackTemplateDirectoryResult {
    /** 样板版本号 */
    readonly version: string;
    /** 写入的文件总数 */
    readonly files: number;
    /** 目录总字节数 */
    readonly size: number;
}

/**
 * 读取 public/content/core.jsonc 中的样板版本号，失败时回退到默认标识
 */
export async function readTemplateVersion(): Promise<string> {
    const corePath = resolve(base, 'public/content/core.jsonc');
    const text = await readFile(corePath, 'utf-8');
    const parsed = JSON.parse(minifyJSONC(text)) as { version?: string };
    const version = parsed.version?.trim();
    return version && version.length > 0 ? version : '3.0-prerelease';
}

/**
 * 判断源路径是否应复制到样板目录中
 * @param src 待检查的源绝对路径
 */
function shouldCopyPath(src: string): boolean {
    const rel = relative(base, src).replace(/\\/g, '/');
    if (!rel) return true;

    if (
        rel === 'packages/create-template' ||
        rel.startsWith('packages/create-template/') ||
        rel === 'docs/.vitepress/cache' ||
        rel.startsWith('docs/.vitepress/cache/') ||
        rel === 'docs/.vitepress/apiSidebar.ts' ||
        rel === 'docs/.vitepress/loggerSidebar.ts'
    ) {
        return false;
    }

    const segments = rel.split('/');
    for (const seg of segments) {
        if (SKIP_DIR_NAMES.has(seg)) return false;
    }

    if (TEST_FILE_PATTERN.test(basename(src))) {
        return false;
    }

    return true;
}

/**
 * 收集文本中引用的全部本地编辑器 tarball 文件名
 * @param texts 待扫描的配置文件原文
 */
function collectLocalEditorPacks(texts: readonly string[]): string[] {
    const names = new Set<string>();
    for (const text of texts) {
        for (const match of text.matchAll(LOCAL_EDITOR_PACK_PATTERN)) {
            if (match[1]) {
                names.add(match[1]);
            }
        }
    }
    return [...names].sort();
}

/**
 * 将本地编辑器 tarball 引用重写为样板目录内的 vendor 相对路径
 * @param content 待重写文本
 */
function rewriteLocalEditorPackRefs(content: string): string {
    return content.split(LOCAL_EDITOR_PACK_PREFIX).join(VENDOR_EDITOR_PREFIX);
}

/**
 * 若存在本地编辑器 tarball 引用，将其复制到样板内的 vendor 目录以支持独立安装
 * @param outputDir 目标样板目录
 * @param fileNames 待复制的 tarball 文件名列表
 */
async function vendorLocalEditorPacks(
    outputDir: string,
    fileNames: readonly string[]
): Promise<boolean> {
    if (fileNames.length === 0) return false;

    const sourceDir = resolve(base, '../motajs-monorepo/.local-packs');
    const targetDir = resolve(outputDir, VENDOR_EDITOR_DIR);
    await ensureDir(targetDir);

    await Promise.all(
        fileNames.map(fileName =>
            copy(resolve(sourceDir, fileName), resolve(targetDir, fileName))
        )
    );
    return true;
}

/**
 * 生成样板专用的 package.json，移除仓库内部脚本，保留依赖与锁文件一致
 * @param outputDir 目标样板目录
 * @param rawPkg 根目录 package.json 原文
 */
async function writeTemplatePackageJson(
    outputDir: string,
    rawPkg: string
): Promise<void> {
    const rewritten = rewriteLocalEditorPackRefs(rawPkg);
    const pkg = JSON.parse(rewritten) as Record<string, unknown>;
    const templatePkg = {
        ...pkg,
        scripts: {
            dev: 'vite',
            editor: 'vite --open /editor.html',
            preview: 'vite preview',
            lint: 'eslint',
            'build:game': 'vue-tsc --noEmit && tsx script/build-game.ts',
            'verify:replay': 'tsx script/verify-replay.ts',
            'docs:dev': 'tsx docs/.vitepress/init.ts && vitepress dev docs',
            'docs:build': 'tsx docs/.vitepress/init.ts && vitepress build docs',
            'docs:preview': 'vitepress preview docs',
            'check:type': 'vue-tsc --noEmit',
            'check:circular': 'madge --circular src/bootstrap.ts'
        }
    };
    await writeFile(
        resolve(outputDir, 'package.json'),
        JSON.stringify(templatePkg, null, 4) + '\n',
        'utf-8'
    );
}

/**
 * 生成样板专用的 pnpm-workspace.yaml，重写本地编辑器依赖路径
 * @param outputDir 目标样板目录
 * @param rawWorkspace 根目录 pnpm-workspace.yaml 原文
 */
async function writeTemplatePnpmWorkspace(
    outputDir: string,
    rawWorkspace: string
): Promise<void> {
    const rewritten = rewriteLocalEditorPackRefs(rawWorkspace);
    await writeFile(
        resolve(outputDir, 'pnpm-workspace.yaml'),
        rewritten,
        'utf-8'
    );
}

/**
 * 生成样板专用的 pnpm-lock.yaml，剔除不会随样板分发的 packages/create-template importer 并重写本地依赖路径
 * @param outputDir 目标样板目录
 */
async function writeTemplatePnpmLock(
    outputDir: string,
    fileName: string = 'pnpm-lock.yaml'
): Promise<void> {
    const raw = await readFile(resolve(base, 'pnpm-lock.yaml'), 'utf-8');
    const cleaned = raw.replace(
        /\r?\n {2}packages\/create-template:[\s\S]*?(?=\r?\n\r?\n|\r?\n {2}\S)/,
        ''
    );
    const rewritten = rewriteLocalEditorPackRefs(cleaned);
    await writeFile(resolve(outputDir, fileName), rewritten, 'utf-8');
}

/**
 * 生成样板专用的 .gitignore，确保内置的编辑器依赖包不会被通配符忽略
 * @param outputDir 目标样板目录
 * @param fileName 目标文件名（`.gitignore` 或 `_gitignore`）
 * @param hasVendoredPacks 是否内置了本地编辑器依赖包
 */
async function writeTemplateGitignore(
    outputDir: string,
    fileName: string,
    hasVendoredPacks: boolean
): Promise<void> {
    const raw = await readFile(resolve(base, '.gitignore'), 'utf-8');
    const content = hasVendoredPacks
        ? `${raw.trimEnd()}\n\n# 保留随样板内置的本地编辑器依赖包\n!${VENDOR_EDITOR_DIR}/*.tgz\n`
        : raw;
    await writeFile(resolve(outputDir, fileName), content, 'utf-8');
}

/**
 * 生成样板专用的 tsconfig.node.json，移除仓库内的 docs 与脚手架包引用
 * @param outputDir 目标样板目录
 */
async function writeTemplateTsconfigNode(outputDir: string): Promise<void> {
    const config = {
        compilerOptions: {
            target: 'ESNext',
            composite: true,
            module: 'esnext',
            moduleResolution: 'bundler',
            allowSyntheticDefaultImports: true,
            strict: true
        },
        include: ['./vite.config.ts', './script/**/*.ts']
    };
    await writeFile(
        resolve(outputDir, 'tsconfig.node.json'),
        JSON.stringify(config, null, 4) + '\n',
        'utf-8'
    );
}

/**
 * 生成样板说明文档
 * @param outputDir 目标样板目录
 * @param version 样板版本号
 */
async function writeTemplateReadme(
    outputDir: string,
    version: string
): Promise<void> {
    const readme = `# HTML5 魔塔样板 (${version})

当前版本为 **${version}** 预发布测试版，基于新架构重写了数据端、渲染端、音频与录像系统。

## 环境要求

- Node.js >= 24.0.0（推荐 24.21.0）
- pnpm >= 12.0.0

## 快速开始

\`\`\`bash
# 安装依赖
pnpm install

# 启动本地开发服务（Vite，游戏页 / 与编辑器页 /editor.html）
pnpm dev

# 启动开发服务并直接打开可视化编辑器
pnpm run editor

# 类型检查
pnpm run check:type

# 打包发布游戏到 dist/
pnpm run build:game

# 命令行无头验证本地录像（支持 .h5route 或 --base64）
pnpm run verify:replay <file.h5route>

# 预览打包后的 dist/
pnpm preview

# 启动本地文档站 / 构建本地文档到 public/_docs/
pnpm run docs:dev
pnpm run docs:build
\`\`\`

## 目录说明

- \`docs/\`：离线文档源码（初级/中级/高级教程、渲染指南、API 参考、错误码与 AI Agent 参考；可运行 \`pnpm run docs:dev\` 浏览或直接供 AI Agent 读取）
- \`public/content/\`：地图、怪物、道具、图块、贴图、音频、动画与字体等游戏资源
- \`src/content/\`：自定义事件与道具效果脚本
- \`src/data/\`：数据端逻辑（战斗、寻路、移动、钩子与插件）
- \`src/client/\`：渲染端 UI、地图渲染与交互控制
- \`editor.html\` / \`src/editor/\`：可视化编辑器入口与面板适配（地图、实体、事件、游戏配置、素材与代码编辑）
- \`script/\`：游戏构建脚本与开发态编辑器文件系统插件（构建输出 \`dist/\` 含 \`index.html\`、\`data.js\`、\`source.zip\` 与裁剪压缩后的 \`content/\`；可用 \`pnpm run build:game -- --no-source\` 跳过源码包）
`;
    await writeFile(resolve(outputDir, 'README.md'), readme, 'utf-8');
}

/**
 * 递归统计目录文件数与总字节数
 * @param dir 待统计目录
 */
async function statDirectory(
    dir: string
): Promise<{ files: number; size: number }> {
    const entries = await readdir(dir, { withFileTypes: true });
    let files = 0;
    let size = 0;
    for (const entry of entries) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) {
            const sub = await statDirectory(full);
            files += sub.files;
            size += sub.size;
        } else {
            files += 1;
            size += (await stat(full)).size;
        }
    }
    return { files, size };
}

/**
 * 将样板文件打包输出到指定目录
 * @param outputDir 输出目录绝对路径
 * @param options 可选配置
 */
export async function packTemplateDirectory(
    outputDir: string,
    options: IPackTemplateDirectoryOptions = {}
): Promise<IPackTemplateDirectoryResult> {
    const version = await readTemplateVersion();

    await ensureDir(outputDir);
    await emptyDir(outputDir);

    const gitignoreDest = options.renameForPublish
        ? '_gitignore'
        : '.gitignore';
    const lockfileDest = options.renameForPublish
        ? '_pnpm-lock.yaml'
        : 'pnpm-lock.yaml';
    const packageEntries = await readdir(resolve(base, 'packages'), {
        withFileTypes: true
    });
    const packageDirsToCopy = packageEntries
        .filter(
            entry => entry.isDirectory() && entry.name !== 'create-template'
        )
        .map(entry => `packages/${entry.name}`);

    const [rawPkg, rawWorkspace] = await Promise.all([
        readFile(resolve(base, 'package.json'), 'utf-8'),
        readFile(resolve(base, 'pnpm-workspace.yaml'), 'utf-8')
    ]);
    const localEditorPacks = collectLocalEditorPacks([rawPkg, rawWorkspace]);

    await Promise.all([
        ...TEMPLATE_DIRS.map(rel =>
            copy(resolve(base, rel), resolve(outputDir, rel), {
                filter: shouldCopyPath
            })
        ),
        ...packageDirsToCopy.map(rel =>
            copy(resolve(base, rel), resolve(outputDir, rel), {
                filter: shouldCopyPath
            })
        ),
        ...TEMPLATE_SCRIPTS.map(rel =>
            copy(resolve(base, rel), resolve(outputDir, rel))
        ),
        ...TEMPLATE_ROOT_FILES.map(rel =>
            copy(resolve(base, rel), resolve(outputDir, rel))
        )
    ]);

    const hasVendoredPacks = await vendorLocalEditorPacks(
        outputDir,
        localEditorPacks
    );
    await writeTemplateGitignore(outputDir, gitignoreDest, hasVendoredPacks);
    await writeTemplatePackageJson(outputDir, rawPkg);
    await writeTemplatePnpmWorkspace(outputDir, rawWorkspace);
    await writeTemplatePnpmLock(outputDir, lockfileDest);
    await writeTemplateTsconfigNode(outputDir);
    await writeTemplateReadme(outputDir, version);

    const stats = await statDirectory(outputDir);
    return {
        version,
        files: stats.files,
        size: stats.size
    };
}

/**
 * 将 template 目录打包为 zip 压缩包
 * @param sourceDir 待压缩的样板目录
 * @param zipPath 输出 zip 路径
 * @param rootFolderName 压缩包内的顶层文件夹名
 */
function createZipArchive(
    sourceDir: string,
    zipPath: string,
    rootFolderName: string
): Promise<void> {
    return new Promise((resolvePromise, rejectPromise) => {
        const output = createWriteStream(zipPath);
        const archive = archiver('zip', { zlib: { level: 9 } });

        output.on('close', () => resolvePromise());
        output.on('error', rejectPromise);
        archive.on('error', rejectPromise);

        archive.pipe(output);
        archive.directory(sourceDir, rootFolderName);
        archive.finalize();
    });
}

async function packTemplate(): Promise<void> {
    const result = await packTemplateDirectory(defaultTemplateDir);
    const archiveName = `template-${result.version}`;
    const zipPath = resolve(base, `${archiveName}.zip`);

    await createZipArchive(defaultTemplateDir, zipPath, archiveName);
    const zipStats = await stat(zipPath);

    console.log(`样板 (${result.version}) 打包完成：`);
    console.log(
        `  目录：${defaultTemplateDir}（${result.files} 个文件，${formatSize(result.size)}）`
    );
    console.log(`  压缩包：${zipPath}（${formatSize(zipStats.size)}）`);
}

const isDirectRun =
    process.argv[1] !== undefined &&
    resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isDirectRun) {
    packTemplate().catch(reason => {
        console.error(reason);
        process.exit(1);
    });
}
