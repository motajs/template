import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ILoadTaskRequest, ILoadTaskStarter } from '@motajs/loader';
import {
    FaceDirection,
    IReplaySystemSave,
    ReplayArray,
    ReplayCode,
    ReplayCommandWidth,
    SaveCompression
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { createCoreState } from '@/data/entry';
import { verifyReplay } from '@/data/replay';

if (typeof Map.prototype.getOrInsert !== 'function') {
    Map.prototype.getOrInsert = function <K, V>(
        this: Map<K, V>,
        key: K,
        defaultValue: V
    ): V {
        if (!this.has(key)) this.set(key, defaultValue);
        return this.get(key)!;
    };
}
if (typeof Map.prototype.getOrInsertComputed !== 'function') {
    Map.prototype.getOrInsertComputed = function <K, V>(
        this: Map<K, V>,
        key: K,
        callback: (key: K) => V
    ): V {
        if (!this.has(key)) this.set(key, callback(key));
        return this.get(key)!;
    };
}
if (typeof WeakMap.prototype.getOrInsert !== 'function') {
    WeakMap.prototype.getOrInsert = function <K extends WeakKey, V>(
        this: WeakMap<K, V>,
        key: K,
        defaultValue: V
    ): V {
        if (!this.has(key)) this.set(key, defaultValue);
        return this.get(key)!;
    };
}
if (typeof WeakMap.prototype.getOrInsertComputed !== 'function') {
    WeakMap.prototype.getOrInsertComputed = function <K extends WeakKey, V>(
        this: WeakMap<K, V>,
        key: K,
        callback: (key: K) => V
    ): V {
        if (!this.has(key)) this.set(key, callback(key));
        return this.get(key)!;
    };
}

interface ILegacyReplayFile {
    readonly id: string;
    readonly count: number;
    readonly route: readonly string[];
}

class FsLoadStarter implements ILoadTaskStarter {
    constructor(private readonly rootDir: string) {}

    async start(request: ILoadTaskRequest): Promise<Response> {
        const cleanUrl = request.url.replace(/^\/+/, '');
        const filePath = path.resolve(this.rootDir, cleanUrl);
        const buf = fs.readFileSync(filePath);
        return new Response(buf, { status: 200 });
    }
}

function parseLegacyDirection(dir: string): FaceDirection {
    switch (dir) {
        case 'up':
            return FaceDirection.Up;
        case 'down':
            return FaceDirection.Down;
        case 'left':
            return FaceDirection.Left;
        case 'right':
            return FaceDirection.Right;
        default:
            return FaceDirection.Unknown;
    }
}

/** 将旧版 2.8.2 decodeRoute 字符串数组翻译为新引擎 ReplayArray */
function translateLegacyRoute(
    state: ICoreState,
    actions: readonly string[]
): ReplayArray {
    const route = new ReplayArray({
        initCommandLength: Math.max(actions.length + 16, 64),
        initParamLength: Math.max(actions.length * 8, 256),
        commandExpandMultiplier: 1.5,
        paramExpandMultiplier: 1.5,
        commandWidth: ReplayCommandWidth.Uint8,
        commandMaxLength: 1_000_000,
        paramMaxLength: 10_000_000
    });

    for (const action of actions) {
        if (action === 'up') {
            route.add(ReplayCode.Up, []);
        } else if (action === 'down') {
            route.add(ReplayCode.Down, []);
        } else if (action === 'left') {
            route.add(ReplayCode.Left, []);
        } else if (action === 'right') {
            route.add(ReplayCode.Right, []);
        } else if (action === 'no') {
            route.add(ReplayCode.IgnoreChangeFloor, []);
        } else if (action.startsWith('move:')) {
            const parts = action.split(':');
            const x = Number(parts[1]);
            const y = Number(parts[2]);
            route.add(ReplayCode.Teleport, [x, y]);
        } else if (action.startsWith('fly:')) {
            const floorId = action.slice('fly:'.length);
            route.add(ReplayCode.Fly, [floorId]);
        } else if (action === 'turn') {
            route.add(ReplayCode.Turn, [FaceDirection.Unknown]);
        } else if (action.startsWith('turn:')) {
            const dir = parseLegacyDirection(action.slice('turn:'.length));
            route.add(ReplayCode.Turn, [dir]);
        } else if (action.startsWith('item:')) {
            const itemId = action.slice('item:'.length);
            const num = state.tileStore.num(itemId);
            if (num === undefined) {
                throw new Error(`Unknown legacy item id in replay: ${itemId}`);
            }
            route.add(ReplayCode.UseItem, [num]);
        } else if (action.startsWith('input:')) {
            const code = Number(action.slice('input:'.length));
            const type = Math.floor(code / 1_000_000);
            const rest = code % 1_000_000;
            const px = Math.floor(rest / 1000);
            const py = rest % 1000;
            route.add(ReplayCode.Wait, [
                type,
                0,
                Math.floor(px / 32),
                Math.floor(py / 32),
                px,
                py
            ]);
        } else {
            throw new Error(`Unsupported legacy replay action: ${action}`);
        }
    }

    return route;
}

describe('希希传说 旧引擎真实录像全量验证', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const replayDir = path.resolve(process.cwd(), 'test', 'replays');
    const replayIds = ['2234496', '2365859', '2366567'];

    for (const id of replayIds) {
        // 验证旧引擎真实通关录像可在新引擎全量无头复现并通关 D40，并校验导出 CBOR 回读一致
        it(`verifies legacy replay ${id} end-to-end to victory`, async () => {
            const starter = new FsLoadStarter(publicDir);
            const state = createCoreState(starter, { verifyMode: true });
            for await (const _p of state.load()) {
                // 等待全部楼层、怪物与事件加载完成
            }

            const raw: ILegacyReplayFile = JSON.parse(
                fs.readFileSync(
                    path.join(replayDir, `${id}.legacy.json`),
                    'utf8'
                )
            );
            const route = translateLegacyRoute(state, raw.route);

            const result = await verifyReplay(route.slice(), {
                coreState: state,
                hard: '心之终',
                yieldIntervalMs: 0
            });

            expect(result.ok).toBe(true);
            expect(result.replayed).toBe(route.length);
            expect(result.summary.win).toBe(true);
            expect(result.summary.lose).toBe(false);
            expect(result.summary.floorId).toBe('D40');
            expect(result.summary.hp).toBe(56);
            expect(result.summary.atk).toBe(455);
            expect(result.summary.def).toBe(386);
            expect(result.summary.mdef).toBe(702);

            // 导出并校验新引擎 CBOR 录像文件可正常反序列化并二次通过验证
            const bytes = state.cbor.toCBOR(
                state.replaySystem,
                SaveCompression.HighCompression
            );
            const cborPath = path.join(replayDir, `${id}.h5route`);
            fs.writeFileSync(cborPath, bytes);

            const decoded = state.cbor.fromCBOR<IReplaySystemSave>(
                new Uint8Array(fs.readFileSync(cborPath))
            );
            const roundTrip = await verifyReplay(decoded.data, {
                coreState: state,
                hard: '心之终',
                yieldIntervalMs: 0
            });
            expect(roundTrip.ok).toBe(true);
            expect(roundTrip.summary.win).toBe(true);
            expect(roundTrip.summary.hp).toBe(56);
        }, 60_000);
    }
});
