import { IClientBase } from '@user/client-base';
import {
    ISaveableContent,
    ISaveRead,
    SaveCompression
} from '@user/data-common';
import { ICoreStateCoreConfig, ICoreStateSaveMetadata } from '@user/data-state';

/** 存档同步服务端接口地址 */
const SYNC_SAVE_URL = '/games/sync.php';
/** Base64 分块转换时的单块字节数，避免参数展开溢出调用栈 */
const BASE64_CHUNK_SIZE = 0x8000;

interface ISyncServerResponse {
    /** 服务端返回码，0 表示成功 */
    readonly code: number;
    /** 成功时为存档编号或存档数据，失败时为错误提示 */
    readonly msg: string;
}

type SyncedSaveEntry = [
    id: number,
    save: ISaveRead<ReadonlyMap<string, unknown>>
];

export const enum SyncUploadStatus {
    /** 同步上传成功 */
    Success,
    /** 网络请求失败 */
    NetworkError,
    /** 服务端返回非 0 错误码 */
    ServerError,
    /** 响应解析失败 */
    ParseError
}

export interface ISyncUploadResult {
    /** 上传状态 */
    readonly status: SyncUploadStatus;
    /** 服务端返回的消息内容 */
    readonly msg: string;
}

export const enum SyncLoadStatus {
    /** 已加载单个云端存档到当前状态 */
    Single,
    /** 已将云端全部存档批量写入本地存档库 */
    All,
    /** 存档编号+密码格式不合法 */
    InvalidFormat,
    /** 网络请求失败 */
    NetworkError,
    /** 服务端返回非 0 错误码 */
    ServerError,
    /** 响应或存档数据解析失败 */
    ParseError
}

export interface ISyncLoadResult {
    /** 加载状态 */
    readonly status: SyncLoadStatus;
    /** 服务端返回的错误提示，成功时为空字符串 */
    readonly msg: string;
}

/**
 * 获取当前游戏名称
 */
function getSyncGameName(state: IClientBase): string {
    const coreConfig = state.loader.getConfig<ICoreStateCoreConfig>('core');
    return coreConfig && coreConfig.name ? coreConfig.name : 'save';
}

/**
 * 将二进制数组编码为 Base64 字符串
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
        const chunk = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
        binary += String.fromCharCode(...chunk);
    }
    return btoa(binary);
}

/**
 * 将 Base64 字符串解码为二进制数组，格式非法时返回 `null`
 */
