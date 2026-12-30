import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSourceArchive } from '../build-source';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'mota-build-source-'));
    tempDirs.push(dir);
    return dir;
}

async function writeFixture(
    root: string,
    relPath: string,
    content: string
): Promise<void> {
    const full = join(root, relPath);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, content, 'utf-8');
}

/** 列出 zip 内的全部文件条目路径（统一为 posix 斜杠） */
async function listZipEntries(zipPath: string): Promise<string[]> {
    const script = [
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        `$z = [System.IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}')`,
        'try { $z.Entries | ForEach-Object { $_.FullName } } finally { $z.Dispose() }'
    ].join('; ');
    const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-Command',
        script
    ]);
    return stdout
        .split(/\r?\n/)
        .map(line => line.trim().replace(/\\/g, '/'))
        .filter(Boolean)
        .sort();
}

/** 读取 zip 内指定条目的 UTF-8 文本内容 */
async function readZipEntryText(
    zipPath: string,
    entryName: string
): Promise<string> {
    const script = [
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        `$z = [System.IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}')`,
        `try { $e = $z.GetEntry('${entryName.replace(/'/g, "''")}'); $r = New-Object System.IO.StreamReader($e.Open()); try { $r.ReadToEnd() } finally { $r.Dispose() } } finally { $z.Dispose() }`
    ].join('; ');
    const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-Command',
        script
    ]);
    return stdout;
}

afterEach(async () => {
    const dirs = tempDirs.splice(0);
    await Promise.all(
        dirs.map(dir => rm(dir, { recursive: true, force: true }))
    );
});

describe('buildSourceArchive', () => {
    // 验证源码归档包含源码、配置与内置编辑器包，并跳过 public/content、测试文件、create-template 与内部发版脚本
    it('archives project sources and vendored editor packs while excluding public/content and tests', async () => {
        const root = await createTempDir();
        const zipPath = join(root, 'dist', 'source.zip');
        await mkdir(dirname(zipPath), { recursive: true });

        await writeFixture(
            root,
            'package.json',
            JSON.stringify({ name: 'my-tower', version: '1.0.0' }, null, 4)
        );
        await writeFixture(root, 'index.html', '<title>game</title>');
        await writeFixture(root, 'editor.html', '<title>editor</title>');
        await writeFixture(root, 'LICENSE', 'LGPL-3.0');
        await writeFixture(root, 'tsconfig.json', '{}');
        await writeFixture(root, 'tsconfig.node.json', '{}');
        await writeFixture(root, 'vite.config.ts', 'export default {};');
        await writeFixture(root, 'src/bootstrap.ts', 'export {};');
        await writeFixture(root, 'src/__test__/demo.test.ts', 'test');
        await writeFixture(root, 'packages/common/src/index.ts', 'export {};');
        await writeFixture(
            root,
            'packages/create-template/src/cli.ts',
            'internal'
        );
        await writeFixture(
            root,
            'packages-user/data-base/src/a.ts',
            'export {};'
        );
        await writeFixture(root, 'script/build-game.ts', 'export {};');
        await writeFixture(root, 'script/pack-template.ts', 'internal');
        await writeFixture(
            root,
            'vendor/motajs-editor/motajs-editor-core.tgz',
            'tgz-bytes'
        );
        await writeFixture(root, 'public/content/core.jsonc', '{}');
        await writeFixture(root, 'public/content/texture/hero.png', 'png');

        const stats = await buildSourceArchive({
            rootDir: root,
            outputPath: zipPath
        });

        const entries = await listZipEntries(zipPath);
        expect(stats.files).toBe(entries.length);
        expect(stats.size).toBeGreaterThan(0);

        expect(entries).toContain('package.json');
        expect(entries).toContain('index.html');
        expect(entries).toContain('editor.html');
        expect(entries).toContain('LICENSE');
        expect(entries).toContain('src/bootstrap.ts');
        expect(entries).toContain('packages/common/src/index.ts');
        expect(entries).toContain('packages-user/data-base/src/a.ts');
        expect(entries).toContain('script/build-game.ts');
        expect(entries).toContain(
            'vendor/motajs-editor/motajs-editor-core.tgz'
        );

        expect(entries.some(e => e.startsWith('public/'))).toBe(false);
        expect(entries.some(e => e.includes('__test__'))).toBe(false);
        expect(
            entries.some(e => e.startsWith('packages/create-template/'))
        ).toBe(false);
        expect(entries).not.toContain('script/pack-template.ts');
    });

    // 验证当检测到兄弟仓库本地编辑器 tarball 引用时，自动将其纳入 vendor/motajs-editor 并重写配置与锁文件
    it('vendors sibling local editor tarballs and rewrites manifest and lockfile references', async () => {
        const parent = await createTempDir();
        const root = join(parent, 'template');
        const zipPath = join(root, 'dist', 'source.zip');
        await mkdir(dirname(zipPath), { recursive: true });

        await writeFixture(
            parent,
            'motajs-monorepo/.local-packs/motajs-editor-core.tgz',
            'local-pack-content'
        );
        await writeFixture(
            root,
            'package.json',
            JSON.stringify(
                {
                    name: 'mota-ts',
                    devDependencies: {
                        '@motajs/editor-core':
                            'file:../motajs-monorepo/.local-packs/motajs-editor-core.tgz'
                    }
                },
                null,
                4
            )
        );
        await writeFixture(
            root,
            'pnpm-workspace.yaml',
            "overrides:\n  '@motajs/editor-core': 'file:../motajs-monorepo/.local-packs/motajs-editor-core.tgz'\n"
        );
        await writeFixture(
            root,
            'pnpm-lock.yaml',
            'importers:\n  .:\n    specifier: file:../motajs-monorepo/.local-packs/motajs-editor-core.tgz\n  packages/create-template: {}\n\npackages: {}\n'
        );
        await writeFixture(root, '.gitignore', 'node_modules\n*.tgz\n');
        await writeFixture(root, 'src/index.ts', 'export {};');

        await buildSourceArchive({
            rootDir: root,
            outputPath: zipPath
        });

        const entries = await listZipEntries(zipPath);
        expect(entries).toContain(
            'vendor/motajs-editor/motajs-editor-core.tgz'
        );

        const pkgText = await readZipEntryText(zipPath, 'package.json');
        const wsText = await readZipEntryText(zipPath, 'pnpm-workspace.yaml');
        const lockText = await readZipEntryText(zipPath, 'pnpm-lock.yaml');
        const gitignoreText = await readZipEntryText(zipPath, '.gitignore');

        expect(pkgText).toContain(
            'file:vendor/motajs-editor/motajs-editor-core.tgz'
        );
        expect(pkgText).not.toContain('motajs-monorepo');
        expect(wsText).toContain(
            'file:vendor/motajs-editor/motajs-editor-core.tgz'
        );
        expect(wsText).not.toContain('motajs-monorepo');
        expect(lockText).toContain(
            'file:vendor/motajs-editor/motajs-editor-core.tgz'
        );
        expect(lockText).not.toContain('motajs-monorepo');
        expect(lockText).not.toContain('packages/create-template');
        expect(gitignoreText).toContain('!vendor/motajs-editor/*.tgz');

        // 确认原目录未被修改
        const origPkg = await readFile(join(root, 'package.json'), 'utf-8');
        expect(origPkg).toContain('motajs-monorepo');
    });
});
