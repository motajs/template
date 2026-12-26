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
import { createCoreState } from '@/data/entry';
import { turnHeroDirection, waitLastItemUseEvent } from '@/data/hero';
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

interface ILegacySwordlandReplayFile {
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
        readonly steps: number;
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

const LEGACY_CMD_UP = 201;
const LEGACY_CMD_DOWN = 202;
const LEGACY_CMD_LEFT = 203;
const LEGACY_CMD_RIGHT = 204;
const LEGACY_CMD_KEY = 205;
const LEGACY_CMD_TELEPORT = 206;
const KEY52_FALLBACK_ITEMS = [
    'icePickaxe',
    'freezeBadge',
    'earthquake',
    'upFly',
    'downFly',
    'jumpShoes',
    'lifeWand',
    'poisonWine',
    'weakWine',
    'curseWine',
    'superWine'
];

class LegacyMoveCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    constructor(
        private readonly state: ICoreState,
        private readonly direction: FaceDirection
    ) {}

    async execute(): Promise<ReplayCommandResult> {
        const mover = this.state.hero.location.mover;
        if (mover.moving) return ReplayCommandResult.Failed;
        mover.step(this.direction);
        const controller = mover.start();
        if (!controller) return ReplayCommandResult.Failed;
        await controller.onEnd;
        return ReplayCommandResult.Success;
    }
}

class LegacyTeleportCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    constructor(private readonly state: ICoreState) {}

    async execute(step: IReplayStepHandler): Promise<ReplayCommandResult> {
        const [x, y, prevDir] = step.params as [number, number, FaceDirection];
        const loc = this.state.hero.location;
        if (prevDir !== FaceDirection.Unknown) {
            turnHeroDirection(this.state, prevDir, true);
        }
        if (loc.x === x && loc.y === y) {
            return ReplayCommandResult.Success;
        }
        const result = this.state.pathfinding.teleportTo({ x, y });
        if (!result) {
            return ReplayCommandResult.Failed;
        }
        await result.controller.onEnd;
        return ReplayCommandResult.Success;
    }
}

class LegacyKeyCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    constructor(private readonly state: ICoreState) {}

    async execute(step: IReplayStepHandler): Promise<ReplayCommandResult> {
        const keyCode = step.params[0] as number;
        if (keyCode === 49) {
            // 快捷键 1：破墙镐（旧版 2.9 无法使用时退还，不失败）
            const num = this.state.tileStore.num('pickaxe');
            if (num !== undefined && this.state.hero.items.itemCount(num) > 0) {
                this.state.hero.items.useItem(num);
                await waitLastItemUseEvent(this.state);
            }
            return ReplayCommandResult.Success;
        }
        if (keyCode === 50) {
            // 快捷键 2：炸弹（旧版 2.9 无法使用时退还，不失败）
            const num = this.state.tileStore.num('bomb');
            if (num !== undefined && this.state.hero.items.itemCount(num) > 0) {
                this.state.hero.items.useItem(num);
                await waitLastItemUseEvent(this.state);
            }
            return ReplayCommandResult.Success;
        }
        if (keyCode === 52) {
            // 快捷键 4：依次尝试可用道具
            for (const id of KEY52_FALLBACK_ITEMS) {
                const num = this.state.tileStore.num(id);
                if (
                    num !== undefined &&
                    this.state.hero.items.useItem(num, true)
                ) {
                    await waitLastItemUseEvent(this.state);
                    break;
                }
            }
            return ReplayCommandResult.Success;
        }
        return ReplayCommandResult.Success;
    }
}

