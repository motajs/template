import { IFaceManager, IRoleFaceBinder } from './common';
import {
    IEnemyStore,
    IGameEventStore,
    IItemStore,
    IMapStore,
    ITileStore
} from './store';
import { IReplaySystem } from './replay';
import { IEnemyView } from '@user/data-system';
import { IHookable, IHookBase } from '@motajs/common';
import { ICBOREncoder } from './save';

export interface IEnemyAttr {
    /** 怪物名称 */
    name: string;
    /** 怪物生命值 */
    hp: number;
    /** 怪物攻击力 */
    atk: number;
    /** 怪物防御力 */
    def: number;
    /** 怪物金币 */
    money: number;
    /** 怪物经验值 */
    exp: number;
    /** 怪物加点量 */
    point: number;
    /** 支援来源怪物坐标索引列表 */
    guard: Set<IEnemyView<IEnemyAttr>>;
}

export interface IHeroAttr {
    /** 勇士名称 */
    name: string;
    /** 勇士等级 */
    level: number;
    /** 勇士生命值 */
    hp: number;
    /** 勇士生命值上限 */
    hpmax: number;
    /** 勇士攻击力 */
    atk: number;
    /** 勇士防御力 */
    def: number;
    /** 勇士护盾 */
    mdef: number;
    /** 勇士魔法值 */
    mana: number;
    /** 勇士魔法上限 */
    manamax: number;
    /** 勇士拥有的金币 */
    money: number;
    /** 勇士拥有的经验 */
    exp: number;
}

export interface IDataCommonHooks extends IHookBase {
    /**
     * 进行一次提示的渲染
     * @param tip 提示内容
     * @param icon 提示图标
     */
    onTip?(tip: string, icon?: number): void;
}

export interface IDataCommon extends IHookable<IDataCommonHooks> {
    /** 图块定义存储 */
    readonly tileStore: ITileStore;
    /** 道具定义存储 */
    readonly itemStore: IItemStore<IHeroAttr>;
    /** 地图定义存储 */
    readonly mapStore: IMapStore;
    /** 游戏事件存储 */
    readonly eventStore: IGameEventStore;
    /** 怪物定义存储 */
    readonly enemyStore: IEnemyStore<IEnemyAttr>;
    /** 朝向绑定 */
    readonly roleFace: IRoleFaceBinder;
    /** 朝向管理 */
    readonly faceManager: IFaceManager;
    /** 录像系统 */
    readonly replaySystem: IReplaySystem;
    /** 存档序列化与反序列化系统 */
    readonly cbor: ICBOREncoder;

    /**
     * 通知渲染端进行一次提示渲染
     * @param tip 提示文本
     * @param icon 提示图标
     */
    emitTip(tip: string, icon?: number): void;
}

export interface IDataCommonExtended {
    /** 当前对象对应的公共层对象（Layer 0 对象） */
    readonly state: IDataCommon;
}
