import {
    CriticalableHeroStatus,
    IDamageCalculator,
    IEnemyDamageInfoBase,
    IReadonlyEnemyHandler
} from '@user/data-system';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { getEnemyAuraBuffPct } from './aura';
import { ISpecial9Value } from './special';

export class MainDamageCalculator implements IDamageCalculator<
    IEnemyAttr,
    IHeroAttr
> {
    /** 当前是否正在计算支援怪的伤害 */
    private inGuard: boolean = false;
    /** 多只支援怪顺序结算时已累计的前置回合数 */
    private guardExtraTurn: number = 0;

    calculate(
        handler: IReadonlyEnemyHandler<IEnemyAttr, IHeroAttr>
    ): IEnemyDamageInfoBase {
        const { enemy, locator, hero } = handler;
        const hp = Math.floor(Math.max(0, hero.getFinalAttribute('hp')));
        const baseAtk = Math.floor(Math.max(0, hero.getFinalAttribute('atk')));
        const doubleStrike =
            handler.state.flags.getFieldValueDefaults<number>('skill', 0) === 1;
        const atk = doubleStrike ? baseAtk * 2 : baseAtk;
        const def = Math.floor(Math.max(0, hero.getFinalAttribute('def')));
        const mdef = this.inGuard
            ? 0
            : Math.floor(Math.max(0, hero.getFinalAttribute('mdef')));
        // 支援中魔防只会被计算一次，因此除了当前怪物，计算其他怪物伤害时魔防为 0；
        // 模仿与坚固在此同步响应克隆勇士的属性变动，并保持先模仿/坚固后光环顺序，确保临界二分试探不会算出假临界
        const auraPct = getEnemyAuraBuffPct(handler.context, enemy);
        const monAtk = enemy.hasSpecial(8)
            ? Math.floor((baseAtk * (100 + auraPct.atkPct)) / 100)
            : enemy.getAttribute('atk');
        let monDef = enemy.hasSpecial(8)
            ? Math.floor((def * (100 + auraPct.defPct)) / 100)
            : enemy.getAttribute('def');
        if (enemy.hasSpecial(3)) {
            const auraSolidDef = Math.floor(
                (Math.max(0, baseAtk - 1) * (100 + auraPct.defPct)) / 100
            );
            monDef = Math.max(monDef, auraSolidDef);
        }
        let monHp = enemy.getAttribute('hp');

        // 无敌
        if (
            enemy.hasSpecial(18) &&
            handler.state.hero.items.itemCount('cross') < 1
        ) {
            return { damage: Infinity, turn: 0 };
        }

        /** 怪物会对勇士造成的总伤害 */
        let damage = 0;

        /** 勇士每轮造成的伤害 */
        let heroPerDamage = 0;
        /** 怪物每轮造成的伤害 */
        let enemyPerDamage = 0;

        // 勇士每轮伤害为勇士攻击减去怪物防御
        heroPerDamage += atk - monDef;
        if (heroPerDamage <= 0) {
            return { damage: Infinity, turn: 0 };
        }

        // 吸血
        const vampire = enemy.getSpecial<ISpecial9Value>(9);
        if (vampire) {
            const value = Math.floor((vampire.value.vampire / 100) * hp);
            damage += value;
            // 如果吸血加到自身
            if (vampire.value.add) {
                monHp += value;
            }
        }

        // 魔攻
        if (enemy.hasSpecial(2)) {
            enemyPerDamage = monAtk;
        } else {
            enemyPerDamage = monAtk - def;
        }

        const multiHit = enemy.getSpecial<number>(4);
        if (multiHit) {
            enemyPerDamage *= multiHit.value;
        }

        if (enemyPerDamage < 0) enemyPerDamage = 0;

        let turn = Math.ceil(monHp / heroPerDamage) + this.guardExtraTurn;

        // 支援，当怪物被支援且不包含支援标记时执行，因为支援怪不能再被支援了
        const guards = enemy.getAttribute('guard');
        if (guards.size > 0 && !this.inGuard) {
            this.inGuard = true;
            this.guardExtraTurn = 0;
            // 按顺序逐个结算支援怪：后续支援怪在前面支援怪被击杀期间也会持续攻击勇士，
            // 最后把全部支援怪累计花费的回合数加到当前主怪上
            for (const view of guards) {
                // 直接把 enemy 传过去，因此支援的 enemy 会吃到其原本所在位置的光环加成
                const extraInfo = this.calculate({
                    enemy: view.getComputedEnemy(),
                    context: handler.context,
                    locator,
                    hero,
                    state: handler.state
                });
                if (!Number.isFinite(extraInfo.damage)) {
                    this.guardExtraTurn = 0;
                    this.inGuard = false;
                    return { damage: Infinity, turn: 0 };
                }
                this.guardExtraTurn = extraInfo.turn;
                damage += extraInfo.damage;
            }
            turn += this.guardExtraTurn;
            this.guardExtraTurn = 0;
            this.inGuard = false;
        }

        // 先攻
        if (enemy.hasSpecial(1)) {
            damage += enemyPerDamage;
        }

        // 破甲
        const breakArmor = enemy.getSpecial<number>(5);
        if (breakArmor) {
            damage += Math.floor((breakArmor.value / 100) * def);
        }

        // 反击（沿用旧样板规则：按总回合数 turn 计算，1 回合击杀亦触发 1 次反击）
        const counterAttack = enemy.getSpecial<number>(6);
        if (counterAttack) {
            damage += turn * Math.floor((counterAttack.value / 100) * atk);
        }

        // 净化
        const purify = enemy.getSpecial<number>(7);
        if (purify) {
            damage += Math.floor(purify.value * mdef);
        }

        damage += (turn - 1) * enemyPerDamage;

        // 魔防
        damage -= mdef;

        // 未开启负伤时，如果伤害为负，则设为 0
        if (
            !handler.state.flags.getFieldValueDefaults(
                'enableNegativeDamage',
                false
            ) &&
            damage < 0
        ) {
            damage = 0;
        }

        // 固伤，无法被魔防减伤
        const fixedDamage = enemy.getSpecial<number>(20);
        if (fixedDamage) {
            damage += fixedDamage.value;
        }

        // 仇恨，无法被魔防减伤
        if (enemy.hasSpecial(15)) {
            damage += handler.state.flags.getFieldValueDefaults(
                'currHatred',
                0
            );
        }

        // 自爆
        if (enemy.hasSpecial(17)) {
            damage = Math.max(damage, hp - 1);
        }

        return {
            damage: Math.floor(damage),
            turn
        };
    }

    getCriticalLimit(
        handler: IReadonlyEnemyHandler<IEnemyAttr, IHeroAttr>,
        attribute: CriticalableHeroStatus<IHeroAttr>
    ): number {
        switch (attribute) {
            case 'atk': {
                if (handler.enemy.hasSpecial(3)) {
                    return Infinity;
                }
                return (
                    handler.enemy.getAttribute('def') +
                    handler.enemy.getAttribute('hp')
                );
            }
        }
        return handler.hero.getFinalAttribute(attribute);
    }
}
