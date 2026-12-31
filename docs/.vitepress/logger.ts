import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { DefaultTheme } from 'vitepress';

interface ILoggerJson {
    readonly error?: Record<string, string>;
    readonly warn?: Record<string, string>;
}

interface IScopeSource {
    readonly scope: string;
    readonly label: string;
    readonly group: string;
    readonly jsonPath: string;
}

const rootDir = resolve('.');
const loggerDocsDir = resolve('./docs/logger');
const sidebarPath = resolve('./docs/.vitepress/loggerSidebar.ts');

const GROUP_ORDER: readonly string[] = [
    '样板业务层（src/*）',
    '游戏业务层（@user/*）',
    '渲染与系统核心（@motajs/*）',
    '基础设施层（@motajs/*）'
];

const CORE_RENDER_PACKAGES = new Set([
    'render',
    'render-vue',
    'render-anim',
    'animate',
    'system',
    'layout'
]);

async function discoverLoggerSources(): Promise<IScopeSource[]> {
    const sources: IScopeSource[] = [];

    // 1. src/*
    const srcDir = join(rootDir, 'src');
    if (existsSync(srcDir)) {
        for (const ent of await readdir(srcDir, { withFileTypes: true })) {
            if (!ent.isDirectory()) continue;
            const jsonPath = join(srcDir, ent.name, 'logger.json');
            if (existsSync(jsonPath)) {
                sources.push({
                    scope: ent.name,
                    label: `src/${ent.name}`,
                    group: '样板业务层（src/*）',
                    jsonPath
                });
            }
        }
    }

    // 2. packages-user/*
    const userDir = join(rootDir, 'packages-user');
    if (existsSync(userDir)) {
        for (const ent of await readdir(userDir, { withFileTypes: true })) {
            if (!ent.isDirectory()) continue;
            const jsonPath = join(userDir, ent.name, 'src', 'logger.json');
            if (existsSync(jsonPath)) {
                sources.push({
                    scope: ent.name,
                    label: `@user/${ent.name}`,
                    group: '游戏业务层（@user/*）',
                    jsonPath
                });
            }
        }
    }

    // 3. packages/*
    const pkgDir = join(rootDir, 'packages');
    if (existsSync(pkgDir)) {
        for (const ent of await readdir(pkgDir, { withFileTypes: true })) {
            if (!ent.isDirectory() || ent.name === 'create-template') continue;
            const jsonPath = join(pkgDir, ent.name, 'src', 'logger.json');
            if (existsSync(jsonPath)) {
                const group = CORE_RENDER_PACKAGES.has(ent.name)
                    ? '渲染与系统核心（@motajs/*）'
                    : '基础设施层（@motajs/*）';
                sources.push({
                    scope: ent.name,
                    label: `@motajs/${ent.name}`,
                    group,
                    jsonPath
                });
            }
        }
    }

    sources.sort((a, b) => {
        const ga = GROUP_ORDER.indexOf(a.group);
        const gb = GROUP_ORDER.indexOf(b.group);
        if (ga !== gb) return ga - gb;
        return a.scope.localeCompare(b.scope);
    });
    return sources;
}

function sortCodes(codes: readonly string[]): string[] {
    return [...codes].sort((a, b) => {
        const na = Number(a);
        const nb = Number(b);
        const aNum = Number.isFinite(na) && String(na) === a;
        const bNum = Number.isFinite(nb) && String(nb) === b;
        if (aNum && bNum) return na - nb;
        if (aNum) return -1;
        if (bNum) return 1;
        return a.localeCompare(b);
    });
}

function escapeInline(text: string): string {
    return text
        .replace(/\\/g, '\\\\')
        .replace(/\$/g, '\\$')
        .replace(/\n/g, ' ');
}

function renderScopeMarkdown(
    source: IScopeSource,
    data: ILoggerJson
): {
    readonly markdown: string;
    readonly errorCount: number;
    readonly warnCount: number;
} {
    const errors = Object.entries(data.error ?? {}).filter(([, v]) =>
        Boolean(v)
    );
    const warns = Object.entries(data.warn ?? {}).filter(([, v]) => Boolean(v));
    const errorKeys = sortCodes(errors.map(([k]) => k));
    const warnKeys = sortCodes(warns.map(([k]) => k));

    const lines: string[] = [
        `# ${source.label}（\`${source.scope}\`）`,
        '',
        `本页列出 \`${source.label}\` 模块（命名空间 \`${source.scope}\`）的错误码与警告码，由对应模块的 \`logger.json\` 自动生成。`,
        ''
    ];

    lines.push(`## 错误码（Error，共 ${errorKeys.length} 条）`, '');
    if (errorKeys.length === 0) {
        lines.push('当前模块无错误码定义。', '');
    } else {
        for (const code of errorKeys) {
            const msg = data.error![code];
            lines.push(`### ${source.scope}:${code} {#error-${code}}`, '');
            lines.push(`- 模板：\`${escapeInline(msg)}\``, '');
        }
    }

    lines.push(`## 警告码（Warning，共 ${warnKeys.length} 条）`, '');
    if (warnKeys.length === 0) {
        lines.push('当前模块无警告码定义。', '');
    } else {
        for (const code of warnKeys) {
            const msg = data.warn![code];
            lines.push(`### ${source.scope}:${code} {#warn-${code}}`, '');
            lines.push(`- 模板：\`${escapeInline(msg)}\``, '');
        }
    }

    return {
        markdown: lines.join('\n'),
        errorCount: errorKeys.length,
        warnCount: warnKeys.length
    };
}

