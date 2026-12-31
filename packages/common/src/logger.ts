import logInfo from './logger.json';

export const enum LogLevel {
    /** 输出所有，包括日志 */
    LOG,
    /** 报错、严重警告和警告 */
    WARNING,
    /** 仅报错 */
    ERROR
}

export type LogCode = number | string;

export interface ILoggerMessages {
    /** 错误码消息模板表 */
    readonly error?: Readonly<Record<LogCode, string>>;
    /** 警告码消息模板表 */
    readonly warn?: Readonly<Record<LogCode, string>>;
}

export interface ILoggerRecord {
    /** 产生该日志的模块命名空间 */
    readonly scope: string;
    /** 日志级别 */
    readonly level: LogLevel;
    /** 错误或警告码（普通 log 为 undefined） */
    readonly code?: LogCode;
    /** 插值后的完整日志消息 */
    readonly message: string;
    /** 对应的文档锚点链接（仅错误和警告） */
    readonly docUrl?: string;
}

export interface LoggerCatchInfo {
    /** 产生该日志的模块命名空间 */
    readonly scope: string;
    /** 错误或警告码 */
    readonly code?: LogCode;
    /** 日志级别 */
    readonly level: LogLevel;
    /** 插值后的日志消息 */
    readonly message: string;
}

export interface LoggerCatchReturns<T> {
    /** 被捕获函数的返回值 */
    readonly ret: T;
    /** 期间捕获到的全部日志条目 */
    readonly info: LoggerCatchInfo[];
}

export type LoggerSink = (record: Readonly<ILoggerRecord>) => void;

export interface IScopedLogger {
    /** 模块命名空间标识 */
    readonly scope: string;
    /** 当前模块注册的消息模板表 */
    readonly info: Readonly<ILoggerMessages>;

    /**
     * 输出报错信息
     * @param code 模块内唯一的错误代码
     * @param params 模板占位符参数
     */
    error(code: LogCode, ...params: string[]): void;

    /**
     * 输出警告信息
     * @param code 模块内唯一的警告代码
     * @param params 模板占位符参数
     */
    warn(code: LogCode, ...params: string[]): void;

    /**
     * 输出普通日志
     * @param text 日志信息
     */
    log(text: string): void;
}

const nums = new Set('1234567890');

/**
 * 构建指向对应模块错误/警告码文档的锚点链接
 */
function buildDocUrl(
    scope: string,
    kind: 'error' | 'warn',
    code: LogCode
): string {
    const origin = typeof location === 'undefined' ? '' : location.origin;
    const safeScope = encodeURIComponent(scope);
    const safeCode = encodeURIComponent(String(code));
    return `${origin}/_docs/logger/${safeScope}.html#${kind}-${safeCode}`;
}

class ScopedLogger implements IScopedLogger {
    constructor(
        private readonly hub: Logger,
        public readonly scope: string,
        public readonly info: Readonly<ILoggerMessages>
    ) {}

    error(code: LogCode, ...params: string[]): void {
        this.hub.emitScoped(this.scope, this.info, 'error', code, params);
    }

    warn(code: LogCode, ...params: string[]): void {
        this.hub.emitScoped(this.scope, this.info, 'warn', code, params);
    }

    log(text: string): void {
        this.hub.emitLog(this.scope, text);
    }
}

export class Logger implements IScopedLogger {
    readonly scope: string = 'common';
    enabled: boolean = true;

    private catching: boolean = false;
    private catchedInfo: LoggerCatchInfo[] = [];
    private catchStack: LoggerCatchInfo[][] = [];

    private readonly scopes: Map<string, IScopedLogger> = new Map();
    private readonly sinks: Set<LoggerSink> = new Set();

    constructor(
        public readonly level: LogLevel,
        public readonly info: Readonly<ILoggerMessages>
    ) {
        this.scopes.set(this.scope, this);
    }

    private parseInfo(text: string, params: readonly string[]): string {
        let pointer = -1;
        let str = '';

        let inParam = false;
        let paramNum = '';
        while (++pointer < text.length) {
            const char = text[pointer];
            const next = text[pointer + 1];

            if (char === '\\' && next === '$') {
                str += '$';
                pointer++;
                continue;
            }

            if (char === '$' && nums.has(next)) {
                inParam = true;
                continue;
            }

            if (inParam) {
                if (nums.has(char)) {
                    paramNum += char;
                }
                if (!nums.has(next)) {
                    inParam = false;
                    const num = Number(paramNum);
                    paramNum = '';
                    str += params[num - 1] ?? '[not delivered]';
                }
                continue;
            }

            str += char;
        }

        return str;
    }

    private notifySinks(record: Readonly<ILoggerRecord>): void {
        for (const sink of this.sinks) {
            sink(record);
        }
    }

