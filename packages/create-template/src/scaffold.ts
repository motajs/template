import {
    copyFile,
    mkdir,
    readdir,
    readFile,
    rm,
    stat,
    writeFile
} from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

export interface ICliOptions {
    /** 目标项目目录（可为相对路径或绝对路径） */
    targetDir?: string;
    /** 工程标识与 package.json 名称 */
    name?: string;
    /** 游戏标题 */
    title?: string;
    /** 非交互模式，全部使用默认值 */
    yes: boolean;
    /** 目录非空时直接清空覆盖 */
    force: boolean;
    /** 是否自动执行 pnpm install，未指定时交互询问 */
    install?: boolean;
    /** 显示帮助 */
    help: boolean;
    /** 显示版本号 */
    version: boolean;
}

export interface IScaffoldOptions {
    /** 内置样板目录路径 */
    readonly templateDir: string;
    /** 目标项目目录绝对路径 */
    readonly targetDir: string;
    /** 工程标识（写入 package.json 与 core.jsonc） */
    readonly projectName: string;
    /** 游戏标题（写入 core.jsonc、index.html 与 editor.html） */
    readonly gameTitle: string;
    /** 是否先清空目标目录 */
    readonly overwrite?: boolean;
}

/**
 * 解析命令行参数
 * @param argv 原始参数列表（不含 node 与脚本路径）
 */
export function parseCliArgs(argv: readonly string[]): ICliOptions {
    const options: ICliOptions = {
        yes: false,
        force: false,
        help: false,
        version: false
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '-h' || arg === '--help') {
            options.help = true;
        } else if (arg === '-v' || arg === '--version') {
            options.version = true;
        } else if (arg === '-y' || arg === '--yes') {
            options.yes = true;
        } else if (arg === '-f' || arg === '--force') {
            options.force = true;
        } else if (arg === '--install') {
            options.install = true;
        } else if (arg === '--no-install') {
            options.install = false;
        } else if (arg === '--name' && i + 1 < argv.length) {
            options.name = argv[++i];
        } else if (arg.startsWith('--name=')) {
            options.name = arg.slice('--name='.length);
        } else if (arg === '--title' && i + 1 < argv.length) {
            options.title = argv[++i];
        } else if (arg.startsWith('--title=')) {
            options.title = arg.slice('--title='.length);
        } else if (!arg.startsWith('-') && !options.targetDir) {
            options.targetDir = arg;
        }
    }

    return options;
}

/**
 * 将任意目录名或字符串规范化为合法的 npm 包名 / 工程标识
 * @param raw 原始输入名称
 */
export function toValidPackageName(raw: string): string {
    const cleaned = raw
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/^[._]+/, '')
        .replace(/[^a-z0-9-_~]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return cleaned || 'mota-tower';
}

/**
 * 校验目录是否为空或不存在
 * @param dir 目录路径
 */
export async function isDirEmptyOrMissing(dir: string): Promise<boolean> {
    const info = await stat(dir).catch(() => null);
    if (!info) return true;
    const entries = await readdir(dir);
    return (
        entries.length === 0 || (entries.length === 1 && entries[0] === '.git')
    );
}

/**
 * 清空目录内容（保留 .git 目录以免破坏已有仓库）
 * @param dir 目标目录
 */
async function emptyDirectoryKeepGit(dir: string): Promise<void> {
    const entries = await readdir(dir);
    for (const entry of entries) {
        if (entry === '.git') continue;
        await rm(join(dir, entry), { recursive: true, force: true });
    }
}

/** 发布包内防过滤重命名表：键为包内文件名，值为创建项目时还原的文件名 */
const RESTORE_FILE_NAMES: Readonly<Record<string, string>> = {
    _gitignore: '.gitignore',
    '_pnpm-lock.yaml': 'pnpm-lock.yaml'
};

/**
 * 递归复制样板目录，并将 `_gitignore` / `_pnpm-lock.yaml` 还原为原文件名
 * @param sourceDir 源目录
 * @param targetDir 目标目录
 */
