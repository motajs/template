import { IHookable, IHookBase } from '@motajs/common';
import { ISaveableContent } from '../save';

/** 录像指令码，数值属于录像格式的一部分 */
export const enum ReplayCode {
    /** 向上移动一步 */
    Up,
    /** 向右移动一步 */
    Right,
    /** 向下移动一步 */
    Down,
    /** 向左移动一步 */
    Left,
    /** 自动寻路瞬移至目标点 */
    Teleport,
    /** 使用道具 */
    UseItem,
    /** 装备物品 */
    Equip,
    /** 卸下装备 */
    Unequip,
    /** 轻按拾取面前道具 */
    Pick,
    /** 被动：事件选择框选项 */
    Choice,
    /** 被动：事件确认框选择 */
    Confirm,
    /** 被动：事件输入框输入 */
    Input,
    /** 被动：事件等待交互结果 */
    Wait,
    /** 被动：商店购入道具 */
    ShopBuy,
    /** 被动：商店售出道具 */
    ShopSell,
    /** 主动：楼层传送器传送到指定楼层 */
    Fly,
    /** 主动：从快捷商店入口触发公共事件商店 */
    QuickShop,
    /** 主动：原地转向（改变勇士朝向） */
    Turn,
    /** 被动：自动寻路经过楼梯/传送门时跳过切层 */
    IgnoreChangeFloor
}

export const enum ReplayCommandType {
    /** 主动录像，即录像指令本身会执行某些操作 */
    Active,
    /** 被动录像，即外部通过 `IReplaySandbox.getPassive` 获取本步录像的参数，由外部进行后续操作 */
    Passive
}

export const enum ReplayCommandResult {
    /** 录像步执行成功 */
    Success,
    /** 录像步执行失败 */
    Failed,
    /** 录像步执行失败，但可以被忽略，继续执行后续录像。会在控制台输出信息。 */
    Ignored
}

export type ReplayParamValue = number | string | boolean | bigint;

export interface IReplayStepHandler {
    /** 当前步的指令标识 */
    readonly command: number;
    /** 当前步的参数列表 */
    readonly params: readonly ReplayParamValue[];
    /** 当前步在录像中的索引 */
    readonly index: number;
}

export interface IReplayPassiveHandler {
    /** 录像步信息 */
    readonly step: IReplayStepHandler;

    /**
     * 本被动录像步执行完毕，进入下一个录像步
     * @param status 被动录像步执行情况
     */
    next(status: ReplayCommandResult): Promise<void>;
}

export interface IReplayCommand {
    /** 录像类型，是主动录像还是被动录像 */
    readonly type: ReplayCommandType;

    /**
     * 执行当前录像步对应的操作逻辑
     * @param step 当前录像步信息
     * @returns 当此录像步执行完毕时兑现的 `Promise`，兑现值表示此录像步的执行情况
     */
    execute(step: IReplayStepHandler): Promise<ReplayCommandResult>;

    /**
     * 若上一步是当前录像指令，而下一步不是，触发此函数，一般用于连续步骤的后处理
     * @returns 当此后处理执行完毕时兑现的 `Promise`，兑现值表示是否执行成功
     */
    finalize?(): Promise<ReplayCommandResult>;
}

export interface IReplaySandboxHooks extends IHookBase {
    /**
     * 当录像沙箱将某一步录像操作执行完毕后触发
     * @param step 当前录像步信息
     */
    onStep?(step: IReplayStepHandler): Promise<void>;

    /**
     * 当设置播放速度时触发
     * @param speed 播放速度
     */
    onSpeedSet?(speed: number): void;

    /**
     * 当开始播放时触发
     */
    onStartReplay?(): void;

    /**
     * 当停止播放时触发
     */
    onStopReplay?(): void;

    /**
     * 当请求暂停播放时立即触发（可用于即刻打断步间视觉等待）
     */
    onPauseRequest?(): void;

    /**
     * 当暂停播放时触发
     */
    onPauseReplay?(): void;

    /**
     * 当继续播放时触发
     */
    onResumeReplay?(): void;

    /**
     * 当录像自然播完全部步骤结束时触发
     * @param result 本次播放运行结果
     */
    onCompleteReplay?(result: IReplayRunResult): void;

    /**
     * 当录像播放遇到失败步骤并暂停时触发
     * @param result 本次播放运行结果（含失败步信息）
     */
    onReplayError?(result: IReplayRunResult): void;
}

