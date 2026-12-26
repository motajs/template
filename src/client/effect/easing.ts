import {
    cosh,
    CurveMode,
    ExcitationCurve,
    linear,
    pow,
    sec,
    sech,
    sin,
    step,
    tan,
    tanh
} from '@motajs/animate';

/** 新引擎内置曲线类型（与 `@motajs/animate` 内置曲线函数一一对应） */
export const enum CurveType {
    /** 线性曲线 */
    Linear = 'linear',
    /** 正弦曲线 */
    Sin = 'sin',
    /** 正切曲线 */
    Tan = 'tan',
    /** 正割曲线 */
    Sec = 'sec',
    /** 幂函数曲线 */
    Pow = 'pow',
    /** 双曲余弦曲线 */
    Cosh = 'cosh',
    /** 双曲正切曲线 */
    Tanh = 'tanh',
    /** 双曲正割曲线 */
    Sech = 'sech',
    /** 阶梯曲线 */
    Step = 'step'
}

/** 可序列化的曲线配置对象（便于在 JSONC 事件脚本中配置 `@motajs/animate` 曲线） */
export interface ICurveConfig {
    /** 曲线函数类型 */
    readonly type: CurveType;
    /** 曲线缓动模式（默认 `CurveMode.EaseIn`） */
    readonly mode?: CurveMode;
    /** 曲线参数：`pow` 为指数（默认 2），`cosh`/`tanh` 为比例系数（默认 2），`sech` 默认 1，`step` 为阶数（默认 4） */
    readonly param?: number;
}

/** 补间曲线输入：支持直接传入 `ExcitationCurve` 函数或可序列化配置 `ICurveConfig` */
export type CurveInput = ExcitationCurve | ICurveConfig;

/**
 * 将曲线输入解析为 `@motajs/animate` 的 `ExcitationCurve` 函数；未传时回退至线性曲线
 * @param input 曲线函数或曲线配置对象
 */
export function resolveCurve(input?: CurveInput): ExcitationCurve {
    if (!input) return linear();
    if (typeof input === 'function') return input;

    const mode = input.mode ?? CurveMode.EaseIn;
    switch (input.type) {
        case CurveType.Sin:
            return sin(mode);
        case CurveType.Tan:
            return tan(mode);
        case CurveType.Sec:
            return sec(mode);
        case CurveType.Pow:
            return pow(input.param ?? 2, mode);
        case CurveType.Cosh:
            return cosh(input.param ?? 2, mode);
        case CurveType.Tanh:
            return tanh(input.param ?? 2, mode);
        case CurveType.Sech:
            return sech(input.param ?? 1, mode);
        case CurveType.Step:
            return step(input.param ?? 4);
        case CurveType.Linear:
        default:
            return linear();
    }
}
