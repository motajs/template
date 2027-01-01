import {
    getInitialRandomSeed,
    ICoreStateReseter,
    IDataMainPlugin,
    MAIN_DATA_PLUGIN_ID,
    runStartGameEvents
} from '@/data';
import { IClientBase } from '@user/client-base';
import { IHeroStateSave } from '@user/data-base';
import {
    IHeroAttr,
    IReplayArray,
    IReplayArraySnapshot,
    IReplayMetadata,
    IReplaySystemSave,
    ISaveableContent,
    ISaveRead,
    IStateReseter,
    ReplayArray,
    ReplayCommandWidth,
    SaveCompression
} from '@user/data-common';
import { ICoreStateCoreConfig, ICoreStateSaveMetadata } from '@user/data-state';
import { isNil } from 'lodash-es';
import { getReplayRewindStack } from './replayRewind';
import {
    DEFAULT_DAMAGE_COLOR_CONFIG,
    DEFAULT_FORMAT_PAIR,
    DEFAULT_ITEM_DETAIL_COLOR_CONFIG,
    IDamageColorConfig,
    IDamageColorPair,
    IItemDetailColorConfig,
    INumberFormatPair
} from '../config';

export {
    DEFAULT_DAMAGE_COLOR_CONFIG,
    DEFAULT_FORMAT_PAIR,
    DEFAULT_ITEM_DETAIL_COLOR_CONFIG
};
export type {
    IDamageColorConfig,
    IDamageColorPair,
    IItemDetailColorConfig,
    INumberFormatPair
};

/**
 * 格式化数字为缩写字符串
 * @param num 原始数字
 * @param digit 格式化后的预期位数，包含缩写标记字符，真实结果不一定严格等于此值，默认为 6
 * @param pairs 自定义格式化格式数字，要求 `start` 必须严格递增，不会自行排序
 */
export function formatNumber(
    num?: number,
    digit: number = 6,
    pairs: readonly INumberFormatPair[] = DEFAULT_FORMAT_PAIR
): string {
    if (isNil(num)) return '???';
    if (!isFinite(num)) return 'Inf';
    if (isNaN(num)) return '???';
    if (pairs.length === 0) return '???';
    const sign = num < 0 ? '-' : '';
    const absNum = Math.abs(num);
    if (absNum < pairs[0].start) {
        return num.toFixed(0);
    }
    const pair = pairs.find((v, i) => {
        if (i < pairs.length - 1) {
            return absNum < pairs[i + 1].start;
        }
        const limit = 10 ** Math.max(digit - v.flag.length, 4);
        return absNum / v.start < limit;
    });
    if (pair) {
        const minified = absNum / pair.start;
        const intDigits = Math.floor(Math.log10(minified)) + 1;
        const decimals = Math.max(digit - intDigits - pair.flag.length, 0);
        const str = Number(minified.toFixed(decimals)).toString();
        return sign + str + pair.flag;
    } else {
        return num.toExponential(Math.max(digit - 4, 2));
    }
}

/**
 * 根据战斗伤害数值与勇士当前生命值计算显伤颜色
 * @param damage 战斗伤害数值
 * @param heroHp 勇士当前生命值
 * @param config 颜色分档配置，要求 `tiers` 按 `ratio` 严格递增，默认使用 {@link DEFAULT_DAMAGE_COLOR_CONFIG}
 */
export function getDamageColor(
    damage: number,
    heroHp: number,
    config: IDamageColorConfig = DEFAULT_DAMAGE_COLOR_CONFIG
): string {
    if (!Number.isFinite(damage)) return config.fatal;
    if (damage < 0) return config.negative;
    if (damage === 0) return config.zero;
    for (const pair of config.tiers) {
        if (damage < heroHp * pair.ratio) {
            return pair.color;
        }
    }
    return config.overflow;
}

/**
 * 获取道具属性显伤对应的显示颜色
 * @param attr 属性名称
 * @param isPercentage 是否为百分比加成
 * @param config 颜色配置，默认使用 {@link DEFAULT_ITEM_DETAIL_COLOR_CONFIG}
 */
