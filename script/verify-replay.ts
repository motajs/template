/* eslint-disable no-console */
import { readFile } from 'node:fs/promises';
import { extname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ILoadTaskRequest, ILoadTaskStarter } from '@motajs/loader';
import * as dataCommonNamespace from '@user/data-common';
import type { IReplaySystemSave } from '@user/data-common';
import * as replayNamespace from '../src/data/replay';
import type { IVerifyReplayResult } from '../src/data/replay';

// 兼容根包 ESM（tsx）与 Vitest/Vite 下导入无 type:module 子包时的默认/命名导出差异
function resolveModuleExport<T>(mod: unknown, key: string): T {
    const record = mod as Record<string, unknown>;
    if (key in record) {
        return record[key] as T;
    }
    const def = record.default as Record<string, unknown> | undefined;
    if (def && key in def) {
        return def[key] as T;
    }
    throw new Error(`Failed to resolve export '${key}'`);
}

const CBOREncoder = resolveModuleExport<typeof dataCommonNamespace.CBOREncoder>(
    dataCommonNamespace,
    'CBOREncoder'
);
const verifyReplay = resolveModuleExport<typeof replayNamespace.verifyReplay>(
    replayNamespace,
    'verifyReplay'
);

// 确保纯 Node 环境下具备数据层依赖的 Map 扩展方法
function ensureNodePolyfills(): void {
    const proto = Map.prototype as Map<unknown, unknown> & {
        getOrInsert?: <K, V>(this: Map<K, V>, key: K, value: V) => V;
        getOrInsertComputed?: <K, V>(
            this: Map<K, V>,
            key: K,
            callback: (key: K) => V
        ) => V;
    };
    if (!proto.getOrInsert) {
        proto.getOrInsert = function <K, V>(
            this: Map<K, V>,
            key: K,
            value: V
        ): V {
            if (this.has(key)) return this.get(key) as V;
            this.set(key, value);
            return value;
        };
    }
    if (!proto.getOrInsertComputed) {
        proto.getOrInsertComputed = function <K, V>(
            this: Map<K, V>,
            key: K,
            callback: (key: K) => V
        ): V {
            if (this.has(key)) return this.get(key) as V;
            const value = callback(key);
            this.set(key, value);
            return value;
        };
    }
    const weakProto = WeakMap.prototype as WeakMap<WeakKey, unknown> & {
        getOrInsert?: <K extends WeakKey, V>(
            this: WeakMap<K, V>,
            key: K,
            value: V
        ) => V;
        getOrInsertComputed?: <K extends WeakKey, V>(
            this: WeakMap<K, V>,
            key: K,
            callback: (key: K) => V
        ) => V;
    };
    if (!weakProto.getOrInsert) {
        weakProto.getOrInsert = function <K extends WeakKey, V>(
            this: WeakMap<K, V>,
            key: K,
            value: V
        ): V {
            if (this.has(key)) return this.get(key) as V;
            this.set(key, value);
            return value;
        };
    }
    if (!weakProto.getOrInsertComputed) {
        weakProto.getOrInsertComputed = function <K extends WeakKey, V>(
            this: WeakMap<K, V>,
            key: K,
            callback: (key: K) => V
        ): V {
            if (this.has(key)) return this.get(key) as V;
            const value = callback(key);
            this.set(key, value);
            return value;
        };
    }
}

function guessContentType(filePath: string): string {
    switch (extname(filePath).toLowerCase()) {
        case '.json':
        case '.jsonc':
            return 'application/json; charset=utf-8';
        case '.js':
        case '.mjs':
            return 'application/javascript; charset=utf-8';
        case '.txt':
            return 'text/plain; charset=utf-8';
        default:
            return 'application/octet-stream';
    }
}

/**
 * 基于 Node 本地文件系统的无头加载启动器，用于将 `content/...` 资源请求映射到本地静态目录（如 `public/` 或 `dist/`）
 */
export class NodeFsLoadStarter implements ILoadTaskStarter {
    readonly rootDir: string;

    constructor(rootDir: string) {
        this.rootDir = resolve(rootDir);
    }

