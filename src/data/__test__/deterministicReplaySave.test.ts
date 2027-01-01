// 测试录像与存档的确定性初始状态（开局种子、难度、塔标识/版本元数据与跨塔校验）
import { describe, expect, it, vi } from 'vitest';
import {
    CBOREncoder,
    IReplaySystemSave,
    ReplayCommandWidth,
    SaveCompression
} from '@user/data-common';
import { ICoreStateSaveMetadata } from '@user/data-state';
import {
    DEFAULT_RANDOM_SEED,
    getInitialRandomSeed,
    getSeededRandom,
    nextRandom,
    resetRandom,
    SeededRandom
} from '../misc/random';
import {
    collectCurrentReplayMeta,
    encodeCurrentReplay,
    extractReplayMeta,
    validateReplaySnapshotForGame,
    validateSaveDataForGame
} from '@/client/misc/func';
import { SiteUploadStatus, uploadWinScore } from '@/client/misc/site';

describe('SeededRandom initialSeed persistence', () => {
    // 验证 SeededRandom 在多次步进并经过存取档后仍保留原始开局 initialSeed，且兼容不含 initialSeed 的旧存档
    it('preserves initialSeed separately from stepped seed across save/load and handles legacy saves', () => {
        const rng = new SeededRandom(424242);
        const firstDraw = rng.next(10000);
        const secondDraw = rng.next(10000);
        expect(rng.getInitialSeed()).toBe(424242);
        expect(rng.getSeed()).not.toBe(424242);

        const midSave = rng.saveState();
        expect(midSave.initialSeed).toBe(424242);
        expect(midSave.seed).toBe(rng.getSeed());

        const restored = new SeededRandom(DEFAULT_RANDOM_SEED);
        restored.loadState(midSave);
        expect(restored.getInitialSeed()).toBe(424242);
        expect(restored.getSeed()).toBe(rng.getSeed());
        expect(restored.next(10000)).toBe(rng.next(10000));

        // 凭 initialSeed 重置后可精确复现开局前两次随机结果
        const replayed = new SeededRandom(restored.getInitialSeed());
        expect(replayed.next(10000)).toBe(firstDraw);
        expect(replayed.next(10000)).toBe(secondDraw);

        // 兼容不含 initialSeed 的旧存档
        const legacy = new SeededRandom(1);
        legacy.loadState({ seed: 77777 });
        expect(legacy.getSeed()).toBe(77777);
        expect(legacy.getInitialSeed()).toBe(77777);
    });
});

describe('Deterministic replay & save metadata validation', () => {
    // 验证录像编码会汇总开局初始种子、难度、塔名、版本与扩展参数，且不受随机流步进影响
    it('encodes opening initialSeed, hard, tower name/version, and extra into CBOR replay', () => {
        const fakeState: Record<string, unknown> = {
            cbor: new CBOREncoder(),
            loader: {
                getConfig: (key: string) =>
                    key === 'core'
                        ? { name: 'tower-a', version: '3.0.0-test' }
                        : null
            },
            flags: {
                getFieldValue: (key: string) =>
                    key === 'hard' ? 'nightmare' : undefined
            },
            replaySystem: {
                getMeta: () => ({
                    seed: 987654,
                    extra: { mode: 'roguelike' }
                }),
                saveState: (): IReplaySystemSave => ({
                    length: 0,
                    commandWidth: ReplayCommandWidth.Uint8,
                    commandArray: new ArrayBuffer(0),
                    paramArray: new ArrayBuffer(0)
                })
            }
        };
        resetRandom(fakeState as never, 987654);
        nextRandom(fakeState as never, 100);
        nextRandom(fakeState as never, 100);

        const meta = collectCurrentReplayMeta(fakeState as never);
        expect(meta).toEqual({
            name: 'tower-a',
            version: '3.0.0-test',
            hard: 'nightmare',
            seed: 987654,
            extra: { mode: 'roguelike' }
        });

        const bytes = encodeCurrentReplay(
            fakeState as never,
            SaveCompression.NoCompression
        );
        const decoded = (
            fakeState.cbor as CBOREncoder
        ).fromCBOR<IReplaySystemSave>(bytes);
        expect(decoded.data.hard).toBe('nightmare');
        expect(decoded.data.meta).toEqual(meta);
        expect(extractReplayMeta(decoded.data)).toEqual(meta);
    });

    // 验证存档与录像导入校验会拦截跨塔文件和非法载荷，同时放行不含 name 的旧版文件
    it('rejects cross-tower saves and replays while staying compatible with legacy nameless payloads', () => {
        const state = {
            loader: {
                getConfig: (key: string) =>
                    key === 'core' ? { name: 'tower-a', version: '1.0' } : null
            }
        };

        expect(
            validateSaveDataForGame(state as never, { notMap: true }).ok
        ).toBe(false);

        const otherSave = new Map<string, unknown>([
            [
                '@system/metadata',
                {
                    date: new Date(),
                    name: 'tower-b',
                    version: '1.0'
                } satisfies ICoreStateSaveMetadata
            ]
        ]);
        expect(validateSaveDataForGame(state as never, otherSave).ok).toBe(
            false
        );

        const legacySave = new Map<string, unknown>([
            ['@system/metadata', { date: new Date() }]
        ]);
        expect(validateSaveDataForGame(state as never, legacySave).ok).toBe(
            true
        );

        const validReplayBase = {
            length: 0,
            commandWidth: ReplayCommandWidth.Uint8,
            commandArray: new ArrayBuffer(0),
            paramArray: new ArrayBuffer(0)
        };
        expect(
            validateReplaySnapshotForGame(state as never, {
                ...validReplayBase,
                meta: { name: 'tower-b' }
            }).ok
        ).toBe(false);
        expect(
            validateReplaySnapshotForGame(state as never, {
                ...validReplayBase,
                hard: 'normal'
            }).ok
        ).toBe(true);
    });

    // 验证通关成绩上报在未设置 __seed__ 标志时上报的是开局 initialSeed 而非末尾步进种子
    it('reports opening initialSeed in uploadWinScore instead of stepped end-of-game seed', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            text: async () => 'ok'
        });
        vi.stubGlobal('fetch', fetchMock);

        const state = {
            isPC: true,
            loader: {
                getConfig: (key: string) =>
                    key === 'core'
                        ? { name: 'template', version: '3.0', levelChoose: [] }
                        : null
            },
            flags: {
                getFieldValueDefaults: (_key: string, def: unknown) => def
            },
            hero: {
                attribute: { getFinalAttribute: () => 10 }
            },
            replaySystem: {
                replaying: false,
                getMeta: () => ({}),
                saveState: (): IReplaySystemSave => ({
                    length: 0,
                    commandWidth: ReplayCommandWidth.Uint8,
                    commandArray: new ArrayBuffer(0),
                    paramArray: new ArrayBuffer(0)
                })
            },
            cbor: { toCBOR: () => new Uint8Array([1, 2]) }
        };
        resetRandom(state as never, 314159);
        nextRandom(state as never, 100);
        nextRandom(state as never, 100);
        expect(getSeededRandom(state as never).getSeed()).not.toBe(314159);
        expect(getInitialRandomSeed(state as never)).toBe(314159);

        const res = await uploadWinScore(state as never, {
            username: 'tester',
            ending: 'win',
            allowLocal: true
        });
        expect(res.status).toBe(SiteUploadStatus.Success);
        const form = fetchMock.mock.calls[0][1].body as FormData;
        expect(form.get('seed')).toBe('314159');

        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });
});
