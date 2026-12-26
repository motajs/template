import { IMapLayer, IReadonlyTileBase, IStateBase } from '@user/data-base';
import { EventTrigger, IGameEventStore } from '@user/data-common';
import {
    AnonTokyoInterpreter,
    BuiltInFallback,
    BuiltInFunction
} from '@motajs/anon-tokyo';
import { EventAsyncManager } from './async';
import { EventExecutor } from './executor';
import {
    BlockEventType,
    IBlockEventEnv,
    IEventAsyncManager,
    IGameEventExecutor,
    IGameEventInvocation,
    IGameEventSystem
} from './types';

interface IEventSource {
    /** 事件优先级 */
    readonly priority: number;
    /** 事件的 id */
    readonly id: string;
    /** 事件类型 */
    readonly type: BlockEventType;
    /** 事件所属的图块 */
    readonly tile: IReadonlyTileBase | null;
}

export class GameEventSystem implements IGameEventSystem {
    readonly executor: IGameEventExecutor;
    readonly asyncManager: IEventAsyncManager;
    store: IGameEventStore | null;

    constructor(
        readonly state: IStateBase,
        builtins: ReadonlyArray<BuiltInFunction> = [],
        fallback?: BuiltInFallback
    ) {
        this.store = state.eventStore;
        const interpreter = new AnonTokyoInterpreter({
            builtInFunctions: [...builtins],
            globalFunctions: [],
            fallback
        });
        this.executor = new EventExecutor(interpreter, () => this.store);
        this.asyncManager = new EventAsyncManager();
    }

    useStore(store: IGameEventStore | null): void {
        this.store = store;
    }

    registerBuiltIn(func: BuiltInFunction<any, any>): void {
        this.executor.interpreter.registerBuiltInFunction(func);
    }

    registerBuiltIns(funcs: ReadonlyArray<BuiltInFunction<any, any>>): void {
        this.executor.interpreter.registerBuiltInFunctions(funcs);
    }

    unregisterBuiltIn(name: string): boolean {
        return this.executor.interpreter.unregisterBuiltInFunction(name);
    }

    hasBuiltIn(name: string): boolean {
        return this.executor.interpreter.hasBuiltInFunction(name);
    }

    setFallback(fallback: BuiltInFallback | null): void {
        this.executor.interpreter.setFallback(fallback);
    }

    async abortAll(): Promise<void> {
        this.executor.abortAll();
        await this.asyncManager.stopAll();
    }

    collectEvent(
        layer: IMapLayer,
        trigger: EventTrigger,
        x: number,
        y: number
    ): IGameEventInvocation[] {
        if (!layer.inMap(x, y)) return [];

        const pointSources: IEventSource[] = [];
        const tileSources: IEventSource[] = [];

        const point = layer.getPointEvent(x, y);
        if (point) {
            for (const [priority, id] of point) {
                pointSources.push({
                    priority,
                    id,
                    type: BlockEventType.PointEvent,
                    tile: null
                });
            }
        }

        const loc = layer.getLocationData(x, y);
        if (loc) {
            if (loc.static) {
                for (const [priority, id] of loc.static.tileEvent().get()) {
                    tileSources.push({
                        priority,
                        id,
                        type: BlockEventType.TileEvent,
                        tile: loc.static
                    });
                }
            }
            for (const tile of loc.dynamics) {
                for (const [priority, id] of tile.tileEvent().get()) {
                    tileSources.push({
                        priority,
                        id,
                        type: BlockEventType.TileEvent,
                        tile
                    });
                }
            }
        }
        pointSources.sort((a, b) => b.priority - a.priority);
        tileSources.sort((a, b) => b.priority - a.priority);

        const invocations: IGameEventInvocation[] = [];
        const eventStore = this.state.eventStore;
        for (const source of [...pointSources, ...tileSources]) {
            const event = eventStore?.getEvent(source.id);
            if (event && event.trigger !== trigger) continue;
            const env: IBlockEventEnv = {
                state: this.state,
                type: source.type,
                trigger,
                system: this,
                heroLocator: this.state.hero.location,
                heroFloor: this.state.hero.location.floorId,
                triggerLocator: { x, y },
                tile: source.tile,
                layer,
                map: layer.map
            };
            invocations.push({ id: source.id, env });
        }

        return invocations;
    }
}
