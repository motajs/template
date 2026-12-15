// 测试数据端插件系统的依赖排序与四段式加载驱动
import { describe, expect, it, vi } from 'vitest';
import { ILoadTaskStarter } from '@motajs/loader';
import { CoreState } from '../core';
import { IDataPluginDefine, PluginStatus } from '../types';
import { orderPlugins } from '../plugin';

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

/** 构造一个返回空 JSON 的加载启动器桩，避免插件驱动单测发起真实网络请求 */
function createLoadStarter(): ILoadTaskStarter {
    return {
        async start(request) {
            return {
                url: request.url,
                body: null,
                headers: { get: () => '2' },
                arrayBuffer: async () => new ArrayBuffer(0),
                blob: async () => new Blob(),
                bytes: async () => new Uint8Array(),
                json: async () => ({}),
                text: async () => '{}'
            };
        }
    };
}

/** 完整消费 CoreState.load 返回的异步生成器 */
async function drainLoad(state: CoreState): Promise<void> {
    for await (const _ of state.load()) {
        // 消耗加载进度以驱动完整加载生命周期
    }
}

/** 创建一个记录三阶段调用顺序的测试插件定义 */
function createPlugin(
    id: string,
    dependencies: string[],
    calls: string[]
): IDataPluginDefine {
    return {
        id,
        dataDeps: dependencies,
        awake: () => {
            calls.push(`${id}.awake`);
        },
        initialize: async () => {
            calls.push(`${id}.initialize`);
        },
        afterLoad: async () => {
            calls.push(`${id}.afterLoad`);
        }
    };
}

describe('orderPlugins', () => {
    // 验证无依赖插件保持注册顺序，有依赖插件排在其依赖之后
    it('sorts plugins by dependency order', () => {
        const result = orderPlugins(
            new Map<string, readonly string[]>([
                ['b', ['a']],
                ['a', []]
            ])
        );
        expect(result.cyclic.size).toBe(0);
        expect(result.missing.size).toBe(0);
        expect(result.order).toEqual(['a', 'b']);
    });

    // 验证处于依赖环中的插件被标记，且不会出现在可初始化序列中
    it('detects dependency cycles', () => {
        const result = orderPlugins(
            new Map<string, readonly string[]>([
                ['x', ['y']],
                ['y', ['x']]
            ])
        );
        expect([...result.cyclic].sort()).toEqual(['x', 'y']);
        expect(result.order).toEqual([]);
    });

    // 验证直接引用不存在依赖的插件及其下游均被排除，并记录缺失依赖
    it('detects missing dependencies and excludes downstream', () => {
        const result = orderPlugins(
            new Map<string, readonly string[]>([
                ['c', ['nope']],
                ['d', ['c']]
            ])
        );
        expect(result.missing.get('c')).toEqual(['nope']);
        expect(result.order).toEqual([]);
    });
});

describe('CoreState plugin driving', () => {
    // 验证插件按拓扑序依次执行同步初始化、异步初始化与加载后初始化
    it('drives plugins through four phases in topological order', async () => {
        const calls: string[] = [];
        const a = createPlugin('a', [], calls);
        const b = createPlugin('b', ['a'], calls);
        const state = new CoreState({
            loadStarter: createLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [b, a],
            events: []
        });
        state.awake();
        await drainLoad(state);
        expect(calls).toEqual([
            'a.awake',
            'b.awake',
            'a.initialize',
            'b.initialize',
            'a.afterLoad',
            'b.afterLoad'
        ]);
        expect(state.getDataPlugin('a')!.status).toBe(PluginStatus.Loaded);
        expect(state.getDataPlugin('b')!.status).toBe(PluginStatus.Loaded);
    });

    // 验证环上插件的三阶段方法均不被调用且状态保持未唤醒
    it('excludes cyclic plugins from every phase', async () => {
        const calls: string[] = [];
        const x = createPlugin('x', ['y'], calls);
        const y = createPlugin('y', ['x'], calls);
        const state = new CoreState({
            loadStarter: createLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [x, y],
            events: []
        });
        state.awake();
        await drainLoad(state);
        expect(calls).toEqual([]);
        expect(state.getDataPlugin('x')!.status).toBe(PluginStatus.NotAwakened);
        expect(state.getDataPlugin('y')!.status).toBe(PluginStatus.NotAwakened);
    });

    // 验证依赖不存在的插件及其下游均不被驱动且状态保持未唤醒
    it('excludes plugins with missing dependencies and downstream', async () => {
        const calls: string[] = [];
        const c = createPlugin('c', ['nope'], calls);
        const d = createPlugin('d', ['c'], calls);
        const state = new CoreState({
            loadStarter: createLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [c, d],
            events: []
        });
        state.awake();
        await drainLoad(state);
        expect(calls).toEqual([]);
        expect(state.getDataPlugin('c')!.status).toBe(PluginStatus.NotAwakened);
        expect(state.getDataPlugin('d')!.status).toBe(PluginStatus.NotAwakened);
    });

    // 验证重复 id 的插件保留先注册者，重复者不会被注册
    it('keeps the first plugin on duplicate id', () => {
        const first = createPlugin('dup', [], []);
        const second = createPlugin('dup', [], []);
        const state = new CoreState({
            loadStarter: createLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [first, second],
            events: []
        });
        expect(state.getDataPlugin('dup')!.plugin).toBe(first);
    });

    // 验证空插件列表配置下构造、awake 与 load 均正常完成不抛错
    it('builds, awakes, and loads with an empty plugin list', async () => {
        const state = new CoreState({
            loadStarter: createLoadStarter(),
            coreURL: 'placeholder',
            dataPlugins: [],
            events: []
        });
        state.awake();
        await expect(drainLoad(state)).resolves.toBeUndefined();
    });
});

