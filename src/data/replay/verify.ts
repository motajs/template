import { ILoadTaskStarter } from '@motajs/loader';
import {
    IReplayArraySnapshot,
    IReplayMetadata,
    IReplayStepHandler,
    IReplaySystemSave,
    ReplayArray,
    ReplayCommandWidth
} from '@user/data-common';
import { ICoreState, ICoreStateCoreConfig } from '@user/data-state';
import { MAIN_DATA_PLUGIN_ID } from '../constant';
import { createCoreState } from '../entry';
import { runStartGameEvents } from '../hero';
import { getInitialRandomSeed, resetRandom } from '../misc';
import { IDataMainPlugin } from '../types';

export interface IVerifyReplayTipEntry {
    /** 触发该 Tip 时已完成的录像步数 */
    readonly step: number;
    /** Tip 文本内容 */
    readonly text: string;
    /** 可选图块图标数字 */
    readonly icon?: number;
}

export interface IVerifyReplayProgress {
    /** 已执行完成的步数 */
    readonly replayed: number;
    /** 录像总步数 */
    readonly total: number;
    /** 进度比例 `[0, 1]` */
    readonly progress: number;
}

export interface IVerifyReplaySummary {
    /** 终态楼层 id */
    readonly floorId: string;
    /** 终态楼层名称 */
    readonly floorTitle: string;
    /** 终态横坐标 */
    readonly x: number;
    /** 终态纵坐标 */
    readonly y: number;
    /** 终态生命 */
    readonly hp: number;
    /** 终态攻击 */
    readonly atk: number;
    /** 终态防御 */
    readonly def: number;
    /** 终态护盾 */
    readonly mdef: number;
    /** 终态金币 */
    readonly money: number;
    /** 终态经验 */
    readonly exp: number;
    /** 录像对应的难度标识 */
    readonly hard: string;
    /** 录像使用的开局初始随机种子 */
    readonly seed: number;
    /** 是否触发通关标志 */
    readonly win: boolean;
    /** 通关结局或原因说明 */
    readonly winReason: string;
    /** 是否标记为不计入榜单 */
    readonly norank: boolean;
    /** 是否触发失败/死亡标志 */
    readonly lose: boolean;
}

export interface IVerifyReplayResult {
    /** 录像是否完整通过验证（无失败步、未死亡且未取消） */
    readonly ok: boolean;
    /** 验证结束时累计已执行步数 */
    readonly replayed: number;
    /** 录像总步数 */
    readonly total: number;
    /** 是否被外部取消 */
    readonly canceled: boolean;
    /** 执行失败对应的录像步，无失败时为 `null` */
    readonly failedStep: IReplayStepHandler | null;
    /** 结果或失败原因说明 */
    readonly reason: string;
    /** 验证期间收集的全部 Tip 行为日志 */
    readonly logs: readonly IVerifyReplayTipEntry[];
    /** 终态属性与位置摘要 */
    readonly summary: IVerifyReplaySummary;
    /** 总耗时（毫秒） */
    readonly elapsedMs: number;
}

export interface IVerifyReplayOptions {
    /** 进度回调 */
    readonly onProgress?: (info: IVerifyReplayProgress) => void;
    /** Tip 日志回调 */
    readonly onTip?: (entry: IVerifyReplayTipEntry) => void;
    /** 外部取消信号检查回调 */
    readonly isCanceled?: () => boolean;
    /** 主线程让渡间隔（毫秒），默认 16；设为 0 则不让渡 */
    readonly yieldIntervalMs?: number;
    /** 可选：直接传入已就绪的独立 `CoreState`（省略时使用 `loadStarter` 新建独立实例） */
    readonly coreState?: ICoreState;
    /** 用于创建全新独立 `CoreState` 的加载启动器（未传 `coreState` 时必填） */
    readonly loadStarter?: ILoadTaskStarter;
    /** 可选难度标识（对应 `core.levelChoose` 中的 `name`），传入时在验证前写入 `hard` 标志并执行开局与首层事件 */
    readonly hard?: string;
    /** 可选开局随机种子，传入时覆盖录像快照中的 `meta.seed` */
    readonly seed?: number;
    /** 是否在执行录像前自动运行 `init.startEvent`、难度事件与初始楼层 `firstArrive`，默认 `true` */
    readonly runStartEvents?: boolean;
}