export interface IReplayArraySnapshot {
    /** 录像步数 */
    readonly length: number;
    /** 指令码位宽 */
    readonly commandWidth: number;
    /** 指令数组缓冲区 */
    readonly commandArray: ArrayBuffer;
    /** 参数数组缓冲区 */
    readonly paramArray: ArrayBuffer;
}

export interface IReplayRunResult {
    /** 是否完整执行至目标位置或录像末尾且未发生失败 */
    readonly ok: boolean;
    /** 执行结束时累计已完成的录像步索引 */
    readonly replayed: number;
    /** 录像总步数 */
    readonly total: number;
    /** 执行失败时对应的失败录像步，无失败时为 `null` */
    readonly failedStep: IReplayStepHandler | null;
    /** 是否因外部暂停或停止而提前结束 */
    readonly interrupted: boolean;
}

export interface IReplaySandbox extends IHookable<IReplaySandboxHooks> {
    /** 是否处于暂停状态 */
    readonly pausing: boolean;
    /** 是否已发出暂停请求且正等待当前步收尾 */
    readonly pausePending: boolean;
    /** 当前录像是否已经播放完毕 */
    readonly ended: boolean;
    /** 播放倍率，1 为正常速度 */
    readonly speed: number;
    /** 当前是否正在播放，当调用 `play` 后，调用 `stop` 前，此值会是 `true` */
    readonly playing: boolean;
    /** 播放完毕时是否自动停止并释放沙箱；为 `false` 时在末尾暂停并触发 `onCompleteReplay` */
    readonly autoStopOnComplete: boolean;
    /** 播放沙盒使用的录像数组 */
    readonly route: IReplayArray;

    /**
     * 获取被动录像参数。如果下一步是被动录像，那么获取其参数，如果不是，返回 `null`。
     * 当调用 `IReplayPassiveHandler` 后，才会进入下一个录像步，否则多次调用 `getPassive`，会得到相同的结果。
     */
    getPassive(): IReplayPassiveHandler | null;

    /**
     * 无副作用窥视下一步待执行的被动录像步；若下一步不存在或为主动录像步则返回 `null`（不输出错误日志）
     */
    peekPassive(): IReplayStepHandler | null;

    /**
     * 设置播放倍率
     * @param speed 播放倍率
     */
    setSpeed(speed: number): void;

    /**
     * 获取已经播放过的录像步数量，不包括当前正在播放的录像步
     */
    getReplayed(): number;

    /**
     * 获取当前尚未播放的剩余录像切片；若已全部播放完则返回 `null`
     */
    getRemainingSlice(): IReplayArraySnapshot | null;

    /**
     * 获取最近一次运行的结果摘要
     */
    getResult(): IReplayRunResult | null;

    /**
     * 在正式启动回放循环前运行初始化流程（如开局事件、难度事件与初始楼层 `firstArrive`），
     * 期间允许被动交互指令（`Choice` / `Confirm` / `Input` / `Wait`）按顺序从录像头部消费。
     * @param task 需要执行的异步初始化回调
     * @returns 初始化期间未发生被动录像失败则返回 `true`
     */
    runInit(task: () => Promise<void>): Promise<boolean>;

    /**
     * 开始连续播放
     */
    play(): void;

    /**
     * 持续播放直至达到指定步数后暂停，返回本次运行的执行结果
     * @param targetIndex 目标已播放步数
     */
    playTo(targetIndex: number): Promise<IReplayRunResult>;

    /**
     * 持续播放直至录像结束、失败或被外部中断，返回运行结果
     */
    runToEnd(): Promise<IReplayRunResult>;

    /**
     * 暂停播放
     */
    pause(): Promise<void>;

    /**
     * 从暂停状态恢复播放
     */
    resume(): void;

    /**
     * 终止播放，恢复为正常游戏状态
     */
    stop(): Promise<void>;

    /**
     * 单步播放一步，返回的 Promise 在该步渲染完成后兑现
     * @returns 当前步的播放结果
     */
    step(): Promise<boolean>;
}

export interface IStateReseter {
    /**
     * 在录像播放时，需要将游戏状态重置为初始状态或指定存档状态，此方法用于执行此重置操作。
     * @param save 可选，已加载的存档数据，不传则重置为初始状态
     */
    reset(save?: Map<string, unknown>): void;
}

