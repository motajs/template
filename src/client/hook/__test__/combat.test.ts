import { describe, expect, it, vi } from 'vitest';

vi.mock('@motajs/render', () => {
    class MockFont {
        static defaults() {
            return new MockFont();
        }
    }
    return {
        Font: MockFont
    };
});
vi.mock('@user/client-base', () => ({
    AnimationTarget: {
        Hero: 'hero',
        Map: 'map',
        Screen: 'screen'
    }
}));
vi.mock('../../misc', () => ({
    SETTING_AUTOSAVE_ON_COMBAT: 'autosave.combat',
    SETTING_AUTOSAVE_ON_DOOR: 'autosave.door',
    SETTING_AUTOSAVE_ON_FLOOR: 'autosave.floor',
    SETTING_AUTOSAVE_ON_ITEM: 'autosave.item'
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
        mainSettings: { getSetting: () => null },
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

    // 验证战前自动存档在撞击步在途时会临时剥离该步录像，避免撤回后在录像中残留幽灵步
    it('strips pending hit replay command during pre-combat autosave and restores it afterwards', async () => {
        const commands: Array<{ command: number; params: unknown[] }> = [
            { command: 4, params: [] },
            { command: 1, params: [] }
        ];
        let snapshotCommands: number[] = [];
        const autosave = vi.fn(() => {
            snapshotCommands = commands.map(v => v.command);
        });
        const array = {
            get length() {
                return commands.length;
            },
            get: (index: number) => ({
                index,
                command: commands[index].command,
                params: commands[index].params
            }),
            pop: () => {
                const last = commands.pop();
                if (!last) return null;
                return {
                    index: commands.length,
                    command: last.command,
                    params: last.params
                };
            },
            add: (code: number, params: unknown[]) => {
                commands.push({ command: code, params });
            }
        };
        const state = {
            replaySystem: { replaying: false, array },
            verifyMode: false,
            hero: {
                location: {
                    mover: {
                        getPendingHitReplay: () => ({ index: 1, code: 1 })
                    }
                }
            },
            eventSystem: { executor: { executing: false } },
            save: {
                autosave,
                saveAutosaveToDB: vi.fn().mockResolvedValue(undefined)
            },
            flags: { getFieldValueDefaults: () => false },
            mainSettings: { getSetting: () => null },
            soundPlayer: { play: vi.fn() },
            animationManager: {
                getAnimation: () => null,
                play: vi.fn()
            }
        };
        const hook = new ClientCombatHooks(state as never);

        await hook.onBeforeCombat({
            damage: 10,
            turn: 1,
            handler: {
                locator: { x: 1, y: 1 },
                enemy: { getAttribute: () => new Set() },
                context: { floor: null }
            }
        } as never);

        expect(snapshotCommands).toEqual([4]);
        expect(commands.map(v => v.command)).toEqual([4, 1]);
    });

    // 验证撞击触发战前被动指令后，战前自动存档仍会整段剥离撞击步及后续被动步并在存完后按原序带参恢复
    it('strips pending hit and trailing passive replay steps during pre-combat autosave and restores all params', async () => {
        const commands: Array<{ command: number; params: unknown[] }> = [
            { command: 4, params: [2, 3] },
            { command: 1, params: [] },
            { command: 10, params: [true] }
        ];
        let snapshotCommands: Array<{ command: number; params: unknown[] }> =
            [];
        const autosave = vi.fn(() => {
            snapshotCommands = commands.map(v => ({
                command: v.command,
                params: [...v.params]
            }));
        });
        const array = {
            get length() {
                return commands.length;
            },
            get: (index: number) => ({
                index,
                command: commands[index].command,
                params: commands[index].params
            }),
            pop: () => {
                const last = commands.pop();
                if (!last) return null;
                return {
                    index: commands.length,
                    command: last.command,
                    params: last.params
                };
            },
            add: (code: number, params: unknown[]) => {
                commands.push({ command: code, params });
            }
        };
        const state = {
            replaySystem: { replaying: false, array },
            verifyMode: false,
            hero: {
                location: {
                    mover: {
                        getPendingHitReplay: () => ({ index: 1, code: 1 })
                    }
                }
            },
            eventSystem: { executor: { executing: false } },
            save: {
                autosave,
                saveAutosaveToDB: vi.fn().mockResolvedValue(undefined)
            },
            flags: { getFieldValueDefaults: () => false },
            mainSettings: { getSetting: () => null },
            soundPlayer: { play: vi.fn() },
            animationManager: {
                getAnimation: () => null,
                play: vi.fn()
            }
        };
        const hook = new ClientCombatHooks(state as never);

        await hook.onBeforeCombat({
            damage: 10,
            turn: 1,
            handler: {
                locator: { x: 1, y: 1 },
                enemy: { getAttribute: () => new Set() },
                context: { floor: null }
            }
        } as never);

        expect(snapshotCommands).toEqual([{ command: 4, params: [2, 3] }]);
        expect(commands).toEqual([
            { command: 4, params: [2, 3] },
            { command: 1, params: [] },
            { command: 10, params: [true] }
        ]);
    });

    // 验证 triggerAutosaveIfAllowed 开启排除在途步时同样支持通过 getPendingStepReplay 剥离普通迈步指令（P2-4）
    it('strips in-flight Step replay command via getPendingStepReplay in triggerAutosaveIfAllowed', async () => {
        const { triggerAutosaveIfAllowed } = await import('../autosave');
        const commands: { command: number; params: unknown[] }[] = [
            { command: 4, params: [] },
            { command: 2, params: [] }
        ];
        let snapshotCommands: { command: number; params: unknown[] }[] = [];
        const array = {
            get length() {
                return commands.length;
            },
            get: (idx: number) => ({
                index: idx,
                command: commands[idx].command,
                params: commands[idx].params
            }),
            pop: () => {
                const last = commands.pop();
                if (!last) return null;
                return {
                    index: commands.length,
                    command: last.command,
                    params: last.params
                };
            },
            add: (code: number, params: unknown[]) => {
                commands.push({ command: code, params });
            }
        };
        const state = {
            replaySystem: { replaying: false, array },
            verifyMode: false,
            hero: {
                location: {
                    mover: {
                        getPendingStepReplay: () => ({
                            index: 1,
                            code: 2,
                            moveCode: 0
                        }),
                        getPendingHitReplay: () => null
                    }
                }
            },
            save: {
                autosave: () => {
                    snapshotCommands = commands.map(v => ({
                        command: v.command,
                        params: [...v.params]
                    }));
                },
                saveAutosaveToDB: vi.fn().mockResolvedValue(undefined)
            },
            flags: { getFieldValueDefaults: () => false }
        };

        const ok = triggerAutosaveIfAllowed(state as never, false, true);
        expect(ok).toBe(true);
        expect(snapshotCommands).toEqual([{ command: 4, params: [] }]);
        expect(commands).toEqual([
            { command: 4, params: [] },
            { command: 2, params: [] }
        ]);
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
