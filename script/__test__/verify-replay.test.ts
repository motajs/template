import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
    CBOREncoder,
    IReplaySystemSave,
    ISaveableContent,
    ReplayArray,
    ReplayCode,
    ReplayCommandWidth,
    SaveCompression
} from '@user/data-common';
import { describe, expect, it } from 'vitest';
import {
    decodeReplayBase64,
    decodeReplayBytes,
    NodeFsLoadStarter,
    parseVerifyCliArgs,
    verifyReplayFileInNode,
    verifyReplaySnapshotInNode
} from '../verify-replay';

const PUBLIC_DIR = resolve(process.cwd(), 'public');

function encodeRoute(
    steps: readonly (readonly [
        number,
        readonly (number | string | boolean)[]
    ])[],
    hard?: string
): Uint8Array {
    const route = new ReplayArray({
        initCommandLength: 16,
        initParamLength: 64,
        commandExpandMultiplier: 1.5,
        paramExpandMultiplier: 1.5,
        commandWidth: ReplayCommandWidth.Uint8,
        commandMaxLength: 1000,
        paramMaxLength: 10000
    });
    for (const [cmd, params] of steps) {
        route.add(cmd, [...params]);
    }
    const base: IReplaySystemSave = route.slice();
    const payload: IReplaySystemSave = hard ? { ...base, hard } : base;
    const saveable: ISaveableContent<IReplaySystemSave> = {
        saveState: () => payload,
        loadState: () => {}
    };
    return new CBOREncoder().toCBOR(saveable, SaveCompression.HighCompression);
}

describe('CLI verify-replay script', () => {
    // 验证命令行参数解析覆盖文件路径、--hard、--root、--base64、--json、--logs 与异常选项
    it('parses CLI options and rejects missing values or unknown flags', () => {
        const parsed = parseVerifyCliArgs([
            '--hard',
            'hard',
            '--root',
            'dist',
            '--json',
            '--logs',
            '--no-start-events',
            'a.h5route',
            'b.h5route'
        ]);
        expect(parsed.hard).toBe('hard');
        expect(parsed.rootDir).toBe(resolve(process.cwd(), 'dist'));
        expect(parsed.json).toBe(true);
        expect(parsed.logs).toBe(true);
        expect(parsed.runStartEvents).toBe(false);
        expect(parsed.files).toEqual(['a.h5route', 'b.h5route']);

        expect(() => parseVerifyCliArgs(['--hard'])).toThrow(
            'Missing value for --hard'
        );
        expect(() => parseVerifyCliArgs(['--unknown'])).toThrow(
            'Unknown option: --unknown'
        );
    });

    // 验证 NodeFsLoadStarter 正确读取本地 content 资源、对缺失文件返回 404 并拦截目录穿越
    it('loads local content files and blocks directory traversal in NodeFsLoadStarter', async () => {
        const starter = new NodeFsLoadStarter(PUBLIC_DIR);

        const okRes = await starter.start({ url: 'content/core.jsonc' });
        expect(okRes.status).toBe(200);
        expect(await okRes.text()).toContain('"sample0"');

        const missingRes = await starter.start({
            url: 'content/__missing__.jsonc'
        });
        expect(missingRes.status).toBe(404);

        const escapeRes = await starter.start({ url: '../package.json' });
        expect(escapeRes.status).toBe(403);
    });

    // 验证针对真实 public/content/ 样板数据的完整无头录像验证（通过与失败两种场景）
    it('verifies valid and invalid CBOR replays against real public/content data', async () => {
        const validBytes = encodeRoute(
            [
                [ReplayCode.Right, []],
                [ReplayCode.Left, []]
            ],
            'medium'
        );
        const validBase64 = Buffer.from(validBytes).toString('base64');
        const decoded = decodeReplayBase64(validBase64);
        expect(decoded.hard).toBe('medium');

        const passReport = await verifyReplaySnapshotInNode('base64', decoded, {
            rootDir: PUBLIC_DIR,
            includeLogs: true
        });
        expect(passReport.ok).toBe(true);
        expect(passReport.replayed).toBe(2);
        expect(passReport.summary.floorId).toBe('sample0');
        expect(passReport.summary.hard).toBe('medium');

        // 写入临时 .h5route 文件测试文件入口与越权 QuickShop 失败检测
        const tempDir = await mkdtemp(join(tmpdir(), 'mota-verify-cli-'));
        try {
            const badFile = join(tempDir, 'forged.h5route');
            const badBytes = encodeRoute([
                [ReplayCode.QuickShop, ['game-start']]
            ]);
            expect(decodeReplayBytes(badBytes).length).toBe(1);
            await writeFile(badFile, badBytes);

            const failReport = await verifyReplayFileInNode(badFile, {
                rootDir: PUBLIC_DIR
            });
            expect(failReport.ok).toBe(false);
            expect(failReport.failedStep?.command).toBe(ReplayCode.QuickShop);
        } finally {
            await rm(tempDir, { recursive: true, force: true });
        }
    });

    // 验证 --seed 解析、verifyReplay 按快照 meta.seed 还原开局种子以及拒绝跨塔名称不匹配的录像
    it('parses --seed, restores snapshot meta.seed, and rejects cross-tower replays', async () => {
        const cli = parseVerifyCliArgs(['--seed', '246810', 'demo.h5route']);
        expect(cli.seed).toBe(246810);

        const emptyRoute: IReplaySystemSave = {
            length: 0,
            commandWidth: ReplayCommandWidth.Uint8,
            commandArray: new ArrayBuffer(0),
            paramArray: new ArrayBuffer(0),
            meta: {
                seed: 246810
            }
        };

        const okReport = await verifyReplaySnapshotInNode(
            'seeded',
            emptyRoute,
            {
                rootDir: PUBLIC_DIR,
                runStartEvents: false
            }
        );
        expect(okReport.ok).toBe(true);
        expect(okReport.summary.seed).toBe(246810);

        const mismatchReport = await verifyReplaySnapshotInNode(
            'mismatch',
            {
                ...emptyRoute,
                meta: { name: 'definitely-another-tower', seed: 246810 }
            },
            {
                rootDir: PUBLIC_DIR,
                runStartEvents: false
            }
        );
        expect(mismatchReport.ok).toBe(false);
        expect(mismatchReport.reason).toContain('definitely-another-tower');
    });
});
