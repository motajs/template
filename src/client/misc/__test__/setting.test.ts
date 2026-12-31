import { describe, expect, it, vi } from 'vitest';
import { IClientCore } from '@user/client-modules';

vi.mock('@user/client-base', () => {
    const createMockItem = (options: Record<string, unknown>) => ({
        ...options,
        hooks: [] as Array<{ onUpdateValue?: (v: unknown) => void }>,
        addHook(hook: { onUpdateValue?: (v: unknown) => void }) {
            this.hooks.push(hook);
            return { unload: vi.fn() };
        },
        getValue() {
            return options.defaultValue;
        }
    });
    return {
        defineBooleanSetting: vi.fn(createMockItem),
        defineNumberSetting: vi.fn(createMockItem),
        defineRangeSetting: vi.fn(createMockItem),
        defineSubPageSetting: vi.fn(createMockItem)
    };
});
vi.mock('@motajs/render', () => {
    class MockFont {
        static defaults() {
            return new MockFont();
        }
    }
    return { Font: MockFont };
});
vi.mock('../../ui/hotkey', () => ({
    HotkeySettingsUI: {}
}));
vi.mock('@/data/hero', () => ({
    createPathCostFunction: vi.fn()
}));
vi.mock('../../viewport', () => ({
    LayoutMode: { Auto: 0, Landscape: 1, Portrait: 2 },
    setLayoutMode: vi.fn()
}));
vi.mock('../replayRewind', () => ({
    setReplayRewindMaxSize: vi.fn()
}));
vi.mock('../audioVolume', () => ({
    applyEffectiveBgmVolume: vi.fn(),
    applyEffectiveSoundVolume: vi.fn(),
    SETTING_BGM_VOLUME: 'audio.bgmVolume',
    SETTING_SOUND_VOLUME: 'audio.soundVolume'
}));

import {
    DEFAULT_CRITICAL_PRECISION,
    getCriticalPrecision,
    initializeSettings,
    MAX_CRITICAL_PRECISION,
    MIN_CRITICAL_PRECISION,
    SETTING_CRITICAL_PRECISION
} from '../setting';

describe('critical precision setting helper', () => {
    // 缺失设置对象或非法数值时返回默认临界计算精度 12
    it('falls back to default precision 12 when setting is missing or invalid', () => {
        expect(getCriticalPrecision(null)).toBe(DEFAULT_CRITICAL_PRECISION);
        expect(getCriticalPrecision(undefined)).toBe(12);
        const invalidState = {
            mainSettings: {
                getSetting: () => ({ getValue: () => Number.NaN })
            }
        } as unknown as Partial<Pick<IClientCore, 'mainSettings'>>;
        expect(getCriticalPrecision(invalidState)).toBe(12);
    });

    // 读取有效设置值并在 8 到 24 区间内四舍五入钳制
    it('reads and clamps configured critical precision within 8..24', () => {
        const makeState = (value: number) =>
            ({
                mainSettings: {
                    getSetting: (id: string) =>
                        id === SETTING_CRITICAL_PRECISION
                            ? { getValue: () => value }
                            : void 0
                }
            }) as unknown as Partial<Pick<IClientCore, 'mainSettings'>>;

        expect(getCriticalPrecision(makeState(16))).toBe(16);
        expect(getCriticalPrecision(makeState(15.6))).toBe(16);
        expect(getCriticalPrecision(makeState(2))).toBe(MIN_CRITICAL_PRECISION);
        expect(getCriticalPrecision(makeState(48))).toBe(
            MAX_CRITICAL_PRECISION
        );
    });

    // 在系统设置分组注册临界计算精度滑条，范围 8~24 且默认 12
    it('registers critical precision setting in system group with range 8..24 and default 12', () => {
        const groups = new Map<string, { name: string; items: unknown[] }>();
        const mockState = {
            mainSettings: {
                setGroup: (id: string, name: string, items: unknown[]) => {
                    groups.set(id, { name, items });
                },
                saveState: vi.fn()
            },
            save: { db: null, setGlobal: vi.fn() }
        } as unknown as IClientCore;

        initializeSettings(mockState);

        const systemGroup = groups.get('system');
        expect(systemGroup).toBeDefined();
        const item = systemGroup?.items.find(
            entry =>
                (entry as { id?: string }).id === SETTING_CRITICAL_PRECISION
        ) as
            | {
                  min: number;
                  max: number;
                  step: number;
                  defaultValue: number;
                  description: string;
              }
            | undefined;
        expect(item).toBeDefined();
        expect(item?.min).toBe(8);
        expect(item?.max).toBe(24);
        expect(item?.step).toBe(1);
        expect(item?.defaultValue).toBe(12);
        expect(item?.description).toContain('精确');
        expect(item?.description).toContain('开销');
    });
});
