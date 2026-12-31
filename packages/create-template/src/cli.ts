import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename, dirname, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import {
    isDirEmptyOrMissing,
    parseCliArgs,
    scaffoldProject,
    toValidPackageName
} from './scaffold';

const DEFAULT_DIR = 'my-mota-tower';
const DEFAULT_TITLE = '魔塔样板';

const HELP_TEXT = `用法：
  pnpm create @motajs/template [目录名] [选项]

选项：
  --name <id>      工程标识（同时写入 package.json 与 core.jsonc）
  --title <title>  游戏标题（写入 core.jsonc、index.html 与 editor.html）
  -y, --yes        非交互模式，全部使用默认值
  -f, --force      目标目录非空时直接清空覆盖
  --install        创建完成后自动执行 pnpm install
  --no-install     跳过 pnpm install 询问
  -v, --version    显示版本号
  -h, --help       显示帮助信息
`;

/**
 * 读取当前包版本号
 * @param packageRoot 包根目录
 */
async function readPackageVersion(packageRoot: string): Promise<string> {
    const pkgPath = resolve(packageRoot, 'package.json');
    const raw = await readFile(pkgPath, 'utf-8');
    const data = JSON.parse(raw) as { version?: string };
    return data.version ?? '0.0.0';
}

/**
 * 在目标目录执行 pnpm install
 * @param cwd 项目根目录
 */
function runPnpmInstall(cwd: string): Promise<number> {
    return new Promise((resolvePromise, rejectPromise) => {
        const isWin = process.platform === 'win32';
        const child = spawn(isWin ? 'pnpm.cmd' : 'pnpm', ['install'], {
            cwd,
            stdio: 'inherit',
            shell: isWin
        });
        child.on('error', rejectPromise);
        child.on('close', code => resolvePromise(code ?? 1));
    });
}

async function main(): Promise<void> {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const packageRoot = resolve(currentDir, '..');
    const templateDir = resolve(packageRoot, 'template');
    const options = parseCliArgs(process.argv.slice(2));

    if (options.help) {
        process.stdout.write(HELP_TEXT);
        return;
    }

    const version = await readPackageVersion(packageRoot);
    if (options.version) {
        process.stdout.write(`@motajs/create-template v${version}\n`);
        return;
    }

    process.stdout.write(`\nMotaJS 魔塔样板脚手架 (v${version})\n\n`);

    const interactive = !options.yes && Boolean(process.stdin.isTTY);
    const rl = interactive
        ? createInterface({ input: process.stdin, output: process.stdout })
        : null;

    const ask = async (label: string, fallback: string): Promise<string> => {
        if (!rl) return fallback;
        const answer = (await rl.question(`${label} (${fallback}): `)).trim();
        return answer || fallback;
    };

    const askConfirm = async (
        label: string,
        defaultYes: boolean
    ): Promise<boolean> => {
        if (!rl) return defaultYes;
        const hint = defaultYes ? 'Y/n' : 'y/N';
        const answer = (await rl.question(`${label} (${hint}): `))
            .trim()
            .toLowerCase();
        if (!answer) return defaultYes;
        return answer === 'y' || answer === 'yes';
    };

    let targetInput = options.targetDir;
    if (!targetInput) {
        targetInput = await ask('项目目录名', DEFAULT_DIR);
    }

    const targetDir = resolve(process.cwd(), targetInput);
    const isEmpty = await isDirEmptyOrMissing(targetDir);
    let overwrite = options.force;

    if (!isEmpty && !overwrite) {
        if (!interactive) {
            rl?.close();
            process.stderr.write(
                `错误：目录 "${targetInput}" 非空，请使用 --force 覆盖或更换目录。\n`
            );
            process.exit(1);
        }
        const confirmed = await askConfirm(
            `目标目录 "${targetInput}" 非空，是否清空并覆盖？`,
            false
        );
        if (!confirmed) {
            rl?.close();
            process.stdout.write('已取消创建。\n');
            return;
        }
        overwrite = true;
    }

    const defaultName = toValidPackageName(basename(targetDir));
    const projectName =
        options.name ?? (await ask('工程标识 (name)', defaultName));
    const gameTitle =
        options.title ?? (await ask('游戏标题 (title)', DEFAULT_TITLE));

    let shouldInstall = options.install;
    if (shouldInstall === undefined) {
        shouldInstall = interactive
            ? await askConfirm('是否立即执行 pnpm install？', false)
            : false;
    }

    rl?.close();

    process.stdout.write(`\n正在创建项目到 ${targetDir} ...\n`);
    await scaffoldProject({
        templateDir,
        targetDir,
        projectName,
        gameTitle,
        overwrite
    });

    let installed = false;
    if (shouldInstall) {
        process.stdout.write('\n正在安装依赖 (pnpm install)...\n');
        const code = await runPnpmInstall(targetDir);
        installed = code === 0;
        if (!installed) {
            process.stderr.write(
                `\npnpm install 退出码 ${code}，可稍后进入目录手动执行。\n`
            );
        }
    }

    const relDir = relative(process.cwd(), targetDir);
    process.stdout.write('\n项目创建完成！接下来可以运行：\n\n');
    if (relDir) {
        process.stdout.write(`  cd ${relDir}\n`);
    }
    if (!installed) {
        process.stdout.write('  pnpm install\n');
    }
    process.stdout.write(
        '  pnpm dev          # 启动本地开发服务（游戏 / 与编辑器 /editor.html）\n'
    );
    process.stdout.write(
        '  pnpm run editor   # 启动开发服务并直接打开可视化编辑器\n'
    );
    process.stdout.write('  pnpm run build:game\n\n');
}

main().catch(err => {
    process.stderr.write(
        `创建失败：${err instanceof Error ? err.message : String(err)}\n`
    );
    process.exit(1);
});