export function getItemDetailColor(
    attr: string,
    isPercentage: boolean = false,
    config: IItemDetailColorConfig = DEFAULT_ITEM_DETAIL_COLOR_CONFIG
): string {
    if (isPercentage && config.percentages[attr]) {
        return config.percentages[attr];
    }
    return config.attributes[attr] ?? config.fallback;
}

/**
 * 将日期格式化为适合文件名的字符串，格式为 `YYYYMMDD_HHMMSS`
 * @param date 日期对象，默认为当前时间
 */
export function formatDate(date: Date = new Date()): string {
    const year = date.getFullYear().toString();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    const hour = date.getHours().toString().padStart(2, '0');
    const minute = date.getMinutes().toString().padStart(2, '0');
    const second = date.getSeconds().toString().padStart(2, '0');
    return `${year}${month}${day}_${hour}${minute}${second}`;
}

/**
 * 触发浏览器下载本地文件
 * @param filename 下载保存的文件名
 * @param data 文件内容
 * @param mimeType 文件的 MIME 类型，默认为 `application/octet-stream`
 */
export function downloadFile(
    filename: string,
    data: BlobPart | Uint8Array,
    mimeType: string = 'application/octet-stream'
): void {
    const part: BlobPart = data instanceof Uint8Array ? data.slice() : data;
    const blob = new Blob([part], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
        anchor.remove();
        URL.revokeObjectURL(url);
    }, 1000);
}

/**
 * 打开系统文件选择器并等待用户选择单个本地文件，取消时返回 `null`
 * @param accept 允许选择的文件类型，例如 `.h5save`
 */
export function selectLocalFile(accept?: string): Promise<File | null> {
    const { promise, resolve } = Promise.withResolvers<File | null>();
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) {
        input.accept = accept;
    }
    input.addEventListener(
        'change',
        () => {
            const file =
                input.files && input.files.length > 0 ? input.files[0] : null;
            resolve(file);
        },
        { once: true }
    );
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
    return promise;
}

/** 单条已保存存档的导出项 */
type ExportedSaveEntry = [
    id: number,
    save: ISaveRead<ReadonlyMap<string, unknown>>
];

/**
 * 获取当前游戏名称，用于生成默认导出文件名
 */
function getGameName(state: IClientBase): string {
    const coreConfig = state.loader.getConfig<ICoreStateCoreConfig>('core');
    return coreConfig && coreConfig.name ? coreConfig.name : 'save';
}

/**
 * 将当前游戏状态编码为 CBOR 并下载为本地存档文件
 * @param state 渲染端主状态对象
 * @param filename 自定义文件名，省略时自动按游戏名与时间戳生成
 */
export function downloadCurrentSave(
    state: IClientBase,
    filename?: string
): void {
    const bytes = state.cbor.toCBOR(state, SaveCompression.HighCompression);
    const targetName =
        filename ?? `${getGameName(state)}_${formatDate()}.h5save`;
    downloadFile(targetName, bytes);
}

/**
 * 将本地存档库中的全部存档打包编码为 CBOR 并下载为本地文件
 * @param state 渲染端主状态对象
 * @param filename 自定义文件名，省略时自动按游戏名与时间戳生成
 */
export async function downloadAllSaves(
    state: IClientBase,
    filename?: string
): Promise<void> {
    const entries: ExportedSaveEntry[] = [];
    for await (const entry of state.save.iterateSaves()) {
        entries.push(entry);
    }
    const wrapper: ISaveableContent<ExportedSaveEntry[]> = {
        saveState: () => entries,
        loadState: () => {}
    };
    const bytes = state.cbor.toCBOR(wrapper, SaveCompression.HighCompression);
    const targetName =
        filename ?? `${getGameName(state)}_all_${formatDate()}.h5save`;
    downloadFile(targetName, bytes);
}

export const enum ImportLocalSaveResult {
    /** 用户取消了文件选择 */
    Canceled,
    /** 已导入单个存档并加载到当前状态 */
    Single,
    /** 已导入全部存档并批量写入本地存档库 */
    All,
    /** 存档格式损坏或不属于当前游戏，已拒绝导入 */
    Invalid
}

/**
 * 校验单条存档数据是否合法且属于当前游戏（兼容不含 `name` 的旧存档）
 */
