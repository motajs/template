import { describe, expect, it, vi } from 'vitest';
import { AnonTokyoInterpreter, StatementType } from '@motajs/anon-tokyo';
import { WebLoadStarter } from '@motajs/loader';
import { CoreState, ICoreState } from '@user/data-state';
import {
    beginReplaySafetyCollection,
    Dir4FaceHandler,
    endReplaySafetyCollection,
    FaceDirection,
    FaceGroup,
    IHeroAttr,
    IMapRawData,
    ItemCategory,
    TileType
} from '@user/data-common';
import { logger } from '@motajs/common';
import { openDoorWithEvents, useEarthquake } from '@/data/hero';
import { isActionLockActive, withLockedAction } from '@/data/misc';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: false });
    vi.stubGlobal('location', { origin: 'http://localhost' });
    Map.prototype.getOrInsert ??= function <K, V>(
        this: Map<K, V>,
        key: K,
        value: V
    ): V {
        const existing = this.get(key);
        if (existing !== undefined) return existing;
        this.set(key, value);
        return value;
    };
    Map.prototype.getOrInsertComputed ??= function <K, V>(
        this: Map<K, V>,
        key: K,
        callback: (key: K) => V
    ): V {
        const existing = this.get(key);
        if (existing !== undefined) return existing;
        const value = callback(key);
        this.set(key, value);
        return value;
    };
    WeakMap.prototype.getOrInsert ??= function <K extends WeakKey, V>(
        this: WeakMap<K, V>,
        key: K,
        value: V
    ): V {
        const existing = this.get(key);
        if (existing !== undefined) return existing;
        this.set(key, value);
        return value;
    };
});

function createDefaultHeroAttr(): IHeroAttr {
    return {
        name: '勇士',
        hp: 1000,
        hpmax: 1000,
        mana: 50,
        manamax: 100,
        atk: 100,
        def: 100,
        mdef: 0,
        money: 100,
        exp: 50,
        level: 1
    };
}

function createBaseState(): ICoreState {
    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [],
        events: []
    });
    const dir4 = new Dir4FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.hero.createAttribute(createDefaultHeroAttr());
    state.hero.createLocation(
        { x: 0, y: 0, direction: FaceDirection.Down },
        dir4
    );
    state.tileStore.addTile({
        num: 36,
        id: 'yellowWall',
        type: TileType.Terrain,
        eventPass: false,
        canBreak: true,
        events: {},
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 48,
        id: 'yellowDoor',
        type: TileType.Terrain,
        eventPass: false,
        events: {},
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        translucence: false,
        faceIds: [],
        doorInfo: {
            keys: {
                yellowKey: 1
            }
        }
    });
    state.tileStore.addTile({
        num: 65,
        id: 'yellowKey',
        type: TileType.Item,
        eventPass: true,
        events: {},
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        translucence: false,
        faceIds: []
    });
    state.tileStore.addTile({
        num: 95,
        id: 'earthquake',
        type: TileType.Item,
        eventPass: true,
        events: {},
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        translucence: false,
        faceIds: []
    });
    state.itemStore.addItem({
        num: 65,
        category: ItemCategory.Consumable,
        name: '黄钥匙',
        text: '开启一扇黄门',
        hideInToolbox: true
    });
    state.itemStore.addItem({
        num: 95,
        category: ItemCategory.Consumable,
        name: '地震卷轴',
        text: '破坏全图可破坏墙体',
        hideInToolbox: false
    });
    return state;
}

function createMap(width: number, height: number): IMapRawData {
    return {
        floorId: 'MT0',
        title: 'Test',
        width,
        map: { 0: new Array(width * height).fill(0) },
        layerAlias: { 0: 'event' },
        events: {},
        images: [],
        defaultGround: '',
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        cannotMoveDirectly: false,
        underGround: false,
        ratio: 1
    };
}

