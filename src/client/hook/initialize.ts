import { IClientCore } from '@user/client-modules';
import { ClientFloorChangeHooks } from './floor';
import { ClientHeroItemHooks } from './item';

/**
 * 初始化渲染端业务钩子（需在加载完成且勇士位置与道具系统就绪后调用）
 * @param state 渲染端主对象
 */
export function initializeClientHooks(state: IClientCore): void {
    state.hero.location.addHook(new ClientFloorChangeHooks(state));
    state.hero.items.addHook(new ClientHeroItemHooks(state));
}
