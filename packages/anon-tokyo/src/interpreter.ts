import { compile } from './compile';
import { Block, OPType, ExecutionNode, Scope, Statement } from './type';

export interface BuiltInFunction<
    P extends Record<string, any> = any,
    E extends Record<string, any> = any
> {
    name: string;
    save?: boolean;
    func: (parameters: P, env: E) => any;
}

export type BuiltInFallback<E extends Record<string, any> = any> = (
    name: string,
    parameters: Record<string, any>,
    env: E
) => any;

export interface LanguageFeature {
    builtInFunctions: BuiltInFunction<any, any>[];
    globalFunctions: [name: string, Block][];
    fallback?: BuiltInFallback;
}

const EXIT_SIGNAL = Symbol('EXIT');

export class AnonTokyoIterator {
    constructor(
        private readonly executable: AnonTokyoExecutable,
        private readonly parameters: Record<string, any>,
        private readonly executionContext: AnonTokyoExecutionContext
    ) {}

    private context: Record<string, any> = {};
    private current = 0;
    private returnValue: any = undefined;

    async next() {
        const op = await this.executable.execNode(
            this.current,
            {
                local: this.context,
                args: this.parameters,
                env: this.executionContext.env
            },
            () => this.executionContext.aborted
        );
        if (this.executionContext.aborted) {
            this.current = -2;
            return;
        }
        const [type] = op;
        switch (type) {
            case OPType.Move: {
                const [, next] = op;
                this.current = next;
                break;
            }
            case OPType.Call: {
                const [, name, parameters, next] = op;
                this.current = next;
                await this.executionContext.callByName(name, parameters);
                break;
            }
            case OPType.Return: {
                const [, returnValue] = op;
                this.current = -1;
                this.returnValue = returnValue;
                break;
            }
            case OPType.Exit: {
                this.current = -2;
            }
        }
    }

    async run() {
        while (this.current >= 0 && !this.executionContext.aborted) {
            await this.next();
        }
        if (this.executionContext.aborted) {
            return undefined;
        }
        if (this.current === -1) {
            return this.returnValue;
        } else if (this.current === -2) {
            return EXIT_SIGNAL;
        }
    }
}

/**
 * 执行上下文，每次执行 Executable 都会生成一个上下文，上下文被设计为可序列化的。
 */
export class AnonTokyoExecutionContext {
    private callStack: AnonTokyoIterator[] = [];
    aborted: boolean = false;

    constructor(
        public readonly env: Record<string, any>,
        private readonly interpreter: AnonTokyoInterpreter
    ) {}

    abort(): void {
        this.aborted = true;
    }

    callByName(name: string, parameters: Record<string, any>) {
        const executable = this.interpreter.getGlobalFunction(name);
        return this.call(executable, parameters);
    }

    async call(
        executable: AnonTokyoExecutable,
        parameters: Record<string, any>
    ) {
        if (this.aborted) return undefined;
        const isRoot = this.callStack.length === 0;
        if (isRoot) {
            this.interpreter.trackContext(this);
        }
        const iterator = new AnonTokyoIterator(executable, parameters, this);
        this.callStack.push(iterator);
        const res = await iterator.run();
        this.callStack.pop();
        if (isRoot) {
            this.interpreter.untrackContext(this);
        }
        return res;
    }

    dump() {}
}

/**
 * 可执行的函数
 */
export class AnonTokyoExecutable {
    constructor(
        private program: ExecutionNode[],
        private readonly interpreter: AnonTokyoInterpreter
    ) {}

    execNode(id: number, scope: Scope, isAborted?: () => boolean) {
        if (id >= this.program.length) throw id;
        return this.program[id](scope, isAborted);
    }

    /**
     * 执行函数
     * @param parameters 参数
     * @param env 环境变量，调用链中的所有函数均可见
     * @returns
     */
    async exec(
        parameters: Record<string, any>,
        env: Record<string, any>
    ): Promise<unknown> {
        const context = new AnonTokyoExecutionContext(env, this.interpreter);
        return context.call(this, parameters);
    }
}

/**
 * 解释器，可以将事件编译为 `Executable` 或者立即执行
 */
