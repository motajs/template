import {
    Hookable,
    HookController,
    IHookController,
    SelectKey
} from '@motajs/common';
import {
    REPLAY_SAFETY_IGNORED,
    SaveCompression,
    shouldReplay
} from '@user/data-common';
import {
    HeroModifierCreator,
    IHeroAttribute,
    IHeroAttributeCloneOption,
    IHeroAttributeHooks,
    IHeroAttributeSave,
    IHeroModifier,
    IModifierStateSave
} from './types';
import { isNil } from 'lodash-es';
import { dataBaseLogger } from '../logger';

export class HeroAttribute<THero>
    extends Hookable<IHeroAttributeHooks<THero>>
    implements IHeroAttribute<THero>
{
    /** 当前的勇士基础属性 */
    private attribute!: THero;
    /** 当前勇士最终属性 */
    private finalAttribute!: THero;

    /** 当前勇士属性修饰器 */
    private readonly modifier: Map<keyof THero, IHeroModifier[]> = new Map();
    /** 当前每个修饰器对应的属性名称 */
    private readonly modifierName: Map<IHeroModifier, keyof THero> = new Map();
    /** 当前标记为不存档的修饰器集合 */
    private readonly modifierNosave: Set<IHeroModifier> = new Set();
    /** 修饰器工厂函数注册表 */
    private readonly registry: Map<string, HeroModifierCreator<THero>> =
        new Map();

    /** 标记隔离克隆实例豁免 `@shouldReplay` 安全性检查 */
    readonly [REPLAY_SAFETY_IGNORED]: boolean;

    constructor(attribute: THero, replaySafetyIgnored: boolean = false) {
        super();
        this[REPLAY_SAFETY_IGNORED] = replaySafetyIgnored;
        this.attribute = structuredClone(attribute);
        this.finalAttribute = structuredClone(attribute);
    }

    protected createController(
        hook: Partial<IHeroAttributeHooks<THero>>
    ): IHookController<IHeroAttributeHooks<THero>> {
        return new HookController(this, hook);
    }

    //#region 属性计算

    /**
     * 判定修饰器结果是否同引用
     * @param curr 当前属性值
     * @param next 修饰器修饰结果
     */
    private isSameReference(curr: unknown, next: unknown) {
        return typeof curr === 'object' && curr !== null && curr === next;
    }

    /**
     * 重新计算指定属性值
     * @param name 属性名称
     */
    private recalculateAttribute<K extends keyof THero>(name: K): void {
        const modifierList = this.modifier.get(name);
        if (!modifierList) {
            // 无修饰器时 final 与 base 保持同值
            const value = this.attribute[name];
            this.finalAttribute[name] = value;
            this.forEachHook(hook => hook.onUpdateAttribute?.(name, value));
            return;
        }

        const baseValue = this.attribute[name];
        let value = baseValue;
        for (const modifier of modifierList as IHeroModifier<THero[K]>[]) {
            const nextValue = modifier.modify(value, baseValue, name);
            // 部署之后就没必要弹这个警告了，额外判断反而可能会有一定的性能损失，直接 tree-shaking 优化掉
            if (
                import.meta.env?.DEV &&
                this.isSameReference(value, nextValue)
            ) {
                // 对于对象属性，如果返回值和原始值的引用相同，那么应该抛出警告
                const modiferName = modifier.constructor.name;
                dataBaseLogger.warn(7, modiferName, String(name));
            }
            value = nextValue;
        }

        this.finalAttribute[name] = value;
        this.forEachHook(hook => hook.onUpdateAttribute?.(name, value));
    }

    *catchCalculateProgress<K extends keyof THero>(name: K) {
        const modifierList = this.modifier.get(name);
        if (!modifierList) return;

        const baseValue = this.attribute[name];
        let value = baseValue;
        for (const modifier of modifierList as IHeroModifier<THero[K]>[]) {
            const nextValue = modifier.modify(value, baseValue, name);
            // 部署之后就没必要弹这个警告了，额外判断反而可能会有一定的性能损失，直接 tree-shaking 优化掉
            if (
                import.meta.env?.DEV &&
                this.isSameReference(value, nextValue)
            ) {
                // 对于对象属性，如果返回值和原始值的引用相同，那么应该抛出警告
                const modiferName = modifier.constructor.name;
                dataBaseLogger.warn(7, modiferName, String(name));
            }
            value = nextValue;
            yield [modifier, value] as [IHeroModifier<THero[K]>, THero[K]];
        }
    }

    getBaseAttribute<K extends keyof THero>(name: K): THero[K] {
        return this.attribute[name];
    }

    getFinalAttribute<K extends keyof THero>(name: K): THero[K] {
        return this.finalAttribute[name];
    }

    //#endregion

    //#region 属性操作

    @shouldReplay('Hero attribute change should be replayed.')
    set<K extends keyof THero>(name: K, value: THero[K]): void {
        this.attribute[name] = value;
        this.markDirty(name);
    }

    @shouldReplay('Hero attribute change should be replayed.')
    add(name: SelectKey<THero, number>, value: number): void {
        (this.attribute[name] as number) += value;
        this.markDirty(name);
    }

    @shouldReplay('Hero attribute change should be replayed.')
    mul(name: SelectKey<THero, number>, value: number): void {
        (this.attribute[name] as number) *= value;
        this.markDirty(name);
    }

    @shouldReplay('Hero attribute change should be replayed.')
    div(name: SelectKey<THero, number>, value: number): void {
        (this.attribute[name] as number) /= value;
        this.markDirty(name);
    }

    //#endregion

    //#region 修饰器处理

    *iterateModifiers(): IterableIterator<[PropertyKey, IHeroModifier]> {
        for (const [modifier, name] of this.modifierName) {
            yield [name, modifier];
        }
    }

    getModifiers<K extends keyof THero>(
        name: K
    ): Iterable<IHeroModifier<THero[K]>> {
        const arr = this.modifier.get(name) as IHeroModifier<THero[K]>[];
        return arr ?? [];
    }

    getModifierIndex(modifier: IHeroModifier): number {
        const name = this.modifierName.get(modifier);
        if (isNil(name)) return -1;
        const arr = this.modifier.get(name);
        if (!arr) return -1;
        return arr.indexOf(modifier);
    }

    @shouldReplay('Changing hero attrubute modifier should be replayed.')
    addModifier<K extends keyof THero>(
        name: K,
        modifier: IHeroModifier<THero[K]>,
        save: boolean = true
    ): void {
        if (modifier.owner) {
            const modiferName = modifier.constructor.name;
            dataBaseLogger.warn(6, modiferName, String(name));
            return;
        }

        const modifierList = this.modifier.getOrInsert(name, []);
        modifierList.push(modifier);
        modifierList.sort((left, right) => right.priority - left.priority);

        this.modifierName.set(modifier, name);
        if (!save) {
            this.modifierNosave.add(modifier);
        }
        modifier.bindAttribute(this);
        this.markDirty(name);
    }

    @shouldReplay('Changing hero attrubute modifier should be replayed.')
    deleteModifier<K extends keyof THero>(
        name: K,
        modifier: IHeroModifier<THero[K], unknown>
    ): void {
        const modifierList = this.modifier.get(name);
        if (!modifierList) return;
        const index = modifierList.indexOf(modifier);
        if (index === -1) return;

        modifier.bindAttribute(null);
        modifierList.splice(index, 1);
        this.modifierName.delete(modifier);
        this.modifierNosave.delete(modifier);

        this.markDirty(name);
    }

    @shouldReplay('Changing hero attrubute modifier should be replayed.')
    deleteModifierByIndex<K extends keyof THero>(
        name: K,
        index: number
    ): IHeroModifier<THero[K]> | null {
        const arr = this.modifier.get(name) as IHeroModifier<THero[K]>[];
        if (!arr) return null;
        const modifier = arr[index];
        if (!modifier) return null;
        // 删除簿记统一由 deleteModifier 承担，故需先取出修饰器再委托以保留返回值
        this.deleteModifier(name, modifier);
        return modifier;
    }

    markDirty(name: keyof THero): void {
        this.recalculateAttribute(name);
    }

    markModifierDirty(modifier: IHeroModifier<THero[keyof THero]>): void {
        const name = this.modifierName.get(modifier);
        if (name === undefined) return;
        this.markDirty(name);
    }

    setModifierSaveEnabled(modifier: IHeroModifier, save: boolean): void {
        if (save) {
            this.modifierNosave.delete(modifier);
        } else {
            this.modifierNosave.add(modifier);
        }
    }

    getModifierSaveEnabled(modifier: IHeroModifier): boolean {
        return !this.modifierNosave.has(modifier);
    }

    registerModifier(
        type: string,
        cons: <K extends keyof THero>() => IHeroModifier<THero[K]>
    ): void {
        this.registry.set(type, cons);
    }

    createModifier<T, V>(type: string): IHeroModifier<T, V> | null {
        const cons = this.registry.get(type);
        if (!cons) {
            dataBaseLogger.warn(9, type);
            return null;
        }
        return cons() as IHeroModifier<T, V>;
    }

    createAndInsertModifier<K extends keyof THero, V>(
        type: string,
        name: K
    ): IHeroModifier<THero[K], V> | null {
        const modifier = this.createModifier<THero[K], V>(type);
        if (!modifier) return null;
        this.addModifier(name, modifier);
        return modifier;
    }

    //#endregion

    //#region 属性克隆

    clone(
        option: Readonly<Partial<IHeroAttributeCloneOption>> = {}
    ): IHeroAttribute<THero> {
        const { cloneModifier = true } = option;
        const cloned = new HeroAttribute<THero>(
            structuredClone(this.attribute),
            true
        );
        // 注册表条目随克隆体复制，使克隆属性可独立重建修饰器
        for (const [type, cons] of this.registry) {
            cloned.registry.set(type, cons);
        }
        if (!cloneModifier) return cloned;
        for (const [name, modifiers] of this.modifier) {
            const arr: IHeroModifier[] = modifiers.map(v => {
                const copy = v.clone();
                copy.bindAttribute(cloned);
                cloned.modifierName.set(copy, name);
                if (!this.getModifierSaveEnabled(v)) {
                    cloned.modifierNosave.add(copy);
                }
                return copy;
            });
            cloned.modifier.set(name, arr);
            cloned.recalculateAttribute(name);
        }
        return cloned;
    }

    getModifiableClone(): IHeroAttribute<THero> {
        return this.clone();
    }

    toStructured(): THero {
        return structuredClone(this.attribute);
    }

    //#endregion

    //#region 属性存读档

    saveState(compression: SaveCompression): IHeroAttributeSave<THero> {
        const modifiers: IModifierStateSave<THero>[] = [];
        for (const [name, modifier] of this.iterateModifiers()) {
            if (!this.getModifierSaveEnabled(modifier)) continue;
            modifiers.push({
                name: name as keyof THero,
                type: modifier.type,
                state: modifier.saveState(compression)
            });
        }
        return { values: this.toStructured(), modifiers };
    }

    loadState(
        state: IHeroAttributeSave<THero>,
        compression: SaveCompression
    ): void {
        this.forEachHook(hook => hook.onBeforeLoadState?.());

        // attribute 是内部对象，不必保证同引用，只要内部不会出现引用问题即可
        this.attribute = structuredClone(state.values);

        // 先解绑旧修饰器的 owner 引用，避免外部持有的非存档修饰器再次 addModifier 时误报冲突
        for (const modifier of this.modifierName.keys()) {
            modifier.bindAttribute(null);
        }
        this.modifier.clear();
        this.modifierName.clear();
        this.modifierNosave.clear();

        for (const save of state.modifiers) {
            const cons = this.registry.get(save.type);
            // 未注册的修饰器类型沿用既有静默跳过语义，不新增告警
            if (!cons) continue;
            const modifier = cons();
            modifier.loadState(save.state, compression);
            this.addModifier(save.name, modifier);
        }

        // 逐键重算 final，清掉被移除修饰器留下的陈旧值
        for (const key of Object.keys(this.attribute as object)) {
            this.recalculateAttribute(key as keyof THero);
        }

        this.forEachHook(hook => hook.onAfterLoadState?.());
    }

    //#endregion
}