function buildReplayArray(
    state: ICoreState,
    actions: readonly string[]
): ReplayArray {
    const route = new ReplayArray({
        initCommandLength: Math.max(256, actions.length + 16),
        initParamLength: Math.max(512, actions.length * 4),
        commandExpandMultiplier: 2,
        paramExpandMultiplier: 2,
        commandWidth: ReplayCommandWidth.Uint8,
        commandMaxLength: Math.max(100000, actions.length + 1024),
        paramMaxLength: Math.max(1048576, actions.length * 16)
    });

    for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        if (action.startsWith('move:')) {
            // 与旧版 control.js:_replayAction_moveDirectly 一致，合并连续的 move: 瞬移
            let runStart = i;
            while (
                i + 1 < actions.length &&
                actions[i + 1].startsWith('move:')
            ) {
                i++;
            }
            const lastMove = actions[i];
            const prevAction = runStart > 0 ? actions[runStart - 1] : '';
            const prevDir = parseLegacyDirection(prevAction);
            const parts = lastMove.split(':');
            route.add(LEGACY_CMD_TELEPORT, [
                Number(parts[1]),
                Number(parts[2]),
                prevDir
            ]);
            continue;
        }
        if (action === 'up') {
            route.add(LEGACY_CMD_UP, []);
        } else if (action === 'down') {
            route.add(LEGACY_CMD_DOWN, []);
        } else if (action === 'left') {
            route.add(LEGACY_CMD_LEFT, []);
        } else if (action === 'right') {
            route.add(LEGACY_CMD_RIGHT, []);
        } else if (action === 'no') {
            route.add(ReplayCode.IgnoreChangeFloor, []);
        } else if (action === 'getNext') {
            route.add(ReplayCode.Pick, []);
        } else if (action === 'turn') {
            route.add(ReplayCode.Turn, []);
        } else if (action.startsWith('turn:')) {
            route.add(ReplayCode.Turn, [
                parseLegacyDirection(action.slice('turn:'.length))
            ]);
        } else if (action.startsWith('item:')) {
            const rawId = action.slice('item:'.length);
            const num = state.tileStore.num(rawId);
            if (num === undefined) {
                throw new Error(`Unknown item '${rawId}' in replay`);
            }
            route.add(ReplayCode.UseItem, [num]);
        } else if (action.startsWith('choices:')) {
            const rawChoice = Number(action.slice('choices:'.length));
            route.add(ReplayCode.Choice, [rawChoice]);
        } else if (action.startsWith('input:')) {
            route.add(ReplayCode.Input, [
                Number(action.slice('input:'.length))
            ]);
        } else if (action.startsWith('shop:')) {
            const shopId = action.slice('shop:'.length);
            route.add(ReplayCode.QuickShop, [`swordland:${shopId}`]);
        } else if (action.startsWith('key:')) {
            route.add(LEGACY_CMD_KEY, [Number(action.slice('key:'.length))]);
        } else {
            throw new Error(`Unsupported replay action: ${action}`);
        }
    }

    return route;
}

const FIXTURE_DIR = path.resolve(
    process.cwd(),
    'test/fixtures/swordland-replays'
);
const REPLAY_FILES = fs
    .readdirSync(FIXTURE_DIR)
    .filter(f => f.endsWith('.json'))
    .sort();

