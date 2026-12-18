import { IDataPluginDefine } from '@user/data-state';
import { ICombatWeakHandler } from './enemy';
import { ICoreStateReseter } from './misc';

export interface IDataMainPlugin extends IDataPluginDefine {
    /** 虚弱处理对象 */
    readonly weak: ICombatWeakHandler;
    /** 游戏状态重置对象 */
    readonly reseter: ICoreStateReseter;
}
