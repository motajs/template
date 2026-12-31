import {
    EditorFileChangeKind,
    IEditorDirectoryEntry,
    IEditorFileChange,
    IEditorFileSystem
} from '@motajs/editor-core';

const DEFAULT_API_PREFIX = '/__mota_editor_fs';

//#region 请求工具

async function readErrorMessage(response: Response): Promise<string> {
    const fallback = `Editor FS request failed (${response.status})`;
    const text = await response.text();
    if (text.length === 0) return fallback;

    const trimmed = text.trim();
    if (!trimmed.startsWith('{')) return trimmed;

    const parsed: unknown = JSON.parse(trimmed);
    if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'error' in parsed &&
        typeof (parsed as { error?: unknown }).error === 'string'
    ) {
        return (parsed as { error: string }).error;
    }

    return fallback;
}

async function postJson(
    prefix: string,
    action: string,
    body: Record<string, unknown>
): Promise<Response> {
    const response = await fetch(`${prefix}${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });

    if (!response.ok) {
        throw new Error(await readErrorMessage(response));
    }

    return response;
}

function isFileChangePayload(
    value: unknown
): value is { path: string; kind: EditorFileChangeKind } {
    if (typeof value !== 'object' || value === null) return false;
    const record = value as Record<string, unknown>;
    return typeof record.path === 'string' && typeof record.kind === 'number';
}

//#endregion

//#region 文件系统客户端

/**
 * 创建基于 Vite 开发服务器中间件的编辑器文件系统客户端
 * @param apiPrefix 代理路由前缀，默认 `/__mota_editor_fs`
 */
export function createEditorFsClient(
    apiPrefix: string = DEFAULT_API_PREFIX
): IEditorFileSystem {
    return {
        async readFile(path: string): Promise<string> {
            const response = await postJson(apiPrefix, '/readFile', { path });
            return await response.text();
        },

        async writeFile(path: string, data: string): Promise<void> {
            await postJson(apiPrefix, '/writeFile', { path, data });
        },

        async readBinary(path: string): Promise<Uint8Array> {
            const response = await postJson(apiPrefix, '/readBinary', { path });
            const buffer = await response.arrayBuffer();
            return new Uint8Array(buffer);
        },

        async writeBinary(path: string, data: Uint8Array): Promise<void> {
            const query = encodeURIComponent(path);
            const payload = new Uint8Array(data);
            const response = await fetch(
                `${apiPrefix}/writeBinary?path=${query}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/octet-stream' },
                    body: payload
                }
            );

            if (!response.ok) {
                throw new Error(await readErrorMessage(response));
            }
        },

        async listDirectory(
            path: string
        ): Promise<readonly IEditorDirectoryEntry[]> {
            const response = await postJson(apiPrefix, '/listDirectory', {
                path
            });
            return (await response.json()) as IEditorDirectoryEntry[];
        },

        async makeDirectory(path: string): Promise<void> {
            await postJson(apiPrefix, '/makeDirectory', { path });
        },

        async moveFile(source: string, destination: string): Promise<void> {
            await postJson(apiPrefix, '/moveFile', { source, destination });
        },

        async deleteFile(path: string): Promise<void> {
            await postJson(apiPrefix, '/deleteFile', { path });
        },

        watch(listener: (change: IEditorFileChange) => void): () => void {
            const source = new EventSource(`${apiPrefix}/watch`);

            source.onmessage = (event: MessageEvent<string>) => {
                if (typeof event.data !== 'string' || event.data.length === 0) {
                    return;
                }
                const parsed: unknown = JSON.parse(event.data);
                if (!isFileChangePayload(parsed)) return;
                listener({ path: parsed.path, kind: parsed.kind });
            };

            return () => {
                source.close();
            };
        }
    };
}

//#endregion