export const enum ReplayCommandWidth {
    /** 1 字节宽度，支持 0-255 的指令 ID */
    Uint8 = 1,
    /** 2 字节宽度，支持 0-65535 的指令 ID */
    Uint16 = 2
}

export interface IReplayReadStream {
    /** 已经读取过的录像步数量，即上一次调用 `read` 时读取的录像步索引 */
    index: number;
    /** 录像总步数 */
    length: number;
    /** 当前录像读取流是否已经过期，当有录像被修改时此值会变为 true */
    expired: boolean;

    /**
     * 读取当前指针位置的录像步，并将录像指针推进到下一步，超出录像长度时返回 `null`
     */
    read(): IReplayStepHandler | null;

    /**
     * 摧毁此读取流，当不再使用此录像读取流时必须调用
     */
    destroy(): void;
}

export interface IReplayArrayConfig {
    /** 初始指令数组长度，以指令数量为单位 */
    initCommandLength: number;
    /** 初始参数数组长度，以字节为单位 */
    initParamLength: number;
    /** 指令数组扩容乘数 */
    commandExpandMultiplier: number;
    /** 参数数组扩容乘数 */
    paramExpandMultiplier: number;
    /** 录像指令码位宽 */
    commandWidth: ReplayCommandWidth;
    /** 指令最大长度，即最多有多少个录像步 */
    commandMaxLength: number;
    /** 参数数组最大长度 */
    paramMaxLength: number;
}

export interface IReplayArray {
    /** 录像中的总步数 */
    readonly length: number;
    /** 录像的指令码宽度 */
    readonly commandWidth: ReplayCommandWidth;

    /**
     * 向录像末尾追加一条录像步
     * @param command 指令标识
     * @param params 参数列表
     */
    add(command: number, params: ReplayParamValue[]): void;

    /**
     * 在指定索引处插入一条录像步，后续录像会自动后移。
     * 索引可传当前总步数，此时等同于在末尾追加一条录像步。
     * 索引越界时不会产生任何修改，并触发告警码 179。
     * 由于此操作会涉及大量的内存迁移，耗时较长，因此不建议频繁调用。
     * @param index 插入位置，合法区间为 `[0, length]`
     * @param command 指令标识
     * @param params 参数列表
     */
    insert(index: number, command: number, params: ReplayParamValue[]): void;

    /**
     * 删除指定索引处的录像步，此行为不会产生空槽。
     * 索引越界时不会产生任何修改，并触发告警码 179。
     * 由于此操作会涉及大量的内存迁移，耗时较长，因此不建议频繁调用。
     * @param index 要删除的步索引，合法区间为 `[0, length)`
     */
    delete(index: number): void;

    /**
     * 修改指定索引处的录像步。新的参数列表允许与原有参数编码长度不同，
     * 此情形下其后所有录像步的参数起始索引会同步平移。
     * 索引越界时不会产生任何修改，并触发告警码 179。
     * 由于此操作会涉及大量的内存迁移，耗时较长，因此不建议频繁调用。
     * @param index 要修改的步索引，合法区间为 `[0, length)`
     * @param command 新的指令标识
     * @param params 新的参数列表
     */
    set(index: number, command: number, params: ReplayParamValue[]): void;

    /**
     * 读取指定索引处的录像步。该操作极为缓慢，如果不是为了指定要读取的索引，不建议频繁调用此方法。
     * @param index 步索引
     */
    get(index: number): IReplayStepHandler;

    /**
     * 读取末尾一条录像步；录像为空时返回 `null`
     */
    peekLast(): IReplayStepHandler | null;

    /**
     * 弹出并删除末尾一条录像步；录像为空或当前处于禁用态时返回 `null`
     */
    pop(): IReplayStepHandler | null;

    /**
     * 按步索引区间 `[start, end)` 直接切片导出独立的二进制快照，不修改原录像数组
     * @param start 起始步索引（含），默认为 0
     * @param end 结束步索引（不含），默认为当前总长度
     */
    slice(start?: number, end?: number): IReplayArraySnapshot;

    /**
     * 创建一个流式读取器，用于顺序播放
     * @param startIndex 起始步索引，默认为 0
     */
    createReadStream(startIndex?: number): Readonly<IReplayReadStream>;

