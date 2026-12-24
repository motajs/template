import {
    FullRange,
    IManhattanRangeParam,
    IRange,
    IRectRangeParam,
    ITileLocator,
    ManhattanRange,
    RectRange
} from '@motajs/common';
import {
    IAuraConverter,
    IEnemyHandler,
    IEnemyAuraView,
    IEnemyContext,
    IEnemySpecialModifier,
    IEnemyView,
    IReadonlyEnemyHandler
} from '@user/data-system';
import { IReadonlyEnemy, ISpecial } from '@user/data-base';
import { ISpecial23Value, ISpecial26Value } from './special';
import { IHeroAttr, IEnemyAttr } from '@user/data-common';

const FULL_RANGE = new FullRange();
const RECT_RANGE = new RectRange();
const MANHATTAN_RANGE = new ManhattanRange();

interface INonStackingAuraRecord {
    hp: number;
    atk: number;
    def: number;
}

/** 按怪物上下文记录单次构建/刷新周期内各怪物的不叠加光环最高加成，周期结束后自动清空 */
const contextNonStackingRecords = new WeakMap<
    object,
    Map<object, INonStackingAuraRecord>
>();
/** 已挂载清理钩子的怪物上下文集合 */
const hookedAuraContexts = new WeakSet<object>();
/** 无上下文对象的独立单元测试回退缓存 */
const fallbackNonStackingRecords = new WeakMap<
    object,
    INonStackingAuraRecord
>();

/**
 * 获取当前构建周期内指定怪物的不叠加光环记录，并确保上下文构建/单怪刷新后自动清理
 */
function getNonStackingRecord(
    context: IEnemyContext<IEnemyAttr, IHeroAttr> | undefined,
    enemy: object
): INonStackingAuraRecord {
    if (!context) {
        return fallbackNonStackingRecords.getOrInsert(enemy, {
            hp: 0,
            atk: 0,
            def: 0
        });
    }
    if (!hookedAuraContexts.has(context)) {
        hookedAuraContexts.add(context);
        context.addHook({
            onBuildup: () => {
                contextNonStackingRecords.delete(context);
            },
            onRefreshEnemy: view => {
                contextNonStackingRecords
                    .get(context)
                    ?.delete(view.getComputedEnemy());
            },
            onClear: () => {
                contextNonStackingRecords.delete(context);
            }
        });
    }
    let map = contextNonStackingRecords.get(context);
    if (!map) {
        map = new Map();
        contextNonStackingRecords.set(context, map);
    }
    let record = map.get(enemy);
    if (!record) {
        record = { hp: 0, atk: 0, def: 0 };
        map.set(enemy, record);
    }
    return record;
}

//#region 23-光环

export class CommonAuraConverter implements IAuraConverter<
    IEnemyAttr,
    IHeroAttr
> {
    shouldConvert(special: ISpecial<any>): boolean {
        return special.code === 23;
    }

    convert(
        special: ISpecial<ISpecial23Value>,
        handler: IReadonlyEnemyHandler<IEnemyAttr, IHeroAttr>
    ): CommonAura {
        return new CommonAura(handler.enemy, special, handler.locator);
    }
}

export class CommonAura implements IEnemyAuraView<
    IEnemyAttr,
    IRectRangeParam | IManhattanRangeParam | void,
    ISpecial23Value
> {
    readonly priority: number = 10;
    readonly couldApplyBase: boolean = true;
    readonly couldApplySpecial: boolean = false;
    readonly range: IRange<IRectRangeParam | IManhattanRangeParam | void>;

    constructor(
        readonly enemy: IReadonlyEnemy<IEnemyAttr>,
        readonly special: ISpecial<ISpecial23Value>,
        readonly locator: ITileLocator
    ) {
        this.range = this.createRange();
    }

    private createRange(): IRange<
        IRectRangeParam | IManhattanRangeParam | void
    > {
        const { range, square } = this.special.value;
        if (range <= 0) {
            return FULL_RANGE;
        }
        return square ? RECT_RANGE : MANHATTAN_RANGE;
    }

    getRangeParam(): IRectRangeParam | IManhattanRangeParam | void {
        const { range, square } = this.special.value;
        if (range <= 0) {
            return undefined;
        }
        if (square) {
            return {
                x: this.locator.x - range,
                y: this.locator.y - range,
                w: range * 2 + 1,
                h: range * 2 + 1
            };
        }
        return {
            cx: this.locator.x,
            cy: this.locator.y,
            radius: range
        };
    }

    apply(
        handler: IEnemyHandler<IEnemyAttr, any>,
        baseEnemy: IReadonlyEnemy<IEnemyAttr>
    ): void {
        const { enemy } = handler;
        const { hpBuff, atkBuff, defBuff, add } = this.special.value;

        const hpAdd =
            hpBuff !== 0
                ? Math.floor((baseEnemy.getAttribute('hp') * hpBuff) / 100)
                : 0;
        const atkAdd =
            atkBuff !== 0
                ? Math.floor((baseEnemy.getAttribute('atk') * atkBuff) / 100)
                : 0;
        const defAdd =
            defBuff !== 0
                ? Math.floor((baseEnemy.getAttribute('def') * defBuff) / 100)
                : 0;

        if (!add) {
            const record = getNonStackingRecord(handler.context, enemy);
            if (hpAdd > record.hp) {
                enemy.addAttribute('hp', hpAdd - record.hp);
                record.hp = hpAdd;
            }
            if (atkAdd > record.atk) {
                enemy.addAttribute('atk', atkAdd - record.atk);
                record.atk = atkAdd;
            }
            if (defAdd > record.def) {
                enemy.addAttribute('def', defAdd - record.def);
                record.def = defAdd;
            }
            return;
        }

        if (hpAdd !== 0) {
            enemy.addAttribute('hp', hpAdd);
        }

        if (atkAdd !== 0) {
            enemy.addAttribute('atk', atkAdd);
        }

        if (defAdd !== 0) {
            enemy.addAttribute('def', defAdd);
        }
    }

    applySpecial(): IEnemySpecialModifier<IEnemyAttr> | null {
        return null;
    }
}