export function base64ToUint8Array(base64: string): Uint8Array | null {
    const clean = base64.replace(/\s+/g, '');
    if (clean.length === 0 || clean.length % 4 !== 0) return null;
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

/**
 * 拆分存档编号与密码（支持 4+3 位与 6+4 位格式）
 */
function parseIdPassword(identifier: string): [id: string, password: string] {
    if (identifier.length === 7) {
        return [identifier.slice(0, 4), identifier.slice(4)];
    }
    return [identifier.slice(0, 6), identifier.slice(6)];
}

/**
 * 上传已编码的二进制存档数据至同步服务器
 */
async function uploadEncodedSave(
    gameName: string,
    bytes: Uint8Array
): Promise<ISyncUploadResult> {
    const formData = new FormData();
    formData.append('type', 'save');
    formData.append('name', gameName);
    formData.append('data', uint8ArrayToBase64(bytes));

    const response = await fetch(SYNC_SAVE_URL, {
        method: 'POST',
        body: formData
    }).catch(() => null);
    if (!response || !response.ok) {
        return { status: SyncUploadStatus.NetworkError, msg: '' };
    }

    const json = (await response
        .json()
        .catch(() => null)) as ISyncServerResponse | null;
    if (!json || typeof json.code !== 'number') {
        return { status: SyncUploadStatus.ParseError, msg: '' };
    }
    if (json.code !== 0) {
        return {
            status: SyncUploadStatus.ServerError,
            msg: typeof json.msg === 'string' ? json.msg : ''
        };
    }
    return {
        status: SyncUploadStatus.Success,
        msg: typeof json.msg === 'string' ? json.msg : ''
    };
}

/**
 * 将当前游戏状态同步上传至服务器
 * @param state 渲染端主状态对象
 */
export async function syncUploadCurrentSave(
    state: IClientBase
): Promise<ISyncUploadResult> {
    const bytes = state.cbor.toCBOR(state, SaveCompression.HighCompression);
    return uploadEncodedSave(getSyncGameName(state), bytes);
}

/**
 * 将本地存档库中的全部存档打包同步上传至服务器
 * @param state 渲染端主状态对象
 */
export async function syncUploadAllSaves(
    state: IClientBase
): Promise<ISyncUploadResult> {
    const entries: SyncedSaveEntry[] = [];
    for await (const entry of state.save.iterateSaves()) {
        entries.push(entry);
    }
    const wrapper: ISaveableContent<SyncedSaveEntry[]> = {
        saveState: () => entries,
        loadState: () => {}
    };
    const bytes = state.cbor.toCBOR(wrapper, SaveCompression.HighCompression);
    return uploadEncodedSave(getSyncGameName(state), bytes);
}

/**
 * 根据存档编号+密码从服务器拉取并加载存档
 * @param state 渲染端主状态对象
 * @param identifier 存档编号+密码（4+3 位或 6+4 位）
 */
export async function syncLoadFromServer(
    state: IClientBase,
    identifier: string
): Promise<ISyncLoadResult> {
    const trimmed = identifier.trim();
    const valid = /^\d{6}\w{4}$/.test(trimmed) || /^\d{4}\w{3}$/.test(trimmed);
    if (!valid) {
        return { status: SyncLoadStatus.InvalidFormat, msg: '' };
    }

    const [id, password] = parseIdPassword(trimmed);
    const formData = new FormData();
    formData.append('type', 'load');
    formData.append('name', getSyncGameName(state));
    formData.append('id', id);
    formData.append('password', password);

    const response = await fetch(SYNC_SAVE_URL, {
        method: 'POST',
        body: formData
    }).catch(() => null);
    if (!response || !response.ok) {
        return { status: SyncLoadStatus.NetworkError, msg: '' };
    }

    const json = (await response
        .json()
        .catch(() => null)) as ISyncServerResponse | null;
    if (!json || typeof json.code !== 'number') {
        return { status: SyncLoadStatus.ParseError, msg: '' };
    }
    if (json.code !== 0) {
        return {
            status: SyncLoadStatus.ServerError,
            msg: typeof json.msg === 'string' ? json.msg : ''
        };
    }

    const bytes =
        typeof json.msg === 'string' ? base64ToUint8Array(json.msg) : null;
    if (!bytes) {
        return { status: SyncLoadStatus.ParseError, msg: '' };
    }

    const decoded = state.cbor.fromCBOR<unknown>(bytes);
    const coreName =
        state.loader?.getConfig<ICoreStateCoreConfig>('core')?.name;
    const isValidSaveMap = (data: unknown): boolean => {
        if (!(data instanceof Map)) return false;
        const meta = data.get('@system/metadata') as
            | ICoreStateSaveMetadata
            | undefined;
        if (coreName && meta?.name && meta.name !== coreName) {
            return false;
        }
        return true;
    };
    if (Array.isArray(decoded.data)) {
        const entries = decoded.data as SyncedSaveEntry[];
        for (const entry of entries) {
            if (
                !Array.isArray(entry) ||
                !entry[1] ||
                !isValidSaveMap(entry[1].data)
            ) {
                return { status: SyncLoadStatus.ParseError, msg: '' };
            }
        }
        const records = entries.map(([slotId, save]) => ({
            id: slotId,
            compression: save.compression,
            data: save.data
        }));
        await state.save.db.table('saves').bulkPut(records);
        return { status: SyncLoadStatus.All, msg: '' };
    } else {
        if (!isValidSaveMap(decoded.data)) {
            return { status: SyncLoadStatus.ParseError, msg: '' };
        }
        state.loadState(
            decoded.data as ReadonlyMap<string, unknown>,
            decoded.compression
        );
        return { status: SyncLoadStatus.Single, msg: '' };
    }
}