/** 构造独立录像数组副本，避免污染外部传入缓冲区 */
function buildRouteFromSnapshot(source: IReplayArraySnapshot): ReplayArray {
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

/** 从无头 `CoreState` 采集终态属性与位置摘要 */
function collectSummary(state: ICoreState): IVerifyReplaySummary {
    const loc = state.hero.location;
    const attr = state.hero.getAttribute();
    return {
        floorId: loc.floorId ?? '',
        floorTitle: loc.map?.title ?? loc.floorId ?? '',
        x: loc.x,
        y: loc.y,
        hp: attr.getFinalAttribute('hp'),
        atk: attr.getFinalAttribute('atk'),
        def: attr.getFinalAttribute('def'),
        mdef: attr.getFinalAttribute('mdef'),
        money: attr.getFinalAttribute('money'),
        exp: attr.getFinalAttribute('exp'),
        hard: state.flags.getFieldValueDefaults('hard', ''),
        seed: getInitialRandomSeed(state),
        win: state.flags.getFieldValueDefaults('win', false),
        winReason: state.flags.getFieldValueDefaults('winReason', ''),
        norank: state.flags.getFieldValueDefaults('norank', false),
        lose: state.flags.getFieldValueDefaults('lose', false)
    };
}

/**
 * 在全新独立的无头 `CoreState` 上全速验证一段录像：
 * 不绑定任何渲染器、音频或界面，仅挂接播放进度与 `emitTip` 行为日志，
 * 定期按时间片让渡主线程以便外部渲染进度条与日志。
 * @param snapshot 待验证的录像二进制快照
 * @param options 验证配置与回调
 */
export async function verifyReplay(
    snapshot: IReplayArraySnapshot | IReplaySystemSave,
    options: IVerifyReplayOptions = {}
): Promise<IVerifyReplayResult> {
    const startTime = Date.now();
    const total = snapshot.length;
    const logs: IVerifyReplayTipEntry[] = [];
    const fullSnapshot = snapshot as Partial<IReplaySystemSave>;
    const snapshotMeta = fullSnapshot.meta;
    const effectiveHard =
        options.hard ?? snapshotMeta?.hard ?? fullSnapshot.hard ?? '';
    const effectiveSeed =
        options.seed ??
        (typeof snapshotMeta?.seed === 'number' &&
        Number.isFinite(snapshotMeta.seed)
            ? snapshotMeta.seed >>> 0
            : undefined);

    let state: ICoreState;
    if (options.coreState) {
        state = options.coreState;
        const mainPlugin =
            state.getDataPlugin<IDataMainPlugin>(MAIN_DATA_PLUGIN_ID);
        mainPlugin?.plugin.reseter.reset(undefined, undefined, {
            seed: effectiveSeed
        });
    } else if (options.loadStarter) {
        state = createCoreState(options.loadStarter, { verifyMode: true });
        for await (const _progress of state.load()) {
            if (options.isCanceled?.()) {
                return {
                    ok: false,
                    replayed: 0,
                    total,
                    canceled: true,
                    failedStep: null,
                    reason: '已取消录像验证',
                    logs,
                    summary: {
                        floorId: '',
                        floorTitle: '',
                        x: 0,
                        y: 0,
                        hp: 0,
                        atk: 0,
                        def: 0,
                        mdef: 0,
                        money: 0,
                        exp: 0,
                        hard: effectiveHard,
                        seed: effectiveSeed ?? 0,
                        win: false,
                        winReason: '',
                        norank: false,
                        lose: false
                    },
                    elapsedMs: Date.now() - startTime
                };
            }
        }
        if (effectiveSeed !== undefined) {
            resetRandom(state, effectiveSeed);
        }
    } else {
        throw new Error(
            'verifyReplay requires either coreState or loadStarter'
        );
    }

    const loadedCore = state.loader?.getConfig<ICoreStateCoreConfig>('core');
    if (
        loadedCore?.name &&
        snapshotMeta?.name &&
        snapshotMeta.name !== loadedCore.name
    ) {
        return {
            ok: false,
            replayed: 0,
            total,
            canceled: false,
            failedStep: null,
            reason: `录像所属游戏「${snapshotMeta.name}」与当前游戏「${loadedCore.name}」不一致`,
            logs,
            summary: collectSummary(state),
            elapsedMs: Date.now() - startTime
        };
    }

    const effectiveInitMeta: IReplayMetadata = {
        ...(snapshotMeta ?? {}),
        ...(effectiveHard ? { hard: effectiveHard } : {}),
        ...(effectiveSeed !== undefined ? { seed: effectiveSeed } : {})
    };

    let currentStep = 0;
    let died = false;
    let canceled = false;

    const tipHook = state.addHook({
        onTip: (text, icon) => {
            const entry: IVerifyReplayTipEntry = {
                step: currentStep,
                text,
                icon
            };
            logs.push(entry);
            options.onTip?.(entry);
        }
    });

    const deathHook = state.hero.attribute.addHook({
        onUpdateAttribute: (name, value) => {
            if (name === 'hp' && (value as number) <= 0) {
                died = true;
                state.flags.setFieldValue('lose', true);
            }
        }
    });

    const route = buildRouteFromSnapshot(snapshot);
    const sandbox = state.replaySystem.createReplaySandbox({
        route,
        reseter: { reset: () => {} },
        startIndex: 0
    });

    const yieldInterval = options.yieldIntervalMs ?? 16;
    let lastYield = Date.now();

    options.onProgress?.({
        replayed: 0,
        total,
        progress: total > 0 ? 0 : 1
    });

    const stepHook = sandbox.addHook({
        onStep: async () => {
            currentStep = sandbox.getReplayed();
            options.onProgress?.({
                replayed: currentStep,
                total,
                progress: total > 0 ? currentStep / total : 1
            });

            if (options.isCanceled?.()) {
                canceled = true;
                void sandbox.pause();
                return;
            }
            if (died || state.flags.getFieldValueDefaults('lose', false)) {
                died = true;
                void sandbox.pause();
                return;
            }
            if (yieldInterval > 0) {
                const now = Date.now();
                if (now - lastYield >= yieldInterval) {
                    lastYield = now;
                    await new Promise<void>(resolve => setTimeout(resolve, 0));
                }
            }
        }
    });

    const shouldRunStart = options.runStartEvents ?? true;
    if (options.isCanceled?.()) {
        canceled = true;
    }

    let initOk = true;
    if (shouldRunStart && !canceled) {
        initOk = await sandbox.runInit(() =>
            runStartGameEvents(state, effectiveHard, effectiveInitMeta)
        );
    } else if (effectiveSeed !== undefined) {
        resetRandom(state, effectiveSeed);
    }

    if (!canceled && options.isCanceled?.()) {
        canceled = true;
    }

    const runResult =
        initOk && !canceled
            ? await sandbox.runToEnd()
            : {
                  ok: false,
                  replayed: sandbox.getReplayed(),
                  total,
                  failedStep: canceled
                      ? null
                      : (sandbox.getResult()?.failedStep ?? null),
                  interrupted: canceled
              };

    if (!canceled && options.isCanceled?.()) {
        canceled = true;
    }
    stepHook.unload();
    tipHook.unload();
    deathHook.unload();
    state.replaySystem.releaseSandbox();

    const summary = collectSummary(state);
    const finalReplayed = runResult.replayed;
    options.onProgress?.({
        replayed: finalReplayed,
        total,
        progress: total > 0 ? finalReplayed / total : 1
    });

    let ok = runResult.ok && !canceled && !died && !summary.lose;
    let reason = '录像验证通过';
    if (canceled) {
        ok = false;
        reason = `已取消验证（执行至第 ${finalReplayed}/${total} 步）`;
    } else if (died || summary.lose) {
        ok = false;
        reason = `勇士在第 ${finalReplayed} 步阵亡`;
    } else if (!runResult.ok) {
        const idx = runResult.failedStep
            ? runResult.failedStep.index
            : finalReplayed + 1;
        const cmd = runResult.failedStep ? runResult.failedStep.command : -1;
        reason = `第 ${idx} 步执行失败（指令码 ${cmd}）`;
    }

    return {
        ok,
        replayed: finalReplayed,
        total,
        canceled,
        failedStep: runResult.failedStep,
        reason,
        logs,
        summary,
        elapsedMs: Date.now() - startTime
    };
}