export class AnonTokyoInterpreter {
    private readonly builtInFunctionMap: Map<string, BuiltInFunction<any, any>>;
    private readonly globalFunctionMap: Map<string, AnonTokyoExecutable>;
    private readonly activeContexts: Set<AnonTokyoExecutionContext> = new Set();
    private fallback: BuiltInFallback | null;

    constructor(lang: LanguageFeature) {
        const { builtInFunctions, globalFunctions, fallback } = lang;
        this.builtInFunctionMap = new Map(
            builtInFunctions.map(e => [e.name, e])
        );
        this.fallback = fallback ?? null;
        this.globalFunctionMap = this.loadGlobalFunctions(globalFunctions);
    }

    /**
     * 动态注册单个内建函数，若同名已存在则会覆盖
     * @param func 内建函数对象
     */
    registerBuiltInFunction(func: BuiltInFunction<any, any>): void {
        this.builtInFunctionMap.set(func.name, func);
    }

    /**
     * 批量动态注册内建函数，若同名已存在则会覆盖
     * @param funcs 内建函数数组
     */
    registerBuiltInFunctions(
        funcs: ReadonlyArray<BuiltInFunction<any, any>>
    ): void {
        for (const func of funcs) {
            this.builtInFunctionMap.set(func.name, func);
        }
    }

    /**
     * 注销指定名称的内建函数
     * @param name 内建函数名称
     */
    unregisterBuiltInFunction(name: string): boolean {
        return this.builtInFunctionMap.delete(name);
    }

    /**
     * 判断指定名称的内建函数是否已注册
     * @param name 内建函数名称
     */
    hasBuiltInFunction(name: string): boolean {
        return this.builtInFunctionMap.has(name);
    }

    /**
     * 设置未注册内建函数的回退处理器，传入 null 表示关闭回退并在调用时抛错
     * @param fallback 回退处理器
     */
    setFallback(fallback: BuiltInFallback | null): void {
        this.fallback = fallback;
    }

    /**
     * 获取当前的未注册内建函数回退处理器
     */
    getFallback(): BuiltInFallback | null {
        return this.fallback;
    }

    /**
     * 登记正在运行中的根执行上下文
     * @param context 执行上下文
     */
    trackContext(context: AnonTokyoExecutionContext): void {
        this.activeContexts.add(context);
    }

    /**
     * 取消登记执行上下文
     * @param context 执行上下文
     */
    untrackContext(context: AnonTokyoExecutionContext): void {
        this.activeContexts.delete(context);
    }

    /**
     * 中止所有正在运行中的事件执行上下文
     */
    abortAll(): void {
        for (const context of this.activeContexts) {
            context.abort();
        }
        this.activeContexts.clear();
    }

    loadGlobalFunctions(globalFunctions: [name: string, Block][]) {
        return new Map<string, AnonTokyoExecutable>(
            globalFunctions.map(([name, script]) => [
                name,
                this.compile(script)
            ])
        );
    }

    getGlobalFunction(name: string) {
        const executable = this.globalFunctionMap.get(name);
        if (!executable) {
            throw `missing global function "${name}"`;
        }
        return executable;
    }

    getBuiltInFunction(name: string) {
        const func = this.builtInFunctionMap.get(name);
        if (!func) {
            throw `missing built-in function "${name}"`;
        }
        return func;
    }

    execBuiltInFunction(
        name: string,
        parameters: Record<string, any>,
        env: Record<string, any>
    ) {
        const func = this.builtInFunctionMap.get(name);
        if (func) {
            return func.func(parameters, env);
        }
        if (this.fallback) {
            return this.fallback(name, parameters, env);
        }
        throw `missing built-in function "${name}"`;
    }

    /**
     * 将指令编译为可执行的类
     * @param script
     * @returns
     */
    compile(script: Statement[]): AnonTokyoExecutable {
        const program = compile(script, (name, parameters, env) => {
            return this.execBuiltInFunction(name, parameters, env);
        });
        return new AnonTokyoExecutable(program, this);
    }

    /**
     * 直接执行一组指令
     * @param script 指令数组
     * @param parameters 参数
     * @param env 环境
     * @returns
     */
    exec(
        script: Statement[],
        parameters: Record<string, any>,
        env: Record<string, any>
    ) {
        const executable = this.compile(script);
        return executable.exec(parameters, env);
    }
}
