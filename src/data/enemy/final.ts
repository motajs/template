import { IEnemyFinalEffect, IEnemyHandler } from '@user/data-system';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { syncEnemyAuraBuffPct } from './aura';

export class MainEnemyFinalEffect implements IEnemyFinalEffect<
    IEnemyAttr,
    IHeroAttr
> {
    readonly priority: number = 0;

    apply(handler: IEnemyHandler<IEnemyAttr, IHeroAttr>): void {
        const enemy = handler.enemy;
        const heroAtk = Math.floor(
            Math.max(0, handler.hero.getFinalAttribute('atk'))
        );
        const heroDef = Math.floor(
            Math.max(0, handler.hero.getFinalAttribute('def'))
        );
        const auraPct = syncEnemyAuraBuffPct(handler.context, enemy);

        // 8 - 模仿（若同时受光环影响，则按先模仿后光环计算）
        if (enemy.hasSpecial(8)) {
            const targetAtk = Math.floor(
                (heroAtk * (100 + auraPct.atkPct)) / 100
            );
            const targetDef = Math.floor(
                (heroDef * (100 + auraPct.defPct)) / 100
            );
            enemy.setAttribute('atk', targetAtk);
            enemy.setAttribute('def', targetDef);
        }

        // 3 - 坚固（若同时受光环影响，则按先坚固后光环计算）
        if (enemy.hasSpecial(3)) {
            const solidBase = Math.max(0, heroAtk - 1);
            const auraSolid = Math.floor(
                (solidBase * (100 + auraPct.defPct)) / 100
            );
            const target = Math.max(enemy.getAttribute('def'), auraSolid);
            enemy.setAttribute('def', target);
        }
    }
}
