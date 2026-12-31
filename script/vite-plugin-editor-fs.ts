import type { IncomingMessage, ServerResponse } from 'node:http';
import { watch as fsWatch, type FSWatcher } from 'node:fs';
import {
    mkdir,
    readdir,
    readFile,
    rename,
    stat,
    unlink,
    writeFile
} from 'node:fs/promises';
import path from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';

/** Vite 编辑器文件系统代理的固定路由前缀 */
export const EDITOR_FS_API_PREFIX = '/__mota_editor_fs';

/** Vite 开发态游戏内容热重载自定义事件名 */
export const CONTENT_HMR_EVENT = 'mota:content-hmr';

/** 内容变更热重载防抖时间（毫秒） */
const CONTENT_HMR_DEBOUNCE_MS = 80;

/** 与 `@motajs/editor-core` 一致的目录条目类型枚举值 */
const ENTRY_KIND_FILE = 0;
const ENTRY_KIND_DIRECTORY = 1;

/** 与 `@motajs/editor-core` 一致的文件变更类型枚举值 */
const CHANGE_KIND_ADD = 0;
const CHANGE_KIND_CHANGE = 1;
const CHANGE_KIND_DELETE = 2;

/** 监听文件变化时默认跳过的目录名 */
const DEFAULT_IGNORED_SEGMENTS: ReadonlySet<string> = new Set([
    'node_modules',
    '.git',
    'dist',
    '.vite',
    '.local-packs'
]);

/** 单个请求体的最大字节数上限（64 MiB，覆盖大贴图与音频上传） */
const MAX_BODY_BYTES = 64 * 1024 * 1024;

export interface IEditorFsPluginOptions {
    /** 路由前缀，默认为 `/__mota_editor_fs` */
    readonly prefix?: string;
    /** 监听时额外忽略的目录名 */
    readonly ignoredDirs?: readonly string[];
}

interface ISafePathError extends Error {
    readonly statusCode: number;
}

function createHttpError(statusCode: number, message: string): ISafePathError {
    const error = new Error(message) as ISafePathError;
    Object.defineProperty(error, 'statusCode', { value: statusCode });
    return error;
}

/**
 * 将相对项目根的路径规范化并校验不越界
 * @param root 项目根目录绝对路径
 * @param relPath 客户端传入的相对路径（允许空字符串表示根目录）
 * @param allowEmpty 是否允许空字符串代表根目录
 */
export function resolveSafeProjectPath(
    root: string,
    relPath: string,
    allowEmpty: boolean = false
): string {
    if (typeof relPath !== 'string') {
        throw createHttpError(400, 'Path must be a string');
    }

    const normalizedInput = relPath.replace(/\\/g, '/').trim();

    if (normalizedInput.length === 0) {
        if (allowEmpty) return path.resolve(root);
        throw createHttpError(400, 'Path must not be empty');
    }

    if (
        normalizedInput.startsWith('/') ||
        path.isAbsolute(normalizedInput) ||
        /^[a-zA-Z]:/.test(normalizedInput)
    ) {
        throw createHttpError(
            403,
            `Path must be relative to project root: ${relPath}`
        );
    }

    const segments = normalizedInput.split('/');
    if (segments.includes('..')) {
        throw createHttpError(403, `Path escapes project root: ${relPath}`);
    }

    const resolvedRoot = path.resolve(root);
    const resolvedTarget = path.resolve(resolvedRoot, normalizedInput);
    const relative = path.relative(resolvedRoot, resolvedTarget);

    if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw createHttpError(403, `Path escapes project root: ${relPath}`);
    }

    return resolvedTarget;
}

function toPosixRelative(root: string, targetPath: string): string | null {
    const relative = path.relative(root, targetPath);
    if (
        relative.length === 0 ||
        relative.startsWith('..') ||
        path.isAbsolute(relative)
    ) {
        return null;
    }
    return relative.split(path.sep).join('/');
}

function isIgnoredRelativePath(
    posixPath: string,
    ignored: ReadonlySet<string>
): boolean {
    const segments = posixPath.split('/');
    for (const seg of segments) {
        if (ignored.has(seg)) return true;
    }
    return false;
}

async function readRequestBuffer(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let total = 0;

    for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > MAX_BODY_BYTES) {
            throw createHttpError(413, 'Request payload exceeds limit');
        }
        chunks.push(buf);
    }

    return Buffer.concat(chunks, total);
}

async function readJsonBody(
    req: IncomingMessage
): Promise<Record<string, unknown>> {
    const buffer = await readRequestBuffer(req);
    const text = buffer.toString('utf8');
    if (text.length === 0) return {};

    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw createHttpError(400, 'Invalid JSON request body');
    }

    if (
        typeof parsed !== 'object' ||
        parsed === null ||
        Array.isArray(parsed)
    ) {
        throw createHttpError(400, 'Request body must be a JSON object');
    }

    return parsed as Record<string, unknown>;
}

