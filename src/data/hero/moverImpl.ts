import {
    IHeroMoveTopHandler,
    IHeroMoveTopImpl,
    IMapLayer,
    IMapState,
    IPassPredicate
} from '@user/data-base';
import {
    EventTrigger,
    FaceDirection,
    FaceGroup,
    IMoverController,
    ObjectMoveType,
    TileType
} from '@user/data-common';
import { IGameEventExecutor, IStateSystem } from '@user/data-system';
import { DefaultPassPredicate, DefaultPassPredicateImpl } from './predicate';
import { isDoorTile, openDoorWithEvents } from './door';
import { executeEventById, tryUseStair } from './floor';
import { pickupItem } from './item';
import { isNil } from 'lodash-es';

/** 检查指定层上是否还存在未推到目标花格上的箱子 */
function hasRemainingBox(state: IStateSystem, layer: IMapLayer): boolean {
    const boxNum = state.tileStore.num('box');
    if (boxNum === undefined) return false;
    const data = layer.getMapData();
    for (let i = 0; i < data.length; i++) {
        if (data[i] === boxNum) return true;
    }
    return false;
}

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

    //#region 特殊地形与推箱子

    /**
     * 处理踩入负面地形（熔岩、毒网、衰网、咒网），持有护符（`amulet`）时免疫；
     * 血网（`lavaNet`）已纳入 `MapDamage` 统一显伤、死区判定与扣血移除，不在此重复扣血
     */
    private handleNegativeTerrain(
        layer: IMapLayer,
        x: number,
        y: number,
        tileId: string
    ): void {
        if (
            tileId !== 'lava' &&
            tileId !== 'blueLava' &&
            tileId !== 'poisonNet' &&
            tileId !== 'weakNet' &&
            tileId !== 'curseNet'
        ) {
            return;
        }
        if ((this.state.hero.items?.itemCount('amulet') ?? 0) > 0) return;

        const flags = this.state.flags;
        const heroAttr = this.state.hero.getModifiableAttribute();

        if (tileId === 'lava' || tileId === 'blueLava') {
            const dmg = flags.getFieldValueDefaults<number>('lavaDamage', 100);
            if (dmg > 0) {
                heroAttr.add('hp', -dmg);
                this.state.emitTip(`经过危险地形，生命-${dmg}`);
            }
            return;
        }

        if (tileId === 'poisonNet') {
            const val = flags.getFieldValueDefaults<number>(
                'poisonNetDamage',
                10
            );
            const field = flags.getOrInsert('poison', 0);
            if (flags.getFieldValueDefaults('poisonAdd', false)) {
                field.add(val);
            } else {
                field.set(Math.max(field.get(), val));
            }
            layer.removeBlock(x, y);
            this.state.emitTip('踏入毒网，陷入中毒状态！');
            return;
        }

        if (tileId === 'weakNet') {
            const val = flags.getFieldValueDefaults<number>(
                'weakNetValue',
                0.2
            );
            const cur = flags.getFieldValueDefaults<number>('weakValue', 0);
            const next = Math.max(cur, val);
            flags.setFieldValue('weakValue', next);
            flags.setFieldValue('weak', next > 0);
            layer.removeBlock(x, y);
            this.state.emitTip('踏入衰网，陷入衰弱状态！');
            return;
        }

        if (tileId === 'curseNet') {
            flags.setFieldValue('curse', true);
            layer.removeBlock(x, y);
            this.state.emitTip('踏入咒网，陷入诅咒状态！');
        }
    }

    /**
     * 处理冰面滑行（`ski`）：若前方一格仍可通行且不触发撞击，则清空剩余寻路队列并向当前活跃队列插入一步滑行
     */
    private handleIceSlide(
        floorId: string,
        x: number,
        y: number,
        moveDir: FaceDirection,
        controller?: Readonly<IMoverController>
    ): void {
        const map = this.maps.getMap(floorId);
        if (!map) return;
        const mover = this.state.hero.location.mover;
        const dir =
            moveDir !== FaceDirection.Unknown ? moveDir : mover.faceDirection;
        const dir4 = this.state.faceManager.get<FaceDirection>(FaceGroup.Dir4);
        if (!dir4) return;
        const delta = dir4.movement(dir);
        const nx = x + delta.x;
        const ny = y + delta.y;
        if (!this.inBound(nx, ny, floorId)) return;

        const check = {
            currLoc: { x, y },
            nextLoc: { x: nx, y: ny },
            direction: dir,
            map,
            state: this.state
        };
        if (
            this.passPredicate.canPass(check) &&
            !this.passPredicate.shouldHit(check)
        ) {
            if (controller) {
                controller.clear();
                controller.insert({
                    type: ObjectMoveType.Dir,
                    move: dir,
                    skipReplay: true
                });
            }
        }
    }

    /**
     * 处理推箱子（`box` / `boxed`）交互，推动成功且全层箱子归位时执行 `afterPushBox`
     */
    private async handlePushBox(
        layer: IMapLayer,
        floorId: string,
        fromX: number,
        fromY: number,
        boxX: number,
        boxY: number,
        tileId: string
    ): Promise<boolean> {
        const dx = boxX - fromX;
        const dy = boxY - fromY;
        const tx = boxX + dx;
        const ty = boxY + dy;
        if (!layer.inMap(tx, ty)) return false;

        const dstBlock = layer.getBlock(tx, ty);
        const dstId =
            dstBlock > 0
                ? (this.state.tileStore.numberToId(dstBlock) ?? '')
                : '';
        if (dstBlock !== 0 && dstId !== 'flower') return false;

        const boxNum = this.state.tileStore.num('box');
        const boxedNum = this.state.tileStore.num('boxed');
        const flowerNum = this.state.tileStore.num('flower');
        if (boxNum === undefined || boxedNum === undefined) return false;

        if (tileId === 'boxed' && flowerNum !== undefined) {
            layer.setBlock(flowerNum, boxX, boxY);
        } else {
            layer.removeBlock(boxX, boxY);
        }

        const nextTile = dstId === 'flower' ? boxedNum : boxNum;
        layer.setBlock(nextTile, tx, ty);
        this.state.hero.location.setPos(boxX, boxY);

        if (!hasRemainingBox(this.state, layer)) {
            const raw = this.state.mapStore.getMap(floorId);
            const eventId = raw?.afterPushBox ?? 'afterPushBox';
            await executeEventById(this.state, eventId, { floorId });
        }
        return true;
    }

    /**
     * 判断当前步是否为自动寻路过程中的途经格（非寻路终点），供 `ignoreChangeFLoor` 跳过途经楼梯
     */
    private isPassingThroughPath(x: number, y: number): boolean {
        const target = this.state.pathfinding?.getCurrentTarget();
        if (!target) return false;
        return target.x !== x || target.y !== y;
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
        this.state.flags?.addFieldValue('steps', 1);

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
        if (block > 0) {
            const tileType = this.state.tileStore.getType(block);
            if (tileType === TileType.Item) {
                await pickupItem(this.state, x, y, block, 1, false);
                return;
            }
            const tileId = this.state.tileStore.numberToId(block) ?? '';
            this.handleNegativeTerrain(map.eventLayer, x, y, tileId);
            if (tileId === 'ski') {
                this.handleIceSlide(
                    handler.floorId,
                    x,
                    y,
                    handler.direction,
                    handler.controller
                );
                return;
            }
            const ignoreStair =
                this.state.flags?.getFieldValue<boolean>('ignoreChangeFLoor') &&
                this.isPassingThroughPath(x, y);
            if (!ignoreStair) {
                await tryUseStair(this.state, x, y, handler.floorId);
            }
            return;
        }

        // 若事件层为空，检查背景层的冰面滑行
        let bgLayer: IMapLayer | null = null;
        for (const layer of map.layerList) {
            if (layer.alias === 'bg') {
                bgLayer = layer;
                break;
            }
        }
        if (bgLayer && bgLayer.visible) {
            const bgBlock = bgLayer.getBlock(x, y);
            const bgId =
                bgBlock > 0
                    ? (this.state.tileStore.numberToId(bgBlock) ?? '')
                    : '';
            if (bgId === 'ski') {
                this.handleIceSlide(
                    handler.floorId,
                    x,
                    y,
                    handler.direction,
                    handler.controller
                );
            }
        }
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
        if (tileId === 'box' || tileId === 'boxed') {
            await this.handlePushBox(
                map.eventLayer,
                handler.floorId,
                handler.currLoc.x,
                handler.currLoc.y,
                x,
                y,
                tileId
            );
            return;
        }

        if (isDoorTile(this.state, block)) {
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
