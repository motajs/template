import { describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import { CoreState, ICoreState } from '@user/data-state';
import {
    Dir4FaceHandler,
    EventTrigger,
    FaceDirection,
    FaceGroup,
    FunctionGameEvent,
    IHeroAttr,
    IMapRawData,
    ObjectMoveType,
    TileType
} from '@user/data-common';
import { IBlockEventEnv, IBlockEventParam } from '@user/data-system';
import { DefaultHeroMoveTopImpl } from '@/data/hero';
import { EventMoveHero } from '@/data/event';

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

function createState(): ICoreState {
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
        { x: 2, y: 3, direction: FaceDirection.Up },
        dir4
    );
    state.hero.location.mover.useTopImplementation(
        new DefaultHeroMoveTopImpl(state)
    );
    state.tileStore.addTile({
        num: 208,
        id: 'npc',
        type: TileType.Npc,
        eventPass: false,
        events: {},
        pass: { onlyEvents: true, inPass: 15, outPass: 15 },
        translucence: false,
        faceIds: []
    });
    return state;
}

function createMap(): IMapRawData {
    return {
        floorId: 'MT0',
        title: 'Test',
        width: 5,
        map: { 0: new Array(25).fill(0) },
        layerAlias: { 0: 'event' },
        events: {
            0: {
                12: { 0: 'test:onTouchMove' }
            }
        },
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

describe('Phase 4 playtest regression fixes', () => {
    // 验证 OnTouch 撞击事件内部调用 EventMoveHero 可以嵌套执行强制穿墙移动并恢复原有速度与静止状态
    it('executes nested EventMoveHero inside OnTouch hit event and restores mover speed', async () => {
        const state = createState();
        const moveHero = new EventMoveHero();
        const visited: [number, number][] = [];

        const map = state.maps.fromRaw(createMap())!;
        const layer = map.eventLayer!;
        layer.setBlock(208, 2, 2);
        state.eventStore.addEvent(
            'test:onTouchMove',
            new FunctionGameEvent<IBlockEventParam, IBlockEventEnv, void>(
                state.eventSystem.executor.interpreter,
                async (_param, env) => {
                    await moveHero.func(
                        {
                            ignoreTerrain: true,
                            time: 120,
                            steps: [
                                {
                                    type: ObjectMoveType.Dir,
                                    move: FaceDirection.Up
                                },
                                {
                                    type: ObjectMoveType.Dir,
                                    move: FaceDirection.Up
                                },
                                {
                                    type: ObjectMoveType.Dir,
                                    move: FaceDirection.Down
                                }
                            ]
                        },
                        env
                    );
                },
                EventTrigger.OnTouch
            )
        );
        state.hero.location.setFloor(map, true);
        state.hero.location.setPos(2, 3);

        state.hero.location.addHook({
            onSetPos: (x, y) => {
                visited.push([x, y]);
            }
        });

        const initialSpeed = state.hero.location.mover.currentSpeed;
        const ctrl = state.hero.location.mover
            .step(FaceDirection.Up, 1)
            .start();
        expect(ctrl).not.toBeNull();
        await ctrl!.onEnd;

        // 应穿过 (2,2) NPC 到达 (2,1) 再回到 (2,2)，且外层结束时不回弹、速度与 moving 均恢复正常
        expect(visited).toEqual([
            [2, 2],
            [2, 1],
            [2, 2]
        ]);
        expect(state.hero.location.x).toBe(2);
        expect(state.hero.location.y).toBe(2);
        expect(state.hero.location.mover.moving).toBe(false);
        expect(state.hero.location.mover.currentSpeed).toBe(initialSpeed);
    });
});
