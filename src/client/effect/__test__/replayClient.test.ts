import { ExcitationBase, ExcitationVariator } from '@motajs/animate';
import { logger } from '@motajs/common';
import {
    HotkeyEmitMode,
    HotkeySystem,
    KeyCode
} from '../../../../packages/system/src/hotkey';
import {
    beginReplaySafetyCollection,
    endReplaySafetyCollection,
    ReplayCode,
    ReplaySystem,
    shouldReplay
} from '@user/data-common';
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
import { ReplayRewindStack } from '@/client/misc/replayRewind';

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
        expect(unrecorded.info.map(v => v.code)).toContain(161);

        const recorded = logger.catch(() => {
            hotkey.down(KeyCode.KeyB);
            hotkey.up(KeyCode.KeyB);
        });
        expect(recorded.info.map(v => v.code)).not.toContain(161);
    });
});
