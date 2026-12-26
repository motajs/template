import {
    Hookable,
    HookController,
    IHookController,
    ITileLocator
} from '@motajs/common';
import {
    HeroMoveCode,
    IFlagCommonField,
    IFlagCommonFieldHooks,
    IGameMap,
    IHeroAttributeHooks,
    IHeroLocation,
    IHeroLocationHooks,
    IHeroModifier,
    IHeroMover,
    IMapLayer,
    IMapLayerHooks,
    PercentageModifier,
    ValueModifier
} from '@user/data-base';
import {
    FaceDirection,
    FaceGroup,
    IEnemyAttr,
    IHeroAttr,
    IObjectMover,
    IObjectMoverHooks,
    ObjectMoveStep,
    ObjectMoveType,
    PassBit
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import {
    ICombatFlowHooks,
    IEnemyDamageInfo,
    IMapDamageInfo,
    IPathfindingResult,
    IPathfindingSystem,
    IPathfindingSystemHooks
} from '@user/data-system';
import {
    ICombatWeakHandler,
    IMapDamageTriggerHooks,
    MapDamageType
} from './types';
import { isNil } from 'lodash-es';
import { onBeforeFloorTransition } from '../hero/floor';
import { applyNegativeTerrain } from '../hero/moverImpl';
import { getMapAttachedData } from '../map';
import { ISpecial19Value } from './special';

function dirToPassBit(dir: FaceDirection): number {
    switch (dir) {
        case FaceDirection.Up:
            return PassBit.Up;
        case FaceDirection.Right:
            return PassBit.Right;
        case FaceDirection.Down:
            return PassBit.Down;
        case FaceDirection.Left:
            return PassBit.Left;
        default:
            return 0;
    }
}

/**
 * 校验怪物在阻击后退或捕捉位移时，目标格在地形图层与楼层禁止通行配置上是否可进入
 */
function canEnemyStepTo(
    map: IGameMap,
    eventLayer: IMapLayer,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    dir: FaceDirection
): boolean {
    if (!eventLayer.inMap(toX, toY)) return false;

    const attached = getMapAttachedData(map);
    if (attached) {
        const leaveBlocked = attached.cannotMove?.[`${fromX},${fromY}`];
        if (leaveBlocked && leaveBlocked.includes(dir)) {
            return false;
        }
        const enterBlocked = attached.cannotMoveIn?.[`${toX},${toY}`];
        if (enterBlocked && enterBlocked.includes(dir)) {
            return false;
        }
    }

    const leaveBit = dirToPassBit(dir);
    let enterBit = 0;
    if (dir === FaceDirection.Up) enterBit = PassBit.Down;
    else if (dir === FaceDirection.Down) enterBit = PassBit.Up;
    else if (dir === FaceDirection.Left) enterBit = PassBit.Right;
    else if (dir === FaceDirection.Right) enterBit = PassBit.Left;

    for (const layer of map.layerList) {
        if (layer === eventLayer || !layer.visible) continue;
        const fromRaw = layer.getLocationData(fromX, fromY)?.static?.raw();
        if (fromRaw && !fromRaw.pass.onlyEvents) {
            if (leaveBit !== 0 && (fromRaw.pass.outPass & leaveBit) === 0) {
                return false;
            }
            if (leaveBit === 0 && fromRaw.pass.outPass === 0) {
                return false;
            }
        }
        const toRaw = layer.getLocationData(toX, toY)?.static?.raw();
        if (toRaw && !toRaw.pass.onlyEvents) {
            if (enterBit !== 0 && (toRaw.pass.inPass & enterBit) === 0) {
                return false;
            }
            if (enterBit === 0 && toRaw.pass.inPass === 0) {
                return false;
            }
        }
    }
    return true;
}

const mapDamageTypeString: Record<number, string> = {
    [MapDamageType.Between]: '夹击',
    [MapDamageType.Layer]: '激光',
    [MapDamageType.Repulse]: '阻击',
    [MapDamageType.Zone]: '领域',
    [MapDamageType.LavaNet]: '血网',
    [MapDamageType.Unknown]: '地图'
};

export class EnemyMoveHooks
    extends Hookable<IMapDamageTriggerHooks>
    implements IObjectMoverHooks<IHeroLocation>
{
    /** 当前是否正处于单步实际迈步结算中 */
    private inStep: boolean = false;
    /** 当前单步移动是否已提前结算过地图伤害（如切层前已在原楼层结算） */
    private stepMapDamageSettled: boolean = false;

    constructor(readonly state: ICoreState) {
        super();
        onBeforeFloorTransition(state, async () => {
            if (!this.inStep || this.stepMapDamageSettled) return;
            this.stepMapDamageSettled = true;
            await this.handleMapDamage(
                this.state.hero.location,
                this.state.hero.location.mover
            );
        });
        state.hero.location.addHook({
            onSetFloor: () => {
                if (this.inStep) {
                    this.stepMapDamageSettled = true;
                }
            }
        });
    }

    protected createController(
        hook: Partial<IMapDamageTriggerHooks>
    ): IHookController<IMapDamageTriggerHooks> {
        return new HookController(this, hook);
    }

    /**
     * 处理中毒效果
     * @param step 移动步对象
     */
    private handlePoison(
        step: Readonly<ObjectMoveStep>,
        mover: IHeroMover<IHeroLocation>
    ) {
        const poison = this.state.flags.getFieldValueDefaults('poison', 0);
        // 中毒伤害小于等于 0，直接返回
        if (poison <= 0) return;
        const config = mover.getConfig();
        // 如果忽略地形，那么也不计算中毒伤害
        if (config.ignoreTerrain) return;

        // 获取勇士的可修改属性对象
        const hero = this.state.hero.getModifiableAttribute();

        // 判断是否为常规移动步（斯莉英雄传中毒每步扣除 floor(mdef / 100)）
        if (
            step.type === ObjectMoveType.Dir ||
            step.type === ObjectMoveType.DirFace ||
            step.type === ObjectMoveType.Special
        ) {
            const stepDmg = Math.floor(hero.getFinalAttribute('mdef') / 100);
            if (stepDmg > 0) {
                hero.add('hp', -stepDmg);
            }
        }
    }

    /**
     * 处理地图伤害
     * @param location 勇士位置对象
     * @param mover 勇士移动器
     */
    private async handleMapDamage(
        location: IHeroLocation,
        mover: IHeroMover<IHeroLocation>
    ) {
        if (isNil(location.floorId)) return;
        const config = mover.getConfig();
        // 忽略地形时跳过地图伤害与位移效果
        if (config.ignoreTerrain) return;

        const context = this.state.enemyContext;
        const mapDamage = context.getMapDamage();
        if (!mapDamage) return;
        const map = this.state.maps.getMap(location.floorId);
        const event = map?.eventLayer ?? null;
        const damage = mapDamage.getReducedDamage(location);
        if (damage) {
            this.forEachHook(hook =>
                hook.onTriggerMapDamage?.(damage, location)
            );
            const hero = this.state.hero.getModifiableAttribute();
            // 首先掉血（纯捕捉等 0 伤效果不弹出扣血提示）
            if (damage.damage > 0) {
                hero.add('hp', -damage.damage);
                this.state.emitTip(
                    `玩家受到${mapDamageTypeString[damage.type]}伤害${damage.damage}点`
                );
            }
        }

        if (!damage) return;

        // 获取朝向处理工具，用于处理位移技能
        const handler = this.state.faceManager.get(FaceGroup.Dir8);
        if (!handler) return;
        if (!map || !event) return;

        const repulseMoves: Promise<unknown>[] = [];

        // 阻击效果：怪物向远离勇士方向后退一格，仅当目标格在地图内、事件层为空且地形可通行时后退
        for (const repulse of damage.extra.repulse) {
            if (event.getBlock(repulse.x, repulse.y) <= 0) continue;
            const dx = location.x - repulse.x;
            const dy = location.y - repulse.y;
            const targetX = repulse.x - dx;
            const targetY = repulse.y - dy;
            if (!event.inMap(targetX, targetY)) continue;
            if (event.getBlock(targetX, targetY) !== 0) continue;
            const dir = handler.dirOf(-dx, -dy);
            if (
                !canEnemyStepTo(
                    map,
                    event,
                    repulse.x,
                    repulse.y,
                    targetX,
                    targetY,
                    dir
                )
            ) {
                continue;
            }
            repulseMoves.push(
                event.moveBlock(repulse.x, repulse.y, dir, 1, 200, true)
            );
        }

        if (repulseMoves.length > 0) {
            await Promise.all(repulseMoves);
        }

        // 捕捉效果：按顺序拉近并强制战斗，避免多只捕捉怪并发交错结算
        for (const cat of damage.extra.catch) {
            const view = context.getEnemyByLocator(cat);
            if (!view) continue;
            const dx = location.x - cat.x;
            const dy = location.y - cat.y;
            const dir = handler.dirOf(dx, dy);
            if (
                !canEnemyStepTo(
                    map,
                    event,
                    cat.x,
                    cat.y,
                    location.x,
                    location.y,
                    dir
                )
            ) {
                continue;
            }
            const heroTileOccupied =
                event.getBlock(location.x, location.y) !== 0;
            if (heroTileOccupied) {
                await this.state.combat.battle(view, true);
                continue;
            }
            await event.moveBlock(cat.x, cat.y, dir, 1, 200, true);
            const movedView = context.getEnemyByLoc(location.x, location.y);
            if (movedView) {
                await this.state.combat.battle(movedView, true);
            }
        }
    }

    async onStepStart(
        code: number,
        step: Readonly<ObjectMoveStep>,
        tile: IHeroLocation,
        mover: IObjectMover<IHeroLocation>
    ): Promise<void> {
        if (tile.state !== this.state) return;
        if (mover !== this.state.hero.location.mover) return;
        this.inStep = code === HeroMoveCode.Step;
        this.stepMapDamageSettled = false;
        // 中毒扣血在迈步进入目标格前按当前属性结算（早于拾取道具、踏入毒网与切层）
        if (this.inStep) {
            this.handlePoison(step, mover as IHeroMover<IHeroLocation>);
        }
    }

    async onStepEnd(
        code: number,
        _step: Readonly<ObjectMoveStep>,
        tile: IHeroLocation,
        mover: IObjectMover<IHeroLocation>
    ): Promise<void> {
        // 检查状态对象
        if (tile.state !== this.state) return;
        // 检查移动器是否为勇士移动器
        if (mover !== this.state.hero.location.mover) return;
        const alreadySettled = this.stepMapDamageSettled;
        this.inStep = false;
        this.stepMapDamageSettled = false;
        // 仅在实际迈步成功时结算地图伤害，撞墙或撞怪停在原地时不重复触发
        if (code !== HeroMoveCode.Step) return;

        // 本步已在切层前结算过原楼层地图伤害（或发生静默切层）时，目标楼层落点不再重复结算
        if (alreadySettled) return;

        const heroMover = mover as IHeroMover<IHeroLocation>;
        await this.handleMapDamage(tile, heroMover);

        // 负面地形（熔岩、毒网、衰网、咒网）在阻激夹域结算后触发，避免先中衰弱再算夹击上限
        if (!heroMover.getConfig().ignoreTerrain && !isNil(tile.floorId)) {
            const map = this.state.maps.getMap(tile.floorId);
            const block = map?.eventLayer?.getBlock(tile.x, tile.y) ?? 0;
            if (block > 0) {
                const tileId = this.state.tileStore.numberToId(block) ?? '';
                applyNegativeTerrain(this.state, tileId);
            }
        }
    }
}

export class EnemyPathfindingHooks implements IPathfindingSystemHooks {
    constructor(readonly state: ICoreState) {}

    /**
     * 处理中毒效果
     * @param path 自动寻路路径
     */
    private handlePoison(path: IPathfindingResult) {
        const poison = this.state.flags.getFieldValueDefaults('poison', 0);
        // 中毒伤害小于等于 0，直接返回
        if (poison <= 0) return;
        const mover = this.state.hero.location.mover;
        const config = mover.getConfig();
        // 如果忽略地形，那么也不计算中毒伤害
        if (config.ignoreTerrain) return;

        const hero = this.state.hero.getModifiableAttribute();
        const stepDmg = Math.floor(hero.getFinalAttribute('mdef') / 100);
        if (stepDmg > 0) {
            hero.add('hp', -path.path.length * stepDmg);
        }
    }

    onAfterTeleportTo(
        path: IPathfindingResult,
        system: IPathfindingSystem
    ): void {
        // 判断状态对象
        if (system.state !== this.state) return;
        // 判断当前绑定的是不是勇士移动器
        if (system.mover !== this.state.hero.location.mover) return;

        // 处理中毒
        this.handlePoison(path);
    }
}

export class EnemyCombatHooks
    implements ICombatFlowHooks<IEnemyAttr, IHeroAttr>, ICombatWeakHandler
{
    /** 攻击比例虚弱修饰器（0 < weakValue < 1 时启用，不进属性存档） */
    private readonly weakAtkModifier: IHeroModifier<number, number, number>;
    /** 防御比例虚弱修饰器（0 < weakValue < 1 时启用，不进属性存档） */
    private readonly weakDefModifier: IHeroModifier<number, number, number>;
    /** 攻击固定数值虚弱修饰器（weakValue >= 1 时启用，不进属性存档） */
    private readonly weakFixedAtkModifier: IHeroModifier<
        number,
        number,
        number
    >;
    /** 防御固定数值虚弱修饰器（weakValue >= 1 时启用，不进属性存档） */
    private readonly weakFixedDefModifier: IHeroModifier<
        number,
        number,
        number
    >;

    constructor(readonly state: ICoreState) {
        this.weakAtkModifier = new PercentageModifier(0);
        this.weakDefModifier = new PercentageModifier(0);
        this.weakFixedAtkModifier = new ValueModifier(0);
        this.weakFixedDefModifier = new ValueModifier(0);

        // 切层、读档与配置重置最终都会触发 onSetFloor，在此统一按 flags.weakValue 同步修饰器挂载
        state.hero.location.addHook({
            onSetFloor: () => {
                this.syncWeakModifiers();
            }
        });
        state.flags.addHook({
            onClearFields: () => {
                this.syncWeakModifiers();
            },
            onDeleteField: key => {
                if (key === 'weakValue') {
                    this.syncWeakModifiers();
                }
            },
            onInsertField: (key, field) => {
                if (key !== 'weakValue') return;
                field.addHook({
                    onSetValue: () => {
                        this.syncWeakModifiers();
                    }
                });
                this.syncWeakModifiers();
            }
        });
        const existingField = state.flags.getField<number>('weakValue');
        if (existingField) {
            existingField.addHook({
                onSetValue: () => {
                    this.syncWeakModifiers();
                }
            });
        }
        this.syncWeakModifiers();
    }

    /**
     * 按当前 `flags.weakValue` 同步虚弱修饰器的挂载状态与数值：
     * - `0 < value < 1`：按比例降低攻防（`PercentageModifier`）；
     * - `value >= 1`：按固定数值降低攻防（`ValueModifier`，向下取整）。
     */
    private syncWeakModifiers(): void {
        const value = this.getWeakValue();
        const hero = this.state.hero.getModifiableAttribute();
        if (!hero) return;

        if (value >= 1) {
            if (this.weakAtkModifier.owner === hero) {
                hero.deleteModifier('atk', this.weakAtkModifier);
            }
            if (this.weakDefModifier.owner === hero) {
                hero.deleteModifier('def', this.weakDefModifier);
            }
            this.weakAtkModifier.setValue(0);
            this.weakDefModifier.setValue(0);

            if (this.weakFixedAtkModifier.owner !== hero) {
                hero.addModifier('atk', this.weakFixedAtkModifier, false);
            }
            if (this.weakFixedDefModifier.owner !== hero) {
                hero.addModifier('def', this.weakFixedDefModifier, false);
            }
            const fixed = -Math.floor(value);
            this.weakFixedAtkModifier.setValue(fixed);
            this.weakFixedDefModifier.setValue(fixed);
        } else if (value > 0) {
            if (this.weakFixedAtkModifier.owner === hero) {
                hero.deleteModifier('atk', this.weakFixedAtkModifier);
            }
            if (this.weakFixedDefModifier.owner === hero) {
                hero.deleteModifier('def', this.weakFixedDefModifier);
            }
            this.weakFixedAtkModifier.setValue(0);
            this.weakFixedDefModifier.setValue(0);

            if (this.weakAtkModifier.owner !== hero) {
                hero.addModifier('atk', this.weakAtkModifier, false);
            }
            if (this.weakDefModifier.owner !== hero) {
                hero.addModifier('def', this.weakDefModifier, false);
            }
            // 需要填写负数才能使勇士属性降低
            this.weakAtkModifier.setValue(-value);
            this.weakDefModifier.setValue(-value);
        } else {
            if (this.weakAtkModifier.owner === hero) {
                hero.deleteModifier('atk', this.weakAtkModifier);
            }
            if (this.weakDefModifier.owner === hero) {
                hero.deleteModifier('def', this.weakDefModifier);
            }
            if (this.weakFixedAtkModifier.owner === hero) {
                hero.deleteModifier('atk', this.weakFixedAtkModifier);
            }
            if (this.weakFixedDefModifier.owner === hero) {
                hero.deleteModifier('def', this.weakFixedDefModifier);
            }
            this.weakAtkModifier.setValue(0);
            this.weakDefModifier.setValue(0);
            this.weakFixedAtkModifier.setValue(0);
            this.weakFixedDefModifier.setValue(0);
        }
    }

    setWeakValue(value: number): void {
        const next = Math.max(0, value);
        this.state.flags.setFieldValue('weakValue', next);
        this.state.flags.setFieldValue('weak', next > 0);
        this.syncWeakModifiers();
    }

    getWeakValue(): number {
        const raw = this.state.flags.getFieldValue<number>('weakValue');
        return typeof raw === 'number' && raw > 0 ? raw : 0;
    }

    async onAfterCombat(
        info: IEnemyDamageInfo<IEnemyAttr, IHeroAttr>
    ): Promise<void> {
        // 判断状态对象
        if (info.handler.state !== this.state) return;
        // 判断勇士对象
        if (info.handler.hero !== this.state.hero.getAttribute()) return;

        // 处理中毒属性（支持 poisonAdd 叠加开关）
        const poison = info.handler.enemy.getSpecial<number>(10);
        if (poison) {
            // 获取 poison 全局 flag，如果 flag 不存在，则自动插入为 0
            const field = this.state.flags.getOrInsert('poison', 0);
            const poisonAdd = this.state.flags.getFieldValueDefaults(
                'poisonAdd',
                false
            );
            if (poisonAdd) {
                field.add(poison.value);
            } else {
                const max = Math.max(field.get(), poison.value);
                field.set(max);
            }
        }

        // 处理虚弱属性
        const weak = info.handler.enemy.getSpecial<number>(11);
        if (weak) {
            const max = Math.max(this.getWeakValue(), weak.value);
            this.setWeakValue(max);
        }

        // 处理诅咒属性
        if (info.handler.enemy.hasSpecial(12)) {
            this.state.flags.setFieldValue('curse', true);
        }

        // 处理仇恨属性：开启 hatredDecrease 时，击杀仇恨怪先将当前仇恨折半，战后统一再累加本次仇恨增量
        const currHatred = this.state.flags.getOrInsert('currHatred', 0);
        if (
            info.handler.enemy.hasSpecial(15) &&
            this.state.flags.getFieldValueDefaults('hatredDecrease', true)
        ) {
            currHatred.set(Math.floor(currHatred.get() / 2));
        }
        const hatred = this.state.flags.getFieldValueDefaults('hatred', 1);
        currHatred.add(hatred);

        // 处理退化属性（攻防钳位不低于 0）
        const degrade = info.handler.enemy.getSpecial<ISpecial19Value>(19);
        if (degrade) {
            const hero = this.state.hero.getModifiableAttribute();
            const curAtk = Math.max(0, hero.getFinalAttribute('atk'));
            const curDef = Math.max(0, hero.getFinalAttribute('def'));
            hero.add('atk', -Math.min(curAtk, degrade.value.atkValue));
            hero.add('def', -Math.min(curDef, degrade.value.defValue));
        }

        // 处理重生属性
        if (info.handler.enemy.hasSpecial(21)) {
            const field = this.state.flags
                .getOrInsert<
                    Map<string, [number, number, number][]>
                >('rebirth', new Map())
                .get();

            // 如果战斗不发生在任何地图，或者不存在坐标，那么不计入重生
            if (isNil(info.handler.context.floor) || !info.handler.locator) {
                return;
            }

            // 获取当前楼层的重生存储，并向其中添加重生标记
            const floor = field.getOrInsert(info.handler.context.floor, []);
            const { x, y } = info.handler.locator;
            floor.push([info.handler.enemy.code, x, y]);
        }
    }
}

export class EnemyChangeFloorHooks implements IHeroLocationHooks {
    /** 当前绑定到事件层的钩子控制器 */
    private layerHook: IHookController<IMapLayerHooks> | null = null;
    /** 当前楼层登记到 MapDamage 中的血网无来源伤害（键为 y * width + x） */
    private readonly lavaNetDamages: Map<
        number,
        { locator: ITileLocator; info: IMapDamageInfo }
    > = new Map();
    /** 监听 lavaDamage 标志位变更的字段钩子 */
    private lavaDamageFieldHook: IHookController<
        IFlagCommonFieldHooks<number>
    > | null = null;

    constructor(readonly state: ICoreState) {
        this.bindLavaNetReactiveHooks();
    }

    /**
     * 监听护符道具与 lavaDamage 标志位变更，实时刷新当前楼层的血网地图伤害
     */
    private bindLavaNetReactiveHooks(): void {
        if (this.state.hero.items) {
            this.state.hero.items.addHook({
                onItemCountChange: item => {
                    if (this.state.tileStore.numberToId(item) === 'amulet') {
                        this.refreshLavaNetDamages();
                    }
                }
            });
        }
        if (this.state.hero.attribute) {
            this.state.hero.attribute.addHook({
                onUpdateAttribute: name => {
                    if (name === 'mdef') {
                        this.refreshLavaNetDamages();
                    }
                }
            });
        }

        const bindField = (field: IFlagCommonField<number>) => {
            this.lavaDamageFieldHook?.unload();
            this.lavaDamageFieldHook = field.addHook({
                onSetValue: () => {
                    this.refreshLavaNetDamages();
                }
            });
        };

        const existing = this.state.flags.getField<number>('lavaDamage');
        if (existing) {
            bindField(existing);
        }

        this.state.flags.addHook({
            onClearFields: () => {
                this.lavaDamageFieldHook?.unload();
                this.lavaDamageFieldHook = null;
                this.refreshLavaNetDamages();
            },
            onDeleteField: key => {
                if (key !== 'lavaDamage') return;
                this.lavaDamageFieldHook?.unload();
                this.lavaDamageFieldHook = null;
                this.refreshLavaNetDamages();
            },
            onInsertField: (key, field) => {
                if (key !== 'lavaDamage') return;
                bindField(field as IFlagCommonField<number>);
                this.refreshLavaNetDamages();
            }
        });
    }

    /**
     * 清空当前登记到 MapDamage 中的全部血网无来源伤害
     */
    private clearLavaNetDamages(): void {
        const mapDamage = this.state.enemyContext.getMapDamage();
        if (mapDamage) {
            for (const entry of this.lavaNetDamages.values()) {
                mapDamage.deleteMapDamage(entry.locator, entry.info);
            }
        }
        this.lavaNetDamages.clear();
    }

    /**
     * 同步事件层中单个坐标的血网地图伤害
     * @param block 图块数字
     * @param x 横坐标
     * @param y 纵坐标
     * @param width 图层宽度
     */
    private syncLavaNetBlock(
        block: number,
        x: number,
        y: number,
        width: number
    ): void {
        const mapDamage = this.state.enemyContext.getMapDamage();
        if (!mapDamage) return;
        const key = y * width + x;
        const prev = this.lavaNetDamages.get(key);
        if (prev) {
            mapDamage.deleteMapDamage(prev.locator, prev.info);
            this.lavaNetDamages.delete(key);
        }
        if (block <= 0) return;
        if (this.state.tileStore.numberToId(block) !== 'lavaNet') return;
        if ((this.state.hero.items?.itemCount('amulet') ?? 0) > 0) return;
        const dmg = Math.floor(
            this.state.hero.attribute.getFinalAttribute('mdef') / 2
        );
        if (dmg <= 0) return;
        const locator: ITileLocator = { x, y };
        const info: IMapDamageInfo = {
            damage: dmg,
            type: MapDamageType.LavaNet,
            extra: {
                catch: new Set(),
                repulse: new Set()
            }
        };
        this.lavaNetDamages.set(key, { locator, info });
        mapDamage.addMapDamage(locator, info);
    }

    /**
     * 重新扫描当前楼层事件层并同步全部血网地图伤害
     */
    private refreshLavaNetDamages(): void {
        this.clearLavaNetDamages();
        const map = this.state.hero.location.map;
        const layer = map?.eventLayer;
        if (!map || !layer) return;
        if ((this.state.hero.items?.itemCount('amulet') ?? 0) > 0) return;
        const data = layer.getMapData();
        const width = layer.width;
        const height = layer.height;
        for (let y = 0; y < height; y++) {
            const rowOffset = y * width;
            for (let x = 0; x < width; x++) {
                const block = data[rowOffset + x];
                if (block <= 0) continue;
                this.syncLavaNetBlock(block, x, y, width);
            }
        }
    }

    /**
     * 处理重生属性
     * @param floor 目标楼层
     */
    private handleRebirth(map: IGameMap) {
        // 先获取指定楼层的重生标记
        const field = this.state.flags.getFieldValueDefaults<
            Map<string, [number, number, number][]>
        >('rebirth', new Map());
        const list = field.get(map.floorId);

        // 如果不存在重生，直接返回
        if (!list || list.length === 0) return;

        const event = map.eventLayer;
        // 如果不存在事件层，直接返回
        if (!event) return;

        // 把每个重生怪都放到事件层上
        for (const [tile, x, y] of list) {
            event.setBlock(tile, x, y);
        }

        // 清空重生怪列表
        list.length = 0;
    }

    /**
     * 将事件层中单个坐标的图块同步到怪物上下文与血网地图伤害
     * @param block 图块数字
     * @param x 横坐标
     * @param y 纵坐标
     * @param width 图层宽度
     */
    private syncBlock(
        block: number,
        x: number,
        y: number,
        width: number
    ): void {
        const ctx = this.state.enemyContext;
        const enemy =
            block > 0 ? this.state.enemyManager.createEnemy(block) : null;
        if (enemy) {
            ctx.setEnemyAt({ x, y }, enemy);
        } else {
            ctx.deleteEnemy({ x, y });
        }
        this.syncLavaNetBlock(block, x, y, width);
    }

    /**
     * 将目标楼层的事件层怪物与血网全量同步到怪物上下文并构建
     * @param map 目标楼层地图
     */
    private syncMap(map: IGameMap): void {
        // 先按旧尺寸清理血网登记，再调整上下文尺寸，避免索引错位残留
        this.clearLavaNetDamages();
        const ctx = this.state.enemyContext;
        ctx.setFloor(map.floorId);
        ctx.resize(map.width, map.height);

        const layer = map.eventLayer;
        if (!layer) {
            ctx.buildup();
            return;
        }

        const data = layer.getMapData();
        const width = layer.width;
        const height = layer.height;
        for (let y = 0; y < height; y++) {
            const rowOffset = y * width;
            for (let x = 0; x < width; x++) {
                const block = data[rowOffset + x];
                if (block <= 0) continue;
                const enemy = this.state.enemyManager.createEnemy(block);
                if (enemy) {
                    ctx.setEnemyAt({ x, y }, enemy);
                } else {
                    this.syncLavaNetBlock(block, x, y, width);
                }
            }
        }
        ctx.buildup();
    }

    /**
     * 监听当前楼层事件层的图块变化，实时维护怪物上下文
     * @param map 目标楼层地图
     * @param layer 事件层
     */
    private bindLayer(map: IGameMap, layer: IMapLayer): void {
        this.layerHook = layer.addHook({
            onResize: () => {
                this.syncMap(map);
            },
            onUpdateBlock: (block, x, y) => {
                this.syncBlock(block, x, y, layer.width);
                this.state.enemyContext.buildup();
            },
            onUpdateArea: (x, y, width, height) => {
                const startX = Math.max(0, x);
                const startY = Math.max(0, y);
                const endX = Math.min(layer.width, x + width);
                const endY = Math.min(layer.height, y + height);
                for (let cy = startY; cy < endY; cy++) {
                    for (let cx = startX; cx < endX; cx++) {
                        this.syncBlock(
                            layer.getBlock(cx, cy),
                            cx,
                            cy,
                            layer.width
                        );
                    }
                }
                this.state.enemyContext.buildup();
            }
        });
    }

    onSetFloor(map: IGameMap | null, silent: boolean = false): void {
        if (this.layerHook) {
            this.layerHook.unload();
            this.layerHook = null;
        }
        if (!map) {
            this.clearLavaNetDamages();
            this.state.enemyContext.setFloor(undefined);
            this.state.enemyContext.clear();
            return;
        }
        // 判断状态对象
        if (map.state !== this.state) return;

        // 处理重生，需在扫描怪物上下文前执行以纳入重生怪物；读档或重置引起的静默切层不触发重生
        if (!silent) {
            this.handleRebirth(map);
        }

        // 同步当前楼层怪物到上下文并监听后续图块变更
        this.syncMap(map);
        if (map.eventLayer) {
            this.bindLayer(map, map.eventLayer);
        }
    }
}

export class EnemyHeroAttributeHooks implements IHeroAttributeHooks<IHeroAttr> {
    constructor(readonly state: ICoreState) {}

    onUpdateAttribute(): void {
        const ctx = this.state.enemyContext;
        ctx.bindHero(this.state.hero.getAttribute());
        ctx.buildup();
    }
}
