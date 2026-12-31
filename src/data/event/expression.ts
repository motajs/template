import {
    Branch,
    Expression,
    Scope,
    Statement,
    StatementType,
    Value
} from '@motajs/anon-tokyo';
import { IHeroAttr } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IBlockEventEnv } from '@user/data-system';
import { dataLogger } from '../logger';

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
 * 从执行作用域中提取核心状态对象
 */
function readStateFromScope(scope: Scope): ICoreState | undefined {
    const env = scope?.env as IBlockEventEnv | undefined;
    return env?.state as ICoreState | undefined;
}

/**
 * 解析内建前缀表达式（`status:` 勇士状态、`item:` 道具数量、`flag:` 变量）
 */
function resolveBuiltInExpression(
    key: string
): EventExpressionHandler | undefined {
    if (key.startsWith('status:')) {
        const attrKey = key.slice('status:'.length);
        return scope => {
            const state = readStateFromScope(scope);
            if (!state) return undefined;
            if (attrKey === 'x') return state.hero.location?.x ?? 0;
            if (attrKey === 'y') return state.hero.location?.y ?? 0;
            if (attrKey === 'floorId')
                return state.hero.location?.floorId ?? '';
            const attr = state.hero.attribute;
            if (!attr) return undefined;
            if (typeof attr.getFinalAttribute === 'function') {
                return attr.getFinalAttribute(attrKey as keyof IHeroAttr);
            }
            return attr.getBaseAttribute(attrKey as keyof IHeroAttr);
        };
    }

    if (key.startsWith('item:')) {
        const itemKey = key.slice('item:'.length);
        return scope => {
            const state = readStateFromScope(scope);
            if (!state) return 0;
            const asNum = Number(itemKey);
            if (
                itemKey.length > 0 &&
                Number.isInteger(asNum) &&
                String(asNum) === itemKey
            ) {
                return state.hero.items.itemCount(asNum);
            }
            return state.hero.items.itemCount(itemKey);
        };
    }

    if (key.startsWith('flag:')) {
        const flagKey = key.slice('flag:'.length);
        return scope => {
            const state = readStateFromScope(scope);
            if (!state) return undefined;
            return state.flags.getFieldValue(flagKey);
        };
    }

    return undefined;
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
        const handler =
            lookupExpression(registry, raw.$expr) ??
            resolveBuiltInExpression(raw.$expr);
        if (!handler) {
            dataLogger.warn(1, raw.$expr);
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
