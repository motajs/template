import { clamp } from 'lodash-es';
import { ITileLocator } from '@motajs/common';
import {
    CriticalableHeroStatus,
    IDamageCalculator,
    IDamageContext,
    IDamageSystem,
    IEnemyContext,
    IEnemyCritical,
    IEnemyDamageInfo,
    IReadonlyEnemyHandler,
    IEnemyView,
    IEnemyDamageInfoBase,
    IReadonlyDamageHandler
} from './types';
import {
    IHeroAttribute,
    IReadonlyHeroAttribute,
    IReadonlyEnemy,
    IStateBase
} from '@user/data-base';
import { dataSystemLogger } from '../logger';

interface ICriticalSearchResult {
    /** 此临界点的属性值 */
    readonly value: number;
    /** 此临界点的伤害信息 */
    readonly info: IEnemyDamageInfoBase;
}

export class DamageContext<TEnemy, THero> implements IDamageContext<
    TEnemy,
    THero
> {
    /** 当前正在使用的计算器 */
    protected calculator: IDamageCalculator<TEnemy, THero> | null;
    /** 当前勇士属性 */
    protected heroStatus: IReadonlyHeroAttribute<THero> | null;

    readonly state: IStateBase;

    constructor(
        readonly context: IEnemyContext<TEnemy, THero>,
        calculator: IDamageCalculator<TEnemy, THero> | null = null,
        heroStatus: IReadonlyHeroAttribute<THero> | null = null
    ) {
        this.state = context.state;
        this.calculator = calculator;
        this.heroStatus = heroStatus;
    }

    /**
     * 创建只读信息对象
     * @param enemy 怪物对象
     * @param locator 怪物位置
     * @param hero 勇士属性对象
     */
    private createReadonlyHandler(
        enemy: IReadonlyEnemy<TEnemy>,
        locator: ITileLocator | null,
        hero: IReadonlyHeroAttribute<THero>
    ): IReadonlyDamageHandler<TEnemy, THero> {
        return {
            enemy,
            context: this.context,
            locator,
            hero,
            state: this.state
        };
    }

    getDamageInfo(
        enemy: IEnemyView<TEnemy>
    ): IEnemyDamageInfo<TEnemy, THero> | null {
        if (!this.heroStatus) {
            dataSystemLogger.warn(10);
            return null;
        }
        if (!this.calculator) {
            dataSystemLogger.warn(9);
            return null;
        }
        const hero = this.heroStatus;
        const locator = this.context.getEnemyLocatorByView(enemy);
        if (!hero || !locator) return null;

        const computed = enemy.getComputedEnemy();
        const handler = this.createReadonlyHandler(computed, locator, hero);

        return {
            handler,
            ...this.calculator.calculate(handler)
        };
    }

    getDamageInfoByComputed(
        enemy: IReadonlyEnemy<TEnemy>
    ): IEnemyDamageInfo<TEnemy, THero> | null {
        if (!this.heroStatus) {
            dataSystemLogger.warn(10);
            return null;
        }
        if (!this.calculator) {
            dataSystemLogger.warn(9);
            return null;
        }

        const hero = this.heroStatus;
        if (!hero) return null;
        const view = this.context.getViewByComputed(enemy);
        const locator = view ? this.context.getEnemyLocatorByView(view) : null;

        const handler = this.createReadonlyHandler(enemy, locator, hero);

        return {
            handler,
            ...this.calculator.calculate(handler)
        };
    }

    getDamageInfoByHandler(
        handler: IReadonlyEnemyHandler<TEnemy, THero>
    ): IEnemyDamageInfo<TEnemy, THero> | null {
        if (!this.calculator) {
            dataSystemLogger.warn(9);
            return null;
        }

        return {
            handler,
            ...this.calculator.calculate(handler)
        };
    }

    /**
     * 计算下一个临界点
     * @param handler 信息对象，其中的 `hero` 成员与 `hero` 参数同引用
     * @param hero 可修改勇士属性对象，与 `handler` 中的 `hero` 成员同引用
     * @param attribute 勇士属性名
     * @param currentValue 当前勇士属性值
     * @param upperLimit 二分上界
     * @param referenceDamage 参考伤害值
     * @param maxIterations 最大迭代数量
     */
    private findNextCritical(
        handler: IReadonlyDamageHandler<TEnemy, THero>,
        hero: IHeroAttribute<THero>,
        attribute: CriticalableHeroStatus<THero>,
        currentValue: number,
        upperLimit: number,
        referenceDamage: number,
        maxIterations: number
    ): ICriticalSearchResult | null {
        let left = currentValue;
        let right = upperLimit;

        hero.set(attribute, right as THero[typeof attribute]);

        let targetInfo = this.calculator!.calculate(handler);
        if (targetInfo.damage >= referenceDamage) return null;

        let iter = 0;
        while (iter++ < maxIterations) {
            const middle = Math.floor((left + right) / 2);
            hero.set(attribute, middle as THero[typeof attribute]);
            const middleInfo = this.calculator!.calculate(handler);

            if (middleInfo.damage < referenceDamage) {
                right = middle;
                targetInfo = middleInfo;
            } else {
                left = middle;
            }
            if (right - left <= 1) break;
        }

        return {
            value: right,
            info: targetInfo
        };
    }

    *calculateViewCritical(
        view: IEnemyView<TEnemy>,
        attribute: CriticalableHeroStatus<THero>,
        precision: number = 12
    ): Generator<IEnemyCritical, void, void> {
        if (!this.heroStatus) {
            dataSystemLogger.warn(10);
            return;
        }
        if (!this.calculator) {
            dataSystemLogger.warn(9);
            return;
        }

        const locator = this.context.getEnemyLocatorByView(view);
        const enemy = view.getComputedEnemy();

        yield* this.calculateEnemyCritical(
            enemy,
            attribute,
            locator,
            precision
        );
    }

    *calculateEnemyCritical(
        enemy: IReadonlyEnemy<TEnemy>,
        attribute: CriticalableHeroStatus<THero>,
        locator: ITileLocator | null,
        precision: number = 12
    ): Generator<IEnemyCritical, void, void> {
        if (!this.heroStatus) {
            dataSystemLogger.warn(10);
            return;
        }
        if (!this.calculator) {
            dataSystemLogger.warn(9);
            return;
        }

        const hero = this.heroStatus.getModifiableClone();
        const handler = this.createReadonlyHandler(enemy, locator, hero);

        const currentInfo = this.calculator.calculate(handler);
        if (!currentInfo) return;

        const currentValue = hero.getBaseAttribute(attribute) as number;
        const upperLimit = Math.floor(
            this.calculator.getCriticalLimit(handler, attribute)
        );

        if (!Number.isFinite(upperLimit) || currentValue >= upperLimit) return;

        // 超过 64 位的精度没有意义，所以最高设置为 64
        const maxIterations = clamp(Math.floor(precision), 4, 64);
        let baseValue = currentValue;
        let baseInfo = currentInfo;

        while (baseValue < upperLimit) {
            const next = this.findNextCritical(
                handler,
                hero,
                attribute,
                baseValue,
                upperLimit,
                baseInfo.damage,
                maxIterations
            );
            if (!next) return;

            yield {
                nextValue: next.value,
                baseValue: currentValue,
                nextDiff: next.value - currentValue,
                baseInfo: currentInfo,
                info: next.info,
                damageDiff: next.info.damage - currentInfo.damage
            };

            baseValue = next.value;
            baseInfo = next.info;
        }
    }
}