export function validateSaveDataForGame(
    state: IClientBase,
    data: unknown
): { readonly ok: boolean; readonly reason: string } {
    if (!(data instanceof Map)) {
        return { ok: false, reason: '存档文件格式无效，无法导入！' };
    }
    const core = state.loader?.getConfig<ICoreStateCoreConfig>('core');
    const currentName = core?.name;
    const meta = data.get('@system/metadata') as
        | ICoreStateSaveMetadata
        | undefined;
    if (currentName && meta?.name && meta.name !== currentName) {
        return {
            ok: false,
            reason: `存档所属游戏「${meta.name}」与当前游戏「${currentName}」不一致，无法导入！`
        };
    }
    return { ok: true, reason: '' };
}

/**
 * 从录像快照中合并提取规范化的确定性开局元信息（兼容仅含顶层 `hard` 的旧录像）
 */
export function extractReplayMeta(
    snapshot: Partial<IReplaySystemSave>
): IReplayMetadata {
    const raw = snapshot.meta;
    const hard = raw?.hard ?? snapshot.hard;
    return {
        ...(raw?.name ? { name: raw.name } : {}),
        ...(raw?.version ? { version: raw.version } : {}),
        ...(hard ? { hard } : {}),
        ...(typeof raw?.seed === 'number' && Number.isFinite(raw.seed)
            ? { seed: raw.seed >>> 0 }
            : {}),
        ...(raw?.extra ? { extra: { ...raw.extra } } : {})
    };
}

/**
 * 校验录像快照是否属于当前游戏（兼容不含 `meta.name` 的旧录像）
 */
export function validateReplaySnapshotForGame(
    state: IClientBase,
    snapshot: Partial<IReplaySystemSave>
): { readonly ok: boolean; readonly reason: string } {
    if (
        !snapshot ||
        typeof snapshot.length !== 'number' ||
        typeof snapshot.commandWidth !== 'number' ||
        !snapshot.commandArray ||
        !snapshot.paramArray
    ) {
        return { ok: false, reason: '录像文件格式无效，无法导入！' };
    }
    const core = state.loader?.getConfig<ICoreStateCoreConfig>('core');
    const currentName = core?.name;
    const replayName = snapshot.meta?.name;
    if (currentName && replayName && replayName !== currentName) {
        return {
            ok: false,
            reason: `录像所属游戏「${replayName}」与当前游戏「${currentName}」不一致，无法导入！`
        };
    }
    return { ok: true, reason: '' };
}

/**
 * 选择本地 CBOR 存档文件并导入：
 * - 单存档文件会直接加载到当前状态，返回 {@link ImportLocalSaveResult.Single}；
 * - 全部存档打包文件会批量写入本地存档库，返回 {@link ImportLocalSaveResult.All}；
 * - 用户取消选择时返回 {@link ImportLocalSaveResult.Canceled}。
 * @param state 渲染端主状态对象
 * @param accept 允许选择的文件后缀，默认 `.h5save`
 */
export async function importLocalSave(
    state: IClientBase,
    accept: string = '.h5save'
): Promise<ImportLocalSaveResult> {
    const file = await selectLocalFile(accept);
    if (!file) return ImportLocalSaveResult.Canceled;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const decoded = state.cbor.fromCBOR<unknown>(bytes);
    if (Array.isArray(decoded.data)) {
        const entries = decoded.data as ExportedSaveEntry[];
        for (const entry of entries) {
            if (!Array.isArray(entry) || !entry[1]) {
                state.emitTip('存档文件格式无效，无法导入！');
                return ImportLocalSaveResult.Invalid;
            }
            const check = validateSaveDataForGame(state, entry[1].data);
            if (!check.ok) {
                state.emitTip(check.reason);
                return ImportLocalSaveResult.Invalid;
            }
        }
        const records = entries.map(([id, save]) => ({
            id,
            compression: save.compression,
            data: save.data
        }));
        await state.save.db.table('saves').bulkPut(records);
        return ImportLocalSaveResult.All;
    } else {
        const check = validateSaveDataForGame(state, decoded.data);
        if (!check.ok) {
            state.emitTip(check.reason);
            return ImportLocalSaveResult.Invalid;
        }
        state.loadState(
            decoded.data as ReadonlyMap<string, unknown>,
            decoded.compression
        );
        return ImportLocalSaveResult.Single;
    }
}