async function copyTemplateRecursive(
    sourceDir: string,
    targetDir: string
): Promise<void> {
    await mkdir(targetDir, { recursive: true });
    const entries = await readdir(sourceDir, { withFileTypes: true });
    for (const entry of entries) {
        const src = join(sourceDir, entry.name);
        const targetName = RESTORE_FILE_NAMES[entry.name] ?? entry.name;
        const dest = join(targetDir, targetName);
        if (entry.isDirectory()) {
            await copyTemplateRecursive(src, dest);
        } else {
            await copyFile(src, dest);
        }
    }
}

/**
 * 保留 jsonc 顶部注释前缀并更新 core.jsonc 的 name 与 title 字段
 * @param content 原始 core.jsonc 文本
 * @param projectName 工程标识
 * @param gameTitle 游戏标题
 */
export function patchCoreJsonc(
    content: string,
    projectName: string,
    gameTitle: string
): string {
    const lines = content.split(/\r?\n/);
    const prefixLines: string[] = [];
    let bodyStart = 0;
    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (trimmed === '' || trimmed.startsWith('//')) {
            prefixLines.push(lines[i]);
            bodyStart = i + 1;
        } else {
            break;
        }
    }

    const bodyText = lines
        .slice(bodyStart)
        .filter(line => !line.trim().startsWith('//'))
        .join('\n');
    const data = JSON.parse(bodyText) as Record<string, unknown>;
    data.name = projectName;
    data.title = gameTitle;

    const prefix = prefixLines.length > 0 ? prefixLines.join('\n') + '\n' : '';
    return prefix + JSON.stringify(data, null, 4) + '\n';
}

/**
 * 转义 HTML 文本节点中的特殊字符
 * @param text 原始标题文本
 */
function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * 替换 index.html 中的 <title> 标签内容
 * @param html 原始 HTML 文本
 * @param gameTitle 游戏标题
 */
export function patchIndexHtml(html: string, gameTitle: string): string {
    const safeTitle = escapeHtml(gameTitle);
    return html.replace(
        /<title>[\s\S]*?<\/title>/i,
        `<title>${safeTitle}</title>`
    );
}

/**
 * 更新 package.json 中的 name 字段
 * @param raw 原始 package.json 文本
 * @param packageName 规范化后的包名
 */
export function patchPackageJson(raw: string, packageName: string): string {
    const data = JSON.parse(raw) as Record<string, unknown>;
    data.name = packageName;
    return JSON.stringify(data, null, 4) + '\n';
}

/**
 * 执行样板创建：复制文件、还原 .gitignore 并写入工程名称与标题
 * @param options 创建配置
 */
export async function scaffoldProject(
    options: IScaffoldOptions
): Promise<void> {
    const targetDir = resolve(options.targetDir);
    const exists = (await stat(targetDir).catch(() => null)) !== null;

    if (exists && options.overwrite) {
        await emptyDirectoryKeepGit(targetDir);
    }

    await copyTemplateRecursive(options.templateDir, targetDir);

    const packageName = toValidPackageName(
        options.projectName || basename(targetDir)
    );
    const projectName = options.projectName.trim() || packageName;
    const gameTitle = options.gameTitle.trim() || '魔塔样板';

    const pkgPath = join(targetDir, 'package.json');
    const pkgRaw = await readFile(pkgPath, 'utf-8');
    await writeFile(pkgPath, patchPackageJson(pkgRaw, packageName), 'utf-8');

    const corePath = join(targetDir, 'public/content/core.jsonc');
    const coreRaw = await readFile(corePath, 'utf-8');
    await writeFile(
        corePath,
        patchCoreJsonc(coreRaw, projectName, gameTitle),
        'utf-8'
    );

    const htmlPath = join(targetDir, 'index.html');
    const htmlRaw = await readFile(htmlPath, 'utf-8');
    await writeFile(htmlPath, patchIndexHtml(htmlRaw, gameTitle), 'utf-8');

    const editorHtmlPath = join(targetDir, 'editor.html');
    const hasEditorHtml =
        (await stat(editorHtmlPath).catch(() => null)) !== null;
    if (hasEditorHtml) {
        const editorHtmlRaw = await readFile(editorHtmlPath, 'utf-8');
        await writeFile(
            editorHtmlPath,
            patchIndexHtml(editorHtmlRaw, `${gameTitle} - 编辑器`),
            'utf-8'
        );
    }
}
