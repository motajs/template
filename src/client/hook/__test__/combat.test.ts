import { describe, expect, it, vi } from 'vitest';

vi.mock('@user/client-base', () => ({
    AnimationTarget: {
        Hero: 'hero',
        Map: 'map',
        Screen: 'screen'
    }
}));

import { ClientCombatHooks, ClientMapDamageHooks } from '../combat';

/** 构造用于客户端战斗与地图伤害钩子测试的轻量 mock state */
function createMockClientState(options: {
    replaying?: boolean;
    hasHandAnim?: boolean;
    handHasSound?: boolean;
    hasZoneAnim?: boolean;
    zoneHasSound?: boolean;
}) {
    const autosave = vi.fn();
    const saveAutosaveToDB = vi.fn().mockResolvedValue(undefined);
    const playSound = vi.fn();
    const playAnim = vi.fn(() => ({
        id: 'anim-0',
        done: Promise.resolve(),
        stop: vi.fn()
    }));
    const animMap = new Map<
        string,
        { frames: readonly { sound?: readonly { name: string }[] }[] }
    >();
    if (options.hasHandAnim !== false) {
        animMap.set('hand', {
            frames: options.handHasSound
                ? [{ sound: [{ name: 'attack.opus' }] }]
                : [{}]
        });
    }
    if (options.hasZoneAnim !== false) {
        animMap.set('zone', {
            frames: options.zoneHasSound
                ? [{ sound: [{ name: 'zone.opus' }] }]
                : [{}]
        });
    }

    const state = {
        replaySystem: { replaying: options.replaying ?? false },
        save: { autosave, saveAutosaveToDB },
        flags: { getFieldValueDefaults: () => false },
        soundPlayer: { play: playSound },
        animationManager: {
            getAnimation: (name: string) => animMap.get(name) ?? null,
            play: playAnim
        }
    };

    return { state, autosave, saveAutosaveToDB, playSound, playAnim };
}

describe('ClientCombatHooks', () => {
    // 验证战前钩子会触发自动存档并在怪物格上播放默认 hand 特效与音效
    it('autosaves and plays default combat animation and fallback sound onBeforeCombat', async () => {
        const { state, autosave, saveAutosaveToDB, playSound, playAnim } =
            createMockClientState({
                handHasSound: false
            });
        const hook = new ClientCombatHooks(state as never);

        await hook.onBeforeCombat({
            damage: 20,
            turn: 2,
            handler: {
                locator: { x: 3, y: 4 },
                enemy: { getAttribute: () => new Set() },
                context: { floor: null }
            }
        } as never);

        expect(autosave).toHaveBeenCalledWith(state);
        expect(saveAutosaveToDB).toHaveBeenCalledTimes(1);
        expect(playSound).toHaveBeenCalledWith('attack.opus');
        expect(playAnim).toHaveBeenCalledWith({
            name: 'hand',
            target: 'map',
            x: 3,
            y: 4
        });
    });

    // 验证录像回放期间跳过自动存档与动画播放，且动画自带音效时不重复播放兜底音效
    it('skips autosave and animation while replaying and avoids duplicate sound', async () => {
        const { state, autosave, playSound, playAnim } = createMockClientState({
            replaying: true,
            handHasSound: true
        });
        const hook = new ClientCombatHooks(state as never);

        await hook.onBeforeCombat({
            damage: 20,
            turn: 2,
            handler: {
                locator: { x: 3, y: 4 },
                enemy: { getAttribute: () => new Set() },
                context: { floor: null }
            }
        } as never);

        expect(autosave).not.toHaveBeenCalled();
        expect(playSound).not.toHaveBeenCalled();
        expect(playAnim).not.toHaveBeenCalled();
    });
});

describe('ClientMapDamageHooks', () => {
    // 验证触发造成伤害或阻击的地图伤害时播放 zone 特效，纯 0 伤捕捉时不重复播放
    it('plays zone effect on damaging or repulse map damage and skips zero-damage catch', () => {
        const { state, playSound, playAnim } = createMockClientState({
            zoneHasSound: false
        });
        const hook = new ClientMapDamageHooks(state as never);

        hook.onTriggerMapDamage({
            damage: 0,
            type: 0,
            extra: { catch: new Set([{ x: 1, y: 1 }]), repulse: new Set() }
        });
        expect(playSound).not.toHaveBeenCalled();
        expect(playAnim).not.toHaveBeenCalled();

        hook.onTriggerMapDamage({
            damage: 60,
            type: 3,
            extra: { catch: new Set(), repulse: new Set([{ x: 2, y: 2 }]) }
        });
        expect(playSound).toHaveBeenCalledWith('zone.opus');
        expect(playAnim).toHaveBeenCalledWith({
            name: 'zone',
            target: 'hero'
        });
    });
});
