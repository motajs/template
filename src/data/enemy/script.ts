import { ITileLocator } from '@motajs/common';
import { EventTrigger, IEnemyAttr, IHeroAttr } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import {
    ICombatFlowHandler,
    ICombatScript,
    IEnemyDamageInfo,
    IGameEventInvocation
} from '@user/data-system';
import { isNil } from 'lodash-es';
import { DOUBLE_STRIKE_MANA_COST, executeEventById } from '../hero';

export class MainCombatScript implements ICombatScript<IEnemyAttr, IHeroAttr> {
    priority: number = 0;

    constructor(private readonly state?: ICoreState) {}

    /**
     * 收集指定战斗坐标上对应触发器的点事件与图块事件
     */
    private collectBattleEvents(
        handler: ICombatFlowHandler<IEnemyAttr, IHeroAttr>,
        trigger: EventTrigger
    ): IGameEventInvocation[] {
        if (!this.state || !handler.onMap) return [];
        const floorId = handler.context.floor;
        if (isNil(floorId)) return [];
        const map = this.state.maps.getMap(floorId);
        const eventLayer = map?.eventLayer;
        if (!eventLayer) return [];
        return this.state.eventSystem.collectEvent(
            eventLayer,
            trigger,
            handler.locator.x,
            handler.locator.y
        );
    }

    async before(
        info: IEnemyDamageInfo<IEnemyAttr, IHeroAttr>,
        handler: ICombatFlowHandler<IEnemyAttr, IHeroAttr>
    ): Promise<boolean> {
        const hero = handler.hero;

        // 禁用战斗开关检查（非强制战斗时拦截）
        if (
            !handler.force &&
            handler.state.flags.getFieldValueDefaults('noBattle', false)
        ) {
            handler.state.emitTip('当前禁止战斗！', info.handler.enemy.code);
            return false;
        }

        // 如果伤害大于等于勇士血量（含无法破防的 Infinity），直接不允许战斗
        if (!handler.force && hero.getFinalAttribute('hp') <= info.damage) {
            handler.state.emitTip('你打不过此怪物！', info.handler.enemy.code);
            return false;
        }

        // 执行挂在怪物格上的战前事件，若任一事件显式返回 false 则取消本次战斗
        const beforeEvents = this.collectBattleEvents(
            handler,
            EventTrigger.OnBeforeBattle
        );
        if (this.state && beforeEvents.length > 0) {
            const results = await this.state.eventSystem.executor.execute<
                unknown[]
            >(beforeEvents, { custom: {} });
            if (Array.isArray(results) && results.some(v => v === false)) {
                return false;
            }
        }

        return true;
    }

    async after(
        info: IEnemyDamageInfo<IEnemyAttr, IHeroAttr>,
        handler: ICombatFlowHandler<IEnemyAttr, IHeroAttr>
    ): Promise<void> {
        const hero = handler.hero;
        const readonlyEnemy = info.handler.enemy;

        // 先收集战后事件与支援怪坐标，避免移除图块触发上下文重建后丢失图块事件和视图坐标
        const afterEvents = this.collectBattleEvents(
            handler,
            EventTrigger.OnAfterBattle
        );
        const guardLocators: ITileLocator[] = [];
        if (handler.onMap) {
            for (const guardView of readonlyEnemy.getAttribute('guard')) {
                const loc = handler.context.getEnemyLocatorByView(guardView);
                if (loc) {
                    guardLocators.push({ x: loc.x, y: loc.y });
                }
            }
        }

        // 结算战斗伤害（强制战斗且伤害为 Infinity 时扣至 0 血，避免出现 -Infinity）
        const currentHp = hero.getFinalAttribute('hp');
        const hpLoss = Number.isFinite(info.damage) ? info.damage : currentHp;
        hero.add('hp', -hpLoss);
        handler.state.flags.addFieldValue('battles', 1);

        // 计算金币、经验与加点，支援怪也算上
        const baseExp = readonlyEnemy.getAttribute('exp');
        const baseMoney = readonlyEnemy.getAttribute('money');
        const basePoint = readonlyEnemy.getAttribute('point') ?? 0;
        const [guardExp, guardMoney, guardPoint] = [
            ...readonlyEnemy.getAttribute('guard')
        ].reduce(
            (prev, curr) => {
                const attr = curr.getComputedEnemy();
                const exp = attr.getAttribute('exp');
                const money = attr.getAttribute('money');
                const point = attr.getAttribute('point') ?? 0;
                return [prev[0] + exp, prev[1] + money, prev[2] + point];
            },
            [0, 0, 0]
        );

        const totalExp = baseExp + guardExp;
        const hasCoin = handler.state.hero.items.itemCount('coin') > 0;
        const rawMoney = baseMoney + guardMoney;
        const totalMoney = hasCoin ? rawMoney * 2 : rawMoney;
        const enableAddPoint = handler.state.flags.getFieldValueDefaults(
            'enableAddPoint',
            false
        );
        const totalPoint = enableAddPoint ? basePoint + guardPoint : 0;

        // 结算主动技能二倍斩消耗并自动关闭
        if (
            handler.state.flags.getFieldValueDefaults<number>('skill', 0) === 1
        ) {
            hero.add('mana', -DOUBLE_STRIKE_MANA_COST);
            handler.state.flags.setFieldValue('skill', 0);
        }

        // 斯莉英雄传诅咒仅屏蔽经验，不屏蔽金币（functions.js:302）
        const cursed = handler.state.flags.getFieldValueDefaults(
            'curse',
            false
        );
        const gainedMoney = totalMoney;
        const gainedExp = cursed ? 0 : totalExp;
        const gainedPoint = cursed ? 0 : totalPoint;
        if (gainedMoney !== 0) {
            hero.add('money', gainedMoney);
        }
        if (gainedExp !== 0) {
            hero.add('exp', gainedExp);
        }
        if (gainedPoint > 0) {
            handler.state.flags.addFieldValue('point', gainedPoint);
        }

        // 从地图事件层移除被击败的怪物及其支援怪
        if (handler.onMap && !isNil(handler.context.floor)) {
            const map = handler.state.maps.getMap(handler.context.floor);
            const eventLayer = map?.eventLayer;
            if (eventLayer) {
                eventLayer.removeBlock(handler.locator.x, handler.locator.y);
                for (const loc of guardLocators) {
                    eventLayer.removeBlock(loc.x, loc.y);
                }
            }
        }

        // 进行全局提示
        const pointText = gainedPoint > 0 ? `，加点+${gainedPoint}` : '';
        handler.state.emitTip(
            `打败${readonlyEnemy.getAttribute('name')}，金币+${gainedMoney}，经验+${gainedExp}${pointText}。`,
            readonlyEnemy.code
        );

        // 开启 enableAddPoint 且获得加点时，触发公共事件 addPoint 弹出加点选择对话框
        if (gainedPoint > 0 && this.state?.eventStore.getEvent('addPoint')) {
            await executeEventById(this.state, 'addPoint', {
                point: gainedPoint
            });
        }

        // 执行挂在怪物格上的战后事件
        if (this.state && afterEvents.length > 0) {
            await this.state.eventSystem.executor.execute<void>(afterEvents, {
                custom: {}
            });
        }
    }
}
