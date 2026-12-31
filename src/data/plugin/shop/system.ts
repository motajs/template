import {
    IShopManager,
    IShopState,
    IShopSystem,
    ShopTradeResult
} from './types';
import { isNil } from 'lodash-es';
import { IHeroAttr, ReplayCode, shouldReplay } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IHeroState } from '@user/data-base';
import { dataLogger } from '../../logger';

export class ShopSystem implements IShopSystem {
    manager: IShopManager | null = null;
    hero: IHeroState<IHeroAttr> | null = null;

    private current: IShopState | null = null;

    constructor(readonly state: ICoreState) {}

    bindManager(manager: IShopManager | null): void {
        this.closeShop();
        this.manager = manager;
    }

    bindHero(hero: IHeroState<IHeroAttr> | null): void {
        this.closeShop();
        this.hero = hero;
    }

    openShop(shop: IShopState): void {
        this.current = shop;
    }

    getCurrentShop(): IShopState | null {
        return this.current;
    }

    closeShop(): void {
        this.current = null;
    }

    @shouldReplay('Buying items should be replayed.')
    buyItem(item: number | string, count: number): ShopTradeResult {
        if (count < 0) return this.sellItem(item, -count);
        if (count === 0) return ShopTradeResult.Success;
        if (!Number.isInteger(count)) return ShopTradeResult.Invalid;
        if (!this.current || !this.hero) {
            dataLogger.warn(5);
            return ShopTradeResult.Invalid;
        }
        if (!this.current.enabled) {
            return ShopTradeResult.Invalid;
        }
        const num = this.state.tileStore.num(item);
        if (isNil(num)) {
            dataLogger.warn(6, item.toString());
            return ShopTradeResult.Invalid;
        }

        const shop = this.current;
        const hero = this.hero.getModifiableAttribute();

        const currCount = shop.getCount(num);
        if (currCount < count) return ShopTradeResult.ShopLack;

        const [buyPrice] = shop.getPrice(num);
        if (buyPrice < 0) {
            return ShopTradeResult.Invalid;
        }
        const need = buyPrice * count;
        const currencyKey = shop.currency;
        const owned = hero.getBaseAttribute(currencyKey);
        if (owned < need) {
            return ShopTradeResult.MoneyLack;
        }

        hero.add(currencyKey, -need);
        shop.addItem(num, -count);
        this.hero.items.addItem(num, count);
        this.state.replaySystem.record(ReplayCode.ShopBuy, shop.id, num, count);
        return ShopTradeResult.Success;
    }

    @shouldReplay('Selling items should be replayed.')
    sellItem(item: number | string, count: number): ShopTradeResult {
        if (count < 0) return this.buyItem(item, -count);
        if (count === 0) return ShopTradeResult.Success;
        if (!Number.isInteger(count)) return ShopTradeResult.Invalid;
        if (!this.current || !this.hero) {
            dataLogger.warn(5);
            return ShopTradeResult.Invalid;
        }
        if (!this.current.enabled) {
            return ShopTradeResult.Invalid;
        }
        const num = this.state.tileStore.num(item);
        if (isNil(num)) {
            dataLogger.warn(6, item.toString());
            return ShopTradeResult.Invalid;
        }

        const shop = this.current;
        const hero = this.hero.getModifiableAttribute();
        const pack = this.hero.items;

        const currCount = pack.itemCount(num);
        if (currCount < count) return ShopTradeResult.HeroLack;

        const [, sellPrice] = shop.getPrice(num);
        if (sellPrice < 0) {
            return ShopTradeResult.Invalid;
        }
        const need = sellPrice * count;
        hero.add(shop.currency, need);
        shop.addItem(num, count);
        pack.addItem(num, -count);
        this.state.replaySystem.record(
            ReplayCode.ShopSell,
            shop.id,
            num,
            count
        );
        return ShopTradeResult.Success;
    }
}