describe('Phase 3 playtest regression fixes', () => {
    // 验证 anon-tokyo 多分支 If/ElseIf/Else 编译为合法 JS 且不抛出 SyntaxError
    it('compiles multi-branch If statements with proper else spacing in anon-tokyo', async () => {
        const logs: string[] = [];
        const interpreter = new AnonTokyoInterpreter({
            builtInFunctions: [
                {
                    name: 'log',
                    func: ({ msg }: { msg: string }) => {
                        logs.push(msg);
                    }
                }
            ],
            globalFunctions: []
        });

        const compiled = interpreter.compile([
            {
                type: StatementType.If,
                branches: [
                    {
                        condition: scope => scope.args.val === 1,
                        body: [
                            {
                                type: StatementType.Call,
                                functionName: 'log',
                                builtIn: true,
                                parameters: { msg: 'one' }
                            }
                        ]
                    },
                    {
                        condition: scope => scope.args.val === 2,
                        body: [
                            {
                                type: StatementType.Call,
                                functionName: 'log',
                                builtIn: true,
                                parameters: { msg: 'two' }
                            }
                        ]
                    }
                ],
                otherwise: [
                    {
                        type: StatementType.Call,
                        functionName: 'log',
                        builtIn: true,
                        parameters: { msg: 'other' }
                    }
                ]
            }
        ]);

        await compiled.exec({ val: 1 }, {});
        await compiled.exec({ val: 2 }, {});
        await compiled.exec({ val: 3 }, {});
        expect(logs).toEqual(['one', 'two', 'other']);
    });

    // 验证 withLockedAction 支持嵌套加锁并在正常结束或异常时自动释放
    it('supports nested withLockedAction and always unlocks on settle', async () => {
        const state = createBaseState();
        expect(isActionLockActive(state)).toBe(false);

        const result = await withLockedAction(state, async () => {
            expect(isActionLockActive(state)).toBe(true);
            const inner = await withLockedAction(state, async () => {
                expect(isActionLockActive(state)).toBe(true);
                return 42;
            });
            expect(isActionLockActive(state)).toBe(true);
            return inner;
        });

        expect(result).toBe(42);
        expect(isActionLockActive(state)).toBe(false);

        const rejected = await withLockedAction(state, async () => {
            expect(isActionLockActive(state)).toBe(true);
            return Promise.reject(new Error('boom'));
        }).catch((err: Error) => err.message);

        expect(rejected).toBe('boom');
        expect(isActionLockActive(state)).toBe(false);
    });

    // 验证开门期间开启行为锁，且钥匙在 onOpenDoor 触发之后才扣除以保证自动存档一致
    it('locks action during openDoorWithEvents and deducts key after onOpenDoor hook', async () => {
        const state = createBaseState();
        const map = state.maps.fromRaw(createMap(5, 5))!;
        const layer = map.eventLayer!;
        layer.setBlock(48, 2, 2);
        state.hero.location.setFloor(map, true);
        state.hero.items.addItem('yellowKey', 1);

        let keysDuringOnOpenDoor = -1;
        let lockedDuringOnOpenDoor = false;
        let blockDuringOnOpenDoor = -1;
        layer.addHook({
            onOpenDoor: async (x: number, y: number) => {
                keysDuringOnOpenDoor = state.hero.items.itemCount('yellowKey');
                lockedDuringOnOpenDoor = isActionLockActive(state);
                blockDuringOnOpenDoor = layer.getBlock(x, y);
            }
        });

        const opened = await openDoorWithEvents(
            state,
            state.eventSystem,
            layer,
            2,
            2,
            true
        );

        expect(opened).toBe(true);
        expect(lockedDuringOnOpenDoor).toBe(true);
        expect(keysDuringOnOpenDoor).toBe(1);
        expect(blockDuringOnOpenDoor).toBe(48);
        expect(state.hero.items.itemCount('yellowKey')).toBe(0);
        expect(layer.getBlock(2, 2)).toBe(0);
        expect(isActionLockActive(state)).toBe(false);
    });

    // 验证地震卷轴通过单次 putMapData 批量清墙，不触发高频单格 onUpdateBlock 回调
    it('destroys all breakable walls via a single batch putMapData in useEarthquake', () => {
        const state = createBaseState();
        const map = state.maps.fromRaw(createMap(5, 5))!;
        const layer = map.eventLayer!;
        for (let x = 0; x < 5; x++) {
            layer.setBlock(36, x, 0);
            layer.setBlock(36, x, 4);
        }
        state.hero.location.setFloor(map, true);

        let blockUpdates = 0;
        let areaUpdates = 0;
        layer.addHook({
            onUpdateBlock: () => {
                blockUpdates++;
            },
            onUpdateArea: () => {
                areaUpdates++;
            }
        });

        useEarthquake(state);

        expect(blockUpdates).toBe(0);
        expect(areaUpdates).toBe(1);
        expect(layer.getBlock(0, 0)).toBe(0);
        expect(layer.getBlock(4, 4)).toBe(0);
    });

    // 验证装备对比正常返回增量，且重复装备到同槽位不触发误报 Warning 161
    it('computes compareEquip diff and ignores replay safety on no-op re-equip', () => {
        const state = createBaseState();
        state.tileStore.addTile({
            num: 112,
            id: 'sword0',
            type: TileType.Item,
            eventPass: true,
            events: {},
            pass: { onlyEvents: true, inPass: 15, outPass: 15 },
            translucence: false,
            faceIds: []
        });
        state.itemStore.addItem({
            num: 112,
            category: ItemCategory.Equipment,
            name: '破旧的剑',
            text: '攻击 +10',
            hideInToolbox: false,
            equip: {
                slots: ['武器'],
                animate: 'sword',
                value: { atk: 10 } as Record<string, number>,
                percentage: {} as Record<string, number>,
                loadEvent: null,
                unloadEvent: null
            }
        });
        state.hero.equip.setSlots(['武器', '盾牌']);
        state.hero.items.addItem('sword0', 1);
        const eq = state.hero.items.equipment.instances()[0]!;

        const diff = state.hero.equip.compareEquip(eq.uid, -1, 0);
        expect(diff.atk).toBe(10);

        // 首次装备记录录像，再次重复装备到同一槽位为无状态变更操作，不应触发 Warning 161
        state.hero.equip.equip(eq.uid, 0, true);
        const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
        beginReplaySafetyCollection(state.replaySystem);
        state.hero.equip.equip(eq.uid, 0, true);
        endReplaySafetyCollection();

        const warn161Calls = warnSpy.mock.calls.filter(c => c[0] === 161);
        warnSpy.mockRestore();
        expect(warn161Calls.length).toBe(0);
    });
});