    async start(request: ILoadTaskRequest): Promise<Response> {
        const cleanUrl = request.url.split(/[?#]/)[0].replace(/^\/+/, '');
        const targetPath = resolve(this.rootDir, cleanUrl);
        const rel = relative(this.rootDir, targetPath);
        if (rel.startsWith('..') || rel === '') {
            return new Response('Forbidden', { status: 403 });
        }

        const data = await readFile(targetPath).catch(() => null);
        if (!data) {
            return new Response(`Not Found: ${cleanUrl}`, { status: 404 });
        }
        return new Response(new Uint8Array(data), {
            status: 200,
            headers: { 'content-type': guessContentType(targetPath) }
        });
    }
}

export interface IVerifyCliOptions {
    /** 资源根目录（包含 `content/`），默认 `public` */
    readonly rootDir: string;
    /** 显式覆盖开局难度标识，省略时沿用录像快照中的 `hard` */
    readonly hard?: string;
    /** 显式覆盖开局随机种子，省略时沿用录像快照中的 `meta.seed` */
    readonly seed?: number;
    /** 是否执行开局事件与首层 `firstArrive`，默认 `true` */
    readonly runStartEvents?: boolean;
    /** 是否输出 JSON 格式 */
    readonly json: boolean;
    /** 是否附带输出 Tip 日志 */
    readonly logs: boolean;
    /** 待验证的 `.h5route` 文件列表 */
    readonly files: readonly string[];
    /** 通过 `--base64` 传入的内联录像字符串 */
    readonly base64?: string;
    /** 是否显示帮助信息 */
    readonly help: boolean;
}

export interface IVerifyCliEntryReport {
    /** 目标来源（文件路径或 `base64`） */
    readonly target: string;
    /** 验证是否通过 */
    readonly ok: boolean;
    /** 已执行步数 */
    readonly replayed: number;
    /** 录像总步数 */
    readonly total: number;
    /** 是否被取消 */
    readonly canceled: boolean;
    /** 验证结果说明 */
    readonly reason: string;
    /** 失败步信息 */
    readonly failedStep: IVerifyReplayResult['failedStep'];
    /** 终态属性、位置、难度与通关/不计榜摘要 */
    readonly summary: IVerifyReplayResult['summary'];
    /** 总耗时（毫秒） */
    readonly elapsedMs: number;
    /** 可选 Tip 日志（传入 `--logs` 时输出） */
    readonly logs?: IVerifyReplayResult['logs'];
}

const USAGE = `Usage:
  pnpm verify:replay [options] <file.h5route> [more.h5route ...]
  pnpm verify:replay --base64 <base64-string> [options]

Options:
  --hard <name>       Override starting difficulty (defaults to replay snapshot hard)
  --seed <int>        Override starting random seed (defaults to replay snapshot seed)
  --root <dir>        Asset root directory containing content/ (default: public)
  --base64 <str>      Verify an inline Base64-encoded CBOR replay string
  --json              Output machine-readable JSON
  --logs              Include Tip logs in output
  --no-start-events   Skip start/difficulty/firstArrive events before playback
  -h, --help          Show this help message
`;

/**
 * 解析命令行参数
 */
export function parseVerifyCliArgs(argv: readonly string[]): IVerifyCliOptions {
    let rootDir = resolve(process.cwd(), 'public');
    let hard: string | undefined;
    let seed: number | undefined;
    let runStartEvents = true;
    let json = false;
    let logs = false;
    let base64: string | undefined;
    let help = false;
    const files: string[] = [];

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '-h' || arg === '--help') {
            help = true;
        } else if (arg === '--json') {
            json = true;
        } else if (arg === '--logs') {
            logs = true;
        } else if (arg === '--no-start-events') {
            runStartEvents = false;
        } else if (arg === '--hard') {
            const val = argv[++i];
            if (val === undefined) {
                throw new Error('Missing value for --hard');
            }
            hard = val;
        } else if (arg === '--seed') {
            const val = argv[++i];
            if (val === undefined) {
                throw new Error('Missing value for --seed');
            }
            const parsed = Number(val);
            if (!Number.isFinite(parsed)) {
                throw new Error(`Invalid number for --seed: ${val}`);
            }
            seed = parsed >>> 0;
        } else if (arg === '--root') {
            const val = argv[++i];
            if (val === undefined) {
                throw new Error('Missing value for --root');
            }
            rootDir = resolve(process.cwd(), val);
        } else if (arg === '--base64') {
            const val = argv[++i];
            if (val === undefined) {
                throw new Error('Missing value for --base64');
            }
            base64 = val.trim();
        } else if (arg.startsWith('-')) {
            throw new Error(`Unknown option: ${arg}`);
        } else {
            files.push(arg);
        }
    }

    return {
        rootDir,
        hard,
        seed,
        runStartEvents,
        json,
        logs,
        files,
        base64,
        help
    };
}

function toArrayBuffer(value: unknown): ArrayBuffer | null {
    if (value instanceof ArrayBuffer) {
        return value;
    }
    if (ArrayBuffer.isView(value)) {
        return value.buffer.slice(
            value.byteOffset,
            value.byteOffset + value.byteLength
        ) as ArrayBuffer;
    }
    return null;
}

/**
 * 解码 CBOR 格式的录像字节数组为 `IReplaySystemSave`
 */
export function decodeReplayBytes(bytes: Uint8Array): IReplaySystemSave {
    const encoder = new CBOREncoder();
    const decoded = encoder.fromCBOR<IReplaySystemSave>(bytes);
    const data = decoded?.data;
    const commandArray = toArrayBuffer(data?.commandArray);
    const paramArray = toArrayBuffer(data?.paramArray);
    if (
        !data ||
        typeof data.length !== 'number' ||
        typeof data.commandWidth !== 'number' ||
        !commandArray ||
        !paramArray
    ) {
        throw new Error('Invalid CBOR replay payload');
    }
    return {
        ...data,
        commandArray,
        paramArray
    };
}

