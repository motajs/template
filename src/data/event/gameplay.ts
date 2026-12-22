import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IEnemyAttr } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import { IShopPlugin } from '../plugin/shop';
import { IMapAttachedData, setMapAttachedField } from '../map';
import {
    IBattleEventParam,
    IDisableShopEventParam,
    IForbidSaveEventParam,
    ISetEnemyEventParam,
    ISetFloorEventParam,
    ISetGlobalFlagEventParam,
    ISetGlobalValueEventParam,
    IShowHideStatusBarEventParam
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
        if (param.enabled) {
            manager.enableShop(param.id);
        } else {
            manager.disableShop(param.id);
        }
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
    }
}

export class EventHideStatusBar implements BuiltInFunction<
    IShowHideStatusBarEventParam,
    IBlockEventEnv
> {
    name: string = 'hideStatusBar';

    func(_param: IShowHideStatusBarEventParam, env: IBlockEventEnv) {
        env.state.flags.setFieldValue('hideStatusBar', true);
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