function sendJson(
    res: ServerResponse,
    statusCode: number,
    payload: unknown
): void {
    const body = JSON.stringify(payload);
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
}

function sendError(res: ServerResponse, error: unknown): void {
    if (res.headersSent) {
        res.end();
        return;
    }

    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT') {
        sendJson(res, 404, {
            error: `File not found: ${String((error as Error).message)}`
        });
        return;
    }
    if (code === 'EACCES' || code === 'EPERM') {
        sendJson(res, 403, { error: String((error as Error).message) });
        return;
    }

    const statusCode =
        typeof (error as ISafePathError | undefined)?.statusCode === 'number'
            ? (error as ISafePathError).statusCode
            : 500;
    const message = error instanceof Error ? error.message : String(error);
    sendJson(res, statusCode, { error: message });
}

class ProjectWatchHub {
    private readonly root: string;
    private readonly ignored: ReadonlySet<string>;
    private readonly clients: Set<ServerResponse> = new Set();
    private watcher: FSWatcher | null = null;

    constructor(root: string, ignored: ReadonlySet<string>) {
        this.root = root;
        this.ignored = ignored;
    }

    addClient(res: ServerResponse): void {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.write(': connected\n\n');

        this.clients.add(res);
        this.ensureWatcher();

        res.on('close', () => {
            this.clients.delete(res);
            if (this.clients.size === 0) {
                this.closeWatcher();
            }
        });
    }

    dispose(): void {
        this.closeWatcher();
        for (const client of this.clients) {
            client.end();
        }
        this.clients.clear();
    }

    private ensureWatcher(): void {
        if (this.watcher !== null) return;
        this.watcher = fsWatch(
            this.root,
            { recursive: true },
            (eventType, filename) => {
                if (typeof filename !== 'string' || filename.length === 0) {
                    return;
                }
                const fullPath = path.resolve(this.root, filename);
                const posixPath = toPosixRelative(this.root, fullPath);
                if (
                    posixPath === null ||
                    isIgnoredRelativePath(posixPath, this.ignored)
                ) {
                    return;
                }
                void this.emitChange(eventType, fullPath, posixPath);
            }
        );
    }

    private closeWatcher(): void {
        if (this.watcher === null) return;
        this.watcher.close();
        this.watcher = null;
    }

    private async emitChange(
        eventType: string,
        fullPath: string,
        posixPath: string
    ): Promise<void> {
        let kind: number;
        try {
            const info = await stat(fullPath);
            if (!info.isFile()) return;
            kind =
                eventType === 'rename' ? CHANGE_KIND_ADD : CHANGE_KIND_CHANGE;
        } catch {
            kind = CHANGE_KIND_DELETE;
        }

        const payload = `data: ${JSON.stringify({ path: posixPath, kind })}\n\n`;
        for (const client of this.clients) {
            client.write(payload);
        }
    }
}

async function handleFsRequest(
    root: string,
    action: string,
    url: URL,
    req: IncomingMessage,
    res: ServerResponse,
    watchHub: ProjectWatchHub
): Promise<void> {
    if (req.method === 'GET' && action === '/watch') {
        watchHub.addClient(res);
        return;
    }

    if (req.method !== 'POST') {
        throw createHttpError(405, `Method not allowed: ${req.method}`);
    }

    if (action === '/readFile') {
        const body = await readJsonBody(req);
        const target = resolveSafeProjectPath(root, String(body.path ?? ''));
        const content = await readFile(target, 'utf8');
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(content);
        return;
    }

    if (action === '/writeFile') {
        const body = await readJsonBody(req);
        const target = resolveSafeProjectPath(root, String(body.path ?? ''));
        if (typeof body.data !== 'string') {
            throw createHttpError(400, 'Field "data" must be a string');
        }
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, body.data, 'utf8');
        res.statusCode = 204;
        res.end();
        return;
    }

    if (action === '/readBinary') {
        const body = await readJsonBody(req);
        const target = resolveSafeProjectPath(root, String(body.path ?? ''));
        const bytes = await readFile(target);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        res.end(bytes);
        return;
    }

    if (action === '/writeBinary') {
        const relPath = url.searchParams.get('path') ?? '';
        const target = resolveSafeProjectPath(root, relPath);
        const bytes = await readRequestBuffer(req);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, bytes);
        res.statusCode = 204;
        res.end();
        return;
    }

    if (action === '/listDirectory') {
        const body = await readJsonBody(req);
        const target = resolveSafeProjectPath(
            root,
            String(body.path ?? ''),
            true
        );
        const dirents = await readdir(target, { withFileTypes: true });
        const entries: { name: string; kind: number }[] = [];
        for (const entry of dirents) {
            if (entry.isDirectory()) {
                entries.push({ name: entry.name, kind: ENTRY_KIND_DIRECTORY });
            } else if (entry.isFile()) {
                entries.push({ name: entry.name, kind: ENTRY_KIND_FILE });
            }
        }
        sendJson(res, 200, entries);
        return;
    }

    if (action === '/makeDirectory') {
        const body = await readJsonBody(req);
        const target = resolveSafeProjectPath(root, String(body.path ?? ''));
        await mkdir(target, { recursive: true });
        res.statusCode = 204;
        res.end();
        return;
    }

    if (action === '/moveFile') {
        const body = await readJsonBody(req);
        const source = resolveSafeProjectPath(root, String(body.source ?? ''));
        const destination = resolveSafeProjectPath(
            root,
            String(body.destination ?? '')
        );
        await mkdir(path.dirname(destination), { recursive: true });
        await rename(source, destination);
        res.statusCode = 204;
        res.end();
        return;
    }

    if (action === '/deleteFile') {
        const body = await readJsonBody(req);
        const target = resolveSafeProjectPath(root, String(body.path ?? ''));
        await unlink(target);
        res.statusCode = 204;
        res.end();
        return;
    }

    throw createHttpError(404, `Unknown editor fs endpoint: ${action}`);
}

