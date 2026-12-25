import { IClientCore } from '@user/client-modules';
import { IDataMainPlugin, MAIN_DATA_PLUGIN_ID } from '@/data';
import { onActionLockEnter } from '@/data/misc';
import { ClientAutosaveHooks } from './autosave';
import { ClientCombatHooks, ClientMapDamageHooks } from './combat';
import { ClientFgBlurHooks, ClientFloorChangeHooks } from './floor';
import { ClientHeroItemHooks } from './item';
import { ClientMapDamageDisplay } from './damage';

/**
 * 统一托管勇士站立帧守卫：在任意阻塞性交互（行为锁、战斗及支援怪跳跃、切层、事件、阻击/捕捉位移）
 * 开始时自动将勇士行走动画重置为站立帧，避免各业务钩子分散重复调用 `stopAnimate`
 */
function bindHeroIdleAnimationGuard(state: IClientCore): () => void {
    const stopHeroWalk = () => {
        state.heroRenderer?.stopAnimate();
    };
    const dataPlugin =
        state.getDataPlugin<IDataMainPlugin>(MAIN_DATA_PLUGIN_ID);

    const unsubActionLock = onActionLockEnter(state, stopHeroWalk);
    const combatIdleHook = state.combat.addHook({
        onBeforeCombat: async () => {
            stopHeroWalk();
        }
    });
    const floorIdleHook = state.hero.addHook({
        onBeforeChangeFloor: async () => {
            stopHeroWalk();
        }
    });
    const mapDamageIdleHook = dataPlugin?.plugin.mapDamageTrigger.addHook({
        onTriggerMapDamage(damage) {
            if (damage.extra.repulse.size > 0 || damage.extra.catch.size > 0) {
                stopHeroWalk();
            }
        }
    });
    const executorIdleHook = state.eventSystem.executor.addHook({
        onBeforeExecuteEvent(events) {
            const hasExecutable = events.some(inv => {
                const ev = state.eventStore.getEvent(inv.id);
                return !!ev && ev.trigger === inv.env.trigger;
            });
            if (hasExecutable) {
                stopHeroWalk();
            }
        }
    });

    return () => {
        unsubActionLock();
        combatIdleHook.unload();
        floorIdleHook.unload();
        mapDamageIdleHook?.unload();
        executorIdleHook.unload();
    };
}

/**
 * 初始化渲染端业务钩子（需在加载完成且勇士位置与道具系统就绪后调用）
 * @param state 渲染端主对象
 * @returns 用于卸载全部已注册钩子的清理函数
 */
export function initializeClientHooks(state: IClientCore): () => void {
    // 切层钩子需先于显伤注册，确保主地图渲染器先完成分块重建，再刷新地图显伤
    const floorHooks = new ClientFloorChangeHooks(state);
    floorHooks.init();
    const heroStateHook = state.hero.addHook(floorHooks);
    const floorHook = state.hero.location.addHook(floorHooks);
    const itemHook = state.hero.items.addHook(new ClientHeroItemHooks(state));
    const combatHook = state.combat.addHook(new ClientCombatHooks(state));
    const dataPlugin =
        state.getDataPlugin<IDataMainPlugin>(MAIN_DATA_PLUGIN_ID);
    const mapDamageHook = dataPlugin?.plugin.mapDamageTrigger.addHook(
        new ClientMapDamageHooks(state)
    );
    const damageDisplay = new ClientMapDamageDisplay(state);
    damageDisplay.init();
    const fgBlurHooks = new ClientFgBlurHooks(state);
    fgBlurHooks.init();
    const autosaveHooks = new ClientAutosaveHooks(state);
    autosaveHooks.init();
    const disposeHeroIdleGuard = bindHeroIdleAnimationGuard(state);

    return () => {
        heroStateHook.unload();
        floorHook.unload();
        floorHooks.destroy();
        itemHook.unload();
        combatHook.unload();
        mapDamageHook?.unload();
        disposeHeroIdleGuard();
        damageDisplay.destroy();
        fgBlurHooks.destroy();
        autosaveHooks.destroy();
    };
}
