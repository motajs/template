// Node 24 等运行时默认尚未内置 Map/WeakMap.prototype.getOrInsert(Computed)，
// 数据端构建产物不经 legacy polyfill，因此在独立入口处幂等兜底。
Map.prototype.getOrInsert ??= function <K, V>(
    this: Map<K, V>,
    key: K,
    defaultValue: V
): V {
    if (this.has(key)) return this.get(key) as V;
    this.set(key, defaultValue);
    return defaultValue;
};
Map.prototype.getOrInsertComputed ??= function <K, V>(
    this: Map<K, V>,
    key: K,
    callback: (key: K) => V
): V {
    if (this.has(key)) return this.get(key) as V;
    const value = callback(key);
    this.set(key, value);
    return value;
};
WeakMap.prototype.getOrInsert ??= function <K extends WeakKey, V>(
    this: WeakMap<K, V>,
    key: K,
    defaultValue: V
): V {
    if (this.has(key)) return this.get(key) as V;
    this.set(key, defaultValue);
    return defaultValue;
};
WeakMap.prototype.getOrInsertComputed ??= function <K extends WeakKey, V>(
    this: WeakMap<K, V>,
    key: K,
    callback: (key: K) => V
): V {
    if (this.has(key)) return this.get(key) as V;
    const value = callback(key);
    this.set(key, value);
    return value;
};

export { createCoreState } from './data/entry';
