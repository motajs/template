import { afterAll, describe, expect, it, vi } from 'vitest';
import { WebLoadStarter } from '@motajs/loader';
import { ValueModifier } from '@user/data-base';
import {
    FaceDirection,
    FaceGroup,
    IHeroAttr,
    TileType
} from '@user/data-common';
import { CoreState } from '@user/data-state';
import { IPathfindingStep, PathFallbackPolicy } from '@user/data-system';
import { MainDataPlugin } from '../initialize';
import { initializeEnemy } from '../enemy';
import { DefaultHeroMoveTopImpl } from '../hero';

vi.hoisted(() => {
    vi.stubGlobal('main', { replayChecking: true });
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
});

afterAll(() => {
    vi.unstubAllGlobals();
});

function createHeroAttr(): IHeroAttr {
    return {
        name: 'hero',
        hp: 1000,
        hpmax: 0,
        atk: 100,
        def: 100,
        mdef: 0,
        money: 0,
        exp: 0,
        mana: 0,
        manamax: 0,
        level: 1
    };
}

function buildSteps(length: number, width: number): IPathfindingStep[] {
    const steps: IPathfindingStep[] = [];
    let x = 0;
    let y = 0;
    let dir = 1;
    for (let i = 0; i < length; i++) {
        let nx = x + dir;
        let ny = y;
        let face = dir > 0 ? FaceDirection.Right : FaceDirection.Left;
        if (nx >= width || nx < 0) {
            nx = x;
            ny = y + 1;
            dir = -dir;
            face = FaceDirection.Down;
        }
        steps.push({
            from: { x, y },
            to: { x: nx, y: ny },
            dir: face
        });
        x = nx;
        y = ny;
    }
    return steps;
}

describe('useFallbackPolicy performance benchmark', () => {
    // 测量真实 MainDataPlugin 注册的瞬移回退策略在不同路径长度（10/30/100/300 格）与多图层场景下的单次耗时
    it('benchmarks teleport fallback policy across path lengths on multi-layer maps', async () => {
        const state = new CoreState({
            loadStarter: new WebLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [],
            events: []
        });

        let capturedPolicy: PathFallbackPolicy | null = null;
        const origUseFallback = state.pathfinding.useFallbackPolicy.bind(
            state.pathfinding
        );
        vi.spyOn(state.pathfinding, 'useFallbackPolicy').mockImplementation(
            policy => {
                capturedPolicy = policy;
                origUseFallback(policy);
            }
        );

        const plugin = new MainDataPlugin(FaceGroup.Dir4);
        plugin.awake(state);
        expect(capturedPolicy).not.toBeNull();

        state.hero.createAttribute(createHeroAttr());
        state.hero.registerModifier(
            '@system/value',
            () => new ValueModifier(0) as never
        );
        const dir4 = state.faceManager.get<FaceDirection>(FaceGroup.Dir4)!;
        state.hero.createLocation(
            { x: 0, y: 0, direction: FaceDirection.Right },
            dir4
        );
        initializeEnemy(state);
        state.hero.location.mover.useTopImplementation(
            new DefaultHeroMoveTopImpl(state)
        );

        // 注册背景装饰图块与冰面图块，模拟真实地图多图层（bg/bg2/event/fg/fg2）
        state.tileStore.addTile({
            num: 1,
            id: 'ground',
            type: TileType.Terrain,
            pass: { inPass: 15, outPass: 15, onlyEvents: false },
            eventPass: true,
            events: {},
            image: 'terrains',
            x: 0,
            y: 0
        } as never);
        state.tileStore.addTile({
            num: 2,
            id: 'ski',
            type: TileType.Terrain,
            pass: { inPass: 15, outPass: 15, onlyEvents: false },
            eventPass: true,
            events: {},
            image: 'terrains',
            x: 0,
            y: 0
        } as never);

        const map = state.maps.createMap('perf', 50, 50);
        const bg = map.addLayer('bg');
        const bg2 = map.addLayer('bg2');
        const event = map.addLayer('event');
        const fg = map.addLayer('fg');
        map.setEventLayer(event);

        // 填充背景层普通地砖（非 0、非 ski），触发每格的 tileStore 查询路径
        bg.getMapData().fill(1);
        bg2.getMapData().fill(1);
        fg.getMapData().fill(0);

        await state.hero.changeFloor({
            target: map,
            x: 0,
            y: 0,
            face: FaceDirection.Right
        });

        const policy = capturedPolicy!;
        const lengths = [10, 30, 100, 300];
        const warmupRuns = 20;
        const measureRuns = 200;

        for (const len of lengths) {
            const steps = buildSteps(len, 50);
            for (let i = 0; i < warmupRuns; i++) {
                expect(policy(steps)).toBe(false);
            }
            let min = Infinity;
            let max = 0;
            const totalStart = performance.now();
            for (let i = 0; i < measureRuns; i++) {
                const t0 = performance.now();
                const fallback = policy(steps);
                const dt = performance.now() - t0;
                expect(fallback).toBe(false);
                if (dt < min) min = dt;
                if (dt > max) max = dt;
            }
            const avg = (performance.now() - totalStart) / measureRuns;
            // eslint-disable-next-line no-console
            console.log(
                `[fallback-policy-perf] steps=${len} runs=${measureRuns} min=${min.toFixed(4)}ms avg=${avg.toFixed(4)}ms max=${max.toFixed(4)}ms`
            );
            expect(avg).toBeLessThan(10);
        }
    });
});
