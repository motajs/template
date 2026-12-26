import { IHookable, IHookBase, ITileLocator } from '@motajs/common';
import {
    IDataBaseExtended,
    IGameMap,
    IMapLayer,
    IReadonlyTileBase
} from '@user/data-base';
import {
    EventTrigger,
    IGameEvent,
    IGameEventStore,
    IReadonlyGameEvent
} from '@user/data-common';
import {
    AnonTokyoInterpreter,
    BuiltInFallback,
    BuiltInFunction
} from '@motajs/anon-tokyo';

export const enum BlockEventType {
    /** 普通事件类型，一般是手动触发的 */
    CommonEvent,
    /** 点事件类型 */
    PointEvent,
    /** 图块事件类型 */
    TileEvent
}

export interface IBlockEventParam {
    /** 自定义参数 */
    readonly custom: Record<string, any>;
}

export interface IBlockEventEnv extends IDataBaseExtended {
    /** 事件类型 */
    readonly type: BlockEventType;
    /** 本次事件的触发器类型 */
    readonly trigger: EventTrigger;
    /** 触发事件时玩家的位置 */
    readonly heroLocator: Readonly<ITileLocator>;
    /** 事件系统对象 */
    readonly system: IGameEventSystem;
    /** 触发事件时玩家所在的楼层 */
    readonly heroFloor: string | undefined;
    /** 触发事件时触发者的位置，有可能不存在 */
    readonly triggerLocator: Readonly<ITileLocator> | null;
    /** 触发事件的图块，有可能不存在 */
    readonly tile: IReadonlyTileBase | null;
    /** 触发事件的图层，有可能不存在 */
    readonly layer: IMapLayer | null;
    /** 触发事件的地图，有可能不存在 */
    readonly map: IGameMap | null;
}

export interface IGameEventInvocation {
    /** 事件在 `IGameEventStore` 中的 id */
    readonly id: string;
    /** 此次调用对应的真实来源环境 */
    readonly env: IBlockEventEnv;
}

export interface IReadonlyBlockEvent<R = void> extends IReadonlyGameEvent<
    IBlockEventParam,
    IBlockEventEnv,
    R
> {}

export interface IBlockEvent<R = void> extends IGameEvent<
    IBlockEventParam,
    IBlockEventEnv,
    R
> {}

export const enum EventExecuteMode {
    /** 正常顺序执行，执行完前一个后执行后一个 */
    Normal,
    /** 若事件执行过程中有任意事件返回了 `falsy` 值，立刻结束事件的运行 */
    CutIfFalsy,
    /** 若事件执行过程中有任意事件返回了 `truthy` 值，立刻结束事件的运行 */
    CutIfTruthy
}

export const enum EventReduceMode {
    /** 不对事件的返回值做折叠处理，按照执行顺序将事件返回值组成一个列表返回 */
    NoReduce,
    /**
     * 将每个事件的返回值取或后返回，如果返回值类型不是布尔值，
     * 那么按照正常短路运算符规则输出返回值，并抛出警告。
     */
    OrReduce,
    /**
     * 将每个事件的返回值取与后返回，如果返回值类型不是布尔值，
     * 那么按照正常短路运算符规则输出返回值，并抛出警告
     */
    AndReduce
}

export type EventAsyncCanceler = () => void | Promise<void>;

export interface IEventAsyncManager {
    /**
     * 获取当前仍在运行中的后台异步任务数量
     */
    size(): number;

    /**
     * 登记一个后台异步任务，任务兑现或拒绝后会自动移出登记表
     * @param task 后台任务对应的 Promise
     * @param cancel 可选的取消回调，在调用 stopAll 时触发
     * @param tag 可选任务分类标签（如 `'animate'`），供 `waitAll` 按标签过滤
     */
    track(
        task: Promise<unknown>,
        cancel?: EventAsyncCanceler,
        tag?: string
    ): void;

    /**
     * 等待所有已登记的后台异步任务全部完成
     * @param excludeTags 可选要排除等待的任务分类标签列表
     */
    waitAll(excludeTags?: readonly string[]): Promise<void>;