//#region 录像辅助函数

/**
 * 获取数据端主插件挂载的状态重置对象
 * @param state 渲染端主状态对象
 */
export function getStateReseter(state: IClientBase): ICoreStateReseter | null {
    const mainPlugin =
        state.getDataPlugin<IDataMainPlugin>(MAIN_DATA_PLUGIN_ID);
    return mainPlugin ? mainPlugin.plugin.reseter : null;
}

/**
 * 根据录像存档快照克隆一份独立的 {@link IReplayArray}
 * @param source 录像存档数据
 */
export function cloneReplayArray(source: IReplayArraySnapshot): IReplayArray {
    const route = new ReplayArray({
        initCommandLength: Math.max(source.length, 16),
        initParamLength: Math.max(source.paramArray.byteLength, 64),
        commandExpandMultiplier: 1.2,
        paramExpandMultiplier: 1.2,
        commandWidth: source.commandWidth as ReplayCommandWidth,
        commandMaxLength: 1_000_000,
        paramMaxLength: 10_000_000
    });
    route.setReplayArray(
        source.commandWidth,
        source.commandArray.slice(0),
        source.paramArray.slice(0),
        source.length
    );
    return route;
}

/**
 * 判断 `prefix` 是否为 `full` 的录像前缀
 * @param full 完整录像数组
 * @param prefix 待校验的前缀录像数组
 */
export function isReplayPrefix(
    full: IReplayArray,
    prefix: IReplayArray
): boolean {
    if (prefix.length > full.length) return false;
    if (prefix.length === 0) return true;
    const fullStream = full.createReadStream(0);
    const prefixStream = prefix.createReadStream(0);
    let matched = true;
    for (let i = 0; i < prefix.length; i++) {
        const a = fullStream.read();
        const b = prefixStream.read();
        if (!a || !b || a.command !== b.command) {
            matched = false;
            break;
        }
        if (a.params.length !== b.params.length) {
            matched = false;
            break;
        }
        for (let j = 0; j < a.params.length; j++) {
            if (a.params[j] !== b.params[j]) {
                matched = false;
                break;
            }
        }
        if (!matched) break;
    }
    fullStream.destroy();
    prefixStream.destroy();
    return matched;
}

/**
 * 校验指定存档中的勇士楼层与坐标是否与当前状态一致
 * @param state 渲染端主状态对象
 * @param save 待校验的存档数据
 */
export function isSaveHeroLocationMatch(
    state: IClientBase,
    save: ISaveRead<ReadonlyMap<string, unknown>>
): boolean {
    const heroSave = save.data.get('@system/hero') as IHeroStateSave<IHeroAttr>;
    if (!heroSave) return false;
    const loc = state.hero.location;
    const saveLoc = heroSave.location;
    return (
        saveLoc.floorId === loc.floorId &&
        saveLoc.x === loc.x &&
        saveLoc.y === loc.y
    );
}

/**
 * 在从头回放录像初始化时静默执行开局事件与首层 `firstArrive`（跳过纯文本对话框，但允许被动交互指令从录像头部消费）
 */
export async function runReplayStartEvents(
    state: IClientBase,
    hardName: string = '',
    initMeta?: Readonly<IReplayMetadata>
): Promise<void> {
    state.flags.setFieldValue('__replayInit__', true);
    const sandbox = state.replaySystem.sandbox;
    if (sandbox) {
        await sandbox.runInit(() =>
            runStartGameEvents(state, hardName, initMeta)
        );
        const stack = getReplayRewindStack(state);
        if (stack) {
            const baseline = state.saveState(SaveCompression.NoCompression);
            stack.reset(sandbox.getReplayed(), baseline);
        }
    } else {
        state.replaySystem.disable();
        await runStartGameEvents(state, hardName, initMeta);
        state.replaySystem.revert();
    }
    state.flags.setFieldValue('__replayInit__', false);
}

