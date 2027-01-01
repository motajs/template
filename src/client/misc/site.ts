import { getInitialRandomSeed } from '@/data/misc';
import { IClientBase } from '@user/client-base';
import {
    IReplaySystemSave,
    IStateReseter,
    ReplayCode,
    SaveCompression
} from '@user/data-common';
import { ICoreStateCoreConfig } from '@user/data-state';
import {
    cloneReplayArray,
    encodeCurrentReplay,
    extractReplayMeta,
    getStateReseter,
    runReplayStartEvents,
    validateReplaySnapshotForGame
} from './func';
import { base64ToUint8Array, uint8ArrayToBase64 } from './sync';

/** 常规成绩与游玩人次上报地址（与旧 H5 魔塔站点一致） */
export const SITE_UPLOAD_URL = '/games/upload.php';
/** 比赛模式成绩上报地址（与旧 H5 魔塔站点一致） */
export const SITE_COMPETITION_UPLOAD_URL = '/games/competition/upload.php';

export const enum SiteUploadStatus {
    /** 上报成功 */
    Success,
    /** 本地开发环境或调试态跳过上报 */
    Skipped,
    /** 网络请求失败 */
    NetworkError,
    /** 服务端返回错误状态 */
    ServerError
}

export interface ISiteUploadResult {
    /** 上报状态 */
    readonly status: SiteUploadStatus;
    /** 可选响应文本 */
    readonly body: string;
}

export interface IWinScoreUploadOptions {
    /** 玩家提交的 ID；传 `null` 表示匿名统计上报（hp 按 1 上报，与旧站一致） */
    readonly username: string | null;
    /** 结局描述 */
    readonly ending: string;
    /** 是否不计入排行榜 */
    readonly norank?: boolean;
    /** 是否强制走比赛上报接口 */
    readonly isCompetition?: boolean;
    /** 可选强制指定是否允许在本地环境发送（供测试使用） */
    readonly allowLocal?: boolean;
}

export interface IUrlReplayRequest {
    /** 内联 Base64 编码的 CBOR 录像字符串（来自 `?replay=`） */
    readonly inlineBase64?: string;
    /** 远程录像文件地址（来自 `?replayUrl=`） */
    readonly url?: string;
    /** 为 true 时打开录像验证界面，否则进入暂停回放 */
    readonly verify: boolean;
}

const utf8Encoder = new TextEncoder();

/** 记录每局开局时刻（毫秒），用于在未显式写入 `__totalTime__` 时估算游玩时长 */
const gameStartTimestampMap = new WeakMap<object, number>();

/**
 * 统计当前录像系统中的移动步数（`Up` / `Right` / `Down` / `Left` / `Teleport`）
 */
function countReplayMoveSteps(state: IClientBase): number {
    const replaySystem = state.replaySystem;
    if (!replaySystem || typeof replaySystem.saveState !== 'function') {
        return 0;
    }
    const saved = replaySystem.saveState(SaveCompression.NoCompression);
    if (!saved || !saved.commandArray || !saved.paramArray) {
        return 0;
    }
    const route = cloneReplayArray(saved);
    const stream = route.createReadStream(0);
    let steps = 0;
    let step = stream.read();
    while (step !== null) {
        const cmd = step.command;
        if (
            cmd === ReplayCode.Up ||
            cmd === ReplayCode.Right ||
            cmd === ReplayCode.Down ||
            cmd === ReplayCode.Left ||
            cmd === ReplayCode.Teleport
        ) {
            steps += 1;
        }
        step = stream.read();
    }
    stream.destroy();
    return steps;
}

/**
 * 将 UTF-8 字符串编码为 Base64（与旧站 `core.encodeBase64` 口径一致）
 */
export function encodeUtf8Base64(text: string): string {
    if (text.length === 0) return '';
    return uint8ArrayToBase64(utf8Encoder.encode(text));
}

/**
 * 读取指定名称的浏览器 Cookie 值
 */
