import { IHeroAttribute } from '@user/data-base';
import { IHeroAttr, IItemEffect, TileType } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import {
    canUseBigKey,
    canUseBomb,
    canUseCenterFly,
    canUseCurseWine,
    canUseEarthquake,
    canUseFreezeBadge,
    canUseIcePickaxe,
    canUseJumpShoes,
    canUsePickaxe,
    canUsePoisonWine,
    canUseRelativeFloorFly,
    canUseSkillDoubleStrike,
    canUseSuperWine,
    canUseWeakWine,
    checkCanFlyFrom,
    useBigKey,
    useBomb,
    useCenterFly,
    useCurseWine,
    useEarthquake,
    useFreezeBadge,
    useIcePickaxe,
    useJumpShoes,
    usePack,
    usePickaxe,
    usePoisonWine,
    useRelativeFloorFly,
    useSkillDoubleStrike,
    useSuperPotion,
    useSuperWine,
    useWeakWine
} from '@/data/hero';

type ItemEffect = IItemEffect<IHeroAttr, ICoreState, IHeroAttribute<IHeroAttr>>;

// --- SYSTEM ITEM PREFIX --- //

export const item065: ItemEffect = {
    // 普通钥匙由开门流程消耗，禁止从背包直接使用
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item066: ItemEffect = {
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item067: ItemEffect = {
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item068: ItemEffect = {
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item069: ItemEffect = {
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item070: ItemEffect = {
    useEffect(_item, state) {
        useBigKey(state);
    },

    canUse(_item, state) {
        return canUseBigKey(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item071: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('atk', 1 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item072: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('def', 1 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item073: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('mdef', 5 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item074: ItemEffect = {
    useEvent: 'swordland:use-yellowGem'
};

// --- SYSTEM ITEM SPLIT --- //

export const item075: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 50 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item076: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 100 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item077: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 500 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item078: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 250 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item079: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 5);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item080: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 5);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item081: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 10);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item082: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 15);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item083: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 20);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item084: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 25);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item085: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 40);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item086: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 40);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item087: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 100);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item088: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 100);
        attr.add('mdef', 100);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item089: ItemEffect = {
    // 怪物手册：由渲染端 ClientHeroItemHooks.onUseItem 打开手册界面
    canUse() {
        return true;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item090: ItemEffect = {
    // 楼层传送器：由渲染端 ClientHeroItemHooks.onUseItem 打开楼传界面
    canUse(_item, state) {
        return checkCanFlyFrom(state, false).ok;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item091: ItemEffect = {
    manualConsume: true,
    useEffect(_item, state) {
        const layer = state.hero.location.map?.eventLayer;
        if (!layer) return;
        const loc = state.hero.location;
        const dir = loc.mover.faceDirection;
        let tx = loc.x;
        let ty = loc.y;
        if (dir === 2) ty -= 1;
        else if (dir === 3) tx += 1;
        else if (dir === 4) ty += 1;
        else if (dir === 1) tx -= 1;
        else return;
        if (!layer.inMap(tx, ty)) return;
        const tile = layer.getBlock(tx, ty);
        const raw = tile > 0 ? state.tileStore.getData(tile) : null;
        if (!raw?.canBreak) return;
        layer.removeBlock(tx, ty);
        state.hero.items.addItem('pickaxe', -1);
    },

    canUse() {
        return true;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item092: ItemEffect = {
    useEffect(_item, state) {
        useIcePickaxe(state);
    },

    canUse(_item, state) {
        return canUseIcePickaxe(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item093: ItemEffect = {
    manualConsume: true,
    useEffect(_item, state) {
        const layer = state.hero.location.map?.eventLayer;
        if (!layer) return;
        const loc = state.hero.location;
        const dir = loc.mover.faceDirection;
        let tx = loc.x;
        let ty = loc.y;
        if (dir === 2) ty -= 1;
        else if (dir === 3) tx += 1;
        else if (dir === 4) ty += 1;
        else if (dir === 1) tx -= 1;
        else return;
        if (!layer.inMap(tx, ty)) return;
        const tile = layer.getBlock(tx, ty);
        if (state.tileStore.getType(tile) !== TileType.Enemy) return;
        const view = state.enemyContext.getEnemyByLoc(tx, ty);
        if (view && view.getComputedEnemy().hasSpecial(27)) return;
        const prefab = state.enemyManager.getPrefab(tile);
        if (prefab && prefab.hasSpecial(27)) return;
        layer.removeBlock(tx, ty);
        state.hero.items.addItem('bomb', -1);
    },

    canUse() {
        return true;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item094: ItemEffect = {
    useEffect(_item, state) {
        useCenterFly(state);
    },

    canUse(_item, state) {
        return canUseCenterFly(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item095: ItemEffect = {
    useEffect(_item, state) {
        useRelativeFloorFly(state, 1);
    },

    canUse(_item, state) {
        return canUseRelativeFloorFly(state, 1);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item096: ItemEffect = {
    useEffect(_item, state) {
        useRelativeFloorFly(state, -1);
    },

    canUse(_item, state) {
        return canUseRelativeFloorFly(state, -1);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item097: ItemEffect = {
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item098: ItemEffect = {
    useEffect(_item, state) {
        useFreezeBadge(state);
    },

    canUse(_item, state) {
        return canUseFreezeBadge(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item099: ItemEffect = {
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item100: ItemEffect = {
    useEvent: 'swordland:pick-superPotion'
};

// --- SYSTEM ITEM SPLIT --- //

export const item101: ItemEffect = {
    useEffect(_item, state) {
        useEarthquake(state);
    },

    canUse(_item, state) {
        return canUseEarthquake(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item102: ItemEffect = {
    useEffect(_item, state) {
        usePoisonWine(state);
    },

    canUse(_item, state) {
        return canUsePoisonWine(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item103: ItemEffect = {
    useEffect(_item, state) {
        useWeakWine(state);
    },

    canUse(_item, state) {
        return canUseWeakWine(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item104: ItemEffect = {
    useEffect(_item, state) {
        useCurseWine(state);
    },

    canUse(_item, state) {
        return canUseCurseWine(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item105: ItemEffect = {
    useEffect(_item, state) {
        useSuperWine(state);
    },

    canUse(_item, state) {
        return canUseSuperWine(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item106: ItemEffect = {
    useEvent: 'swordland:pick-dagger'
};

// --- SYSTEM ITEM SPLIT --- //

export const item107: ItemEffect = {
    useEffect(_item, state) {
        usePack(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item108: ItemEffect = {
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item109: ItemEffect = {
    useEvent: 'swordland:pick-hammer'
};

// --- SYSTEM ITEM SPLIT --- //

export const item110: ItemEffect = {
    manualConsume: true,
    useEvent: 'swordland:use-lifeWand'
};

// --- SYSTEM ITEM SPLIT --- //

export const item111: ItemEffect = {
    useEffect(_item, state) {
        useJumpShoes(state);
    },

    canUse(_item, state) {
        return canUseJumpShoes(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item112: ItemEffect = {};

// --- SYSTEM ITEM SPLIT --- //

export const item113: ItemEffect = {};

// --- SYSTEM ITEM SPLIT --- //

export const item114: ItemEffect = {
    useEffect(_item, state) {
        useSkillDoubleStrike(state);
    },

    canUse(_item, state) {
        return canUseSkillDoubleStrike(state);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item237: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 2);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item238: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 2);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item239: ItemEffect = {
    attrEffect(attr) {
        attr.add('mdef', 10);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item240: ItemEffect = {
    useEvent: 'swordland:use-orangeGem'
};

// --- SYSTEM ITEM SPLIT --- //

export const item241: ItemEffect = {
    attrEffect(attr) {
        attr.add('money', 300);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item242: ItemEffect = {
    attrEffect(attr) {
        attr.add('hp', 800);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item243: ItemEffect = {
    attrEffect(attr) {
        attr.add('hp', 1000);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item244: ItemEffect = {
    attrEffect(attr) {
        attr.add('hp', 2000);
    }
};

// --- SYSTEM ITEM END --- //
