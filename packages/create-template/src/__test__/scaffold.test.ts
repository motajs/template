import {
    mkdtemp,
    mkdir,
    readFile,
    rm,
    stat,
    writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    isDirEmptyOrMissing,
    parseCliArgs,
    patchCoreJsonc,
    patchIndexHtml,
    patchPackageJson,
    scaffoldProject,
    toValidPackageName
} from '../scaffold';

const tempDirs: string[] = [];

/** 创建临时目录并登记以便用例结束后清理 */
async function createTempDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'mota-create-template-'));
    tempDirs.push(dir);
    return dir;
}

/** 在指定根目录下写入测试文件 */
async function writeFixtureFile(
    root: string,
    relPath: string,
    content: string
): Promise<void> {
    const full = join(root, relPath);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, content, 'utf-8');
}

afterEach(async () => {
    const dirs = tempDirs.splice(0);
    await Promise.all(
        dirs.map(dir => rm(dir, { recursive: true, force: true }))
    );
});

describe('@motajs/create-template scaffold', () => {
    // 验证命令行参数解析覆盖位置参数、短选项、键值对与布尔开关
    it('parses positional target dir and CLI flags accurately', () => {
        const parsed = parseCliArgs([
            'my-tower',
            '--name',
            'demo-tower',
            '--title=我的魔塔',
            '-y',
            '-f',
            '--install'
        ]);
        expect(parsed).toEqual({
            targetDir: 'my-tower',
            name: 'demo-tower',
            title: '我的魔塔',
            yes: true,
            force: true,
            install: true,
            help: false,
            version: false
        });

        const noInstall = parseCliArgs(['--no-install', '--help']);
        expect(noInstall.install).toBe(false);
        expect(noInstall.help).toBe(true);
    });

    // 验证包名规范化会清洗空格、前导点与非 ASCII 字符并在为空时回退默认值
    it('normalizes arbitrary directory names into valid package names', () => {
        expect(toValidPackageName('My Tower 3.0')).toBe('my-tower-3-0');
        expect(toValidPackageName('.._demo__')).toBe('demo__');
        expect(toValidPackageName('纯中文目录')).toBe('mota-tower');
    });

    // 验证 patchCoreJsonc 在更新 name 与 title 时保留顶部注释前缀
    it('preserves leading jsonc comments when updating core.jsonc', () => {
        const raw = [
            '// Type: ICoreStateCoreConfig',
            '// --- SYSTEM PREFIX END --- //',
            '{',
            '    "name": "template",',
            '    "title": "魔塔样板",',
            '    "version": "3.0-prerelease"',
            '}'
        ].join('\n');

        const patched = patchCoreJsonc(raw, 'my-tower', '星辰之塔');
        expect(
            patched.startsWith(
                '// Type: ICoreStateCoreConfig\n// --- SYSTEM PREFIX END --- //\n'
            )
        ).toBe(true);
        const body = patched
            .split('\n')
            .filter(line => !line.trim().startsWith('//'))
            .join('\n');
        expect(JSON.parse(body)).toEqual({
            name: 'my-tower',
            title: '星辰之塔',
            version: '3.0-prerelease'
        });
    });

    // 验证 patchIndexHtml 替换标题并正确转义 HTML 特殊字符
    it('updates index.html title and escapes HTML entities', () => {
        const html = '<html><head><title>HTML5魔塔</title></head></html>';
        expect(patchIndexHtml(html, 'A & <B>')).toBe(
            '<html><head><title>A &amp; &lt;B&gt;</title></head></html>'
        );
    });

    // 验证 patchPackageJson 只修改 name 且保持其他字段不变
    it('updates package.json name without altering dependencies', () => {
        const raw = JSON.stringify(
            { name: 'mota-ts', version: '3.0.0-prerelease', private: true },
            null,
            4
        );
        const patched = JSON.parse(
            patchPackageJson(raw, 'custom-tower')
        ) as Record<string, unknown>;
        expect(patched).toEqual({
            name: 'custom-tower',
            version: '3.0.0-prerelease',
            private: true
        });
    });

    // 验证 scaffoldProject 正确复制文件、还原 _gitignore 为 .gitignore、写入配置并在覆盖时保留 .git
    it('scaffolds project, restores .gitignore, patches configs, and keeps .git on overwrite', async () => {
        const root = await createTempDir();
        const tplDir = join(root, 'template');
        const targetDir = join(root, 'output');

        await writeFixtureFile(tplDir, '_gitignore', 'node_modules\ndist\n');
        await writeFixtureFile(
            tplDir,
            '_pnpm-lock.yaml',
            "lockfileVersion: '9.0'\n"
        );
        await writeFixtureFile(
            tplDir,
            'package.json',
            JSON.stringify({ name: 'mota-ts', version: '3.0.0-prerelease' })
        );
        await writeFixtureFile(
            tplDir,
            'public/content/core.jsonc',
            '// header\n{ "name": "template", "title": "魔塔样板" }\n'
        );
        await writeFixtureFile(
            tplDir,
            'index.html',
            '<!DOCTYPE html><html><head><title>HTML5魔塔</title></head></html>'
        );
        await writeFixtureFile(tplDir, 'src/hello.txt', 'hello');

        // 预先写入 .git 与旧文件，验证 overwrite 清空旧文件但保留 .git
        await writeFixtureFile(
            targetDir,
            '.git/HEAD',
            'ref: refs/heads/main\n'
        );
        await writeFixtureFile(targetDir, 'stale.txt', 'old');
        expect(await isDirEmptyOrMissing(targetDir)).toBe(false);

        await scaffoldProject({
            templateDir: tplDir,
            targetDir,
            projectName: 'star-tower',
            gameTitle: '星辰魔塔',
            overwrite: true
        });

        expect(await readFile(join(targetDir, '.gitignore'), 'utf-8')).toBe(
            'node_modules\ndist\n'
        );
        expect(await readFile(join(targetDir, 'pnpm-lock.yaml'), 'utf-8')).toBe(
            "lockfileVersion: '9.0'\n"
        );
        expect(
            await stat(join(targetDir, '_gitignore')).catch(() => null)
        ).toBeNull();
        expect(
            await stat(join(targetDir, '_pnpm-lock.yaml')).catch(() => null)
        ).toBeNull();
        expect(
            await stat(join(targetDir, 'stale.txt')).catch(() => null)
        ).toBeNull();
        expect(await readFile(join(targetDir, '.git/HEAD'), 'utf-8')).toBe(
            'ref: refs/heads/main\n'
        );
        expect(
            JSON.parse(await readFile(join(targetDir, 'package.json'), 'utf-8'))
                .name
        ).toBe('star-tower');
        expect(
            await readFile(join(targetDir, 'index.html'), 'utf-8')
        ).toContain('<title>星辰魔塔</title>');
        const coreText = await readFile(
            join(targetDir, 'public/content/core.jsonc'),
            'utf-8'
        );
        expect(coreText).toContain('// header');
        expect(coreText).toContain('"name": "star-tower"');
        expect(coreText).toContain('"title": "星辰魔塔"');
    });

    // 验证 scaffoldProject 会更新 editor.html 标题并完整保留内置编辑器依赖包目录
    it('patches editor.html title and preserves vendored editor packs when present', async () => {
        const root = await createTempDir();
        const tplDir = join(root, 'template');
        const targetDir = join(root, 'output');

        await writeFixtureFile(
            tplDir,
            'package.json',
            JSON.stringify({ name: 'mota-ts', version: '3.0.0-prerelease' })
        );
        await writeFixtureFile(
            tplDir,
            'public/content/core.jsonc',
            '// header\n{ "name": "template", "title": "魔塔样板" }\n'
        );
        await writeFixtureFile(
            tplDir,
            'index.html',
            '<!DOCTYPE html><html><head><title>HTML5魔塔</title></head></html>'
        );
        await writeFixtureFile(
            tplDir,
            'editor.html',
            '<!DOCTYPE html><html><head><title>MotaJS Editor</title></head></html>'
        );
        await writeFixtureFile(
            tplDir,
            'vendor/motajs-editor/motajs-editor-core.tgz',
            'mock-tgz'
        );

        await scaffoldProject({
            templateDir: tplDir,
            targetDir,
            projectName: 'luna-tower',
            gameTitle: '月光魔塔'
        });

        expect(
            await readFile(join(targetDir, 'editor.html'), 'utf-8')
        ).toContain('<title>月光魔塔 - 编辑器</title>');
        expect(
            await readFile(
                join(targetDir, 'vendor/motajs-editor/motajs-editor-core.tgz'),
                'utf-8'
            )
        ).toBe('mock-tgz');
    });
});