export function getCookie(name: string): string | null {
    if (typeof document === 'undefined' || !document.cookie) return null;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = document.cookie.match(new RegExp(`(^| )${escaped}=([^;]+)`));
    return match ? decodeURIComponent(match[2]) : null;
}

/**
 * 解析当前运行平台标识（`'PC'` / `'Android'` / `'iOS'` / `''`，与旧站 `core.platform.string` 一致）
 */
export function getPlatformString(isPC: boolean): string {
    if (isPC) return 'PC';
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    if (/Android/i.test(ua)) return 'Android';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    return '';
}

/**
 * 判断当前是否运行在本地开发/离线环境（localhost / 127.0.0.1 / [::1] / file:）
 */
export function isLocalOrigin(): boolean {
    if (typeof window === 'undefined' || !window.location) return true;
    const protocol = window.location.protocol ?? '';
    if (protocol === 'file:') return true;
    const host = window.location.hostname ?? '';
    return (
        host === '' ||
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '[::1]'
    );
}

/**
 * 获取当前游戏配置元数据
 */
function getSiteCoreConfig(state: IClientBase): ICoreStateCoreConfig | null {
    return state.loader?.getConfig<ICoreStateCoreConfig>('core') ?? null;
}

/**
 * 解析当前难度的展示名称与数字编号
 */
function resolveHardInfo(
    state: IClientBase,
    overrideHardName?: string
): { readonly label: string; readonly code: number } {
    const core = getSiteCoreConfig(state);
    const hardName =
        overrideHardName ??
        String(state.flags?.getFieldValueDefaults?.('hard', '') ?? '');
    const level = core?.levelChoose?.find(v => v.name === hardName);
    const hardTitle = String(
        state.flags?.getFieldValueDefaults?.('hardTitle', '') ?? ''
    );
    return {
        label: level?.title ?? (hardTitle || hardName),
        code: level?.hard ?? 0
    };
}

/**
 * 将当前录像系统编码为 CBOR + Base64 字符串（与 `sync.ts` 保持同一二进制封装格式）
 */
export function encodeReplayToBase64(state: IClientBase): string {
    if (!state.cbor || !state.replaySystem) return '';
    const bytes = encodeCurrentReplay(state, SaveCompression.HighCompression);
    return uint8ArrayToBase64(bytes);
}

/**
 * 向父窗口发送站内状态通知（仅在嵌入 iframe 时触发，不抛异常）
 * @param type 事件类型（如 `'startGame'` / `'loadSave'` / `'win'` / `'lose'`）
 * @param payload 附加数据负载
 */
export function notifyParentWindow(
    type: string,
    payload: Record<string, unknown> = {}
): void {
    if (typeof window === 'undefined') return;
    if (!window.parent || window.parent === window) return;
    if (typeof window.parent.postMessage !== 'function') return;
    window.parent.postMessage({ source: 'mota-next', type, payload }, '*');
}

/**
 * 上报开局游玩人次统计（`POST /games/upload.php`，`type=people`）并通知父窗口；
 * 本地开发环境与录像回放期间静默跳过网络请求。
 * @param state 客户端主状态对象
 * @param hardName 选择的难度标识
 * @param allowLocal 测试用开关，允许在本地环境发送请求
 */
export async function reportStartGame(
    state: IClientBase,
    hardName?: string,
    allowLocal: boolean = false
): Promise<ISiteUploadResult> {
    const core = getSiteCoreConfig(state);
    const name = core?.name ?? '';
    const version = core?.version ?? '';
    const hardInfo = resolveHardInfo(state, hardName);

    gameStartTimestampMap.set(state, Date.now());

    notifyParentWindow('startGame', {
        name,
        version,
        hard: hardInfo.label,
        hardCode: hardInfo.code
    });

    if (state.replaySystem?.replaying) {
        return { status: SiteUploadStatus.Skipped, body: '' };
    }
    if (!allowLocal && isLocalOrigin()) {
        return { status: SiteUploadStatus.Skipped, body: '' };
    }
    if (typeof fetch !== 'function' || typeof FormData === 'undefined') {
        return { status: SiteUploadStatus.Skipped, body: '' };
    }

    const formData = new FormData();
    formData.append('type', 'people');
    formData.append('name', name);
    formData.append('version', version);
    formData.append('platform', getPlatformString(state.isPC));
    formData.append('hard', encodeUtf8Base64(hardInfo.label));
    formData.append('hardCode', String(hardInfo.code));
    formData.append('base64', '1');

    const response = await fetch(SITE_UPLOAD_URL, {
        method: 'POST',
        body: formData
    }).catch(() => null);
    if (!response) {
        return { status: SiteUploadStatus.NetworkError, body: '' };
    }
    const body = await response.text().catch(() => '');
    if (!response.ok) {
        return { status: SiteUploadStatus.ServerError, body };
    }
    return { status: SiteUploadStatus.Success, body };
}