/**
 * 扫描全仓各模块的 `logger.json`，自动生成 `docs/logger/*.md` 与侧边栏配置
 */
export async function generateLoggerDocs(): Promise<void> {
    const sources = await discoverLoggerSources();
    await mkdir(loggerDocsDir, { recursive: true });

    // 清理旧版按号段拆分的 error/ 与 warn/ 子目录
    await rm(join(loggerDocsDir, 'error'), { recursive: true, force: true });
    await rm(join(loggerDocsDir, 'warn'), { recursive: true, force: true });

    const validFiles = new Set<string>(['index.md']);
    const rows: {
        readonly scope: string;
        readonly label: string;
        readonly group: string;
        readonly errorCount: number;
        readonly warnCount: number;
    }[] = [];

    for (const source of sources) {
        const raw = await readFile(source.jsonPath, 'utf-8');
        const data = JSON.parse(raw) as ILoggerJson;
        const { markdown, errorCount, warnCount } = renderScopeMarkdown(
            source,
            data
        );
        const fileName = `${source.scope}.md`;
        validFiles.add(fileName);
        await writeFile(join(loggerDocsDir, fileName), markdown, 'utf-8');
        rows.push({
            scope: source.scope,
            label: source.label,
            group: source.group,
            errorCount,
            warnCount
        });
    }

    // 清理已移除模块的旧文档页
    for (const existing of await readdir(loggerDocsDir)) {
        if (existing.endsWith('.md') && !validFiles.has(existing)) {
            await rm(join(loggerDocsDir, existing), { force: true });
        }
    }

    // 生成 docs/logger/index.md
    const indexLines: string[] = [
        '# 错误码与警告码参考',
        '',
        'MotaJS 3.0 通过 `@motajs/common` 提供的命名空间日志机制（`createLogger(scope, messages)`）由各模块自持错误码与警告码，不再集中写入底层公共表。',
        '',
        '## 控制台格式与文档锚点',
        '',
        '- **错误码**：`[ERROR <scope>:<code>] ... See /_docs/logger/<scope>.html#error-<code>`',
        '- **警告码**：`[WARNING <scope>:<code>] ... See /_docs/logger/<scope>.html#warn-<code>`',
        '',
        "占位符 `\\$1`、`\\$2` 等按参数顺序替换。自定义扩展或插件只需调用 `createLogger('my-plugin', { error: {...}, warn: {...} })` 即可侧载自己的日志空间，并自动纳入全局 `logger.catch()` 与 `logger.addSink()` 管线。",
        '',
        '### 在测试与脚本中捕获日志',
        '',
        '```ts',
        "import { logger } from '@motajs/common';",
        '',
        'const { ret, info } = logger.catch(() => {',
        '    // 捕获期间所有子 Logger 产生的错误与警告（含 scope、code、level、message）',
        '});',
        '```',
        '',
        '## 各模块错误码导航',
        '',
        '| 模块 | 命名空间 | 错误码数 | 警告码数 | 文档页 |',
        '| --- | --- | ---: | ---: | --- |'
    ];

    for (const row of rows) {
        indexLines.push(
            `| \`${row.label}\` | \`${row.scope}\` | ${row.errorCount} | ${row.warnCount} | [查看](./${row.scope}.md) |`
        );
    }
    indexLines.push('');
    await writeFile(
        join(loggerDocsDir, 'index.md'),
        indexLines.join('\n'),
        'utf-8'
    );

    // 生成侧边栏配置
    const sidebar: DefaultTheme.SidebarItem[] = [
        { text: '错误码与警告码参考', link: '/logger/' }
    ];
    for (const group of GROUP_ORDER) {
        const groupRows = rows.filter(r => r.group === group);
        if (groupRows.length === 0) continue;
        sidebar.push({
            text: group,
            collapsed: false,
            items: groupRows.map(r => ({
                text: `${r.label} (${r.errorCount}E / ${r.warnCount}W)`,
                link: `/logger/${r.scope}`
            }))
        });
    }

    const sidebarCode = `import type { DefaultTheme } from 'vitepress';\n\nconst loggerSidebar: DefaultTheme.SidebarItem[] = ${JSON.stringify(sidebar, null, 4)};\n\nexport default loggerSidebar;\n`;
    await writeFile(sidebarPath, sidebarCode, 'utf-8');
}
