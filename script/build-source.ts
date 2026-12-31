import archiver from 'archiver';
import { createWriteStream } from 'fs';
import { access, readdir, readFile, stat } from 'fs/promises';
import { basename, join, relative, resolve } from 'path';

/** 需要原样检查并归档的工程根目录文件（manifest 与锁文件单独处理） */
const SOURCE_ROOT_FILES = [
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

/** 需要递归收集源码的工程目录（不含 public/content，该目录已输出到 dist/content） */
const SOURCE_DIRS = [
    'src',
    'packages',
    'packages-user',
    'script',
    '.vscode',
    'vendor'
];

/** 收集源码时始终跳过的目录名 */
const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', '__test__']);

/** 收集源码时始终跳过的测试文件后缀 */
const TEST_FILE_PATTERN = /\.(?:test|perf)\.tsx?$/;

/** 仅用于主仓库内部发版的脚本文件名（随样板或源码包分发时剔除） */
const INTERNAL_REPO_SCRIPTS = new Set([
    'pack-template.ts',
    'pack-create-template.ts',
    'check-touched-jsdoc.ts',
    'check-data-circular.ts',
    'check-data-type.ts',
    'test-data-node.ts',
    'lines.ts',
    'build-lib.ts'
]);

/** 本地开发期指向兄弟仓库的编辑器依赖包前缀 */
const LOCAL_EDITOR_PACK_PREFIX = 'file:../motajs-monorepo/.local-packs/';

/** 打包到源码包内的编辑器依赖包目录 */
const VENDOR_EDITOR_DIR = 'vendor/motajs-editor';
const VENDOR_EDITOR_PREFIX = `file:${VENDOR_EDITOR_DIR}/`;

/** 匹配本地编辑器 tarball 引用 */
const LOCAL_EDITOR_PACK_PATTERN =
    /file:\.\.\/motajs-monorepo\/\.local-packs\/([^'"\s(),]+?\.tgz)/g;

export interface ISourceArchiveOptions {
    /** 项目根目录绝对路径 */
    readonly rootDir: string;
    /** 输出 zip 文件绝对路径 */
    readonly outputPath: string;
}

export interface ISourceArchiveStats {
    /** 写入压缩包的文件总数 */
    readonly files: number;
    /** 压缩包最终字节数 */
    readonly size: number;
}

async function pathExists(target: string): Promise<boolean> {
    return access(target).then(
        () => true,
        () => false
    );
}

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

function rewriteLocalEditorPackRefs(content: string): string {
    return content.split(LOCAL_EDITOR_PACK_PREFIX).join(VENDOR_EDITOR_PREFIX);
}

function isSkippedRelativePath(relPosix: string, fileName: string): boolean {
    if (
        relPosix === 'packages/create-template' ||
        relPosix.startsWith('packages/create-template/')
    ) {
        return true;
    }

    const segments = relPosix.split('/');
    for (const seg of segments) {
        if (SKIP_DIR_NAMES.has(seg)) return true;
    }

    if (TEST_FILE_PATTERN.test(fileName)) {
        return true;
    }

    if (
        segments.length === 2 &&
        segments[0] === 'script' &&
        INTERNAL_REPO_SCRIPTS.has(fileName)
    ) {
        return true;
    }

    return false;
}

async function collectDirectoryFiles(
    rootDir: string,
    dirPath: string,
    output: string[]
): Promise<void> {
    const entries = await readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
        const full = join(dirPath, entry.name);
        const relPosix = relative(rootDir, full).replace(/\\/g, '/');
        if (isSkippedRelativePath(relPosix, entry.name)) {
            continue;
        }
        if (entry.isDirectory()) {
            await collectDirectoryFiles(rootDir, full, output);
        } else if (entry.isFile()) {
            output.push(relPosix);
        }
    }
}

function buildArchiveTsconfigNode(): string {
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
    return JSON.stringify(config, null, 4) + '\n';
}

function stripCreateTemplateImporter(lockText: string): string {
    return lockText.replace(
        /\r?\n {2}packages\/create-template:[\s\S]*?(?=\r?\n\r?\n|\r?\n {2}\S)/,
        ''
    );
}

/**
 * 将项目源码（不含 public/content 素材与测试文件）打包为独立可还原的 source.zip，
 * 满足 LGPL-3.0 对随分发提供对应源码与构建脚本的要求。
 * @param options 源码打包配置
 */
export async function buildSourceArchive(
    options: ISourceArchiveOptions
): Promise<ISourceArchiveStats> {
    const rootDir = resolve(options.rootDir);
    const outputPath = resolve(options.outputPath);

    const pkgPath = resolve(rootDir, 'package.json');
    const workspacePath = resolve(rootDir, 'pnpm-workspace.yaml');
    const lockPath = resolve(rootDir, 'pnpm-lock.yaml');
    const gitignorePath = resolve(rootDir, '.gitignore');
    const tsconfigNodePath = resolve(rootDir, 'tsconfig.node.json');

    const [rawPkg, rawWorkspace, rawLock, rawGitignore, hasCreateTemplate] =
        await Promise.all([
            readFile(pkgPath, 'utf-8').catch(() => null),
            readFile(workspacePath, 'utf-8').catch(() => null),
            readFile(lockPath, 'utf-8').catch(() => null),
            readFile(gitignorePath, 'utf-8').catch(() => null),
            pathExists(resolve(rootDir, 'packages/create-template'))
        ]);

    const localPacks = collectLocalEditorPacks(
        [rawPkg ?? '', rawWorkspace ?? ''].filter(Boolean)
    );

    const dirFiles: string[] = [];
    for (const dirName of SOURCE_DIRS) {
        const fullDir = resolve(rootDir, dirName);
        if (await pathExists(fullDir)) {
            await collectDirectoryFiles(rootDir, fullDir, dirFiles);
        }
    }

    const rootFiles: string[] = [];
    for (const fileName of SOURCE_ROOT_FILES) {
        if (await pathExists(resolve(rootDir, fileName))) {
            rootFiles.push(fileName);
        }
    }

    const includedNames = new Set<string>([...dirFiles, ...rootFiles]);
    let fileCount = 0;

    await new Promise<void>((resolvePromise, rejectPromise) => {
        const output = createWriteStream(outputPath);
        const archive = archiver('zip', { zlib: { level: 9 } });

        output.on('close', () => resolvePromise());
        output.on('error', rejectPromise);
        archive.on('error', rejectPromise);

        archive.pipe(output);

        const appendFile = (absPath: string, name: string): void => {
            archive.file(absPath, { name });
            fileCount += 1;
        };

        const appendText = (text: string, name: string): void => {
            archive.append(text, { name });
            fileCount += 1;
        };

        for (const rel of rootFiles) {
            appendFile(resolve(rootDir, rel), rel);
        }

        for (const rel of dirFiles) {
            appendFile(resolve(rootDir, rel), rel);
        }

        if (rawPkg !== null) {
            appendText(rewriteLocalEditorPackRefs(rawPkg), 'package.json');
        }

        if (rawWorkspace !== null) {
            appendText(
                rewriteLocalEditorPackRefs(rawWorkspace),
                'pnpm-workspace.yaml'
            );
        }

        if (rawLock !== null) {
            const cleanedLock = rewriteLocalEditorPackRefs(
                stripCreateTemplateImporter(rawLock)
            );
            appendText(cleanedLock, 'pnpm-lock.yaml');
        }

        if (rawGitignore !== null) {
            const needsNegation =
                localPacks.length > 0 &&
                !rawGitignore.includes(`!${VENDOR_EDITOR_DIR}/*.tgz`);
            const gitignoreText = needsNegation
                ? `${rawGitignore.trimEnd()}\n\n# 保留随源码包内置的本地编辑器依赖包\n!${VENDOR_EDITOR_DIR}/*.tgz\n`
                : rawGitignore;
            appendText(gitignoreText, '.gitignore');
        }

        const finalizeArchive = async (): Promise<void> => {
            if (hasCreateTemplate) {
                appendText(buildArchiveTsconfigNode(), 'tsconfig.node.json');
            } else if (await pathExists(tsconfigNodePath)) {
                appendFile(tsconfigNodePath, 'tsconfig.node.json');
            }

            if (localPacks.length > 0) {
                const localPacksDir = resolve(
                    rootDir,
                    '../motajs-monorepo/.local-packs'
                );
                for (const packFile of localPacks) {
                    const destName = `${VENDOR_EDITOR_DIR}/${basename(packFile)}`;
                    if (includedNames.has(destName)) continue;
                    const srcPack = resolve(localPacksDir, packFile);
                    if (await pathExists(srcPack)) {
                        appendFile(srcPack, destName);
                        includedNames.add(destName);
                    }
                }
            }

            await archive.finalize();
        };

        finalizeArchive().catch(rejectPromise);
    });

    const zipStats = await stat(outputPath);
    return {
        files: fileCount,
        size: zipStats.size
    };
}