/**
 * 上报通关成绩与录像数据（`POST /games/upload.php` 或比赛接口，`type=score`），
 * 完整对齐旧 H5 魔塔站点字段；`route` 使用 CBOR + Base64 编码。
 */
export async function uploadWinScore(
    state: IClientBase,
    options: IWinScoreUploadOptions
): Promise<ISiteUploadResult> {
    if (!options.allowLocal && isLocalOrigin()) {
        return { status: SiteUploadStatus.Skipped, body: '' };
    }
    if (typeof fetch !== 'function' || typeof FormData === 'undefined') {
        return { status: SiteUploadStatus.Skipped, body: '' };
    }

    const core = getSiteCoreConfig(state);
    const name = core?.name ?? '';
    const version = core?.version ?? '';
    const hardInfo = resolveHardInfo(state);
    const attr = state.hero?.attribute;

    const rawHp = attr ? attr.getFinalAttribute('hp') : 0;
    const hp = options.username === null ? 1 : Math.min(rawHp, 2 ** 53 - 1);
    const lv = attr ? attr.getFinalAttribute('level') : 0;
    const atk = attr ? attr.getFinalAttribute('atk') : 0;
    const def = attr ? attr.getFinalAttribute('def') : 0;
    const mdef = attr ? attr.getFinalAttribute('mdef') : 0;
    const money = attr ? attr.getFinalAttribute('money') : 0;
    const exp = attr ? attr.getFinalAttribute('exp') : 0;
    const flagSteps = Number(
        state.flags?.getFieldValueDefaults?.('__steps__', 0) ?? 0
    );
    const steps = flagSteps > 0 ? flagSteps : countReplayMoveSteps(state);
    const flagSeed = Number(
        state.flags?.getFieldValueDefaults?.('__seed__', 0) ?? 0
    );
    const metaSeed = state.replaySystem?.getMeta?.()?.seed;
    const seed =
        flagSeed !== 0 ? flagSeed : (metaSeed ?? getInitialRandomSeed(state));
    const flagTotalTimeMs = Number(
        state.flags?.getFieldValueDefaults?.('__totalTime__', 0) ?? 0
    );
    const startTs = gameStartTimestampMap.get(state);
    const totalTimeMs =
        flagTotalTimeMs > 0
            ? flagTotalTimeMs
            : startTs !== undefined
              ? Math.max(0, Date.now() - startTs)
              : 0;

    const formData = new FormData();
    formData.append('type', 'score');
    formData.append('name', name);
    formData.append('version', version);
    formData.append('platform', getPlatformString(state.isPC));
    formData.append('hard', encodeUtf8Base64(hardInfo.label));
    formData.append('username', encodeUtf8Base64(options.username ?? ''));
    formData.append('ending', encodeUtf8Base64(options.ending));
    formData.append('lv', String(lv));
    formData.append('hp', String(hp));
    formData.append('atk', String(atk));
    formData.append('def', String(def));
    formData.append('mdef', String(mdef));
    formData.append('money', String(money));
    formData.append('experience', String(exp));
    formData.append('steps', String(steps));
    formData.append('norank', options.norank ? '1' : '0');
    formData.append('seed', String(seed));
    formData.append('totalTime', String(Math.floor(totalTimeMs / 1000)));
    formData.append('route', encodeReplayToBase64(state));
    formData.append('base64', '1');

    const url = options.isCompetition
        ? SITE_COMPETITION_UPLOAD_URL
        : SITE_UPLOAD_URL;
    const response = await fetch(url, {
        method: 'POST',
        body: formData
    }).catch(() => null);
    if (!response) {
        return { status: SiteUploadStatus.NetworkError, body: '' };
    }
    const body = await response.text().catch(() => '');
    if (!response.ok) {
        return { status: SiteUploadStatus.ServerError, body };
    }
    return { status: SiteUploadStatus.Success, body };
}

