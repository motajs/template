import { BuiltInFunction } from '@motajs/anon-tokyo';
import { SelectKey } from '@motajs/common';
import { IHeroAttribute } from '@user/data-base';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import { IShopPlugin } from '../plugin/shop';
import { IMapAttachedData, setMapAttachedField } from '../map';
import { nextRandom } from '../misc';
import {
    IBattleEventParam,
    IDisableShopEventParam,
    IForbidSaveEventParam,
    IRandEventParam,
    ISetEnemyEventParam,
    ISetFloorEventParam,
    ISetGlobalFlagEventParam,
    ISetGlobalValueEventParam,
    ISetValueEventParam,
    IShowHideStatusBarEventParam,
    SetValueOperator
} from './types';
import { getPossibleMap } from './utils';

export class EventBattle implements BuiltInFunction<
    IBattleEventParam,
    IBlockEventEnv
> {
    name: string = 'battle';

    constructor(private readonly state: ICoreState) {}

    async func(param: IBattleEventParam) {
        if (!isNil(param.x) && !isNil(param.y)) {
            const view = this.state.enemyContext.getEnemyByLoc(
                param.x,
                param.y
            );
            if (!view) return null;
            return this.state.combat.battle(view, param.force ?? true);
        }

        if (!isNil(param.enemy)) {
            const enemy = this.state.enemyManager.createEnemy(param.enemy);
            if (!enemy) return null;
            return this.state.combat.battleComputed(enemy, param.force ?? true);
        }

        return null;
    }
}

export class EventSetEnemy implements BuiltInFunction<
    ISetEnemyEventParam,
    IBlockEventEnv
> {
    name: string = 'setEnemy';

    func(param: ISetEnemyEventParam, env: IBlockEventEnv) {
        let modifiedCode: number | null = null;
        env.state.enemyManager.modifyPrefabAttribute(param.enemy, prefab => {
            modifiedCode = prefab.code;
            if (param.attr) {
                for (const key of Object.keys(
                    param.attr
                ) as (keyof IEnemyAttr)[]) {
                    const value = param.attr[key];
                    if (isNil(value)) continue;
                    prefab.setAttribute(key, value as never);
                }
            }
            if (param.add) {
                for (const key of Object.keys(param.add) as SelectKey<
                    IEnemyAttr,
                    number
                >[]) {
                    const delta = param.add[key];
                    if (isNil(delta)) continue;
                    prefab.addAttribute(key, delta);
                }
            }
            if (param.special) {
                if (param.special.clear) {
                    const existing = [...prefab.iterateSpecials()];
                    for (const sp of existing) {
                        prefab.deleteSpecial(sp.code);
                    }
                }
                if (param.special.remove) {
                    for (const code of param.special.remove) {
                        prefab.deleteSpecial(code);
                    }
                }
                if (param.special.add) {
                    for (const [code, value] of param.special.add) {
                        const creator = env.state.enemyManager.getSpecial(code);
                        if (!creator) continue;
                        const sp = creator();
                        if (value !== undefined) {
                            sp.setValue(value);
                        }
                        prefab.addSpecial(sp);
                    }
                }
            }
            return prefab;
        });

        // 同步刷新当前楼层已实例化的同类怪物，避免修改模板后本层怪物仍保留旧属性
        if (isNil(modifiedCode)) return;
        const context = (env.state as Partial<ICoreState>).enemyContext;
        if (!context) return;

        const targets: { readonly x: number; readonly y: number }[] = [];
        for (const [loc, view] of context.iterateEnemy()) {
            if (view.getBaseEnemy().code === modifiedCode) {
                targets.push({ x: loc.x, y: loc.y });
            }
        }
        if (targets.length === 0) return;
        for (const loc of targets) {
            const fresh = env.state.enemyManager.createEnemy(modifiedCode);
            if (fresh) {
                context.setEnemyAt(loc, fresh);
            }
        }
    }
}

export class EventDisableShop implements BuiltInFunction<
    IDisableShopEventParam,
    IBlockEventEnv
> {
    name: string = 'disableShop';

    constructor(private readonly state: ICoreState) {}

    func(param: IDisableShopEventParam) {
        const plugin =
            this.state.getDataPlugin<IShopPlugin>('data-shop-plugin');
        if (!plugin) return;

        const manager = plugin.plugin.manager;
        const quickShop = plugin.plugin.quickShop;
        if (param.enabled) {
            manager.enableShop(param.id);
            quickShop?.enable(param.id);
        } else {
            manager.disableShop(param.id);
            quickShop?.disable(param.id);
            if (plugin.plugin.shop.getCurrentShop()?.id === param.id) {
                plugin.plugin.shop.closeShop();
            }
        }
    }
}

/**
 * 按声明式运算符计算赋值结果
 */