/**
 * 采集当前局完整的确定性开局元信息（合并 `replaySystem.getMeta()`、`flags.hard`、初始种子与 `core.jsonc`）
 */
export function collectCurrentReplayMeta(state: IClientBase): IReplayMetadata {
    const core = state.loader?.getConfig<ICoreStateCoreConfig>('core');
    const stored = state.replaySystem?.getMeta?.() ?? {};
    const flagHard = state.flags?.getFieldValue?.<string>('hard');
    const hard = flagHard || stored.hard;
    const seed = stored.seed ?? getInitialRandomSeed(state);
    const name = stored.name ?? core?.name;
    const version = stored.version ?? core?.version;
    return {
        ...(name ? { name } : {}),
        ...(version ? { version } : {}),
        ...(hard ? { hard } : {}),
        seed,
        ...(stored.extra ? { extra: { ...stored.extra } } : {})
    };
}

/**
 * 重置游戏状态并从头回放当前录像
 * @param state 渲染端主状态对象
 */
export async function startReplayFromBeginning(
    state: IClientBase
): Promise<boolean> {
    const reseter = getStateReseter(state);
    if (!reseter) return false;
    const initMeta = collectCurrentReplayMeta(state);
    const hardName = initMeta.hard ?? '';
    const route = cloneReplayArray(
        state.replaySystem.saveState(SaveCompression.NoCompression)
    );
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
    await runReplayStartEvents(state, hardName, initMeta);
    state.emitTip('已进入录像回放（暂停中），按空格或点击播放开始');
    return true;
}

/**
 * 回退至指定存档节点并回放当前录像的后续部分
 * @param state 渲染端主状态对象
 * @param slot 存档栏位，`-1` 表示自动存档，`>= 0` 表示普通存档
 */
export async function startReplayFromSave(
    state: IClientBase,
    slot: number
): Promise<boolean> {
    const reseter = getStateReseter(state);
    if (!reseter) return false;
    const save = await state.save.load(slot);
    if (!save) {
        state.emitTip('无效的存档');
        return false;
    }
    const saveReplay = save.data.get('@system/replay') as
        | IReplaySystemSave
        | undefined;
    if (!saveReplay) {
        state.emitTip('无法从此存档回放录像');
        return false;
    }
    const currentRoute = cloneReplayArray(
        state.replaySystem.saveState(SaveCompression.NoCompression)
    );
    const saveRoute = cloneReplayArray(saveReplay);
    if (!isReplayPrefix(currentRoute, saveRoute)) {
        state.emitTip('无法从此存档回放录像');
        return false;
    }
    const saveReseter: IStateReseter = {
        reset: () => reseter.resetFromSave(save)
    };
    state.replaySystem.createReplaySandbox({
        route: currentRoute,
        reseter: saveReseter,
        startIndex: saveRoute.length,
        autoStopOnComplete: false
    });
    state.emitTip('已回退到存档节点（暂停中）');
    return true;
}

/**
 * 基于前后两个存档，从当前状态接续播放第二个存档相对于第一个存档的剩余录像
 * @param state 渲染端主状态对象
 * @param firstSave 前一个存档
 * @param secondSave 后一个存档
 */
export function resumeReplayBetweenSaves(
    state: IClientBase,
    firstSave: ISaveRead<ReadonlyMap<string, unknown>>,
    secondSave: ISaveRead<ReadonlyMap<string, unknown>>
): boolean {
    const replay1 = firstSave.data.get('@system/replay') as
        | IReplaySystemSave
        | undefined;
    const replay2 = secondSave.data.get('@system/replay') as
        | IReplaySystemSave
        | undefined;
    if (!replay1 || !replay2) {
        state.emitTip('无法接续播放录像！');
        return false;
    }
    const route1 = cloneReplayArray(replay1);
    const route2 = cloneReplayArray(replay2);
    if (!isReplayPrefix(route2, route1)) {
        state.emitTip(
            '无法接续播放录像！该存档必须是前一个选择的存档的后续内容。'
        );
        return false;
    }
    const noopReseter: IStateReseter = { reset: () => {} };
    state.replaySystem.createReplaySandbox({
        route: route2,
        reseter: noopReseter,
        startIndex: route1.length,
        autoStopOnComplete: false
    });
    state.emitTip('已进入接续录像（暂停中）');
    return true;
}

