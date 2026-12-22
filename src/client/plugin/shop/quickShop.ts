import { IUIController } from '@motajs/system';
import { IClientBase, IGameUIPropsBase } from '@user/client-base';
import { ICoreState } from '@user/data-state';
import { ReplayCode } from '@user/data-common';
import { executeEventById } from '@/data/hero';
import {
    canUseQuickShop,
    IQuickShopEntry,
    IShopPlugin,
    QuickShopTargetType
} from '@/data/plugin/shop';
import { HALF_HEIGHT, HALF_WIDTH } from '@/client/uiConstant';
import { ChoiceItem, getChoice } from '@/client/ui/choices';
import { ShopUI } from './shop';

/**
 * 收集当前全部可从快捷商店列表打开的条目（包含注册表启用项及已启用的道具商店）
 */
export function collectAvailableQuickShops(
    state: IClientBase
): IQuickShopEntry[] {
    const core = state as Partial<ICoreState>;
    const shopPlugin = core.getDataPlugin?.<IShopPlugin>('data-shop-plugin');
    if (!shopPlugin) return [];

    const result: IQuickShopEntry[] = [];
    const seenShopIds = new Set<string>();

    for (const entry of shopPlugin.plugin.quickShop.listEnabled()) {
        result.push(entry);
        if (entry.type === QuickShopTargetType.Shop) {
            seenShopIds.add(entry.target);
        }
    }

    for (const [id, shop] of shopPlugin.plugin.manager.iterateEnabledShops()) {
        if (seenShopIds.has(id)) continue;
        result.push({
            id: `shop:${id}`,
            title: id,
            type: QuickShopTargetType.Shop,
            target: shop.id,
            enabled: true
        });
    }

    return result;
}

/**
 * 打开快捷商店列表界面（支持道具买卖商店与公共事件属性商店）
 */
export async function openQuickShop(
    controller: IUIController<IGameUIPropsBase>,
    state: IClientBase
): Promise<boolean> {
    if (!canUseQuickShop(state as ICoreState)) {
        state.soundPlayer.play('error.opus');
        state.emitTip('当前楼层禁止使用快捷商店！');
        return false;
    }

    const core = state as Partial<ICoreState>;
    const shopPlugin = core.getDataPlugin?.<IShopPlugin>('data-shop-plugin');
    if (!shopPlugin) {
        state.soundPlayer.play('error.opus');
        state.emitTip('商店插件尚未加载！');
        return false;
    }

    const entries = collectAvailableQuickShops(state);
    if (entries.length === 0) {
        state.soundPlayer.play('error.opus');
        state.emitTip('当前没有已开启的快捷商店！');
        return false;
    }

    state.soundPlayer.play('open_ui.opus');
    const items: ChoiceItem<string>[] = entries.map(entry => [
        entry.id,
        entry.title
    ]);
    items.push(['__cancel__', '返回']);

    const selected = await getChoice(
        controller,
        items,
        [HALF_WIDTH, HALF_HEIGHT, 260, 220],
        [0.5, 0.5],
        { title: '快捷商店' }
    );
    if (selected === '__cancel__') {
        state.soundPlayer.play('cancel.opus');
        return false;
    }

    const entry = entries.find(e => e.id === selected);
    if (!entry) return false;

    if (entry.type === QuickShopTargetType.Shop) {
        const shopState = shopPlugin.plugin.manager.getShop(entry.target);
        if (!shopState) {
            state.soundPlayer.play('error.opus');
            state.emitTip(`未找到商店：${entry.target}`);
            return false;
        }
        controller.open(ShopUI, {
            shop: shopState,
            heroState: state.hero,
            shopSystem: shopPlugin.plugin.shop
        });
        return true;
    }

    if (!state.eventStore.getEvent(entry.target)) {
        state.soundPlayer.play('error.opus');
        state.emitTip(`未找到商店事件：${entry.target}`);
        return false;
    }

    if (!state.replaySystem.replaying) {
        state.replaySystem.record(ReplayCode.QuickShop, entry.target);
    }
    await executeEventById(state, entry.target);
    return true;
}