/**
 * 解码 Base64 编码的 CBOR 录像字符串
 */
export function decodeReplayBase64(base64: string): IReplaySystemSave {
    const buf = Buffer.from(base64, 'base64');
    return decodeReplayBytes(
        new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    );
}

/**
 * 在纯 Node 环境下使用指定资源目录验证一段已解码的录像快照
 */
export async function verifyReplaySnapshotInNode(
    target: string,
    snapshot: IReplaySystemSave,
    options: {
        readonly rootDir: string;
        readonly hard?: string;
        readonly seed?: number;
        readonly runStartEvents?: boolean;
        readonly includeLogs?: boolean;
    }
): Promise<IVerifyCliEntryReport> {
    ensureNodePolyfills();
    const loadStarter = new NodeFsLoadStarter(options.rootDir);
    const result = await verifyReplay(snapshot, {
        loadStarter,
        hard: options.hard,
        seed: options.seed,
        runStartEvents: options.runStartEvents ?? true,
        yieldIntervalMs: 0
    });
    const report: IVerifyCliEntryReport = {
        target,
        ok: result.ok,
        replayed: result.replayed,
        total: result.total,
        canceled: result.canceled,
        reason: result.reason,
        failedStep: result.failedStep,
        summary: result.summary,
        elapsedMs: result.elapsedMs,
        ...(options.includeLogs ? { logs: result.logs } : {})
    };
    return report;
}

/**
 * 读取本地 `.h5route` 文件并在 Node 环境下验证
 */
export async function verifyReplayFileInNode(
    filePath: string,
    options: {
        readonly rootDir: string;
        readonly hard?: string;
        readonly seed?: number;
        readonly runStartEvents?: boolean;
        readonly includeLogs?: boolean;
    }
): Promise<IVerifyCliEntryReport> {
    const absPath = resolve(process.cwd(), filePath);
    const raw = await readFile(absPath);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    const snapshot = decodeReplayBytes(bytes);
    return verifyReplaySnapshotInNode(filePath, snapshot, options);
}

function formatHumanReport(report: IVerifyCliEntryReport): string {
    const status = report.ok ? 'PASS' : 'FAIL';
    const s = report.summary;
    const hardPart = s.hard ? ` hard=${s.hard}` : '';
    let endFlag = '';
    if (s.win) {
        endFlag = s.norank ? ' [WIN:NORANK]' : ' [WIN]';
    } else if (s.lose) {
        endFlag = ' [LOSE]';
    }
    const lines: string[] = [
        `[${status}] ${report.target} (${report.replayed}/${report.total} steps, ${report.elapsedMs}ms) - ${report.reason}`,
        `  Summary: ${s.floorId}(${s.x},${s.y}) HP=${s.hp} ATK=${s.atk} DEF=${s.def} MDEF=${s.mdef} MONEY=${s.money} EXP=${s.exp}${hardPart}${endFlag}`
    ];
    if (report.logs && report.logs.length > 0) {
        lines.push(`  Logs (${report.logs.length}):`);
        for (const entry of report.logs) {
            lines.push(`    [#${entry.step}] ${entry.text}`);
        }
    }
    return lines.join('\n');
}

async function main(argv: readonly string[]): Promise<number> {
    const opts = parseVerifyCliArgs(argv);
    if (opts.help) {
        process.stdout.write(USAGE);
        return 0;
    }
    if (!opts.base64 && opts.files.length === 0) {
        process.stderr.write(
            'Error: provide at least one .h5route file or --base64 <str>.\n\n'
        );
        process.stderr.write(USAGE);
        return 1;
    }

    const reports: IVerifyCliEntryReport[] = [];
    const verifyOpts = {
        rootDir: opts.rootDir,
        hard: opts.hard,
        seed: opts.seed,
        runStartEvents: opts.runStartEvents,
        includeLogs: opts.logs
    };

    if (opts.base64) {
        const snapshot = decodeReplayBase64(opts.base64);
        reports.push(
            await verifyReplaySnapshotInNode('base64', snapshot, verifyOpts)
        );
    }

    for (const file of opts.files) {
        reports.push(await verifyReplayFileInNode(file, verifyOpts));
    }

    const allOk = reports.every(r => r.ok);

    if (opts.json) {
        if (reports.length === 1) {
            process.stdout.write(`${JSON.stringify(reports[0], null, 2)}\n`);
        } else {
            const passed = reports.filter(r => r.ok).length;
            const payload = {
                ok: allOk,
                total: reports.length,
                passed,
                failed: reports.length - passed,
                results: reports
            };
            process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        }
    } else {
        for (const report of reports) {
            process.stdout.write(`${formatHumanReport(report)}\n`);
        }
    }

    return allOk ? 0 : 1;
}

const isMainModule =
    process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
    main(process.argv.slice(2))
        .then(code => {
            process.exitCode = code;
        })
        .catch(error => {
            const message =
                error instanceof Error ? error.message : String(error);
            process.stderr.write(`Error: ${message}\n`);
            process.exitCode = 1;
        });
}