function applySetValueOperator(
    current: unknown,
    value: unknown,
    operator: SetValueOperator
): unknown {
    if (operator === '=') return value;
    if (
        operator === '+=' &&
        (typeof current === 'string' || typeof value === 'string')
    ) {
        return `${String(current ?? '')}${String(value ?? '')}`;
    }
    const lhs = Number(current ?? 0);
    const rhs = Number(value ?? 0);
    switch (operator) {
        case '+=':
            return lhs + rhs;
        case '-=':
            return lhs - rhs;
        case '*=':
            return lhs * rhs;
        case '/=':
            return rhs === 0 ? lhs : lhs / rhs;
        case '%=':
            return rhs === 0 ? 0 : lhs % rhs;
    }
}

export class EventSetValue implements BuiltInFunction<
    ISetValueEventParam,
    IBlockEventEnv
> {
    name: string = 'setValue';

    func(param: ISetValueEventParam, env: IBlockEventEnv) {
        const operator = param.operator ?? '=';
        const name = param.name;

        if (name.startsWith('status:')) {
            const attrKey = name.slice('status:'.length) as keyof IHeroAttr;
            const attribute = env.state.hero
                .attribute as IHeroAttribute<IHeroAttr>;
            const curr = attribute.getBaseAttribute(attrKey);
            const next = applySetValueOperator(curr, param.value, operator);
            attribute.set(attrKey, next as never);
            return next;
        }

        if (name.startsWith('item:')) {
            const itemKey = name.slice('item:'.length);
            const curr = env.state.hero.items.itemCount(itemKey);
            const rawNext = applySetValueOperator(curr, param.value, operator);
            const next = Math.max(0, Math.floor(Number(rawNext) || 0));
            const delta = next - curr;
            if (delta !== 0) {
                env.state.hero.items.addItem(itemKey, delta);
            }
            return next;
        }

        const flagKey = name.startsWith('flag:')
            ? name.slice('flag:'.length)
            : name;
        const curr = env.state.flags.getFieldValue(flagKey);
        const next = applySetValueOperator(curr, param.value, operator);
        env.state.flags.setFieldValue(flagKey, next);
        return next;
    }
}

export class EventSetGlobalValue implements BuiltInFunction<
    ISetGlobalValueEventParam,
    IBlockEventEnv
> {
    name: string = 'setGlobalValue';

    func(param: ISetGlobalValueEventParam, env: IBlockEventEnv) {
        env.state.flags.setFieldValue(param.key, param.value);
    }
}

export class EventSetGlobalFlag implements BuiltInFunction<
    ISetGlobalFlagEventParam,
    IBlockEventEnv
> {
    name: string = 'setGlobalFlag';

    func(param: ISetGlobalFlagEventParam, env: IBlockEventEnv) {
        env.state.flags.setFieldValue(param.key, param.value);
    }
}

export class EventSetFloor implements BuiltInFunction<
    ISetFloorEventParam,
    IBlockEventEnv
> {
    name: string = 'setFloor';

    func(param: ISetFloorEventParam, env: IBlockEventEnv) {
        const map = getPossibleMap(env, param.floorId);
        if (!map) return;

        if (param.name === 'title' && typeof param.value === 'string') {
            map.setTitle(param.value);
        } else if (param.name === 'ratio' && typeof param.value === 'number') {
            map.setRatio(param.value);
        } else if (
            param.name === 'background' &&
            (typeof param.value === 'number' || typeof param.value === 'string')
        ) {
            const num = env.state.tileStore.num(param.value);
            if (!isNil(num)) {
                map.setBackground(num);
            }
        } else {
            setMapAttachedField(
                map,
                param.name as keyof IMapAttachedData,
                param.value as never
            );
        }
    }
}

export class EventShowStatusBar implements BuiltInFunction<
    IShowHideStatusBarEventParam,
    IBlockEventEnv
> {
    name: string = 'showStatusBar';

    func(_param: IShowHideStatusBarEventParam, env: IBlockEventEnv) {
        env.state.flags.setFieldValue('hideStatusBar', false);
        env.state.flags.setFieldValue('hideToolbox', false);
    }
}

export class EventHideStatusBar implements BuiltInFunction<
    IShowHideStatusBarEventParam,
    IBlockEventEnv
> {
    name: string = 'hideStatusBar';

    func(param: IShowHideStatusBarEventParam, env: IBlockEventEnv) {
        env.state.flags.setFieldValue('hideStatusBar', true);
        if (param?.toolbox !== undefined) {
            env.state.flags.setFieldValue(
                'hideToolbox',
                Boolean(param.toolbox)
            );
        }
    }
}

export class EventRand implements BuiltInFunction<
    IRandEventParam,
    IBlockEventEnv
> {
    name: string = 'rand';

    func(param: IRandEventParam, env: IBlockEventEnv): number {
        const result = nextRandom(env.state, param?.max);
        if (param?.flagKey) {
            env.state.flags.setFieldValue(param.flagKey, result);
        }
        return result;
    }
}

export class EventForbidSave implements BuiltInFunction<
    IForbidSaveEventParam,
    IBlockEventEnv
> {
    name: string = 'forbidSave';

    func(param: IForbidSaveEventParam, env: IBlockEventEnv) {
        env.state.flags.setFieldValue('forbidSave', param.forbid);
    }
}
