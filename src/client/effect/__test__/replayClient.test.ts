import { ExcitationBase, ExcitationVariator } from '@motajs/animate';
import { logger } from '@motajs/common';
import {
    HotkeyEmitMode,
    HotkeySystem,
    KeyCode
} from '../../../../packages/system/src/hotkey';
import {
    beginReplaySafetyCollection,
    dataCommonLogger,
    endReplaySafetyCollection,
    ReplayArray,
    ReplayCode,
    ReplayCommandResult,
    ReplayCommandType,
    ReplayCommandWidth,
    ReplaySystem,
    shouldReplay
} from '@user/data-common';
import { IClientBase } from '@user/client-base';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: true });
    vi.stubGlobal('location', { origin: 'http://localhost' });
    vi.stubGlobal('devicePixelRatio', 1);
    const mockCtx = {
        setTransform: () => {},
        scale: () => {},
        save: () => {},
        restore: () => {},
        clearRect: () => {},
        getContextAttributes: () => ({})
    };
    const createCanvas = () => ({
        width: 0,
        height: 0,
        getContext: () => mockCtx
    });
    vi.stubGlobal('document', {
        createElement: (tag: string) => (tag === 'canvas' ? createCanvas() : {})
    });
});

import { MapDoorRenderer } from '../../../../packages-user/client-base/src/map/extension/door';
import {
    attachReplayRewindController,
    REPLAY_STEP_PACING_MS,
    ReplayRewindStack,
    rewindReplay,
    setReplayRewindMaxSize
} from '@/client/misc/replayRewind';
import { onActionLockEnter, withLockedAction } from '@/data/misc';

afterAll(() => {
    vi.unstubAllGlobals();
});

class ManualExcitation extends ExcitationBase<number> {
    private current: number = 0;

    payload(): number {
        return this.current;
    }

    tick(ts: number): void {
        this.current = ts;
        this.excite(ts);
    }
}

