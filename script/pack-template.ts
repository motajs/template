/* eslint-disable no-console */
import archiver from 'archiver';
import { createWriteStream } from 'fs';
import { copy, emptyDir, ensureDir } from 'fs-extra';
import { readdir, readFile, stat, writeFile } from 'fs/promises';
import { basename, relative, resolve } from 'path';
import { minifyJSONC } from './build-resource';
import { formatSize } from './utils';

const base = resolve(process.cwd());
const templateDir = resolve(base, 'template');

/** 样板包需要保留的构建脚本（剔除内部开发、迁移与测试脚本） */
const TEMPLATE_SCRIPTS = [
    'script/build-game.ts',
    'script/build-resource.ts',
    'script/build-plugin.ts',
    'script/utils.ts'
];

/** 样板包根目录需要原样复制的文件 */
const TEMPLATE_ROOT_FILES = [
    '.gitignore',
    '.madgerc',
    '.nvmrc',
    '.prettierignore',
    '.prettierrc',
    'eslint.config.js',
    'index.html',
    'LICENSE',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'tsconfig.json',
    'vite.config.ts'
];

/** 样板包需要原样复制的目录（经过滤器裁剪） */
const TEMPLATE_DIRS = [
    '.vscode',
    'packages',
    'packages-user',
    'public/content',
    'src'
];

/** 复制目录时需跳过的路径片段与测试文件后缀 */
const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', '__test__']);
const TEST_FILE_PATTERN = /\.(?:test|perf)\.tsx?$/;

/**
 * 读取 public/content/core.jsonc 中的样板版本号，失败时回退到默认标识
 */
async function readTemplateVersion(): Promise<string> {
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

    const segments = rel.split('/');
    for (const seg of segments) {
        if (SKIP_DIR_NAMES.has(seg)) return false;
    }

    // 排除旧版 2.x 遗留的全局类型声明目录
    if (rel === 'src/types' || rel.startsWith('src/types/')) {
        return false;
    }

    if (TEST_FILE_PATTERN.test(basename(src))) {
        return false;
    }

    return true;
}

/**
 * 生成样板专用的 package.json，移除仓库内部脚本，保留依赖与锁文件一致
 */
async function writeTemplatePackageJson(): Promise<void> {
    const raw = await readFile(resolve(base, 'package.json'), 'utf-8');
    const pkg = JSON.parse(raw) as Record<string, unknown>;
    const templatePkg = {
        ...pkg,
        scripts: {
            dev: 'vite',
            preview: 'vite preview',
            lint: 'eslint',
            'build:game': 'vue-tsc --noEmit && tsx script/build-game.ts',
            'check:type': 'vue-tsc --noEmit',
            'check:circular': 'madge --circular src/bootstrap.ts'
        }
    };
    await writeFile(
        resolve(templateDir, 'package.json'),
        JSON.stringify(templatePkg, null, 4) + '\n',
        'utf-8'
    );
}

/**
 * 生成样板专用的 tsconfig.node.json，移除仓库内的 docs 引用
 */
async function writeTemplateTsconfigNode(): Promise<void> {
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
        resolve(templateDir, 'tsconfig.node.json'),
        JSON.stringify(config, null, 4) + '\n',
        'utf-8'
    );
}

/**
 * 生成样板说明文档
 * @param version 样板版本号
 */
async function writeTemplateReadme(version: string): Promise<void> {
    const readme = `# HTML5 魔塔样板 (${version})

当前版本为 **${version}** 预发布测试版，基于新架构重写了数据端、渲染端、音频与录像系统。

## 环境要求

- Node.js >= 24.0.0（推荐 24.21.0）
- pnpm >= 12.0.0

## 快速开始

\`\`\`bash
# 安装依赖
pnpm install

# 启动本地开发服务（Vite）
pnpm dev

# 类型检查
pnpm run check:type

# 打包发布游戏到 dist/
pnpm run build:game

# 预览打包后的 dist/
pnpm preview
\`\`\`

## 目录说明

- \`public/content/\`：地图、怪物、道具、图块、贴图、音频、动画与字体等游戏资源
- \`src/content/\`：自定义事件与道具效果脚本
- \`src/data/\`：数据端逻辑（战斗、寻路、移动、钩子与插件）
- \`src/client/\`：渲染端 UI、地图渲染与交互控制
- \`script/\`：游戏构建脚本（输出 \`dist/\` 含 \`index.html\`、\`data.js\` 与裁剪压缩后的 \`content/\`）
`;
    await writeFile(resolve(templateDir, 'README.md'), readme, 'utf-8');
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
    const version = await readTemplateVersion();
    const archiveName = `template-${version}`;
    const zipPath = resolve(base, `${archiveName}.zip`);

    await ensureDir(templateDir);
    await emptyDir(templateDir);

    await Promise.all([
        ...TEMPLATE_DIRS.map(rel =>
            copy(resolve(base, rel), resolve(templateDir, rel), {
                filter: shouldCopyPath
            })
        ),
        ...TEMPLATE_SCRIPTS.map(rel =>
            copy(resolve(base, rel), resolve(templateDir, rel))
        ),
        ...TEMPLATE_ROOT_FILES.map(rel =>
            copy(resolve(base, rel), resolve(templateDir, rel))
        )
    ]);

    await writeTemplatePackageJson();
    await writeTemplateTsconfigNode();
    await writeTemplateReadme(version);

    await createZipArchive(templateDir, zipPath, archiveName);

    const dirStats = await statDirectory(templateDir);
    const zipStats = await stat(zipPath);

    console.log(`样板 (${version}) 打包完成：`);
    console.log(
        `  目录：${templateDir}（${dirStats.files} 个文件，${formatSize(dirStats.size)}）`
    );
    console.log(`  压缩包：${zipPath}（${formatSize(zipStats.size)}）`);
}

packTemplate().catch(reason => {
    console.error(reason);
    process.exit(1);
});