    /**
     * 为独立模块创建并注册命名空间子 Logger
     * @param scope 模块命名空间（如 `'render'`、`'data-common'`）
     * @param messages 该模块自持的错误/警告消息表
     */
    createScope(
        scope: string,
        messages: Readonly<ILoggerMessages>
    ): IScopedLogger {
        const scoped = new ScopedLogger(this, scope, messages);
        this.scopes.set(scope, scoped);
        return scoped;
    }

    /**
     * 按命名空间获取已注册的子 Logger
     */
    getScope(scope: string): IScopedLogger | undefined {
        return this.scopes.get(scope);
    }

    /**
     * 列出当前已注册的全部日志命名空间
     */
    listScopes(): readonly string[] {
        return [...this.scopes.keys()];
    }

    /**
     * 注册自定义日志输出目标（例如浏览器右下角错误提示浮层），返回取消订阅函数
     */
    addSink(sink: LoggerSink): () => void {
        this.sinks.add(sink);
        return () => {
            this.sinks.delete(sink);
        };
    }

    /**
     * 移除已注册的日志输出目标
     */
    removeSink(sink: LoggerSink): void {
        this.sinks.delete(sink);
    }

    /**
     * 由子 Logger 或根 Logger 统一触发错误/警告输出
     */
    emitScoped(
        scope: string,
        messages: Readonly<ILoggerMessages>,
        kind: 'error' | 'warn',
        code: LogCode,
        params: readonly string[]
    ): void {
        const table = kind === 'error' ? messages.error : messages.warn;
        const template = table?.[code];
        if (!template) {
            if (scope === 'common' && kind === 'error' && code === 1) {
                return;
            }
            this.error(1, kind, scope, String(code));
            return;
        }

        const level = kind === 'error' ? LogLevel.ERROR : LogLevel.WARNING;
        const text = this.parseInfo(template, params);
        if (this.catching) {
            this.catchedInfo.push({
                scope,
                level,
                message: text,
                code
            });
        }
        if (this.level <= level && this.enabled) {
            const docUrl = buildDocUrl(scope, kind, code);
            const record: ILoggerRecord = {
                scope,
                level,
                code,
                message: text,
                docUrl
            };
            this.notifySinks(record);
            if (kind === 'error') {
                console.error(`[ERROR ${scope}:${code}] ${text} See ${docUrl}`);
            } else {
                console.warn(
                    `[WARNING ${scope}:${code}] ${text} See ${docUrl}`
                );
            }
        }
    }

    /**
     * 由子 Logger 或根 Logger 统一触发普通日志输出
     */
    emitLog(scope: string, text: string): void {
        if (this.catching) {
            this.catchedInfo.push({
                scope,
                level: LogLevel.LOG,
                message: text
            });
        }
        if (this.level <= LogLevel.LOG && this.enabled) {
            const record: ILoggerRecord = {
                scope,
                level: LogLevel.LOG,
                message: text
            };
            this.notifySinks(record);
            console.log(`[LOG] ${text}`);
        }
    }

    /**
     * 输出报错信息
     * @param code 错误代码，每个错误都应当使用唯一的错误代码
     * @param params 参数
     */
    error(code: LogCode, ...params: string[]): void {
        this.emitScoped(this.scope, this.info, 'error', code, params);
    }

    /**
     * 输出警告信息
     * @param code 警告代码
     * @param params 参数
     */
    warn(code: LogCode, ...params: string[]): void {
        this.emitScoped(this.scope, this.info, 'warn', code, params);
    }

    /**
     * 输出日志
     * @param text 日志信息
     */
    log(text: string): void {
        this.emitLog(this.scope, text);
    }

    catch<T>(fn: () => T): LoggerCatchReturns<T> {
        const before = this.enabled;
        const bucket: LoggerCatchInfo[] = [];
        this.catchedInfo = bucket;
        this.catchStack.push(bucket);
        this.disable();
        this.catching = true;
        const ret = fn();
        this.catchStack.pop();
        const last = this.catchStack.at(-1);
        this.catchedInfo = last ?? [];
        this.catching = this.catchStack.length > 0;
        if (before) this.enable();

        return { ret, info: bucket };
    }

    disable(): void {
        this.enabled = false;
    }

    enable(): void {
        this.enabled = true;
    }
}

export const logger = new Logger(LogLevel.LOG, logInfo);

/**
 * 为模块创建并侧载一个命名空间子 Logger
 * @param scope 模块命名空间（如 `'render'`、`'data-common'`、`'my-plugin'`）
 * @param messages 模块自持的错误/警告消息表
 */
export function createLogger(
    scope: string,
    messages: Readonly<ILoggerMessages>
): IScopedLogger {
    return logger.createScope(scope, messages);
}
