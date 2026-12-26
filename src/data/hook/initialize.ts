import { ICoreState } from '@user/data-state';
import {
    FlyFloorRecordHooks,
    HeroAttributeClampAndLevelHooks,
    HeroItemUseEventHooks,
    markFloorVisited
} from '../hero';
import { MainCombatFlowHooks } from './combat';
import { MainGameEventExecutorHooks } from './event';
import {
    MainHeroAttributeHooks,
    MainHeroLocationHooks,
    MainHeroMoverHooks,
    MainHeroStateHooks
} from './hero';
import { MainMotaDataLoaderHooks } from './loader';
import { MainPathfindingSystemHooks, PathfindingFloorHooks } from './path';
import { ReplayRouteFoldingHooks } from '../replay';
import { attachSwordlandAutoEventHooks } from '@/content/swordlandRuntime';

/**
 * 初始化数据端加载器钩子（需在 load 之前调用）
 * @param state 数据端主对象
 */
export function initializeLoaderHooks(state: ICoreState) {
    state.loader.addHook(new MainMotaDataLoaderHooks(state));
}

/**
 * 初始化数据端主要钩子（需在勇士属性与位置创建之后调用）
 * @param state 数据端主对象
 */
export function initializeHooks(state: ICoreState) {
    state.combat.addHook(new MainCombatFlowHooks(state));
    state.eventSystem.executor.addHook(new MainGameEventExecutorHooks(state));
    state.hero.addHook(new MainHeroStateHooks(state));
    state.hero.items.addHook(new HeroItemUseEventHooks(state));
    state.hero.attribute.addHook(new HeroAttributeClampAndLevelHooks(state));
    state.hero.attribute.addHook(new MainHeroAttributeHooks(state));
    state.hero.location.addHook(new MainHeroLocationHooks(state));
    state.hero.location.addHook(new PathfindingFloorHooks(state));
    const flyFloorHooks = new FlyFloorRecordHooks(state);
    state.hero.addHook(flyFloorHooks);
    state.hero.location.addHook(flyFloorHooks);
    state.hero.location.mover.addHook(new MainHeroMoverHooks(state));
    state.hero.location.mover.addHook(new ReplayRouteFoldingHooks(state));
    state.pathfinding.addHook(new MainPathfindingSystemHooks(state));
    attachSwordlandAutoEventHooks(state);
    const currentFloor = state.hero.location.map;
    if (currentFloor) {
        state.pathfinding.finder.useMapLayer(currentFloor.eventLayer);
        markFloorVisited(state, currentFloor.floorId);
    }
}
