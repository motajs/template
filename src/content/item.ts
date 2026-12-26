import { IHeroAttribute } from '@user/data-base';
import { IHeroAttr, IItemEffect } from '@user/data-common';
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

const base_item070: ItemEffect = {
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
        attr.add('atk', 3 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item072: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('def', 3 * ratio);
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
    // 对应旧样板拾取效果；背包使用时的加点选择不在此处实现
    attrEffect(attr, ratio) {
        attr.add('hp', 1000 * ratio);
        attr.add('atk', 6 * ratio);
        attr.add('def', 6 * ratio);
        attr.add('mdef', 10 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item075: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 100 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item076: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 250 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item077: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 800 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item078: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 500 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item079: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 10);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item080: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 10);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item081: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 20);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item082: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 20);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item083: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 40);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item084: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 40);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item085: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 80);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item086: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 80);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item087: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 160);
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item088: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 160);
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
    useEffect(_item, state) {
        usePickaxe(state);
    },

    canUse(_item, state) {
        return canUsePickaxe(state);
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
    useEffect(_item, state) {
        useBomb(state);
    },

    canUse(_item, state) {
        return canUseBomb(state);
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

const base_item100: ItemEffect = {
    useEffect(_item, state) {
        useSuperPotion(state);
    }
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
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item107: ItemEffect = {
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
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

const base_item110: ItemEffect = {
    manualConsume: true,
    useEvent: 'useLifeWand'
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

const base_item112: ItemEffect = {};

// --- SYSTEM ITEM SPLIT --- //

const base_item113: ItemEffect = {};

// --- SYSTEM ITEM SPLIT --- //

export const item114: ItemEffect = {
    useEffect(_item, state) {
        useSkillDoubleStrike(state);
    },

    canUse(_item, state) {
        return canUseSkillDoubleStrike(state);
    }
};

// --- SYSTEM ITEM END --- //

// --- SILI OVERRIDES ---
export * from './siliItems';
void base_item075;
void base_item076;
void base_item078;
void base_item077;
void base_item112;
void base_item079;
void base_item081;
void base_item083;
void base_item085;
void base_item087;
void base_item113;
void base_item080;
void base_item082;
void base_item084;
void base_item086;
void base_item088;
void base_item100;
void base_item107;
void base_item070;
void base_item110;