export class DamageSystem<TEnemy, THero>
    extends DamageContext<TEnemy, THero>
    implements IDamageSystem<TEnemy, THero>
{
    /** 怪物伤害缓存 */
    private readonly cache: Map<
        IEnemyView<TEnemy>,
        IEnemyDamageInfo<TEnemy, THero>
    > = new Map();

    constructor(context: IEnemyContext<TEnemy, THero>) {
        super(context);
    }

    useCalculator(calculator: IDamageCalculator<TEnemy, THero>): void {
        this.calculator = calculator;
        this.markAllDirty();
    }

    getCalculator(): IDamageCalculator<TEnemy, THero> | null {
        return this.calculator;
    }

    bindHeroStatus(hero: IReadonlyHeroAttribute<THero> | null): void {
        this.heroStatus = hero;
        this.markAllDirty();
    }

    getDamageInfo(
        enemy: IEnemyView<TEnemy>
    ): IEnemyDamageInfo<TEnemy, THero> | null {
        if (this.context.getBindedHero()) {
            this.context.buildup();
        }
        const cached = this.cache.get(enemy);
        if (cached) {
            return cached;
        }

        const info = super.getDamageInfo(enemy);
        if (!info) return info;
        this.cache.set(enemy, info);

        return info;
    }

    getDamageInfoByComputed(
        enemy: IReadonlyEnemy<TEnemy>
    ): IEnemyDamageInfo<TEnemy, THero> | null {
        if (this.context.getBindedHero()) {
            this.context.buildup();
        }
        const view = this.context.getViewByComputed(enemy);
        if (view) {
            const cached = this.cache.get(view);
            if (cached) {
                return cached;
            }
        }

        const info = super.getDamageInfoByComputed(enemy);
        if (!view || !info) return info;

        this.cache.set(view, info);

        return info;
    }

    markDirty(enemy: IEnemyView<TEnemy>): void {
        this.cache.delete(enemy);
    }

    deleteEnemy(enemy: IEnemyView<TEnemy>): void {
        this.cache.delete(enemy);
    }

    markAllDirty(): void {
        this.cache.clear();
    }

    with(hero: IHeroAttribute<THero>): IDamageContext<TEnemy, THero> {
        return new DamageContext(this.context, this.calculator, hero);
    }
}