    /**
     * 变更所有已写入指令的编码宽度
     * @param width 新的指令码宽度
     */
    setCommandWidth(width: ReplayCommandWidth): void;

    /**
     * 获取指令数组，为内部存储的直接引用
     */
    getCommandArray(): ArrayBuffer;

    /**
     * 获取参数数组，为内部存储的直接引用。参数类型列表：
     *
     * - 0: boolean
     * - 1: int8
     * - 2: int16
     * - 3: int32
     * - 4: 非负 int64
     * - 5: 负 int64
     * - 6: float
     * - 7: 非负 bigint
     * - 8: 负 bigint
     * - 9: string
     * - 32 ~ 255: n - 32 长度的字符串
     *
     * 参数类型码表遵循只增不改的约定：新语义必须分配新的类型码，禁止复用既有类型码。
     */
    getParamArray(): ArrayBuffer;

    /**
     * 重建索引数组，索引数组用于存储每个指令的参数起始索引，速度非常慢，一般情况下不需要手动调用此接口
     */
    rebuildIndexArray(): void;

    /**
     * 直接设置录像数组
     * @param commandWidth 指令位宽
     * @param commandBuffer 指令数组缓冲区
     * @param paramBuffer 参数数组缓冲区
     * @param length 录像长度
     */
    setReplayArray(
        commandWidth: ReplayCommandWidth,
        commandBuffer: ArrayBuffer,
        paramBuffer: ArrayBuffer,
        length: number
    ): void;

    /**
     * 暂时禁用录像记录功能，之后的任何记录将不会生效，
     * 一般用于在被动触发的函数中调用会记录录像的方法时临时禁用录像记录
     */
    disable(): void;

    /**
     * 将录像记录功能从禁用状态恢复为上一个禁用状态。
     * 具体来说，每次调用 `disable` 时都会使得录像禁用层数加一，此方法可以使其减一，直到减为 0。
     * 这么做的目的是为了防止嵌套禁用调用时出现下层启用后上层意外记录录像的问题。
     */
    revert(): void;

    /**
     * 清空录像记录的 `disable` 记录，直接跳出所有的 `disable` 层
     */
    clearDisableFlag(): void;
}

export interface IReplaySystemHooks extends IHookBase {
    /**
     * 当创建新的录像沙盒时触发
     * @param sandbox 创建的录像沙盒
     */
    onCreateSandbox?(sandbox: IReplaySandbox): void;

    /**
     * 当释放当前正在使用的录像沙盒时触发
     */
    onReleaseSandbox?(): void;

    /**
     * 当录像系统记录新指令时触发
     * @param command 指令标识
     * @param index 新记录的指令的索引
     * @param params 指令对应的参数
     */
    onRecordCommand?(
        command: number,
        index: number,
        params: ReplayParamValue[]
    ): void;
}

export interface IReplaySandboxConfig {
    /** 录像播放沙箱使用的录像数组 */
    route: IReplayArray;
    /** 录像播放前进行的状态重置使用的状态重置对象 */
    reseter: IStateReseter;
    /** 录像播放的起始索引，默认为 0 */
    startIndex?: number;
    /** 初始化使用的存档对象 */
    save?: Map<string, unknown>;
    /** 播完全部录像步时是否自动停止并释放沙箱，默认 `true` */
    autoStopOnComplete?: boolean;
    /** 遇到未被主动步消费的孤立被动录像步时是否忽略并跳过，默认 `false`（直接判定失败） */
    ignoreOrphanPassive?: boolean;
}

export interface IReplayMetadata {
    /** 所属游戏/魔塔唯一标识（来自 `core.name`） */
    readonly name?: string;
    /** 所属游戏/魔塔版本（来自 `core.version`） */
    readonly version?: string;
    /** 录像开局时选择的难度标识（对应 `core.levelChoose` 中的 `name`） */
    readonly hard?: string;
    /** 开局确定的 32 位初始随机种子 */
    readonly seed?: number;
    /** 可扩展的自定义确定性开局参数 */
    readonly extra?: Readonly<Record<string, unknown>>;
}

export interface IReplaySystemSave {
    /** 录像长度 */
    readonly length: number;
    /** 当前录像使用的指令码宽度 */
    readonly commandWidth: number;

