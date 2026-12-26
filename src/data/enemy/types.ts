import { IHookable, IHookBase, ITileLocator } from '@motajs/common';
import { IMapDamageInfo } from '@user/data-system';

export const enum MapDamageType {
    /** 未知伤害 */
    Unknown,
    /** 领域伤害 */
    Zone,
    /** 激光伤害 */
    Layer,
    /** 阻击伤害 */
    Repulse,
    /** 夹击伤害 */
    Between,
    /** 血网伤害 */
    LavaNet
}

export interface IMapDamageTriggerHooks extends IHookBase {
    /**
     * 当勇士触发地图伤害时调用（位于扣血与位移效果执行之前）
     * @param damage 本次触发的合并地图伤害信息
     * @param location 勇士当前位置
     */
    onTriggerMapDamage?(
        damage: Readonly<IMapDamageInfo>,
        location: Readonly<ITileLocator>
    ): void;
}

export interface IEnemyInitializationReturns {
    /** 虚弱处理对象 */
    readonly weak: ICombatWeakHandler;
    /** 地图伤害触发事件源 */
    readonly mapDamageTrigger: IHookable<IMapDamageTriggerHooks>;
}

export interface ICombatWeakHandler {
    /**
     * 设置当前的虚弱值
     * @param value 虚弱值
     */
    setWeakValue(value: number): void;

    /**
     * 获取当前的虚弱值
     */
    getWeakValue(): number;
}