    /**
     * 触发全部已登记任务的取消回调并清空登记表
     */
    stopAll(): Promise<void>;
}

export interface IGameEventExecutorHooks extends IHookBase {
    /**
     * 当事件执行前触发
     * @param events 要执行的事件列表，可以直接修改此列表
     * @param param 要传递给事件的参数，可以直接修改此参数
     */
    onBeforeExecuteEvent(
        events: IGameEventInvocation[],
        param: IBlockEventParam
    ): void;

    /**
     * 当一个事件执行完毕后触发
     * @param events 执行的事件列表
     * @param param 事件的执行参数
     * @param returns 事件的执行返回值
     */
    onAfterExecuteEvent(
        events: IGameEventInvocation[],
        param: IBlockEventParam,
        returns: unknown
    ): void;
}

export interface IGameEventExecutor extends IHookable<IGameEventExecutorHooks> {
    /** 当前的执行器执行模式 */
    readonly mode: EventExecuteMode;
    /** 当前的执行器返回值折叠方式 */
    readonly reduce: EventReduceMode;
    /** 事件解释器 */
    readonly interpreter: AnonTokyoInterpreter;
    /** 当前是否存在正在执行中的事件 */
    readonly executing: boolean;

    /**
     * 设置执行器的执行模式
     * @param mode 执行模式
     */
    setMode(mode: EventExecuteMode): void;

    /**
     * 设置执行器的返回值折叠方式
     * @param reduce 折叠方式
     */
    setReduce(reduce: EventReduceMode): void;

    /**
     * 执行指定的事件列表
     * @param events 带有来源环境的事件调用列表
     * @param param 传递给事件的参数
     */
    execute<R = void>(
        events: IGameEventInvocation[],
        param: IBlockEventParam
    ): Promise<R>;

    /**
     * 中止当前正在运行中的全部事件执行流程
     */
    abortAll(): void;
}

export interface IGameEventSystem extends IDataBaseExtended {
    /** 游戏事件执行器 */
    readonly executor: IGameEventExecutor;
    /** 后台异步事件任务管理器 */
    readonly asyncManager: IEventAsyncManager;
    /** 事件系统使用的存储器 */
    readonly store: IGameEventStore | null;

    /**
     * 设置系统使用的事件存储器
     * @param store 事件存储器
     */
    useStore(store: IGameEventStore | null): void;

    /**
     * 动态注册单个事件内建函数，若同名已存在则会覆盖
     * @param func 内建函数对象
     */
    registerBuiltIn(func: BuiltInFunction<any, any>): void;

    /**
     * 批量动态注册事件内建函数，若同名已存在则会覆盖
     * @param funcs 内建函数数组
     */
    registerBuiltIns(funcs: ReadonlyArray<BuiltInFunction<any, any>>): void;

    /**
     * 注销指定名称的事件内建函数
     * @param name 内建函数名称
     */
    unregisterBuiltIn(name: string): boolean;

    /**
     * 判断指定名称的事件内建函数是否已注册
     * @param name 内建函数名称
     */
    hasBuiltIn(name: string): boolean;

    /**
     * 设置未注册事件内建函数的回退处理器，传入 null 表示关闭回退
     * @param fallback 回退处理器
     */
    setFallback(fallback: BuiltInFallback | null): void;

    /**
     * 中止所有正在执行中的事件以及已登记的后台异步任务
     */
    abortAll(): Promise<void>;

    /**
     * 收集指定图层在指定坐标下的所有事件，按照先点事件，后图块事件的顺序排序，
     * 分别对于点事件和图块事件，不论是否在动态图块上，均按照事件优先级排序。
     * @param layer 要收集的图层
     * @param trigger 要收集的触发器
     * @param x 横坐标
     * @param y 纵坐标
     */
    collectEvent(
        layer: IMapLayer,
        trigger: EventTrigger,
        x: number,
        y: number
    ): IGameEventInvocation[];
}
