import { ICoreState } from '@user/data-state';
import { Enemy, IReadonlyEnemy } from '@user/data-base';
import {
    IEnemyAttr,
    IEnemyRawData,
    IHeroAttr,
    TileType
} from '@user/data-common';
import { isNil } from 'lodash-es';
import { createSpecials } from './special';
import {
    DamageSystem,
    EnemyContext,
    IEnemyContext,
    IStateSystem,
    MapDamage
} from '@user/data-system';
import {
    SpecialAuraConverter,
    CommonAuraConverter,
    GuardAuraConverter
} from './aura';
import { MainEnemyFinalEffect } from './final';
import { MainDamageCalculator } from './calculator';
import { MainEnemyComparer } from './comparer';
import { MainMapDamageConverter, MainMapDamageReducer } from './mapDamage';
import { IEnemyInitializationReturns, MapDamageType } from './types';
import {
    EnemyChangeFloorHooks,
    EnemyCombatHooks,
    EnemyHeroAttributeHooks,
    EnemyMoveHooks,
    EnemyPathfindingHooks
} from './hook';
import { MainCombatScript } from './script';

/**
 * 根据已加载的怪物配置重建全部怪物模板并建立存档对比基准
 * @param state 数据端主对象
 */
export function buildEnemyPrefabsFromConfig(state: ICoreState): void {
    state.enemyManager.clearPrefabs();
    const rawEnemies =
        state.loader.getConfig<IEnemyRawData<IEnemyAttr>[]>('enemy') ?? [];
    const reference = new Map<number, IReadonlyEnemy<IEnemyAttr>>();
    for (const raw of rawEnemies) {
        const id = state.tileStore.numberToId(raw.num) ?? String(raw.num);
        const enemy = new Enemy<IEnemyAttr>(id, raw.num, {
            ...raw.attribute,
            guard: new Set()
        });
        for (const [codeStr, value] of Object.entries(raw.special)) {
            const creator = state.enemyManager.getSpecial(Number(codeStr));
            if (!creator) continue;
            const special = creator();
            if (!isNil(value)) {
                special.setValue(value);
            }
            enemy.addSpecial(special);
        }
        state.enemyManager.addPrefab(enemy);
        reference.set(raw.num, enemy);
    }
    state.enemyManager.compareWith(reference);
}

/**
 * 为指定楼层构造一个独立的怪物上下文（用于浏览地图与跨层怪物手册显伤/临界预览）
 * @param state 执行层状态对象
 * @param floorId 目标楼层 id
 */
export function createFloorEnemyContext(
    state: IStateSystem,
    floorId: string
): IEnemyContext<IEnemyAttr, IHeroAttr> | null {
    const map = state.maps.getMap(floorId);
    if (!map || !map.eventLayer) return null;

    const ctx = new EnemyContext<IEnemyAttr, IHeroAttr>(state);
    const damageSystem = new DamageSystem(ctx);
    const mapDamage = new MapDamage(ctx);
    damageSystem.useCalculator(new MainDamageCalculator());
    mapDamage.useReducer(new MainMapDamageReducer(state));
    mapDamage.useConverter(new MainMapDamageConverter());
    ctx.attachDamageSystem(damageSystem);
    ctx.attachMapDamage(mapDamage);
    ctx.bindHero(state.hero.getAttribute());
    ctx.registerAuraConverter(new CommonAuraConverter());
    ctx.registerAuraConverter(new GuardAuraConverter());
    ctx.registerAuraConverter(new SpecialAuraConverter());
    ctx.registerFinalEffect(new MainEnemyFinalEffect());

    ctx.setFloor(floorId);
    ctx.resize(map.width, map.height);
    const layer = map.eventLayer;
    const width = layer.width;
    const data = layer.getMapData();
    const hasAmulet = (state.hero.items?.itemCount('amulet') ?? 0) > 0;
    const lavaDmg = state.flags.getFieldValue<number>('lavaDamage') ?? 100;
    for (let i = 0; i < data.length; i++) {
        const num = data[i];
        if (num <= 0) continue;
        const x = i % width;
        const y = Math.floor(i / width);
        if (state.tileStore.getType(num) === TileType.Enemy) {
            const enemy = state.enemyManager.createEnemy(num);
            if (enemy) {
                ctx.setEnemyAt({ x, y }, enemy);
            }
            continue;
        }
        if (
            !hasAmulet &&
            lavaDmg > 0 &&
            state.tileStore.numberToId(num) === 'lavaNet'
        ) {
            mapDamage.addMapDamage(
                { x, y },
                {
                    damage: lavaDmg,
                    type: MapDamageType.LavaNet,
                    extra: { catch: new Set(), repulse: new Set() }
                }
            );
        }
    }
    ctx.buildup();
    return ctx;
}

/**
 * 初始化怪物相关内容
 * @param state 数据端主对象
 * @param config 数据端配置
 */
export function initializeEnemy(
    state: ICoreState
): IEnemyInitializationReturns {
    // 怪物管理器初始化
    const comparer = new MainEnemyComparer();
    state.enemyManager.attachEnemyComparer(comparer);

    // 特殊属性定义注册
    const specials = createSpecials(state);
    for (const [code, cons] of specials) {
        state.enemyManager.registerSpecial(code, cons);
    }

    // 根据原始怪物配置注册怪物模板并建立存档对比基准
    buildEnemyPrefabsFromConfig(state);

    // 初始化怪物上下文
    const ctx = state.enemyContext;
    const damageSystem = new DamageSystem(ctx);
    const mapDamage = new MapDamage(ctx);
    damageSystem.useCalculator(new MainDamageCalculator());
    mapDamage.useReducer(new MainMapDamageReducer(state));
    mapDamage.useConverter(new MainMapDamageConverter());
    ctx.attachDamageSystem(damageSystem);
    ctx.attachMapDamage(mapDamage);
    ctx.bindHero(state.hero.getAttribute());

    // 注册光环转换器
    ctx.registerAuraConverter(new CommonAuraConverter());
    ctx.registerAuraConverter(new GuardAuraConverter());
    ctx.registerAuraConverter(new SpecialAuraConverter());

    // 注册怪物最终效果
    ctx.registerFinalEffect(new MainEnemyFinalEffect());

    // 绑定战斗流程所需的勇士、怪物上下文与伤害系统，并添加默认战前战后脚本
    state.combat.bindHero(state.hero.getModifiableAttribute());
    state.combat.bindContext(ctx);
    state.combat.bindDamage(damageSystem);
    state.combat.addCombatScript(new MainCombatScript(state));

    // 注册相关的钩子
    const moveHook = new EnemyMoveHooks(state);
    state.hero.location.mover.addHook(moveHook);
    state.pathfinding.addHook(new EnemyPathfindingHooks(state));
    const combatHook = new EnemyCombatHooks(state);
    state.combat.addHook(combatHook);
    state.hero.location.addHook(new EnemyChangeFloorHooks(state));
    state.hero.attribute.addHook(new EnemyHeroAttributeHooks(state));

    return { weak: combatHook, mapDamageTrigger: moveHook };
}