    /**
     * 指令数组，在 Uint8 位宽下，两个字节为一组，第一个字节为参数数量，第二个字节为指令标识。
     * 在 Uint16 位宽下，三个字节为一组，第一个字节为参数数量，后两个字节组成的 uint16 为指令标识。
     */
    readonly commandArray: ArrayBuffer;
    /**
     * 参数数组，由参数类型和参数值组成。参数类型占据一个字节，参数值根据类型不同占据不同的字节。
     * 参数类型列表（包含参数类型字节）：
     *
     * - 0: boolean   --- 2 Byte
     * - 1: int8      --- 2 Byte
     * - 2: int16     --- 3 Byte
     * - 3: int32     --- 5 Byte
     * - 4: int64     --- 9 Byte
     * - 5: 负 int64  --- 9 Byte
     * - 6: float     --- 9 Byte
     * - 7: bigint    --- n + 2 Byte, 其中 n 是 bigint 的字节数
     * - 8: 负 bigint --- n + 2 Byte, 其中 n 是 bigint 的字节数
     * - 9: string    --- n + 5 Byte, 其中 n 是字符串编码后的字节数
     * - 32 ~ 255: n - 32 长度的字符串 --- n + 1 Byte, 其中 n 是字符串编码后的字节数
     *
     * 参数类型码表遵循只增不改的约定：新语义必须分配新的类型码，禁止复用既有类型码。
     * 历史上 5/6/7/8 与短字符串基址曾发生一次性重新分配，且项目未发布，
     * 因此本存档不承诺能被新版本读回由旧格式写出的录像。
     */
    readonly paramArray: ArrayBuffer;
    /** 存档时若正处于录像回放中，记录当前已播放到的录像步索引（兼容旧字段） */
    readonly replayIndex?: number;
    /** 存档时若正处于录像回放中且尚有未播放尾段，记录剩余未播放录像切片 */
    readonly remaining?: IReplayArraySnapshot;
    /** 录像开局时选择的难度标识（对应 `core.levelChoose` 中的 `name`） */
    readonly hard?: string;
    /** 录像开局的确定性初始元信息（包含游戏名、版本、难度、初始种子与扩展参数） */
    readonly meta?: IReplayMetadata;
}

export interface IReplaySystem
    extends IHookable<IReplaySystemHooks>, ISaveableContent<IReplaySystemSave> {
    /** 当前是否处在录像播放状态 */
    readonly replaying: boolean;
    /** 当前正在播放的录像沙箱实例 */
    readonly sandbox: IReplaySandbox | null;
    /** 当前的录像操作器，用于直接操作或读取录像数据 */
    readonly array: IReplayArray;
    /** 当前录像回放到的步索引，仅在录像回放中或刚读入回放中存档时有值 */
    readonly replayIndex: number | undefined;

    /**
     * 获取当前录像关联的确定性开局元信息快照
     */
    getMeta(): Readonly<IReplayMetadata>;

    /**
     * 设置当前录像关联的确定性开局元信息（随存档与独立录像文件一并持久化）
     * @param meta 开局元信息
     */
    setMeta(meta: Readonly<IReplayMetadata>): void;

    /**
     * 注册一个录像命令
     * @param code 命令的唯一标识
     * @param command 命令对应的执行对象
     */
    registerCommand(code: number, command: IReplayCommand): void;

    /**
     * 根据录像命令标识符获取命令对象
     * @param code 命令标识符
     */
    getCommand(code: number): IReplayCommand | null;

    /**
     * 向录像末尾追加一条录像步
     * @param code 命令标识
     * @param params 可变数量的录像参数
     */
    record(code: number, ...params: ReplayParamValue[]): void;

    /**
     * 创建一个录像播放沙箱
     * @param config 录像播放沙箱的配置对象
     */
    createReplaySandbox(config: Readonly<IReplaySandboxConfig>): IReplaySandbox;

    /**
     * 释放当前活跃的沙箱
     */
    releaseSandbox(): void;

    /**
     * 暂时禁用录像记录功能，之后的任何记录将不会生效，
     * 一般用于在被动触发的函数中调用会记录录像的方法时临时禁用录像记录
     */
    disable(): void;

    /**
     * 将录像记录功能从禁用状态恢复为上一个禁用状态。
     * 具体来说，每次调用 `disable` 时都会使得录像禁用层数加一，此方法可以使其减一，直到减为 0。
     * 这么做的目的是为了防止嵌套禁用调用时出现下层启用后上层意外记录录像的问题。
     */
    revert(): void;
}