/**
 * 跳转或新开标签页打开塔的榜单与评论页面（`/tower/?name=<name>`）
 */
export function openTowerCommentPage(state: IClientBase): void {
    if (typeof window === 'undefined') return;
    const core = getSiteCoreConfig(state);
    const name = core?.name ?? '';
    const href = `/tower/?name=${encodeURIComponent(name)}`;
    if (state.isPC && typeof window.open === 'function') {
        window.open(href, '_blank');
    } else if (window.location) {
        window.location.href = href;
    }
}

/**
 * 解析当前页面 URL 中的录像启动参数（支持 `?replay=<base64>` / `?replayUrl=<url>` 与 `&mode=verify`）
 * @param search 可选查询字符串，缺省读取 `window.location.search`
 */
export function parseUrlReplayParams(
    search?: string
): IUrlReplayRequest | null {
    const rawSearch =
        search ??
        (typeof window !== 'undefined' ? (window.location?.search ?? '') : '');
    if (!rawSearch) return null;

    const params = new URLSearchParams(rawSearch);
    const inlineBase64 = params.get('replay')?.trim() || undefined;
    const url = params.get('replayUrl')?.trim() || undefined;
    if (!inlineBase64 && !url) return null;

    const mode = params.get('mode')?.trim().toLowerCase();
    return {
        inlineBase64,
        url,
        verify: mode === 'verify'
    };
}

/**
 * 根据 URL 录像参数解析出 `IReplaySystemSave` 快照数据（支持内联 Base64 或远程二进制 `.h5route` 拉取）
 */
export async function resolveReplaySnapshotFromUrl(
    state: IClientBase,
    request: IUrlReplayRequest
): Promise<IReplaySystemSave | null> {
    let bytes: Uint8Array | null = null;
    if (request.inlineBase64) {
        bytes = base64ToUint8Array(request.inlineBase64);
    } else if (request.url && typeof fetch === 'function') {
        const response = await fetch(request.url).catch(() => null);
        if (!response || !response.ok) return null;
        const buffer = await response.arrayBuffer().catch(() => null);
        if (!buffer) return null;
        bytes = new Uint8Array(buffer);
    }
    if (!bytes || bytes.length === 0) return null;

    const decoded = state.cbor.fromCBOR<IReplaySystemSave>(bytes);
    if (!decoded || !decoded.data) return null;
    return decoded.data;
}

/**
 * 使用指定录像快照创建从头开始的暂停态回放沙箱
 */
export async function startReplayFromSnapshot(
    state: IClientBase,
    snapshot: IReplaySystemSave
): Promise<boolean> {
    const reseter = getStateReseter(state);
    if (!reseter) return false;
    const check = validateReplaySnapshotForGame(state, snapshot);
    if (!check.ok) {
        state.emitTip(check.reason);
        return false;
    }
    const initMeta = extractReplayMeta(snapshot);
    const route = cloneReplayArray(snapshot);
    const seededReseter: IStateReseter = {
        reset: () =>
            reseter.reset(undefined, undefined, { seed: initMeta.seed })
    };
    state.replaySystem.createReplaySandbox({
        route,
        reseter: seededReseter,
        startIndex: 0,
        autoStopOnComplete: false
    });
    await runReplayStartEvents(state, initMeta.hard ?? '', initMeta);
    state.emitTip('已从链接加载录像（暂停中）');
    return true;
}