function isHotReloadableContentFile(posixRelPath: string): boolean {
    const fileName = posixRelPath.split('/').pop() ?? '';
    if (
        fileName === '.schema.jsonc' ||
        fileName === '.schema.json' ||
        fileName.endsWith('.schema.jsonc') ||
        fileName.endsWith('.schema.json')
    ) {
        return false;
    }
    return fileName.endsWith('.jsonc') || fileName.endsWith('.json');
}

class ContentHmrWatcher {
    private readonly contentRoot: string;
    private readonly server: ViteDevServer;
    private readonly pendingPaths: Set<string> = new Set();
    private watcher: FSWatcher | null = null;
    private flushTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(root: string, server: ViteDevServer) {
        this.contentRoot = path.resolve(root, 'public', 'content');
        this.server = server;
        this.start();
    }

    private start(): void {
        void stat(this.contentRoot)
            .then(info => {
                if (!info.isDirectory()) return;
                this.watcher = fsWatch(
                    this.contentRoot,
                    { recursive: true },
                    (_eventType, filename) => {
                        if (
                            typeof filename !== 'string' ||
                            filename.length === 0
                        ) {
                            return;
                        }
                        const fullPath = path.resolve(
                            this.contentRoot,
                            filename
                        );
                        const rel = toPosixRelative(this.contentRoot, fullPath);
                        if (!rel || !isHotReloadableContentFile(rel)) {
                            return;
                        }
                        this.schedule(rel);
                    }
                );
                this.watcher.unref();
            })
            .catch(() => undefined);
    }

    private schedule(relPath: string): void {
        this.pendingPaths.add(relPath);
        if (this.flushTimer !== null) {
            clearTimeout(this.flushTimer);
        }
        this.flushTimer = setTimeout(() => {
            this.flushTimer = null;
            if (this.pendingPaths.size === 0) return;
            const paths = [...this.pendingPaths].sort();
            this.pendingPaths.clear();
            this.server.ws.send({
                type: 'custom',
                event: CONTENT_HMR_EVENT,
                data: { paths }
            });
        }, CONTENT_HMR_DEBOUNCE_MS);
    }

    dispose(): void {
        if (this.flushTimer !== null) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }
        this.pendingPaths.clear();
        if (this.watcher !== null) {
            this.watcher.close();
            this.watcher = null;
        }
    }
}

/**
 * 创建开发态编辑器文件系统代理插件，仅在 `vite serve` 下挂载
 * @param options 可选路由前缀与监听忽略目录
 */
export function createEditorFsPlugin(options?: IEditorFsPluginOptions): Plugin {
    const prefix = options?.prefix ?? EDITOR_FS_API_PREFIX;
    const ignored = new Set(DEFAULT_IGNORED_SEGMENTS);
    if (options?.ignoredDirs) {
        for (const dir of options.ignoredDirs) {
            ignored.add(dir);
        }
    }

    return {
        name: 'mota-editor-fs',
        apply: 'serve',
        configureServer(server: ViteDevServer): void {
            const root = path.resolve(server.config.root);
            const watchHub = new ProjectWatchHub(root, ignored);
            const isTestMode =
                Boolean(process.env.VITEST) || server.config.mode === 'test';
            const contentHmr = isTestMode
                ? null
                : new ContentHmrWatcher(root, server);

            server.httpServer?.once('close', () => {
                watchHub.dispose();
                contentHmr?.dispose();
            });

            server.middlewares.use((req, res, next) => {
                const rawUrl = req.url;
                if (!rawUrl || !rawUrl.startsWith(prefix)) {
                    next();
                    return;
                }

                const parsedUrl = new URL(rawUrl, 'http://localhost');
                const action = parsedUrl.pathname.slice(prefix.length);

                handleFsRequest(
                    root,
                    action,
                    parsedUrl,
                    req,
                    res,
                    watchHub
                ).catch((error: unknown) => {
                    sendError(res, error);
                });
            });
        }
    };
}
