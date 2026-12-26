import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ILoadTaskRequest, ILoadTaskStarter } from '@motajs/loader';
import {
    FaceDirection,
    IReplayCommand,
    IReplayStepHandler,
    ReplayArray,
    ReplayCode,
    ReplayCommandResult,
    ReplayCommandType,
    ReplayCommandWidth
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { encode, decode } from 'cbor-x';
import { createCoreState } from '@/data/entry';
import { flyToFloor } from '@/data/hero';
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

interface ILegacySiliReplayFile {
    readonly id: string;
    readonly hard: string;
    readonly ending: string;
    readonly expected: {
        readonly hp: number;
        readonly atk: number;
        readonly def: number;
        readonly mdef: number;
        readonly money: number;
        readonly exp: number;
    };
    readonly count: number;
    readonly route: readonly string[];
}

class FsLoadStarter implements ILoadTaskStarter {
    private readonly cache: Map<string, Buffer> = new Map();

    constructor(private readonly rootDir: string) {}

    async start(request: ILoadTaskRequest): Promise<Response> {
        const cleanUrl = request.url.replace(/^\/+/, '');
        let buf = this.cache.get(cleanUrl);
        if (!buf) {
            const filePath = path.resolve(this.rootDir, cleanUrl);
            buf = fs.readFileSync(filePath);
            this.cache.set(cleanUrl, buf);
        }
        return new Response(new Uint8Array(buf), { status: 200 });
    }
}

const ITEM_ALIASES: Record<string, string> = {
    snow: 'freezeBadge',
    shoes: 'amulet',
    moneyPocket: 'pack'
};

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

const LEGACY_CMD_UP = 200;
const LEGACY_CMD_DOWN = 201;
const LEGACY_CMD_LEFT = 202;
const LEGACY_CMD_RIGHT = 203;
const LEGACY_CMD_FLY = 204;

/** 将旧版 2.6.x decodeRoute 字符串数组翻译为新引擎 ReplayArray */
function translateLegacyRoute(
    state: ICoreState,
    actions: readonly string[],
    legacyCompat: boolean = false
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

    const pickaxeNum = state.tileStore.num('pickaxe')!;
    const smartKey4Num = state.tileStore.num('smartKey4')!;

    for (const action of actions) {
        if (action === 'up') {
            route.add(legacyCompat ? LEGACY_CMD_UP : ReplayCode.Up, []);
        } else if (action === 'down') {
            route.add(legacyCompat ? LEGACY_CMD_DOWN : ReplayCode.Down, []);
        } else if (action === 'left') {
            route.add(legacyCompat ? LEGACY_CMD_LEFT : ReplayCode.Left, []);
        } else if (action === 'right') {
            route.add(legacyCompat ? LEGACY_CMD_RIGHT : ReplayCode.Right, []);
        } else if (action === 'no') {
            route.add(ReplayCode.IgnoreChangeFloor, []);
        } else if (action.startsWith('move:')) {
            const parts = action.split(':');
            route.add(ReplayCode.Teleport, [
                Number(parts[1]),
                Number(parts[2])
            ]);
        } else if (action.startsWith('fly:')) {
            route.add(legacyCompat ? LEGACY_CMD_FLY : ReplayCode.Fly, [
                action.slice('fly:'.length)
            ]);
        } else if (action === 'turn') {
            route.add(ReplayCode.Turn, [FaceDirection.Unknown]);
        } else if (action.startsWith('turn:')) {
            const dir = parseLegacyDirection(action.slice('turn:'.length));
            route.add(ReplayCode.Turn, [dir]);
        } else if (action === 'key:49') {
            route.add(ReplayCode.UseItem, [pickaxeNum]);
        } else if (action === 'key:52') {
            route.add(ReplayCode.UseItem, [smartKey4Num]);
        } else if (action.startsWith('item:')) {
            const rawId = action.slice('item:'.length);
            const id = ITEM_ALIASES[rawId] ?? rawId;
            const num = state.tileStore.num(id);
            if (num === undefined) {
                throw new Error(`Unknown legacy item id in replay: ${rawId}`);
            }
            route.add(ReplayCode.UseItem, [num]);
        } else if (action.startsWith('shop:')) {
            const parts = action.split(':');
            const shopId = parts[1];
            route.add(ReplayCode.QuickShop, [`shop:${shopId}`]);
        } else if (action.startsWith('choices:')) {
            const choiceIdx = Number(action.slice('choices:'.length));
            route.add(ReplayCode.Choice, [choiceIdx]);
        } else if (action.startsWith('input:')) {
            const val = Number(action.slice('input:'.length));
            route.add(ReplayCode.Input, [val]);
        } else {
            throw new Error(`Unsupported legacy replay action: ${action}`);
        }
    }

    return route;
}

describe('斯莉英雄传（602层）旧引擎真实录像全量验证', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const replayDir = path.resolve(process.cwd(), 'test', 'replays', 'sili');

    // 验证第三卷全量 30 条 602 层真实通关录像（Easy / Normal / Hard 各 10 条）及 CBOR 编解码往返
    it('verifies all 30 legacy vol3 replays (Easy / Normal / Hard, 602F)', async () => {
        const t0 = performance.now();
        const starter = new FsLoadStarter(publicDir);
        const state = createCoreState(starter, { verifyMode: true });
        for await (const _p of state.load()) {
            // 等待 602 层地图与全部事件加载完成
        }
        // 旧版 2.6.x 录像会记录撞墙/撞边界转向步（_moveAction_noPass），且 _replayAction_fly 不校验 flyNearStair
        const createLegacyMoveCmd = (dir: FaceDirection): IReplayCommand => ({
            type: ReplayCommandType.Active,
            async execute() {
                const mover = state.hero.location.mover;
                if (mover.moving) return ReplayCommandResult.Failed;
                mover.step(dir);
                const ctrl = mover.start();
                if (!ctrl) return ReplayCommandResult.Failed;
                await ctrl.onEnd;
                return ReplayCommandResult.Success;
            }
        });
        state.replaySystem.registerCommand(
            LEGACY_CMD_UP,
            createLegacyMoveCmd(FaceDirection.Up)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_DOWN,
            createLegacyMoveCmd(FaceDirection.Down)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_LEFT,
            createLegacyMoveCmd(FaceDirection.Left)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_RIGHT,
            createLegacyMoveCmd(FaceDirection.Right)
        );
        state.replaySystem.registerCommand(LEGACY_CMD_FLY, {
            type: ReplayCommandType.Active,
            async execute(step: IReplayStepHandler) {
                const floorId = step.params[0] as string;
                const res = await flyToFloor(state, floorId, {
                    checkNearStair: false
                });
                return res.ok
                    ? ReplayCommandResult.Success
                    : ReplayCommandResult.Failed;
            }
        });
        const tLoaded = performance.now();

        const indexList: {
            readonly id: string;
            readonly hard: string;
            readonly count: number;
            readonly expected: ILegacySiliReplayFile['expected'];
        }[] = JSON.parse(
            fs.readFileSync(path.join(replayDir, 'index.json'), 'utf8')
        );
        const sorted = [...indexList].sort((a, b) => a.count - b.count);
        const strictIds = new Set(['765367', '765374', '770615']);

        let passed = 0;
        let failed = 0;
        let totalSteps = 0;
        let totalVerifyMs = 0;
        const failures: string[] = [];

        for (const item of sorted) {
            const raw: ILegacySiliReplayFile = JSON.parse(
                fs.readFileSync(
                    path.join(replayDir, `${item.id}.legacy.json`),
                    'utf8'
                )
            );
            const useStrict = strictIds.has(item.id);
            const route = translateLegacyRoute(state, raw.route, !useStrict);
            let snapshot = route.slice();
            if (useStrict) {
                const encoded = encode(snapshot);
                snapshot = decode(encoded);
            }

            const ts = performance.now();
            const result = await verifyReplay(snapshot, {
                coreState: state,
                hard: raw.hard,
                yieldIntervalMs: 0
            });
            const dt = performance.now() - ts;
            totalSteps += result.replayed;
            totalVerifyMs += dt;

            const exactMatch =
                result.ok &&
                result.replayed === route.length &&
                result.summary.win &&
                result.summary.hp === raw.expected.hp &&
                result.summary.atk === raw.expected.atk &&
                result.summary.def === raw.expected.def &&
                result.summary.mdef === raw.expected.mdef &&
                result.summary.money === raw.expected.money &&
                result.summary.exp === raw.expected.exp;

            if (exactMatch) {
                passed++;
                console.log(
                    `[PASS] ${item.id} (${item.hard}) steps=${route.length} time=${dt.toFixed(0)}ms hp=${result.summary.hp}`
                );
            } else {
                failed++;
                const msg = `[FAIL] ${item.id} (${item.hard}) replayed=${result.replayed}/${route.length} time=${dt.toFixed(0)}ms ok=${result.ok} win=${result.summary.win} loc=${state.hero.location.floorId}(${state.hero.location.x},${state.hero.location.y}) failed=${JSON.stringify(result.failedStep)} hp=${result.summary.hp}/${raw.expected.hp} atk=${result.summary.atk}/${raw.expected.atk} def=${result.summary.def}/${raw.expected.def} mdef=${result.summary.mdef}/${raw.expected.mdef} money=${result.summary.money}/${raw.expected.money} exp=${result.summary.exp}/${raw.expected.exp}`;
                console.log(msg);
                failures.push(msg);
            }
        }

        console.log(
            `[Sili Summary] load=${(tLoaded - t0).toFixed(1)}ms passed=${passed}/${sorted.length} failed=${failed} totalSteps=${totalSteps} totalVerify=${(totalVerifyMs / 1000).toFixed(2)}s avgStepsPerSec=${Math.round(totalSteps / (totalVerifyMs / 1000))}`
        );

        expect(failures).toEqual([]);
    }, 900_000);
});
