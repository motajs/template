import { ICoreState } from '@user/data-state';
import { IShopManager, IShopPlugin, IShopState, IShopSystem } from './types';
import { ShopManager } from './manager';
import { IQuickShopRegistry, QuickShopRegistry } from './quickShop';
import { ShopState } from './state';
import { ShopSystem } from './system';

export class DataShopPlugin implements IShopPlugin {
    id: string = 'data-shop-plugin';
    dataDeps: string[] = [];

    shop!: IShopSystem;
    manager!: IShopManager;
    quickShop!: IQuickShopRegistry;

    /** 数据端主对象 */
    private state!: ICoreState;

    createShopState(id: string): IShopState {
        return new ShopState(id, this.state);
    }

    awake(state: ICoreState): void {
        this.state = state;
        this.shop = new ShopSystem(state);
        this.manager = new ShopManager(state);
        this.quickShop = new QuickShopRegistry();
        this.shop.bindManager(this.manager);
        this.shop.bindHero(state.hero);

        state.addSaveableContent('@plugin/shop', this.manager);
        state.addSaveableContent('@plugin/quick-shop', this.quickShop);
    }

    async initialize(): Promise<void> {}

    async afterLoad(): Promise<void> {}
}
