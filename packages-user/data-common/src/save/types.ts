export const enum SaveCompression {
    /** 不进行压缩，仅提取必要数据 */
    NoCompression,
    /** 进行小幅度压缩，以性能为主要考虑目标 */
    LowCompression,
    /** 进行大幅度压缩，以体积为主要考虑目标 */
    HighCompression
}

export interface ISaveRead<T> {
    /** 该存档的压缩等级 */
    readonly compression: SaveCompression;
    /** 该存档的数据 */
    readonly data: T;
}

export interface ISaveableContent<T> {
    /**
     * 保存对象状态，返回的对象应该经过深拷贝（即 `structuedClone`）
     * @param compression 压缩级别
     */
    saveState(compression: SaveCompression): T;

    /**
     * 读取对象状态
     * @param state 状态对象
     * @param compression 压缩级别
     */
    loadState(state: T, compression: SaveCompression): void;
}

export interface ICBOREncoder {
    /**
     * 将可存档对象序列化为 CBOR 二进制数据
     * @param state 可存档状态对象
     * @param compression 使用的压缩等级，默认使用普通存档压缩等级
     */
    toCBOR<T>(
        state: ISaveableContent<T>,
        compression?: SaveCompression
    ): Uint8Array;

    /**
     * 从 CBOR 二进制数据反序列化为存档对象；若传入 `target`，则直接调用其 `loadState` 加载
     * @param data CBOR 二进制数据
     * @param target 可选的目标可存档对象，传入后会自动调用 `target.loadState`
     */
    fromCBOR<T = ReadonlyMap<string, unknown>>(
        data: Uint8Array,
        target?: ISaveableContent<T>
    ): ISaveRead<T>;
}
