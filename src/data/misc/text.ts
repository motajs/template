import { IHeroAttr, IItemRawData } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { isNil } from 'lodash-es';

/** 文本占位符命名空间处理器 */
export type TextPlaceholderHandler = (
    key: string,
    state: ICoreState
) => unknown;

/** 全局文本函数表条目 */
export type TextFunctionHandler = (state: ICoreState, arg?: string) => unknown;

/** 文本占位符命名空间注册表 */
const placeholderRegistry = new Map<string, TextPlaceholderHandler>();
/** 全局文本函数注册表（供 `${fn:name}` 与 `${fn:name:arg}` 调用） */
const textFunctionRegistry = new Map<string, TextFunctionHandler>();

/**
 * 解析 `hero` 命名空间：支持勇士最终属性名以及 `x`、`y`、`floorId`
 */
function resolveHeroPlaceholder(key: string, state: ICoreState): unknown {
    if (key === 'x') return state.hero.location?.x ?? 0;
    if (key === 'y') return state.hero.location?.y ?? 0;
    if (key === 'floorId') return state.hero.location?.floorId ?? '';
    const attr = state.hero.attribute;
    if (!attr) return '';
    return attr.getFinalAttribute(key as keyof IHeroAttr);
}

/**
 * 解析 `item` 命名空间：按图块 id 或数字查询勇士持有数量
 */
function resolveItemPlaceholder(key: string, state: ICoreState): unknown {
    const asNum = Number(key);
    if (key !== '' && Number.isInteger(asNum) && String(asNum) === key) {
        return state.hero.items.itemCount(asNum);
    }
    return state.hero.items.itemCount(key);
}

/**
 * 解析 `flag` 命名空间：读取全局标志位当前值
 */
function resolveFlagPlaceholder(key: string, state: ICoreState): unknown {
    return state.flags.getFieldValue(key);
}

/**
 * 解析 `floor` 命名空间：读取当前楼层基础信息
 */
function resolveFloorPlaceholder(key: string, state: ICoreState): unknown {
    const map = state.hero.location?.map;
    if (!map) return '';
    if (key === 'title') return map.title;
    if (key === 'floorId') return map.floorId;
    if (key === 'ratio') return map.ratio;
    if (key === 'width') return map.width;
    if (key === 'height') return map.height;
    return '';
}

/**
 * 解析 `fn` 命名空间：从全局文本函数表查表调用（支持 `${fn:name}` 与 `${fn:name:arg}`）
 */
function resolveFunctionPlaceholder(key: string, state: ICoreState): unknown {
    const sep = key.indexOf(':');
    const name = sep === -1 ? key : key.slice(0, sep);
    const arg = sep === -1 ? void 0 : key.slice(sep + 1);
    const fn = textFunctionRegistry.get(name);
    if (!fn) return '';
    return fn(state, arg);
}

// 注册默认内置命名空间
placeholderRegistry.set('hero', resolveHeroPlaceholder);
placeholderRegistry.set('item', resolveItemPlaceholder);
placeholderRegistry.set('flag', resolveFlagPlaceholder);
placeholderRegistry.set('floor', resolveFloorPlaceholder);
placeholderRegistry.set('fn', resolveFunctionPlaceholder);

/**
 * 注册自定义文本占位符命名空间（形如 `${namespace:key}`）
 * @param namespace 命名空间名称
 * @param handler 处理器函数
 */
export function registerTextPlaceholder(
    namespace: string,
    handler: TextPlaceholderHandler
): void {
    placeholderRegistry.set(namespace, handler);
}

/**
 * 注销指定文本占位符命名空间
 * @param namespace 命名空间名称
 */
export function unregisterTextPlaceholder(namespace: string): void {
    placeholderRegistry.delete(namespace);
}

/**
 * 向 `fn` 全局文本函数表注册一个无 eval 的文本求值函数
 * @param name 函数名（对应 `${fn:name}` 或 `${fn:name:arg}`）
 * @param fn 求值函数
 */
export function registerTextFunction(
    name: string,
    fn: TextFunctionHandler
): void {
    textFunctionRegistry.set(name, fn);
}

/**
 * 从 `fn` 全局文本函数表注销指定函数
 * @param name 函数名
 */
export function unregisterTextFunction(name: string): void {
    textFunctionRegistry.delete(name);
}

/**
 * 以无 eval 查表方式解析文本中的 `${namespace:key}` 占位符：
 * - 支持 `\$` 转义输出字面量 `$`；
 * - 未匹配到已注册命名空间或缺少 `:` 时原样保留，不破坏普通文本。
 * @param text 待解析文本
 * @param state 数据端主状态对象
 */
export function formatText(text: string, state: ICoreState): string {
    if (!text || !text.includes('$')) return text;

    let result = '';
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '\\' && text[i + 1] === '$') {
            result += '$';
            i++;
            continue;
        }
        if (ch === '$' && text[i + 1] === '{') {
            const end = text.indexOf('}', i + 2);
            if (end !== -1) {
                const rawExpr = text.slice(i + 2, end).trim();
                const sep = rawExpr.indexOf(':');
                if (sep > 0) {
                    const ns = rawExpr.slice(0, sep).trim();
                    const key = rawExpr.slice(sep + 1).trim();
                    const handler = placeholderRegistry.get(ns);
                    if (handler) {
                        const value = handler(key, state);
                        result += isNil(value) ? '' : String(value);
                        i = end;
                        continue;
                    }
                }
            }
        }
        result += ch;
    }
    return result;
}

/**
 * 解析道具展示说明文本：优先调用 `item.effect.getText`，否则对 `item.text` 执行占位符替换
 * @param item 道具原始数据
 * @param state 数据端主状态对象
 */
export function resolveItemText(
    item: IItemRawData<IHeroAttr>,
    state: ICoreState
): string {
    if (item.effect?.getText) {
        return item.effect.getText(item, state);
    }
    return formatText(item.text, state);
}
