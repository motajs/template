import { BuiltInFunction, StatementType } from '@motajs/anon-tokyo';
import { ITileLocator } from '@motajs/common';
import {
    EventTrigger,
    FaceDirection,
    TileType
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import {
    IBlockEventEnv,
    IBlockEventParam,
    IMapDamageInfo,
    IMapDamageReducer
} from '@user/data-system';
import { MapDamageType } from '@/data/enemy';
import { changeFloorWithEvents, turnHeroDirection } from '@/data/hero';
import { IFunctionEventDefinition } from './event';

//#region 内建指令与通用辅助

async function callBuiltIn(
    env: IBlockEventEnv,
    functionName: string,
    parameters: Record<string, any>,
    isAsync = false
): Promise<unknown> {
    return env.system.executor.interpreter.exec(
        [
            {
                type: StatementType.Call,
                functionName,
                builtIn: true,
                async: isAsync,
                parameters
            }
        ],
        {},
        env
    );
}

interface ISwordlandIncFlagParam {
    readonly key: string;
    readonly delta: number;
}

class EventSwordlandIncFlag implements BuiltInFunction<
    ISwordlandIncFlagParam,
    IBlockEventEnv
> {
    name: string = 'swordland:incFlag';

    func(param: ISwordlandIncFlagParam, env: IBlockEventEnv): void {
        const state = env.state as ICoreState;
        const cur = state.flags.getFieldValueDefaults<number>(param.key, 0);
        state.flags.setFieldValue(param.key, cur + param.delta);
        evaluateSwordlandAutoEvents(state);
    }
}

export function createSwordlandBuiltIns(): BuiltInFunction[] {
    return [new EventSwordlandIncFlag()];
}

//#endregion

//#region 自动事件（autoEvent）评估

interface ISwordlandDoorAutoEvent {
    readonly id: string;
    readonly floorId: string;
    readonly x: number;
    readonly y: number;
    readonly currentFloor: boolean;
    readonly flagKey: string;
    readonly targetValue: number;
}

const SWORDLAND_DOOR_AUTO_EVENTS: readonly ISwordlandDoorAutoEvent[] = [
    { id: 'MT1:10,3', floorId: 'MT1', x: 10, y: 3, currentFloor: false, flagKey: 'D1', targetValue: 1 },
    { id: 'MT10:6,2', floorId: 'MT10', x: 6, y: 2, currentFloor: false, flagKey: 'D101', targetValue: 4 },
    { id: 'MT10:5,1', floorId: 'MT10', x: 5, y: 1, currentFloor: false, flagKey: 'D101', targetValue: 4 },
    { id: 'MT10:7,1', floorId: 'MT10', x: 7, y: 1, currentFloor: false, flagKey: 'D101', targetValue: 4 },
    { id: 'MT10:1,10', floorId: 'MT10', x: 1, y: 10, currentFloor: false, flagKey: 'D10', targetValue: 1 },
    { id: 'MT10:2,11', floorId: 'MT10', x: 2, y: 11, currentFloor: false, flagKey: 'D10', targetValue: 1 },
    { id: 'MT11:8,10', floorId: 'MT11', x: 8, y: 10, currentFloor: false, flagKey: 'D101', targetValue: 4 },
    { id: 'MT11:2,3', floorId: 'MT11', x: 2, y: 3, currentFloor: false, flagKey: 'D101', targetValue: 4 },
    { id: 'MT11:10,3', floorId: 'MT11', x: 10, y: 3, currentFloor: true, flagKey: 'D11', targetValue: 2 },
    { id: 'MT12:2,8', floorId: 'MT12', x: 2, y: 8, currentFloor: false, flagKey: 'D111', targetValue: 2 },
    { id: 'MT12:1,2', floorId: 'MT12', x: 1, y: 2, currentFloor: true, flagKey: 'D12', targetValue: 1 },
    { id: 'MT12:2,1', floorId: 'MT12', x: 2, y: 1, currentFloor: true, flagKey: 'D12', targetValue: 1 },
    { id: 'MT15:2,10', floorId: 'MT15', x: 2, y: 10, currentFloor: true, flagKey: 'D15', targetValue: 4 },
    { id: 'MT16:6,4', floorId: 'MT16', x: 6, y: 4, currentFloor: true, flagKey: 'D16', targetValue: 3 },
    { id: 'MT16:6,6', floorId: 'MT16', x: 6, y: 6, currentFloor: true, flagKey: 'D16', targetValue: 3 },
    { id: 'MT21:6,5', floorId: 'MT21', x: 6, y: 5, currentFloor: true, flagKey: 'D201', targetValue: 3 },
    { id: 'MT21:5,6', floorId: 'MT21', x: 5, y: 6, currentFloor: true, flagKey: 'D201', targetValue: 3 },
    { id: 'MT21:6,7', floorId: 'MT21', x: 6, y: 7, currentFloor: true, flagKey: 'D201', targetValue: 3 },
    { id: 'MT21:7,6', floorId: 'MT21', x: 7, y: 6, currentFloor: true, flagKey: 'D201', targetValue: 3 },
    { id: 'MT21:9,6', floorId: 'MT21', x: 9, y: 6, currentFloor: true, flagKey: 'D20', targetValue: 6 },
    { id: 'MT21:10,5', floorId: 'MT21', x: 10, y: 5, currentFloor: true, flagKey: 'D20', targetValue: 6 },
    { id: 'MT21:2,5', floorId: 'MT21', x: 2, y: 5, currentFloor: true, flagKey: 'D20', targetValue: 6 }
];

function hasEnemyAt(state: ICoreState, floorId: string, x: number, y: number): boolean {
    const layer = state.maps.getMap(floorId)?.eventLayer;
    if (!layer || !layer.inMap(x, y)) return false;
    const block = layer.getBlock(x, y);
    return block > 0 && state.tileStore.getType(block) === TileType.Enemy;
}

export function evaluateSwordlandAutoEvents(state: ICoreState): void {
    const curFloor = state.hero.location.floorId;
    if (!curFloor) return;

    for (const ev of SWORDLAND_DOOR_AUTO_EVENTS) {
        if (ev.currentFloor && ev.floorId !== curFloor) continue;
        const doneKey = `swordland:auto:${ev.id}`;
        if (state.flags.getFieldValueDefaults<boolean>(doneKey, false)) {
            continue;
        }
        const curVal = state.flags.getFieldValueDefaults<number>(ev.flagKey, 0);
        if (curVal !== ev.targetValue) continue;
        state.flags.setFieldValue(doneKey, true);
        const layer = state.maps.getMap(ev.floorId)?.eventLayer;
        if (layer && layer.inMap(ev.x, ev.y) && layer.getBlock(ev.x, ev.y) > 0) {
            layer.removeBlock(ev.x, ev.y);
        }
    }

    // MT22[6,6]: 五芒星阵法召唤隐藏终极 Boss 绿色史莱姆
    if (curFloor === 'MT22') {
        const doneKey = 'swordland:auto:MT22:6,6';
        if (!state.flags.getFieldValueDefaults<boolean>(doneKey, false)) {
            const ok =
                hasEnemyAt(state, 'MT22', 5, 5) &&
                hasEnemyAt(state, 'MT22', 5, 7) &&
                hasEnemyAt(state, 'MT22', 7, 5) &&
                hasEnemyAt(state, 'MT22', 7, 7) &&
                !hasEnemyAt(state, 'MT22', 6, 5) &&
                !hasEnemyAt(state, 'MT22', 5, 6) &&
                !hasEnemyAt(state, 'MT22', 7, 6) &&
                !hasEnemyAt(state, 'MT22', 6, 7);
            if (ok) {
                state.flags.setFieldValue(doneKey, true);
                const layer = state.maps.getMap('MT22')?.eventLayer;
                const bossNum = state.tileStore.num('greenSlime');
                if (layer && bossNum !== undefined) {
                    layer.setBlock(bossNum, 6, 6);
                }
            }
        }
    }
}

/**
 * 刀剑萌域 2.9 旧版地图伤害归约器：先结算领域/阻击/激光/血网，再对剩余血量按 Math.ceil(leftHp / 2) 结算单次夹击
 */
class SwordlandLegacyMapDamageReducer implements IMapDamageReducer {
    constructor(private readonly state: ICoreState) {}

    reduce(info: Iterable<Readonly<IMapDamageInfo>>): Readonly<IMapDamageInfo> {
        let baseDamage = 0;
        let hasBetween = false;
        let type = MapDamageType.Unknown;
        let maxDamage = -Infinity;
        const extra = {
            catch: new Set<ITileLocator>(),
            repulse: new Set<ITileLocator>()
        };

        for (const item of info) {
            item.extra.catch.forEach(v => extra.catch.add(v));
            item.extra.repulse.forEach(v => extra.repulse.add(v));
            if (item.type === MapDamageType.Between) {
                hasBetween = true;
                continue;
            }
            baseDamage += item.damage;
            if (item.damage > maxDamage) {
                maxDamage = item.damage;
                type = item.type;
            }
        }

        let totalDamage = baseDamage;
        if (hasBetween) {
            const heroHp = this.state.hero.attribute.getFinalAttribute('hp');
            const leftHp = heroHp - baseDamage;
            if (leftHp > 1) {
                const betweenDmg = Math.ceil(leftHp / 2);
                totalDamage += betweenDmg;
                if (betweenDmg > maxDamage) {
                    maxDamage = betweenDmg;
                    type = MapDamageType.Between;
                }
            }
        }

        return {
            damage: totalDamage,
            extra,
            type
        };
    }
}

export function attachSwordlandAutoEventHooks(state: ICoreState): void {
    state.enemyContext
        .getMapDamage()
        ?.useReducer(new SwordlandLegacyMapDamageReducer(state));
    state.combat.addHook({
        onAfterCombat: async () => {
            evaluateSwordlandAutoEvents(state);
        }
    });
    state.hero.location.addHook({
        onSetFloor: () => {
            evaluateSwordlandAutoEvents(state);
        }
    });
    state.hero.location.mover.addHook({
        onStepEnd: async () => {
            evaluateSwordlandAutoEvents(state);
        }
    });
    state.hero.items.addHook({
        onUseItem: () => {
            evaluateSwordlandAutoEvents(state);
        }
    });
}

//#endregion

//#region 商店、道具与剧情事件

async function runShopLoop(
    env: IBlockEventEnv,
    shopId: 'shop1' | 'shop2' | 'shop3'
): Promise<void> {
    const state = env.state as ICoreState;
    const attr = state.hero.getModifiableAttribute();

    while (true) {
        const money = state.hero.attribute.getFinalAttribute('money');
        let choices: (readonly [number, string])[];

        if (shopId === 'shop1') {
            choices = [
                [0, '生命+800'],
                [1, '攻击+1'],
                [2, '防御+2'],
                [3, '护盾+25'],
                [-1, '离开'],
                [4, '离开']
            ];
        } else if (shopId === 'shop2') {
            choices = [
                [0, '生命+2400'],
                [1, '攻击+3'],
                [2, '防御+6'],
                [3, '护盾+75'],
                [-1, '离开'],
                [4, '离开']
            ];
        } else {
            choices = [
                [0, '黄钥匙（100金币）'],
                [1, '蓝钥匙（250金币）'],
                [2, '红钥匙（500金币）'],
                [3, '解毒药水（300金币）'],
                [-1, '离开'],
                [4, '离开']
            ];
        }

        state.flags.deleteField('swordlandShopChoice');
        await callBuiltIn(
            env,
            'choices',
            { choices, flagKey: 'swordlandShopChoice' },
            true
        );
        const picked = state.flags.getFieldValue<number>('swordlandShopChoice');
        if (picked === undefined || picked < 0 || picked >= 4) {
            break;
        }

        if (shopId === 'shop1') {
            const times = state.flags.getFieldValueDefaults<number>('shop1', 0);
            const cost = 86 + 3 * times;
            if (money < cost) continue;
            attr.add('money', -cost);
            state.flags.setFieldValue('shop1', times + 1);
            if (picked === 0) attr.add('hp', 800);
            else if (picked === 1) attr.add('atk', 1);
            else if (picked === 2) attr.add('def', 2);
            else if (picked === 3) attr.add('mdef', 25);
        } else if (shopId === 'shop2') {
            const times = state.flags.getFieldValueDefaults<number>('shop2', 0);
            const cost = 250 + 11 * times;
            if (money < cost) continue;
            attr.add('money', -cost);
            state.flags.setFieldValue('shop2', times + 1);
            if (picked === 0) attr.add('hp', 2400);
            else if (picked === 1) attr.add('atk', 3);
            else if (picked === 2) attr.add('def', 6);
            else if (picked === 3) attr.add('mdef', 75);
        } else {
            if (picked === 0) {
                if (money < 100) continue;
                attr.add('money', -100);
                state.hero.items.addItem('yellowKey', 1);
            } else if (picked === 1) {
                if (money < 250) continue;
                attr.add('money', -250);
                state.hero.items.addItem('blueKey', 1);
            } else if (picked === 2) {
                if (money < 500) continue;
                attr.add('money', -500);
                state.hero.items.addItem('redKey', 1);
            } else if (picked === 3) {
                if (money < 300) continue;
                attr.add('money', -300);
                state.hero.items.addItem('poisonWine', 1);
            }
        }
    }
}

async function runGemPointChoices(
    env: IBlockEventEnv,
    hpGain: number,
    defGain: number,
    mdefGain: number
): Promise<void> {
    const state = env.state as ICoreState;
    const attr = state.hero.getModifiableAttribute();
    for (let i = 0; i < 2; i++) {
        await callBuiltIn(
            env,
            'choices',
            {
                flagKey: 'swordlandGemChoice',
                choices: [
                    [0, `生命+${hpGain}`],
                    [1, `防御+${defGain}`],
                    [2, `护盾+${mdefGain}`]
                ]
            },
            true
        );
        const picked = state.flags.getFieldValue<number>('swordlandGemChoice');
        if (picked === 0) attr.add('hp', hpGain);
        else if (picked === 1) attr.add('def', defGain);
        else if (picked === 2) attr.add('mdef', mdefGain);
    }
}

export const swordlandCustomEvents: Record<string, IFunctionEventDefinition> = {
    'swordland:hard-1': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            state.flags.setFieldValue('hardNum', 1);
            state.hero.items.addItem('lifeWand', 99);
            turnHeroDirection(state, FaceDirection.Down, true);
        }
    },
    'swordland:hard-2': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            state.flags.setFieldValue('hardNum', 2);
            await callBuiltIn(env, 'setEnemy', {
                enemy: 'greenSlime',
                special: { remove: [20], add: [[20, 127623]] }
            });
            turnHeroDirection(state, FaceDirection.Down, true);
        }
    },
    'swordland:afterBattle-swordsman': {
        trigger: EventTrigger.OnAfterBattle,
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            const cur = state.flags.getFieldValueDefaults<number>('D10', 0);
            state.flags.setFieldValue('D10', cur + 1);
            evaluateSwordlandAutoEvents(state);
        }
    },
    'swordland:afterBattle-soldier': {
        trigger: EventTrigger.OnAfterBattle,
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            const cur = state.flags.getFieldValueDefaults<number>('D101', 0);
            state.flags.setFieldValue('D101', cur + 1);
            evaluateSwordlandAutoEvents(state);
        }
    },
    'swordland:bossAfterBattle': {
        trigger: EventTrigger.OnAfterBattle,
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            const hardNum = state.flags.getFieldValueDefaults<number>(
                'hardNum',
                2
            );
            if (hardNum === 1) {
                const wands = state.hero.items.itemCount('lifeWand');
                state.hero.getModifiableAttribute().add('hp', 1000000 * wands);
                await callBuiltIn(env, 'win', { reason: '佬中佬' });
            } else {
                await callBuiltIn(env, 'win', { reason: '血海萌中萌' });
            }
        }
    },
    'swordland:mt10-boss': {
        trigger: EventTrigger.OnTouch,
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            await callBuiltIn(env, 'battle', { enemy: 'steelGuard' }, true);
            if (state.flags.getFieldValueDefaults<boolean>('lose', false)) {
                return false;
            }
            const target = state.maps.getMap('MT11');
            if (target) {
                await changeFloorWithEvents(state, state.eventSystem, {
                    target,
                    x: 6,
                    y: 11,
                    face: FaceDirection.Up
                });
            }
            return false;
        }
    },
    'swordland:npc-shop1': {
        trigger: EventTrigger.OnTouch,
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            state.flags.setFieldValue('S1', 1);
            await runShopLoop(env, 'shop1');
            return false;
        }
    },
    'swordland:npc-shop2': {
        trigger: EventTrigger.OnTouch,
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            state.flags.setFieldValue('S2', 1);
            await runShopLoop(env, 'shop2');
            return false;
        }
    },
    'swordland:npc-shop3': {
        trigger: EventTrigger.OnTouch,
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            state.flags.setFieldValue('S3', 1);
            await runShopLoop(env, 'shop3');
            return false;
        }
    },
    'swordland:shop1': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            await runShopLoop(env, 'shop1');
        }
    },
    'swordland:shop2': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            await runShopLoop(env, 'shop2');
        }
    },
    'swordland:shop3': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            await runShopLoop(env, 'shop3');
        }
    },
    'swordland:use-yellowGem': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            await runGemPointChoices(env, 600, 1, 15);
        }
    },
    'swordland:use-orangeGem': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            await runGemPointChoices(env, 800, 1, 16);
        }
    },
    'swordland:use-lifeWand': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            await callBuiltIn(env, 'input', { flagKey: 'input' }, true);
            const raw = state.flags.getFieldValue<number>('input');
            const count = typeof raw === 'number' ? Math.floor(raw) : 0;
            const owned = state.hero.items.itemCount('lifeWand');
            if (count > 0 && count <= owned) {
                state.hero.items.addItem('lifeWand', -count);
                state.hero.getModifiableAttribute().add('hp', count * 800);
            }
        }
    },
    'swordland:pick-dagger': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            state.hero.items.addItem('yellowKey', 2);
        }
    },
    'swordland:pick-hammer': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            state.hero.items.addItem('yellowKey', 3);
        }
    },
    'swordland:pick-superPotion': {
        handler: async (_param: IBlockEventParam, env: IBlockEventEnv) => {
            const state = env.state as ICoreState;
            const attr = state.hero.getModifiableAttribute();
            const hp = attr.getFinalAttribute('hp');
            if (hp > 0) attr.add('hp', hp);
        }
    }
};

//#endregion
