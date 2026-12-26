import { IHookable } from '@motajs/common';
import { IDataPluginDefine } from '@user/data-state';
import { ICombatWeakHandler, IMapDamageTriggerHooks } from './enemy';
import { ICoreStateReseter } from './misc';

export interface IDataMainPlugin extends IDataPluginDefine {
    /** 虚弱处理对象 */
    readonly weak: ICombatWeakHandler;
    /** 地图伤害触发事件源 */
    readonly mapDamageTrigger: IHookable<IMapDamageTriggerHooks>;
    /** 游戏状态重置对象 */
    readonly reseter: ICoreStateReseter;
}
