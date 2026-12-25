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
        attr.add('mdef', 3 * ratio);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item074: ItemEffect = {
    attrEffect(attr) {
        attr.add('hp', 1000);
        attr.add('atk', 6);
        attr.add('def', 6);
        attr.add('mdef', 10);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item075: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 100 * ratio);
    },
    useEffect(_item, state) {
        if (state.flags.getFieldValue<string>('hard') === '心之初') {
            const ratio = state.hero.location.map?.ratio ?? 1;
            state.hero.getModifiableAttribute().add('hp', 100 * ratio);
        }
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item076: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 350 * ratio);
    },
    useEffect(_item, state) {
        if (state.flags.getFieldValue<string>('hard') === '心之初') {
            const ratio = state.hero.location.map?.ratio ?? 1;
            state.hero.getModifiableAttribute().add('hp', 350 * ratio);
        }
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item077: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 800 * ratio);
    },
    useEffect(_item, state) {
        if (state.flags.getFieldValue<string>('hard') === '心之初') {
            const ratio = state.hero.location.map?.ratio ?? 1;
            state.hero.getModifiableAttribute().add('hp', 800 * ratio);
        }
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item078: ItemEffect = {
    attrEffect(attr, ratio) {
        attr.add('hp', 400 * ratio);
    },
    useEffect(_item, state) {
        if (state.flags.getFieldValue<string>('hard') === '心之初') {
            const ratio = state.hero.location.map?.ratio ?? 1;
            state.hero.getModifiableAttribute().add('hp', 400 * ratio);
        }
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item079: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 2);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item080: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 2);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item081: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 4);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item082: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 4);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item083: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 8);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item084: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 8);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item085: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 10);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item086: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 10);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item087: ItemEffect = {
    attrEffect(attr) {
        attr.add('atk', 150);
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item088: ItemEffect = {
    attrEffect(attr) {
        attr.add('def', 150);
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

export const item100: ItemEffect = {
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
    canUse() {
        return false;
    }
};

// --- SYSTEM ITEM SPLIT --- //

export const item110: ItemEffect = {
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

export const item117: ItemEffect = {
    useEvent: 'xx:useMapItem',

    canUse() {
        return true;
    }
};

// --- SYSTEM ITEM END --- //
