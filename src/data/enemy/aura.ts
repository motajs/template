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
    IReadonlyEnemyContext,
    IReadonlyEnemyHandler
} from '@user/data-system';
import { IReadonlyEnemy, ISpecial } from '@user/data-base';
import { ISpecial23Value, ISpecial26Value } from './special';
import { IHeroAttr, IEnemyAttr } from '@user/data-common';

const FULL_RANGE = new FullRange();
const RECT_RANGE = new RectRange();
const MANHATTAN_RANGE = new ManhattanRange();

interface IAuraAccumulationRecord {
    stackHpPct: number;
    stackAtkPct: number;
    stackDefPct: number;
    nonStackHpPct: number;
    nonStackAtkPct: number;
    nonStackDefPct: number;
    appliedHp: number;
    appliedAtk: number;
    appliedDef: number;
}

function createEmptyAuraRecord(): IAuraAccumulationRecord {
    return {
        stackHpPct: 0,
        stackAtkPct: 0,
        stackDefPct: 0,
        nonStackHpPct: 0,
        nonStackAtkPct: 0,
        nonStackDefPct: 0,
        appliedHp: 0,
        appliedAtk: 0,
        appliedDef: 0
    };
}

/** 按怪物上下文记录单次构建/刷新周期内各怪物的光环百分比累计与已应用增量，周期结束后自动清空 */
const contextAuraRecords = new WeakMap<
    object,
    Map<object, IAuraAccumulationRecord>
>();
/** 已挂载清理钩子的怪物上下文集合 */
const hookedAuraContexts = new WeakSet<object>();
/** 无上下文对象的独立单元测试回退缓存 */
const fallbackAuraRecords = new WeakMap<object, IAuraAccumulationRecord>();

/** 最近一次构建周期中每个计算后怪物所受到的光环攻防百分比，按上下文隔离 */
const contextAuraBuffPct = new WeakMap<
    object,
    Map<object, { atkPct: number; defPct: number }>
>();

/**
 * 在最终效果阶段同步指定怪物本轮构建的光环攻防百分比，并返回同步结果
 */
export function syncEnemyAuraBuffPct(
    context: IReadonlyEnemyContext<IEnemyAttr, IHeroAttr> | undefined,
    enemy: object
): Readonly<{ atkPct: number; defPct: number }> {
    const record = context
        ? contextAuraRecords.get(context)?.get(enemy)
        : fallbackAuraRecords.get(enemy);
    const pct = record
        ? {
              atkPct: record.stackAtkPct + record.nonStackAtkPct,
              defPct: record.stackDefPct + record.nonStackDefPct
          }
        : { atkPct: 0, defPct: 0 };
    if (context) {
        let map = contextAuraBuffPct.get(context);
        if (!map) {
            map = new Map();
            contextAuraBuffPct.set(context, map);
        }
        map.set(enemy, pct);
    }
    return pct;
}

/**
 * 读取计算后怪物在当前构建周期中受到的光环攻防百分比增量
 */
export function getEnemyAuraBuffPct(
    context: IReadonlyEnemyContext<IEnemyAttr, IHeroAttr> | undefined,
    enemy: object
): Readonly<{ atkPct: number; defPct: number }> {
    if (context) {
        const active = contextAuraRecords.get(context)?.get(enemy);
        if (active) {
            return {
                atkPct: active.stackAtkPct + active.nonStackAtkPct,
                defPct: active.stackDefPct + active.nonStackDefPct
            };
        }
        const synced = contextAuraBuffPct.get(context)?.get(enemy);
        if (synced) return synced;
    } else {
        const fallback = fallbackAuraRecords.get(enemy);
        if (fallback) {
            return {
                atkPct: fallback.stackAtkPct + fallback.nonStackAtkPct,
                defPct: fallback.stackDefPct + fallback.nonStackDefPct
            };
        }
    }
    return { atkPct: 0, defPct: 0 };
}

/**
 * 获取当前构建周期内指定怪物的光环累计记录，并确保上下文构建/单怪刷新后自动清理
 */
function getAuraRecord(
    context: IEnemyContext<IEnemyAttr, IHeroAttr> | undefined,
    enemy: object
): IAuraAccumulationRecord {
    if (!context) {
        let fallback = fallbackAuraRecords.get(enemy);
        if (!fallback) {
            fallback = createEmptyAuraRecord();
            fallbackAuraRecords.set(enemy, fallback);
        }
        return fallback;
    }
    if (!hookedAuraContexts.has(context)) {
        hookedAuraContexts.add(context);
        context.addHook({
            onBuildup: () => {
                contextAuraRecords.delete(context);
            },
            onRefreshEnemy: view => {
                contextAuraRecords
                    .get(context)
                    ?.delete(view.getComputedEnemy());
            },
            onClear: () => {
                contextAuraRecords.delete(context);
                contextAuraBuffPct.delete(context);
            }
        });
    }
    let map = contextAuraRecords.get(context);
    if (!map) {
        map = new Map();
        contextAuraRecords.set(context, map);
    }
    let record = map.get(enemy);
    if (!record) {
        record = createEmptyAuraRecord();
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
        const record = getAuraRecord(handler.context, enemy);

        if (add) {
            record.stackHpPct += hpBuff;
            record.stackAtkPct += atkBuff;
            record.stackDefPct += defBuff;
        } else {
            if (hpBuff > record.nonStackHpPct) record.nonStackHpPct = hpBuff;
            if (atkBuff > record.nonStackAtkPct) {
                record.nonStackAtkPct = atkBuff;
            }
            if (defBuff > record.nonStackDefPct) {
                record.nonStackDefPct = defBuff;
            }
        }

        const totalHpPct = record.stackHpPct + record.nonStackHpPct;
        const totalAtkPct = record.stackAtkPct + record.nonStackAtkPct;
        const totalDefPct = record.stackDefPct + record.nonStackDefPct;

        const nextHp =
            totalHpPct !== 0
                ? Math.floor((baseEnemy.getAttribute('hp') * totalHpPct) / 100)
                : 0;
        const nextAtk =
            totalAtkPct !== 0
                ? Math.floor(
                      (baseEnemy.getAttribute('atk') * totalAtkPct) / 100
                  )
                : 0;
        const nextDef =
            totalDefPct !== 0
                ? Math.floor(
                      (baseEnemy.getAttribute('def') * totalDefPct) / 100
                  )
                : 0;

        if (nextHp !== record.appliedHp) {
            enemy.addAttribute('hp', nextHp - record.appliedHp);
            record.appliedHp = nextHp;
        }
        if (nextAtk !== record.appliedAtk) {
            enemy.addAttribute('atk', nextAtk - record.appliedAtk);
            record.appliedAtk = nextAtk;
        }
        if (nextDef !== record.appliedDef) {
            enemy.addAttribute('def', nextDef - record.appliedDef);
            record.appliedDef = nextDef;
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