//#endregion

//#region 24-支援

export class GuardAuraConverter implements IAuraConverter<
    IEnemyAttr,
    IHeroAttr
> {
    shouldConvert(special: ISpecial<any>): boolean {
        return special.code === 24;
    }

    convert(
        special: ISpecial<void>,
        handler: IReadonlyEnemyHandler<IEnemyAttr, IHeroAttr>,
        context: IEnemyContext<IEnemyAttr, IHeroAttr>
    ): GuardAura {
        return new GuardAura(context, handler.enemy, special, handler.locator);
    }
}

export class GuardAura implements IEnemyAuraView<
    IEnemyAttr,
    IRectRangeParam,
    void
> {
    readonly priority: number = 5;
    readonly couldApplyBase: boolean = true;
    readonly couldApplySpecial: boolean = false;
    readonly range: IRange<IRectRangeParam> = RECT_RANGE;

    private readonly sourceView: IEnemyView<IEnemyAttr> | null;

    constructor(
        context: IEnemyContext<IEnemyAttr, IHeroAttr>,
        readonly enemy: IReadonlyEnemy<IEnemyAttr>,
        readonly special: ISpecial<void>,
        readonly locator: ITileLocator
    ) {
        this.sourceView = context.getViewByComputed(enemy);
    }

    getRangeParam(): IRectRangeParam {
        return {
            x: this.locator.x - 1,
            y: this.locator.y - 1,
            w: 3,
            h: 3
        };
    }

    apply(handler: IEnemyHandler<IEnemyAttr, IHeroAttr>): void {
        if (!this.sourceView) return;
        const { enemy, locator } = handler;
        if (locator.x === this.locator.x && locator.y === this.locator.y) {
            return;
        }
        enemy.getAttribute('guard').add(this.sourceView);
    }

    applySpecial(): IEnemySpecialModifier<IEnemyAttr> | null {
        return null;
    }
}

//#endregion

//#region 26-特殊光环

export class SpecialAuraConverter implements IAuraConverter<
    IEnemyAttr,
    IHeroAttr
> {
    shouldConvert(special: ISpecial<any>): boolean {
        return special.code === 26;
    }

    convert(
        special: ISpecial<ISpecial26Value>,
        handler: IReadonlyEnemyHandler<IEnemyAttr, IHeroAttr>
    ): SpecialAura {
        return new SpecialAura(handler.enemy, special, handler.locator);
    }
}

export class SpecialAuraModifier implements IEnemySpecialModifier<IEnemyAttr> {
    constructor(readonly special: ISpecial<ISpecial26Value>) {}

    add(handler: IReadonlyEnemyHandler<IEnemyAttr, any>): ISpecial<any>[] {
        const manager = handler.state.enemyManager;
        const list: ISpecial<any>[] = [];
        for (const [code, param] of this.special.value.specials) {
            if (handler.enemy.hasSpecial(code)) continue;
            const sp = manager.getSpecial(code)?.();
            if (!sp) continue;
            sp.setValue(param);
            list.push(sp);
        }
        return list;
    }

    delete(): ISpecial<any>[] {
        // 特殊光环不删除特殊属性
        return [];
    }

    modify(
        _handler: IEnemyHandler<IEnemyAttr, any>,
        special: ISpecial<any>
    ): boolean {
        const sp = this.special.value.specials.find(v => v[0] === special.code);
        if (!sp) return false;
        const param = sp[1];
        if (typeof param !== 'number') return false;
        if (this.special.value.mulAdd) {
            special.setValue(special.value * param);
        } else {
            special.setValue(special.value + param);
        }
        return true;
    }
}

export class SpecialAura implements IEnemyAuraView<
    IEnemyAttr,
    IRectRangeParam | IManhattanRangeParam | void,
    ISpecial26Value
> {
    readonly priority: number = 20;
    readonly couldApplyBase: boolean = false;
    readonly couldApplySpecial: boolean = true;
    readonly range: IRange<IRectRangeParam | IManhattanRangeParam | void>;

    constructor(
        readonly enemy: IReadonlyEnemy<IEnemyAttr>,
        readonly special: ISpecial<ISpecial26Value>,
        readonly locator: ITileLocator
    ) {
        this.range = this.createRange();
    }

    private createRange(): IRange<
        IRectRangeParam | IManhattanRangeParam | void
    > {
        const { range, square } = this.special.value;
        if (range <= 0) {
            return FULL_RANGE;
        }
        return square ? RECT_RANGE : MANHATTAN_RANGE;
    }

    getRangeParam(): IRectRangeParam | IManhattanRangeParam | void {
        const { range, square } = this.special.value;
        if (range <= 0) {
            return undefined;
        }
        if (square) {
            return {
                x: this.locator.x - range,
                y: this.locator.y - range,
                w: range * 2 + 1,
                h: range * 2 + 1
            };
        }
        return {
            cx: this.locator.x,
            cy: this.locator.y,
            radius: range
        };
    }

    apply(): void {
        // 特殊光环不修改基本属性
    }

    applySpecial(): IEnemySpecialModifier<IEnemyAttr> | null {
        return new SpecialAuraModifier(this.special);
    }
}

//#endregion
