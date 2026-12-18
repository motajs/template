import { IClientCore } from '@user/client-modules';
import { ClientFloorChangeHooks } from './floor';
import { ClientHeroItemHooks } from './item';
import { ClientMapDamageDisplay } from './damage';

/**
 * 初始化渲染端业务钩子（需在加载完成且勇士位置与道具系统就绪后调用）
 * @param state 渲染端主对象
 * @returns 用于卸载全部已注册钩子的清理函数
 */
export function initializeClientHooks(state: IClientCore): () => void {
    // 切层钩子需先于显伤注册，确保主地图渲染器先完成分块重建，再刷新地图显伤
    const floorHook = state.hero.location.addHook(
        new ClientFloorChangeHooks(state)
    );
    const itemHook = state.hero.items.addHook(new ClientHeroItemHooks(state));
    const damageDisplay = new ClientMapDamageDisplay(state);
    damageDisplay.init();

    return () => {
        floorHook.unload();
        itemHook.unload();
        damageDisplay.destroy();
    };
}