/**
 * 读取在录像回放过程中保存的存档，并从其记录的剩余尾段（或旧版 `replayIndex`）继续播放剩余录像
 * @param state 渲染端主状态对象
 * @param slot 存档栏位，`-1` 表示自动存档，`>= 0` 表示普通存档
 */
export async function startReplayRestFromSave(
    state: IClientBase,
    slot: number
): Promise<boolean> {
    const reseter = getStateReseter(state);
    if (!reseter) return false;
    const save = await state.save.load(slot);
    if (!save) {
        state.emitTip('无效的存档');
        return false;
    }
    const saveReplay = save.data.get('@system/replay') as
        | IReplaySystemSave
        | undefined;
    if (!saveReplay) {
        state.emitTip('该存档没有剩余录像！');
        return false;
    }

    const saveReseter: IStateReseter = {
        reset: () => reseter.resetFromSave(save)
    };

    // 新格式：remaining 保存严格未播放尾段，主字段保存已执行历史
    if (saveReplay.remaining && saveReplay.remaining.length > 0) {
        const route = cloneReplayArray(saveReplay.remaining);
        state.replaySystem.createReplaySandbox({
            route,
            reseter: saveReseter,
            startIndex: 0,
            autoStopOnComplete: false
        });
        state.emitTip('已加载存档剩余录像（暂停中）');
        return true;
    }

    // 兼容旧格式：单数组 + replayIndex
    if (
        saveReplay.replayIndex === void 0 ||
        saveReplay.replayIndex >= saveReplay.length
    ) {
        state.emitTip('该存档没有剩余录像！');
        return false;
    }
    const route = cloneReplayArray(saveReplay);
    state.replaySystem.createReplaySandbox({
        route,
        reseter: saveReseter,
        startIndex: saveReplay.replayIndex,
        autoStopOnComplete: false
    });
    state.emitTip('已加载存档剩余录像（暂停中）');
    return true;
}

/**
 * 将当前录像及开局难度标识打包编码为 CBOR 字节数组
 * @param state 渲染端主状态对象
 * @param compression 压缩级别，默认高压缩
 */
export function encodeCurrentReplay(
    state: IClientBase,
    compression: SaveCompression = SaveCompression.HighCompression
): Uint8Array {
    const meta = collectCurrentReplayMeta(state);
    const saveable: ISaveableContent<IReplaySystemSave> = {
        saveState: comp => {
            const base = state.replaySystem.saveState(comp);
            return {
                ...base,
                meta,
                ...(meta.hard ? { hard: meta.hard } : {})
            };
        },
        loadState: () => {}
    };
    return state.cbor.toCBOR(saveable, compression);
}

/**
 * 将当前录像编码为 CBOR 并下载为本地录像文件
 * @param state 渲染端主状态对象
 * @param filename 自定义文件名，省略时自动按游戏名与时间戳生成
 */
export function downloadCurrentReplay(
    state: IClientBase,
    filename?: string
): void {
    const bytes = encodeCurrentReplay(state, SaveCompression.HighCompression);
    const targetName =
        filename ?? `${getGameName(state)}_${formatDate()}.h5route`;
    downloadFile(targetName, bytes);
}

/**
 * 选择本地 CBOR 录像文件并从头开始回放
 * @param state 渲染端主状态对象
 * @param accept 允许选择的文件后缀，默认 `.h5route`
 */
export async function importLocalReplay(
    state: IClientBase,
    accept: string = '.h5route'
): Promise<boolean> {
    const reseter = getStateReseter(state);
    if (!reseter) return false;
    const file = await selectLocalFile(accept);
    if (!file) return false;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const decoded = state.cbor.fromCBOR<IReplaySystemSave>(bytes);
    const check = validateReplaySnapshotForGame(state, decoded?.data);
    if (!check.ok) {
        state.emitTip(check.reason);
        return false;
    }
    const initMeta = extractReplayMeta(decoded.data);
    const route = cloneReplayArray(decoded.data);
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
    state.emitTip('已导入录像（暂停中）');
    return true;
}

//#endregion
