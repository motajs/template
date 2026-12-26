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
        const def = Math.floor(Math.max(0, hero.getFinalAttribute('def')));
        const rawMdef = this.inGuard
            ? 0
            : Math.floor(Math.max(0, hero.getFinalAttribute('mdef')));

        const flags = handler.state.flags;
        const tianlian = flags.getFieldValueDefaults<number>('tianlian', 0);
        const baichan = flags.getFieldValueDefaults<number>('baichan', 0);
        const baichan2 = flags.getFieldValueDefaults<number>('baichan2', 0);
        const tianlian2 = flags.getFieldValueDefaults<number>('tianlian2', 0);
        const qingxu1 = flags.getFieldValueDefaults<number>('qingxu1', 0);
        const qingxu2 = flags.getFieldValueDefaults<number>('qingxu2', 0);
        const qingxu3 = flags.getFieldValueDefaults<number>('qingxu3', 0);
        const glx01 = flags.getFieldValueDefaults<number>('glx01', 0);

        const mdef = rawMdef + Math.round((rawMdef * tianlian) / 100);

        // 模仿与坚固在此同步响应克隆勇士的属性变动，并保持先模仿/坚固后光环顺序，确保临界二分试探不算出假临界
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

        // 斯莉英雄传圣护技能战前扣减
        monDef -= Math.round((monDef * baichan) / 100);
        monHp -= Math.round((baseAtk * baichan2) / 100);
        monHp -= Math.round((mdef * tianlian2) / 100);
        monHp -= Math.round((monAtk * (tianlian2 * 2)) / 100);
        if (baseAtk >= monDef) {
            monHp -= Math.round((baseAtk - monDef) * qingxu1);
        }
        monHp -= Math.round((baseAtk * qingxu2) / 100);
        if (glx01 === 1) {
            monHp -= Math.round((monHp * 2) / 3);
        }
        if (monHp <= 0) {
            monHp = 1;
        }

        const doubleStrike =
            flags.getFieldValueDefaults<number>('skill', 0) === 1;
        const atk = doubleStrike ? baseAtk * 2 : baseAtk;

        // 无敌
        if (
            enemy.hasSpecial(18) &&
            handler.state.hero.items.itemCount('cross') < 1
        ) {
            return { damage: Infinity, turn: 0 };
        }

        /** 战前额外伤害 */
        let initDamage = 0;

        // 吸血
        const vampire = enemy.getSpecial<ISpecial9Value>(9);
        if (vampire) {
            const value = Math.floor((vampire.value.vampire / 100) * hp);
            if (vampire.value.add) {
                monHp += value;
            }
            initDamage += value;
        }

        /** 怪物每轮造成的伤害 */
        let enemyPerDamage = enemy.hasSpecial(2) ? monAtk : monAtk - def;
        if (enemyPerDamage < 0) enemyPerDamage = 0;

        const multiHit = enemy.getSpecial<number>(4);
        if (multiHit) {
            enemyPerDamage *= multiHit.value;
        }
        if (enemy.hasSpecial(28)) {
            enemyPerDamage *= 8;
        }
        if (enemy.hasSpecial(38)) {
            enemyPerDamage *= 3;
        }

        // 反击
        const counterAttack = enemy.getSpecial<number>(6);
        const counterDamage = counterAttack
            ? Math.floor((counterAttack.value / 100) * atk)
            : 0;

        // 先攻与斯莉连击先攻特技
        if (enemy.hasSpecial(1)) initDamage += enemyPerDamage;
        if (enemy.hasSpecial(29)) initDamage += enemyPerDamage * 5;
        if (enemy.hasSpecial(35)) initDamage += enemyPerDamage * 3;
        if (enemy.hasSpecial(37)) initDamage += enemyPerDamage * 6;

        // 破甲
        const breakArmor = enemy.getSpecial<number>(5);
        if (breakArmor) {
            initDamage += Math.floor((breakArmor.value / 100) * def);
        }

        // 净化
        const purify = enemy.getSpecial<number>(7);
        if (purify) {
            initDamage += Math.floor(purify.value * mdef);
        }

        // 30 妖咒狂袭 & 36 一剑满山红
        if (enemy.hasSpecial(30)) {
            initDamage += Math.floor(1 * mdef);
            monHp += Math.round((atk * 50) / 100);
        }
        if (enemy.hasSpecial(36)) {
            initDamage += atk * 2;
        }

        // 勇士每轮伤害
        const heroPerDamage = Math.max(atk - monDef, 0);
        if (heroPerDamage <= 0) {
            return { damage: Infinity, turn: 0 };
        }

        let turn = Math.ceil(monHp / heroPerDamage) + this.guardExtraTurn;

        // 支援
        const guards = enemy.getAttribute('guard');
        if (guards.size > 0 && !this.inGuard) {
            this.inGuard = true;
            this.guardExtraTurn = 0;
            for (const view of guards) {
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
                initDamage += extraInfo.damage;
            }
            turn += this.guardExtraTurn;
            this.guardExtraTurn = 0;
            this.inGuard = false;
        }

        let damage =
            initDamage + (turn - 1) * enemyPerDamage + turn * counterDamage;

        // 护盾与白蝉吸血
        damage -= mdef;
        damage -= Math.round((atk * baichan2) / 100);

        // 道心·天山脉
        const crystal = Math.round((def * qingxu3) / 100);
        if (damage >= crystal) {
            damage -= crystal;
        } else if (damage >= 0) {
            damage = 0;
        }

        // 难度减伤/回血倍率
        const hard = flags.getFieldValue<string | number>('hard');
        if (hard === 'Easy' || hard === 1) {
            damage = damage >= 0 ? damage * 0.5 : damage * 2;
        } else if (hard === 'Normal' || hard === 2) {
            damage = damage >= 0 ? damage * 0.75 : damage * 1.5;
        }

        if (
            !flags.getFieldValueDefaults('enableNegativeDamage', false) &&
            damage < 0
        ) {
            damage = 0;
        }

        damage = Math.floor(damage);

        // 仇恨与固伤在 getDamageInfo 之外叠加（libs/enemys.js:getExtraDamage）
        if (enemy.hasSpecial(15)) {
            damage += flags.getFieldValueDefaults('currHatred', 0);
        }
        const fixedDamage = enemy.getSpecial<number>(20);
        if (fixedDamage) {
            damage += fixedDamage.value;
        }

        // 自爆
        if (enemy.hasSpecial(17)) {
            damage = Math.max(damage, hp - 1);
        }

        return {
            damage,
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
