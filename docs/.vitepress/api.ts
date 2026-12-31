import { basename, join, resolve } from 'node:path';
import { DefaultTheme } from 'vitepress';
import { existsSync } from 'node:fs';
import { readdir, stat, writeFile } from 'node:fs/promises';

const apiDir = resolve('./docs/api');
const sidebarConfigPath = resolve('./docs/.vitepress/apiSidebar.ts');

const weight: Record<string, number> = {
    主页: 10,
    函数: 5
};

interface IApiPackageGroup {
    readonly title: string;
    readonly packages: readonly {
        readonly dir: string;
        readonly label: string;
    }[];
}

const API_GROUPS: readonly IApiPackageGroup[] = [
    {
        title: '游戏业务层（@user/*）',
        packages: [
            { dir: 'data-common', label: '@user/data-common' },
            { dir: 'data-base', label: '@user/data-base' },
            { dir: 'data-system', label: '@user/data-system' },
            { dir: 'data-state', label: '@user/data-state' },
            { dir: 'client-base', label: '@user/client-base' },
            { dir: 'client-modules', label: '@user/client-modules' }
        ]
    },
    {
        title: '渲染与系统核心（@motajs/*）',
        packages: [
            { dir: 'render', label: '@motajs/render' },
            { dir: 'render-vue', label: '@motajs/render-vue' },
            { dir: 'render-anim', label: '@motajs/render-anim' },
            { dir: 'animate', label: '@motajs/animate' },
            { dir: 'system', label: '@motajs/system' }
        ]
    },
    {
        title: '基础设施层（@motajs/*）',
        packages: [
            { dir: 'audio', label: '@motajs/audio' },
            { dir: 'loader', label: '@motajs/loader' },
            { dir: 'common', label: '@motajs/common' },
            { dir: 'anon-tokyo', label: '@motajs/anon-tokyo' }
        ]
    }
];

async function buildPackageItem(
    pkgDir: string,
    label: string
): Promise<DefaultTheme.SidebarItem> {
    const pkgPath = join(apiDir, pkgDir);
    const dir = await readdir(pkgPath);
    const files = dir.filter(file => file.endsWith('.md'));

    if (files.length === 1 && files[0] === 'index.md') {
        return {
            text: label,
            link: `/api/${pkgDir}/`
        };
    }

    const items: DefaultTheme.SidebarItem[] = files.map(file => {
        const fileName = basename(file, '.md');
        return {
            text:
                fileName === 'index'
                    ? '主页'
                    : fileName === 'functions'
                      ? '函数'
                      : fileName,
            link:
                fileName === 'index'
                    ? `/api/${pkgDir}/`
                    : `/api/${pkgDir}/${fileName}`
        };
    });

    items.sort((a, b) => {
        const titleA = a.text ?? '';
        const titleB = b.text ?? '';
        return (
            (weight[titleB] ?? 0) - (weight[titleA] ?? 0) ||
            titleA.localeCompare(titleB)
        );
    });

    return {
        text: label,
        collapsed: true,
        items
    };
}

export async function generateSidebar(): Promise<void> {
    if (!existsSync(apiDir)) {
        return;
    }

    const entries = await readdir(apiDir);
    const existingDirs = new Set<string>();
    for (const entry of entries) {
        const stats = await stat(join(apiDir, entry));
        if (stats.isDirectory()) {
            existingDirs.add(entry);
        }
    }

    const sidebar: DefaultTheme.SidebarItem[] = [
        { text: 'API 参考总览', link: '/api/' }
    ];
    const visited = new Set<string>();

    for (const group of API_GROUPS) {
        const groupItems: DefaultTheme.SidebarItem[] = [];
        for (const pkg of group.packages) {
            if (!existingDirs.has(pkg.dir)) continue;
            visited.add(pkg.dir);
            groupItems.push(await buildPackageItem(pkg.dir, pkg.label));
        }
        if (groupItems.length > 0) {
            sidebar.push({
                text: group.title,
                collapsed: false,
                items: groupItems
            });
        }
    }

    const rest = [...existingDirs].filter(dir => !visited.has(dir)).sort();
    if (rest.length > 0) {
        const restItems: DefaultTheme.SidebarItem[] = [];
        for (const pkgDir of rest) {
            restItems.push(await buildPackageItem(pkgDir, pkgDir));
        }
        sidebar.push({
            text: '其他包',
            collapsed: false,
            items: restItems
        });
    }

    const sidebarContent = `import { DefaultTheme } from 'vitepress';

export default ${JSON.stringify(
        sidebar,
        null,
        4
    )} as DefaultTheme.SidebarItem[];
`;
    await writeFile(sidebarConfigPath, sidebarContent);
    console.log('✅ Sidebar 配置已更新');
}
