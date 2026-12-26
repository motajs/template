/* eslint-disable no-console */
import { copy, emptyDir, ensureDir } from 'fs-extra';
import { readFile, stat, writeFile } from 'fs/promises';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { build } from 'vite';
import { packTemplateDirectory } from './pack-template';
import { formatSize } from './utils';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = resolve(rootDir, 'packages/create-template');
const distDir = resolve(pkgDir, 'dist');
const embeddedTemplateDir = resolve(pkgDir, 'template');

/**
 * 同步根 package.json 的版本号到 @motajs/create-template
 */
async function syncPackageVersion(): Promise<string> {
    const rootPkg = JSON.parse(
        await readFile(resolve(rootDir, 'package.json'), 'utf-8')
    ) as { version: string };
    const createPkgPath = resolve(pkgDir, 'package.json');
    const createPkg = JSON.parse(
        await readFile(createPkgPath, 'utf-8')
    ) as Record<string, unknown>;
    createPkg.version = rootPkg.version;
    await writeFile(
        createPkgPath,
        JSON.stringify(createPkg, null, 4) + '\n',
        'utf-8'
    );
    return rootPkg.version;
}

/**
 * 以 Node ESM 模式构建零依赖 CLI 入口 dist/cli.mjs
 */
async function buildCli(): Promise<void> {
    await ensureDir(distDir);
    await emptyDir(distDir);

    await build({
        configFile: false,
        root: pkgDir,
        logLevel: 'silent',
        build: {
            outDir: distDir,
            emptyOutDir: true,
            copyPublicDir: false,
            minify: false,
            target: 'node24',
            ssr: resolve(pkgDir, 'src/cli.ts'),
            rollupOptions: {
                output: {
                    format: 'es',
                    entryFileNames: 'cli.mjs',
                    banner: '#!/usr/bin/env node'
                }
            }
        }
    });
}

async function packCreateTemplate(): Promise<void> {
    const pkgVersion = await syncPackageVersion();
    await buildCli();

    const templateStats = await packTemplateDirectory(embeddedTemplateDir, {
        renameForPublish: true
    });

    await copy(resolve(rootDir, 'LICENSE'), resolve(pkgDir, 'LICENSE'));

    const cliStats = await stat(resolve(distDir, 'cli.mjs'));
    console.log(`@motajs/create-template (${pkgVersion}) 构建完成：`);
    console.log(
        `  CLI：${resolve(distDir, 'cli.mjs')}（${formatSize(cliStats.size)}）`
    );
    console.log(
        `  内置样板：${embeddedTemplateDir}（${templateStats.files} 个文件，${formatSize(templateStats.size)}）`
    );
}

packCreateTemplate().catch(reason => {
    console.error(reason);
    process.exit(1);
});
