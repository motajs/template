import {
    IHeroMoveTopHandler,
    IHeroMoveTopImpl,
    IMapState,
    IPassPredicate
} from '@user/data-base';
import { EventTrigger, TileType } from '@user/data-common';
import { IGameEventExecutor, IStateSystem } from '@user/data-system';
import { DefaultPassPredicate, DefaultPassPredicateImpl } from './predicate';
import { isDoorTileId, openDoorWithEvents } from './door';
import { tryUseStair } from './floor';
import { pickupItem } from './item';
import { isNil } from 'lodash-es';

export class DefaultHeroMoveTopImpl implements IHeroMoveTopImpl {
    /** 地图存储对象 */
    private readonly maps: IMapState;
    /** 游戏事件执行器 */
    private readonly executor: IGameEventExecutor;
    /** 勇士移动使用的通行性谓词 */
    private readonly passPredicate: DefaultPassPredicate;

    constructor(private readonly state: IStateSystem) {
        this.maps = state.maps;
        this.executor = state.eventSystem.executor;
        this.passPredicate = new DefaultPassPredicateImpl(this.state);
    }

    //#region 通行性判断

    inBound(x: number, y: number, floorId: string | undefined): boolean {
        if (isNil(floorId)) return false;
        const layerState = this.maps.getMap(floorId);
        if (!layerState) return false;
        const { width, height } = layerState;
        return x >= 0 && y >= 0 && x < width && y < height;
    }

    predicate(): IPassPredicate {
        return this.passPredicate;
    }

    //#endregion

    //#region 事件触发行为

    /**
     * 统一收集、排序并执行指定位置的点事件与图块事件。
     * @param trigger 事件触发条件
     * @param handler 移动信息对象
     * @param x 收集横坐标
     * @param y 收集纵坐标
     */
    private async commonTrigger(
        trigger: EventTrigger,
        handler: IHeroMoveTopHandler,
        x: number,
        y: number
    ): Promise<void> {
        if (isNil(handler.floorId)) return Promise.resolve();

        const map = this.maps.getMap(handler.floorId);
        if (!map) return Promise.resolve();
        const event = map.eventLayer;
        if (!event) return Promise.resolve();

        const system = this.state.eventSystem;
        const invocations = system.collectEvent(event, trigger, x, y);

        await this.executor.execute<void>(invocations, { custom: {} });
    }

    async enter(handler: IHeroMoveTopHandler): Promise<void> {
        if (
            handler.currLoc.x === handler.nextLoc.x &&
            handler.currLoc.y === handler.nextLoc.y
        ) {
            return;
        }
        const { x, y } = handler.nextLoc;
        await this.commonTrigger(EventTrigger.OnEnter, handler, x, y);

        if (isNil(handler.floorId)) return;
        const heroLoc = this.state.hero.location;
        if (
            heroLoc.floorId !== handler.floorId ||
            heroLoc.x !== x ||
            heroLoc.y !== y
        ) {
            return;
        }
        const map = this.maps.getMap(handler.floorId);
        if (!map || !map.eventLayer) return;

        const block = map.eventLayer.getBlock(x, y);
        if (block <= 0) return;
        const tileType = this.state.tileStore.getType(block);
        if (tileType === TileType.Item) {
            await pickupItem(this.state, x, y, block, 1, false);
            return;
        }
        await tryUseStair(this.state, x, y, handler.floorId);
    }

    async leave(handler: IHeroMoveTopHandler): Promise<void> {
        if (
            handler.currLoc.x === handler.nextLoc.x &&
            handler.currLoc.y === handler.nextLoc.y
        ) {
            return;
        }
        const { x, y } = handler.currLoc;
        return this.commonTrigger(EventTrigger.OnLeave, handler, x, y);
    }

    async hit(handler: IHeroMoveTopHandler): Promise<void> {
        const { x, y } = handler.nextLoc;
        await this.commonTrigger(EventTrigger.OnTouch, handler, x, y);

        if (isNil(handler.floorId)) return;
        if (this.state.hero.location.floorId !== handler.floorId) return;
        const map = this.maps.getMap(handler.floorId);
        if (!map || !map.eventLayer) return;

        const block = map.eventLayer.getBlock(x, y);
        if (block <= 0) return;

        const tileType = this.state.tileStore.getType(block);
        if (tileType === TileType.Enemy) {
            if (!this.state.enemyContext || !this.state.combat) return;
            const view = this.state.enemyContext.getEnemyByLoc(x, y);
            if (!view) return;
            await this.state.combat.battle(view, false);
            return;
        }

        const tileId = this.state.tileStore.numberToId(block) ?? '';
        if (isDoorTileId(tileId)) {
            await openDoorWithEvents(
                this.state,
                this.state.eventSystem,
                map.eventLayer,
                x,
                y,
                true
            );
        }
    }

    /**
     * 新事件触发器没有无法进入的对应项，保留空实现以满足移动接口
     */
    async cannotEnter(): Promise<void> {
        return Promise.resolve();
    }

    //#endregion
}
