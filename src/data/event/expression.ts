import {
    Branch,
    Expression,
    Scope,
    Statement,
    StatementType,
    Value
} from '@motajs/anon-tokyo';
import { logger } from '@motajs/common';

/** JSONC 事件语句中的表达式引用占位对象（加载时按全局表达式表还原为 anon-tokyo Expression 函数） */
export interface IEventExpressionRef {
    /** 指向事件表达式注册表中的键名 */
    readonly $expr: string;
    /** 可选透传给表达式函数的静态参数 */
    readonly arg?: unknown;
}

/** 事件表达式函数类型（接收 anon-tokyo Scope 与可选静态参数） */
export type EventExpressionHandler = (scope: Scope, arg?: unknown) => unknown;

/** 事件表达式查找表类型 */
export type EventExpressionRegistry =
    | ReadonlyMap<string, EventExpressionHandler>
    | Readonly<Record<string, EventExpressionHandler>>;

/**
 * 判断一个 JSONC 字段值是否为事件表达式引用占位对象（`{ $expr: string, arg?: unknown }`）
 */
export function isEventExpressionRef(
    value: unknown
): value is IEventExpressionRef {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false;
    }
    const record = value as Record<string, unknown>;
    return typeof record.$expr === 'string' && record.$expr.length > 0;
}

/**
 * 从查找表中解析单个表达式函数
 */
function lookupExpression(
    registry: EventExpressionRegistry,
    key: string
): EventExpressionHandler | undefined {
    if (registry instanceof Map) {
        return registry.get(key);
    }
    return (registry as Readonly<Record<string, EventExpressionHandler>>)[key];
}

/**
 * 将 JSONC 中的表达式引用还原为 anon-tokyo `Expression` 函数；若原本已是函数则原样返回
 */
function resolveExpression(
    raw: unknown,
    registry: EventExpressionRegistry
): Expression {
    if (typeof raw === 'function') {
        return raw as Expression;
    }
    if (isEventExpressionRef(raw)) {
        const handler = lookupExpression(registry, raw.$expr);
        if (!handler) {
            logger.warn(171, raw.$expr);
            return () => undefined;
        }
        const arg = raw.arg;
        return scope => handler(scope, arg);
    }
    return () => raw;
}

/**
 * 将 JSONC 中的 `Value`（字面量或表达式引用）还原为 anon-tokyo 可执行的 `Value`
 */
function resolveValue(raw: unknown, registry: EventExpressionRegistry): Value {
    if (typeof raw === 'function') {
        return raw as Expression;
    }
    if (isEventExpressionRef(raw)) {
        return resolveExpression(raw, registry);
    }
    return raw as Value;
}

function hydrateBranch(
    branch: Branch,
    registry: EventExpressionRegistry
): Branch {
    return {
        condition: resolveExpression(branch.condition, registry),
        body: hydrateEventStatements(branch.body, registry)
    };
}

/**
 * 递归将 JSONC 事件语句中的 `{ $expr }` 表达式引用按全局表达式表还原为可执行的 `anon-tokyo` 语句列表
 * @param statements 原始事件语句列表
 * @param registry 事件表达式函数注册表
 */
export function hydrateEventStatements(
    statements: readonly Statement[],
    registry: EventExpressionRegistry
): Statement[] {
    return statements.map(stmt => {
        switch (stmt.type) {
            case StatementType.Expression:
                return {
                    ...stmt,
                    expression: resolveExpression(stmt.expression, registry)
                };
            case StatementType.Call: {
                const params: Record<string, Value> = {};
                for (const [k, v] of Object.entries(stmt.parameters)) {
                    params[k] = resolveValue(v, registry);
                }
                return {
                    ...stmt,
                    parameters: params
                };
            }
            case StatementType.Return:
                return stmt.value !== undefined
                    ? {
                          ...stmt,
                          value: resolveValue(stmt.value, registry)
                      }
                    : stmt;
            case StatementType.If:
                return {
                    ...stmt,
                    branches: stmt.branches.map(b =>
                        hydrateBranch(b, registry)
                    ),
                    otherwise: stmt.otherwise
                        ? hydrateEventStatements(stmt.otherwise, registry)
                        : undefined
                };
            case StatementType.Switch:
                return {
                    ...stmt,
                    pattern: resolveExpression(stmt.pattern, registry),
                    branches: stmt.branches.map(b =>
                        hydrateBranch(b, registry)
                    ),
                    otherwise: stmt.otherwise
                        ? hydrateEventStatements(stmt.otherwise, registry)
                        : undefined
                };
            case StatementType.Loop:
                return {
                    ...stmt,
                    initializer: stmt.initializer
                        ? resolveExpression(stmt.initializer, registry)
                        : undefined,
                    condition: stmt.condition
                        ? resolveExpression(stmt.condition, registry)
                        : undefined,
                    iterator: stmt.iterator
                        ? resolveExpression(stmt.iterator, registry)
                        : undefined,
                    body: hydrateEventStatements(stmt.body, registry)
                };
            default:
                return stmt;
        }
    });
}