describe('Client replay rewind stack and animation clock', () => {
    // 验证分层降采样回放快照栈：永久保留基线与最近密集窗口，并对更早历史均匀降采样
    it('retains baseline and dense recent checkpoints while downsampling older ones', () => {
        const stack = new ReplayRewindStack(10, 4);
        stack.reset(0, new Map([['step', 0]]));

        for (let i = 1; i <= 40; i++) {
            stack.record(i, new Map([['step', i]]));
        }

        const cps = stack.getCheckpoints();
        expect(cps.length).toBe(10);
        // 基线 0 永久保留
        expect(cps[0].stepIndex).toBe(0);
        // 最近 4 步（37, 38, 39, 40）密集全保留
        expect(cps.slice(-4).map(c => c.stepIndex)).toEqual([37, 38, 39, 40]);
        // 早期历史保持严格单调递增
        for (let i = 1; i < cps.length; i++) {
            expect(cps[i].stepIndex).toBeGreaterThan(cps[i - 1].stepIndex);
        }

        // 查找目标步与裁剪后续快照
        expect(stack.findNearest(39)?.stepIndex).toBe(39);
        expect(stack.findNearest(20)!.stepIndex).toBeLessThanOrEqual(20);
        stack.trimAfter(38);
        expect(stack.getCheckpoints().at(-1)?.stepIndex).toBe(38);
    });

    // 验证 MapDoorRenderer 接入统一游戏时钟后受倍速影响且支持 skipAnimate 跳过动画
    it('scales MapDoorRenderer duration via ExcitationVariator and supports skipAnimate', async () => {
        const raf = new ManualExcitation();
        const variator = new ExcitationVariator();
        variator.bindExcitation(raf);
        variator.setSpeed(4);

        const framesSet: number[] = [];
        const mockRenderer = {
            getBlockStatus: () => ({
                useSpecifiedFrame: (f: number) => framesSet.push(f)
            }),
            manager: {
                getTile: () => ({ frames: 3 })
            }
        } as unknown as ConstructorParameters<typeof MapDoorRenderer>[0];

        const mockLayer = {
            width: 3,
            getMapRef: () => ({
                array: new Uint32Array([1, 1, 1, 1, 5, 1, 1, 1, 1])
            }),
            state: {
                tileStore: { getData: () => ({ doorInfo: { time: 40 } }) }
            },
            addHook: () => ({ unload: () => {} })
        } as unknown as ConstructorParameters<typeof MapDoorRenderer>[1];

        const door = new MapDoorRenderer(mockRenderer, mockLayer, variator);
        raf.tick(0);

        let finished = false;
        const opening = door.openDoor(1, 1).then(() => {
            finished = true;
        });

        // 4 倍速下每帧 40ms 只需 10ms 源时间，3 帧共需 30ms 源时间
        raf.tick(10);
        await Promise.resolve();
        raf.tick(20);
        await Promise.resolve();
        expect(finished).toBe(false);
        raf.tick(30);
        await opening;
        expect(finished).toBe(true);
        expect(framesSet).toEqual([0, 1, 2]);

        // 开启 skipAnimate 后无需推进时钟即可立即完成
        framesSet.length = 0;
        door.setSkipAnimate(true);
        await door.openDoor(1, 1);
        expect(framesSet).toEqual([2]);
        door.destroy();
    });

    // 验证 HotkeySystem 的 onBeforeEmit/onAfterEmit 钩子接入录像安全收集后能捕获漏录并放行已录操作
    it('captures unrecorded @shouldReplay calls via HotkeySystem emit hooks', () => {
        class MockState {
            @shouldReplay('Mock mutation should be replayed.')
            mutate(): void {}
        }

        const replay = new ReplaySystem();
        const mock = new MockState();
        const hotkey = new HotkeySystem();
        hotkey.addCommand('@test/unrecorded', 'unrecorded', {
            defaults: [[KeyCode.KeyA]],
            mode: HotkeyEmitMode.Once
        });
        hotkey.addCommand('@test/recorded', 'recorded', {
            defaults: [[KeyCode.KeyB]],
            mode: HotkeyEmitMode.Once
        });
        hotkey.addHook({
            onBeforeEmit: () => beginReplaySafetyCollection(replay),
            onAfterEmit: () => endReplaySafetyCollection()
        });
        hotkey.enterScope();
        hotkey.implement('@test/unrecorded', () => {
            mock.mutate();
        });
        hotkey.implement('@test/recorded', () => {
            replay.record(ReplayCode.Pick);
            mock.mutate();
        });

        const unrecorded = logger.catch(() => {
            hotkey.down(KeyCode.KeyA);
            hotkey.up(KeyCode.KeyA);
        });
        expect(unrecorded.info.map(v => v.code)).toContain(15);

        const recorded = logger.catch(() => {
            hotkey.down(KeyCode.KeyB);
            hotkey.up(KeyCode.KeyB);
        });
        expect(recorded.info.map(v => v.code)).not.toContain(15);
    });

    // 验证包含被动录像步与分层降采样时，回退仅落到主动步边界、不触发孤立被动步告警且可一路回退至起点
    it('rewinds across passive steps and downsampled checkpoints back to step 0 without warning 194', async () => {
        const warn = vi
            .spyOn(dataCommonLogger, 'warn')
            .mockImplementation(() => {});
        const replay = new ReplaySystem();

        let counter = 0;
        const passiveLog: number[] = [];

        // 指令 0：普通主动步（计数 +1）
        replay.registerCommand(ReplayCode.Up, {
            type: ReplayCommandType.Active,
            execute: async () => {
                counter += 1;
                return ReplayCommandResult.Success;
            }
        });
        // 指令 1：带被动交互的主动步（消费紧随其后的 Choice 被动步）
        replay.registerCommand(ReplayCode.Right, {
            type: ReplayCommandType.Active,
            execute: async () => {
                const passive = replay.sandbox?.getPassive();
                if (!passive || passive.step.command !== ReplayCode.Choice) {
                    return ReplayCommandResult.Failed;
                }
                const choice = passive.step.params[0] as number;
                passiveLog.push(choice);
                counter += 10 + choice;
                await passive.next(ReplayCommandResult.Success);
                return ReplayCommandResult.Success;
            }
        });
        // 指令 9（Choice）：被动指令占位
        replay.registerCommand(ReplayCode.Choice, {
            type: ReplayCommandType.Passive,
            execute: async () => ReplayCommandResult.Ignored
        });

        const route = new ReplayArray({
            initCommandLength: 64,
            initParamLength: 256,
            commandExpandMultiplier: 2,
            paramExpandMultiplier: 2,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1000,
            paramMaxLength: 10000
        });
        // 构造超过快照上限的 60 步录像，其中每 5 个主动步插入一个「主动 + 被动」组合
        const expectedBoundaries: number[] = [0];
        const expectedCounters = new Map<number, number>([[0, 0]]);
        let simCounter = 0;
        for (let i = 0; i < 40; i++) {
            if (i % 5 === 2) {
                route.add(ReplayCode.Right, []);
                route.add(ReplayCode.Choice, [i]);
                simCounter += 10 + i;
            } else {
                route.add(ReplayCode.Up, []);
                simCounter += 1;
            }
            expectedBoundaries.push(route.length);
            expectedCounters.set(route.length, simCounter);
        }

        const mockState = {
            replaySystem: replay,
            saveState: () =>
                new Map<string, unknown>([
                    ['counter', counter],
                    ['passiveLen', passiveLog.length]
                ]),
            loadState: (snap: ReadonlyMap<string, unknown>) => {
                counter = snap.get('counter') as number;
                passiveLog.length = snap.get('passiveLen') as number;
            },
            animationManager: { stopAll: vi.fn() },
            heroRenderer: {
                stopAnimate: vi.fn(),
                setSkipAnimate: vi.fn()
            },
            doorRenderer: { setSkipAnimate: vi.fn() },
            dynamicTileRenderer: { setSkipAnimate: vi.fn() },
            emitTip: vi.fn()
        } as unknown as IClientBase;

        attachReplayRewindController(mockState);
        // 缩小快照上限以强制触发分层降采样
        setReplayRewindMaxSize(mockState, 10);

        const onComplete = vi.fn();
        const sandbox = replay.createReplaySandbox({
            route,
            reseter: { reset: () => {} },
            startIndex: 0,
            autoStopOnComplete: false
        });
        sandbox.addHook({ onCompleteReplay: onComplete });

        const runRes = await sandbox.runToEnd();
        expect(runRes.ok).toBe(true);
        expect(onComplete).toHaveBeenCalledTimes(1);
        // autoStopOnComplete 为 false 时播完保持在末尾暂停态，不释放沙箱
        expect(replay.sandbox).toBe(sandbox);
        expect(sandbox.ended).toBe(false);
        expect(sandbox.pausing).toBe(true);
        expect(sandbox.getReplayed()).toBe(route.length);

        // 从录像末尾一路单步回退到 0，每一步必须严格命中主动边界且状态完全还原
        for (let b = expectedBoundaries.length - 2; b >= 0; b--) {
            const ok = await rewindReplay(mockState, 1);
            expect(ok).toBe(true);
            const cur = replay.sandbox!.getReplayed();
            expect(cur).toBe(expectedBoundaries[b]);
            expect(counter).toBe(expectedCounters.get(cur));
        }

        // 到起点后再回退返回 false
        expect(await rewindReplay(mockState, 1)).toBe(false);

        // 从起点重新播放完整录像，确认被动步依然正常消费且无任何告警码 194
        const replayAgain = await replay.sandbox!.runToEnd();
        expect(replayAgain.ok).toBe(true);
        expect(counter).toBe(simCounter);
        const warnedOrphan = warn.mock.calls.some(args => args[0] === 21);
        expect(warnedOrphan).toBe(false);
    });

    // 验证 onActionLockEnter 在嵌套行为锁首次进入时触发一次且可正确退订
    it('fires onActionLockEnter once per outermost lock entry and supports unsubscribe', async () => {
        const fakeState = {} as Parameters<typeof withLockedAction>[0];
        const spy = vi.fn();
        const unsub = onActionLockEnter(fakeState, spy);

        await withLockedAction(fakeState, async () => {
            await withLockedAction(fakeState, async () => {});
        });
        expect(spy).toHaveBeenCalledTimes(1);

        unsub();
        await withLockedAction(fakeState, async () => {});
        expect(spy).toHaveBeenCalledTimes(1);
    });

    // 验证瞬移等瞬时录像步在连续回放时按 gameExcitation 等待倍速缩放停顿，单步与回退补跑不等待
    it('paces instant replay steps via gameExcitation during playback and skips pacing on step or rewind', async () => {
        const raf = new ManualExcitation();
        const variator = new ExcitationVariator();
        variator.bindExcitation(raf);
        variator.setSpeed(2);

        const replay = new ReplaySystem();
        const executed: number[] = [];
        replay.registerCommand(ReplayCode.Teleport, {
            type: ReplayCommandType.Active,
            execute: async step => {
                executed.push(step.index);
                return ReplayCommandResult.Success;
            }
        });

        const route = new ReplayArray({
            initCommandLength: 16,
            initParamLength: 64,
            commandExpandMultiplier: 2,
            paramExpandMultiplier: 2,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 100,
            paramMaxLength: 1000
        });
        route.add(ReplayCode.Teleport, [1, 1]);
        route.add(ReplayCode.Teleport, [2, 2]);

        const mockState = {
            replaySystem: replay,
            gameExcitation: variator,
            verifyMode: false,
            saveState: () => new Map<string, unknown>([['n', executed.length]]),
            loadState: (snap: ReadonlyMap<string, unknown>) => {
                executed.length = snap.get('n') as number;
            },
            animationManager: { stopAll: vi.fn() },
            heroRenderer: {
                stopAnimate: vi.fn(),
                setSkipAnimate: vi.fn()
            },
            doorRenderer: { setSkipAnimate: vi.fn() },
            dynamicTileRenderer: { setSkipAnimate: vi.fn() },
            emitTip: vi.fn()
        } as unknown as IClientBase;

        attachReplayRewindController(mockState);
        const sandbox = replay.createReplaySandbox({
            route,
            reseter: { reset: () => {} },
            startIndex: 0,
            autoStopOnComplete: false
        });
        raf.tick(0);

        const runPromise = sandbox.runToEnd();
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        // 第一步瞬移刚完成，应卡在视觉停顿等待，尚未执行第二步
        expect(executed).toEqual([1]);

        const teleportMs = REPLAY_STEP_PACING_MS[ReplayCode.Teleport]!;
        // 2 倍速下只需推进一半源时间即可完成第一步停顿并进入第二步
        raf.tick(teleportMs / 2);
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        expect(executed).toEqual([1, 2]);

        // 完成第二步停顿并结束回放
        raf.tick(teleportMs);
        await runPromise;
        expect(sandbox.getReplayed()).toBe(2);

        // 回退 1 步不触发视觉停顿（无需推进时钟即刻完成）
        const rewound = await rewindReplay(mockState, 1);
        expect(rewound).toBe(true);
        expect(replay.sandbox!.getReplayed()).toBe(1);
    });
});