describe('SwordLand 2.9 legacy replay verification', () => {
    // 批量验证刀剑萌域 2.9 全部真实录像并核对通关属性与结局
    it('verifies all SwordLand 2.9 replays', async () => {
        const starter = new FsLoadStarter(path.resolve(process.cwd(), 'public'));
        const tLoad0 = performance.now();
        const state = createCoreState(starter, { verifyMode: true });
        for await (const _p of state.load()) {
            // 等待 23 层地图与全部事件加载完成
        }
        state.replaySystem.registerCommand(
            LEGACY_CMD_UP,
            new LegacyMoveCommand(state, FaceDirection.Up)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_DOWN,
            new LegacyMoveCommand(state, FaceDirection.Down)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_LEFT,
            new LegacyMoveCommand(state, FaceDirection.Left)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_RIGHT,
            new LegacyMoveCommand(state, FaceDirection.Right)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_KEY,
            new LegacyKeyCommand(state)
        );
        state.replaySystem.registerCommand(
            LEGACY_CMD_TELEPORT,
            new LegacyTeleportCommand(state)
        );
        const loadMs = performance.now() - tLoad0;

        const filterIds = process.env.SWORDLAND_REPLAY_IDS
            ? new Set(process.env.SWORDLAND_REPLAY_IDS.split(','))
            : null;

        let passed = 0;
        let failed = 0;
        let skippedOld = 0;
        let totalSteps = 0;
        const failures: string[] = [];
        const tAll0 = performance.now();

        for (const file of REPLAY_FILES) {
            const fixture: ILegacySwordlandReplayFile = JSON.parse(
                fs.readFileSync(path.join(FIXTURE_DIR, file), 'utf8')
            );
            if (filterIds && !filterIds.has(fixture.id)) continue;
            // 868941 为 2021 年旧版本（改版前 moneyShop / 旧道具编号），跳过
            if (!fixture.hard) {
                skippedOld++;
                continue;
            }

            const route = buildReplayArray(state, fixture.route);
            const traceEnabled = process.env.SWORDLAND_TRACE_ID === fixture.id;
            const traceFrom = Number(process.env.SWORDLAND_TRACE_FROM ?? 0);
            const traceHook = traceEnabled
                ? state.replaySystem.addHook({
                      onCreateSandbox: sb => {
                          sb.addHook({
                              onStep: async step => {
                                  if (step.index < traceFrom) return;
                                  const loc = state.hero.location;
                                  const hp =
                                      state.hero.attribute.getFinalAttribute(
                                          'hp'
                                      );
                                  const atk =
                                      state.hero.attribute.getFinalAttribute(
                                          'atk'
                                      );
                                  const def =
                                      state.hero.attribute.getFinalAttribute(
                                          'def'
                                      );
                                  const mdef =
                                      state.hero.attribute.getFinalAttribute(
                                          'mdef'
                                      );
                                  const money =
                                      state.hero.attribute.getFinalAttribute(
                                          'money'
                                      );
                                  const yk =
                                      state.hero.items.itemCount('yellowKey');
                                  const raw = fixture.route[step.index] ?? '';
                                  console.log(
                                      `  #${step.index} ${raw} -> ${loc.floorId}(${loc.x},${loc.y}) face=${loc.mover.faceDirection} hp=${hp} atk=${atk} def=${def} mdef=${mdef} money=${money} yk=${yk}`
                                  );
                              }
                          });
                      }
                  })
                : null;
            const t0 = performance.now();
            const res = await verifyReplay(route.slice(), {
                coreState: state,
                hard: fixture.hard
            });
            traceHook?.unload();
            const ms = performance.now() - t0;
            totalSteps += fixture.count;

            const hp = state.hero.attribute.getFinalAttribute('hp');
            const atk = state.hero.attribute.getFinalAttribute('atk');
            const def = state.hero.attribute.getFinalAttribute('def');
            const mdef = state.hero.attribute.getFinalAttribute('mdef');
            const money = state.hero.attribute.getFinalAttribute('money');
            const win = Boolean(state.flags.getFieldValue('win'));
            const winReason = String(
                state.flags.getFieldValue('winReason') ?? ''
            );

            const attrOk =
                res.ok &&
                win &&
                winReason === fixture.ending &&
                hp === fixture.expected.hp &&
                atk === fixture.expected.atk &&
                def === fixture.expected.def &&
                mdef === fixture.expected.mdef &&
                money === fixture.expected.money;

            if (attrOk) {
                passed++;
            } else {
                failed++;
                const loc = state.hero.location;
                const failIdx = res.failedStep?.index ?? res.replayed;
                const rawAction =
                    failIdx < fixture.route.length
                        ? fixture.route[failIdx]
                        : 'END';
                const ctx = fixture.route
                    .slice(Math.max(0, failIdx - 3), failIdx + 4)
                    .join(' ');
                const msg =
                    `FAIL ${fixture.id} (${fixture.hard}/${fixture.ending}): ok=${res.ok} replayed=${res.replayed}/${res.total} ` +
                    `raw='${rawAction}' ctx=[${ctx}] pos=${loc.floorId}(${loc.x},${loc.y}) face=${loc.mover.faceDirection} ` +
                    `win=${win}(${winReason}) got=[hp=${hp} atk=${atk} def=${def} mdef=${mdef} money=${money}] ` +
                    `exp=[hp=${fixture.expected.hp} atk=${fixture.expected.atk} def=${fixture.expected.def} mdef=${fixture.expected.mdef} money=${fixture.expected.money}] (${ms.toFixed(0)}ms)`;
                failures.push(msg);
                if (failures.length <= 20) {
                    console.log(msg);
                }
            }
        }

        const totalMs = performance.now() - tAll0;
        console.log(
            `[SwordLand 2.9] load=${loadMs.toFixed(1)}ms passed=${passed} failed=${failed} skippedOld=${skippedOld} totalSteps=${totalSteps} totalVerify=${(totalMs / 1000).toFixed(2)}s avgStepsPerSec=${Math.round(totalSteps / (totalMs / 1000))}`
        );
        expect(failed, failures.slice(0, 10).join('\n')).toBe(0);
    }, 240000);
});
