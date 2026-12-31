import { describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import {
    Dir4FaceHandler,
    Dir8FaceHandler,
    FaceDirection,
    FaceGroup,
    IEnemyAttr,
    IEnemyRawData,
    IHeroAttr,
    IItemRawData,
    IMapRawData,
    ITileRawData,
    ItemCategory,
    ReplayCode,
    ReplayCommandWidth,
    SaveCompression,
    TileType
} from '@user/data-common';
import { CoreState, ICoreStateCoreConfig } from '@user/data-state';
import { initializeEnemy } from '../enemy';
import { createEventRegistrations } from '../event';
import { DefaultHeroMoveTopImpl, DefaultPassPredicateImpl } from '../hero';
import { initializeHooks } from '../hook';
import { CoreStateReseter } from '../misc';
import { initializeReplay } from '../replay';

vi.hoisted(() => {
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
});

/** 构造测试用核心配置 */
function createCoreConfig(
    floorAreas: ICoreStateCoreConfig['floorAreas'] = []
): ICoreStateCoreConfig {
    return {
        name: 'test-game',
        title: 'Test Game',
        version: '1.0.0',
        levelChoose: [],
        floorAreas,
        content: {
            defaults: {
                enemyDefault: '',
                itemDefault: '',
                mapDefault: '',
                tileDefault: ''
            },
            mapsDir: '',
            mapListDir: '',
            enemyDir: '',
            itemDir: '',
            itemEffectDir: '',
            tileDir: ''
        },
        init: {
            startEvent: '',
            hero: {
                x: 1,
                y: 2,
                floorId: 'f0',
                equipSlots: ['weapon', 'shield'],
                attribute: {
                    name: 'hero',
                    level: 1,
                    hp: 1000,
                    hpmax: 0,
                    atk: 100,
                    def: 50,
                    mdef: 10,
                    mana: 0,
                    manamax: 0,
                    money: 0,
                    exp: 0
                }
            },
            shop: []
        },
        flag: {
            flyNearStair: false,
            flyRecordLocation: false,
            itemHint: true,
            enableNegativeDamage: false,
            betweenDamageMax: false,
            enablePick: true,
            ignoreChangeFLoor: false,
            allowDeadZone: false,
            enableTeleport: true,
            enableRouteFolding: false,
            enableTeleportMerge: false
        }
    };
}

/** 构造测试图块原始定义 */
function createRawTile(num: number, id: string, type: TileType): ITileRawData {
    return {
        num,
        id,
        events: {},
        type,
        pass: { onlyEvents: false, inPass: 15, outPass: 15 },
        eventPass: true,
        translucence: false,
        faceIds: []
    };
}

/** 构造一张 4x4 的原始测试地图 */
function createRawMap(
    floorId: string,
    title: string,
    eventBlocks: number[]
): IMapRawData {
    return {
        floorId,
        title,
        width: 4,
        defaultGround: 'ground',
        ratio: 1,
        canFlyTo: true,
        canFlyFrom: true,
        canUseQuickShop: true,
        cannotViewMap: false,
        layerAlias: { 0: 'event', 1: 'fg' },
        map: {
            0: eventBlocks.slice(),
            1: new Array<number>(16).fill(0)
        },
        events: {},
        images: []
    };
}

/** 装配带完整配置、Store、Reseter 与顺序注册存档项的 CoreState */
function createConfiguredState(
    floorAreas: ICoreStateCoreConfig['floorAreas'] = []
) {
    const coreConfig = createCoreConfig(floorAreas);
    const enemyRaw: IEnemyRawData<IEnemyAttr>[] = [
        {
            num: 201,
            special: [],
            attribute: {
                name: '绿史莱姆',
                hp: 50,
                atk: 20,
                def: 5,
                money: 3,
                exp: 2,
                point: 0,
                guard: new Set()
            }
        }
    ];
    const mapList = ['f0', 'f1'];
    const rawF0 = createRawMap(
        'f0',
        '第0层',
        [0, 201, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    );
    const rawF1 = createRawMap(
        'f1',
        '第1层',
        [0, 0, 201, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    );

    const state = new CoreState({
        loadStarter: new WebLoadStarter(),
        coreURL: 'placeholder',
        dataPlugins: [],
        events: createEventRegistrations()
    });

    const configMap: Record<string, unknown> = {
        core: coreConfig,
        enemy: enemyRaw,
        'map-list': mapList
    };
    vi.spyOn(state.loader, 'getConfig').mockImplementation(
        <T>(id: string) => (configMap[id] as T | undefined) ?? null
    );

    const dir4 = new Dir4FaceHandler();
    const dir8 = new Dir8FaceHandler();
    state.faceManager.register(FaceGroup.Dir4, dir4);
    state.faceManager.registerById('dir4', dir4);
    state.faceManager.register(FaceGroup.Dir8, dir8);
    state.faceManager.registerById('dir8', dir8);

    state.tileStore.addTile(createRawTile(1, 'ground', TileType.Terrain));
    state.tileStore.addTile(createRawTile(21, 'yellowKey', TileType.Item));
    state.tileStore.addTile(createRawTile(201, 'greenSlime', TileType.Enemy));

    const yellowKey: IItemRawData<IHeroAttr> = {
        num: 21,
        name: '黄钥匙',
        text: '打开黄门',
        category: ItemCategory.Consumable,
        hideInToolbox: true
    };
    state.itemStore.addItem(yellowKey);
    state.enemyStore.addEnemy(enemyRaw[0]);
    state.mapStore.addMap(rawF0);
    state.mapStore.addMap(rawF1);

    state.hero.createAttribute(coreConfig.init.hero.attribute);
    state.hero.createLocation(
        {
            x: coreConfig.init.hero.x,
            y: coreConfig.init.hero.y,
            direction: FaceDirection.Down
        },
        dir4
    );

    const predicate = new DefaultPassPredicateImpl(state);
    state.pathfinding.finder.usePassPredicate(predicate);
    state.pathfinding.finder.useMapLayer(null);
    state.pathfinding.useMover(state.hero.location.mover);
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );

    initializeEnemy(state);
    initializeReplay(state);
    initializeHooks(state);

    // 按依赖顺序注册存档项：标志 -> 地图 -> 怪物 -> 勇士 -> 录像 -> 元数据
    state.addSaveableContent('@system/flags', state.flags);
    state.addSaveableContent('@system/maps', state.maps);
    state.addSaveableContent('@system/enemy', state.enemyManager);
    state.addSaveableContent('@system/hero', state.hero);
    state.addSaveableContent('@system/replay', state.replaySystem);
    state.addSaveableContent('@system/metadata', state.meta);

    const reseter = new CoreStateReseter(state);
    reseter.reset();

    return { state, reseter, coreConfig };
}

describe('CoreStateReseter (config-driven reset)', () => {
    // 验证从配置现算初始化时会激活全部楼层、设置装备槽、同步怪物上下文，并在变更后可彻底重置
    it('computes fresh state from config and resets mutated runtime state plus reset hooks', () => {
        const { state, reseter } = createConfiguredState();
        const resetHook = vi.fn();
        reseter.addResetHook(resetHook);

        expect(state.maps.isMapActive('f0')).toBe(true);
        expect(state.maps.isMapActive('f1')).toBe(true);
        expect(state.hero.location.floorId).toBe('f0');
        expect(state.hero.location.x).toBe(1);
        expect(state.hero.location.y).toBe(2);
        expect(state.hero.equip.slots).toEqual(['weapon', 'shield']);
        expect(
            state.enemyContext.getEnemyByLoc(1, 0)?.getBaseEnemy().code
        ).toBe(201);

        // 对地图、怪物原型、标志位、勇士属性/道具/位置/楼层做多处脏修改
        state.maps.getMap('f0')!.eventLayer!.setBlock(0, 1, 0);
        state.enemyManager.modifyPrefabAttribute(201, prefab => {
            prefab.setAttribute('hp', 999);
            return prefab;
        });
        state.flags.setFieldValue('customFlag', 42);
        state.hero.getModifiableAttribute().set('hp', 123);
        state.hero.items.addItem(21, 5);
        state.hero.location.setPos(3, 3);
        state.hero.location.setFloor(state.maps.getMap('f1'));

        // 执行配置现算重置（无开局快照）
        reseter.reset();

        expect(resetHook).toHaveBeenCalledTimes(1);
        expect(state.maps.getMap('f0')!.eventLayer!.getBlock(1, 0)).toBe(201);
        expect(state.enemyManager.getPrefab(201)!.getAttribute('hp')).toBe(50);
        expect(state.flags.getFieldValue('customFlag')).toBeUndefined();
        expect(state.flags.getFieldValue('itemHint')).toBe(true);
        expect(state.hero.attribute.getBaseAttribute('hp')).toBe(1000);
        expect(state.hero.items.itemCount(21)).toBe(0);
        expect(state.hero.location.floorId).toBe('f0');
        expect(state.hero.location.x).toBe(1);
        expect(state.hero.location.y).toBe(2);
        expect(
            state.enemyContext.getEnemyByLoc(1, 0)?.getBaseEnemy().code
        ).toBe(201);

        // 重置后继续录制指令不应触发 ReplayArray 扩容爆栈
        state.replaySystem.record(ReplayCode.Up);
        expect(state.replaySystem.array.length).toBe(1);
    });

    // 验证读取空缓冲区(0字节)录像存档后继续录制指令可正常扩容而不爆栈
    it('expands cleanly when recording into a zero-byte replay buffer', () => {
        const { state } = createConfiguredState();
        state.replaySystem.loadState(
            {
                length: 0,
                commandWidth: ReplayCommandWidth.Uint8,
                commandArray: new ArrayBuffer(0),
                paramArray: new ArrayBuffer(0)
            },
            SaveCompression.NoCompression
        );
        state.replaySystem.record(ReplayCode.Teleport, 3, 4);
        expect(state.replaySystem.array.length).toBe(1);
        expect(state.replaySystem.array.get(0).params).toEqual([3, 4]);
    });

    // 验证存在 floorAreas 配置时重置器按分区激活初始楼层所在区域
    it('activates only initial floor area when floorAreas is configured', () => {
        const { state } = createConfiguredState([{ start: 0, end: 0 }]);

        expect(state.maps.isMapActive('f0')).toBe(true);
        expect(state.maps.isMapActive('f1')).toBe(false);
    });
});

describe('Save & Load complete state restoration', () => {
    for (const compression of [
        SaveCompression.HighCompression,
        SaveCompression.LowCompression
    ]) {
        const label =
            compression === SaveCompression.HighCompression
                ? 'HighCompression'
                : 'LowCompression';

        // 验证在指定压缩级别下，读档可完整还原地图（含未修改图层回滚）、怪物原型、勇士楼层位置与道具数量钩子
        it(`restores maps, clean layers, enemy prefabs, hero location, and item hooks under ${label}`, () => {
            const { state } = createConfiguredState();

            // 初始进度：持有 2 把黄钥匙，位于 f0 (1, 2) 朝右，f0 事件层和 fg 层均未改动
            state.hero.items.addItem(21, 2);
            state.hero.location.mover.setFaceDir(FaceDirection.Right);
            // 模拟 f0 有待重生记录：读档回到 f0 时静默切层不应误触发重生
            const rebirthMap = new Map<string, [number, number, number][]>([
                ['f0', [[201, 2, 2]]]
            ]);
            state.flags.setFieldValue('rebirth', rebirthMap);

            const saved = state.saveState(compression);

            // 存档后继续游玩：切到 f1、消耗全部黄钥匙、修改 f0 与 f1 图层、改怪属性、改位置朝向
            const f0 = state.maps.getMap('f0')!;
            const f0Fg = [...f0.layerList].find(l => l.alias === 'fg')!;
            f0.eventLayer!.setBlock(0, 1, 0);
            f0Fg.setBlock(1, 0, 0);
            state.maps.getMap('f1')!.eventLayer!.setBlock(0, 2, 0);
            state.enemyManager.modifyPrefabAttribute(201, prefab => {
                prefab.setAttribute('hp', 777);
                return prefab;
            });
            state.hero.items.addItem(21, -2);
            state.hero.getModifiableAttribute().set('hp', 500);
            state.hero.location.setPos(0, 0);
            state.hero.location.mover.setFaceDir(FaceDirection.Up);
            state.hero.location.setFloor(state.maps.getMap('f1'));

            const itemChanges: Array<[number, number, number]> = [];
            const floorChanges: Array<[string | null, boolean | undefined]> =
                [];
            const posChanges: Array<[number, number]> = [];

            state.hero.items.addHook({
                onItemCountChange: (num, curr, prev) => {
                    itemChanges.push([num, curr, prev]);
                }
            });
            state.hero.location.addHook({
                onSetFloor: (map, silent) => {
                    floorChanges.push([map ? map.floorId : null, silent]);
                },
                onSetPos: (x, y) => {
                    posChanges.push([x, y]);
                }
            });

            // 读档回退到较早快照
            state.loadState(saved, compression);

            // 地图脏修改（含存档时为空差异的图层）全部回滚至基准
            expect(state.maps.getMap('f0')!.eventLayer!.getBlock(1, 0)).toBe(
                201
            );
            expect(f0Fg.getBlock(0, 0)).toBe(0);
            expect(state.maps.getMap('f1')!.eventLayer!.getBlock(2, 0)).toBe(
                201
            );
            // 静默切层不触发重生，(2, 2) 维持空白
            expect(state.maps.getMap('f0')!.eventLayer!.getBlock(2, 2)).toBe(0);

            // 被改脏但存档时未改动的怪物原型还原至参考基准
            expect(state.enemyManager.getPrefab(201)!.getAttribute('hp')).toBe(
                50
            );

            // 勇士属性、位置、朝向、楼层与怪物上下文完全还原
            expect(state.hero.attribute.getBaseAttribute('hp')).toBe(1000);
            expect(state.hero.location.floorId).toBe('f0');
            expect(state.hero.location.x).toBe(1);
            expect(state.hero.location.y).toBe(2);
            expect(state.hero.location.getCurrentFaceDirection()).toBe(
                FaceDirection.Right
            );
            expect(
                state.enemyContext.getEnemyByLoc(1, 0)?.getBaseEnemy().code
            ).toBe(201);

            // 钩子通知完整触发：道具数量变化、位置变化与静默切层
            expect(itemChanges).toContainEqual([21, 2, 0]);
            expect(posChanges).toContainEqual([1, 2]);
            expect(floorChanges).toContainEqual(['f0', true]);
        });
    }
});
