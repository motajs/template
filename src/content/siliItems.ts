import { IHeroAttribute } from '@user/data-base';
import { IHeroAttr, IItemEffect } from '@user/data-common';
import { ICoreState } from '@user/data-state';

type ItemEffect = IItemEffect<IHeroAttr, ICoreState, IHeroAttribute<IHeroAttr>>;

export const item238: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio);
    }
};

export const item239: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio);
    }
};

export const item240: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio);
    }
};

export const item241: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 10);
        attr.add('def', 1 * ratio * 10);
    }
};

export const item075: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('redPotion', 25) * ratio);
    }
};

export const item076: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('bluePotion', 50) * ratio);
    }
};

export const item078: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('yellowPotion', 100) * ratio);
    }
};

export const item077: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio);
    }
};

export const item112: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio *50);
    }
};

export const item079: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio *100);
    }
};

export const item081: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio *200);
    }
};

export const item083: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 40);
    }
};

export const item085: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 80);
    }
};

export const item087: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 100);
    }
};

export const item113: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 50);
    }
};

export const item080: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 100);
    }
};

export const item082: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 200);
    }
};

export const item084: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 40);
    }
};

export const item086: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 80);
    }
};

export const item088: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 100);
        attr.add('mdef', 100);
    }
};

export const item100: ItemEffect = {
    canUse() {
        return true;
    },
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const gain = (attr.getBaseAttribute('mdef') + attr.getBaseAttribute('atk') + attr.getBaseAttribute('def')) * 53;
        attr.add('hp', gain);
    }
};

export const item107: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('money', 500);
    }
};

export const item070: ItemEffect = {
    useEffect(_item, state) {
        state.hero.items.addItem('yellowKey', 1);
        state.hero.items.addItem('blueKey', 1);
        state.hero.items.addItem('redKey', 1);
    }
};

export const item110: ItemEffect = {
    canUse() {
        return false;
    }
};

export const item397: ItemEffect = {
    canUse() {
        return false;
    }
};

export const item398: ItemEffect = {
    canUse() {
        return true;
    },
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const gain = attr.getBaseAttribute('mdef') * 38;
        attr.add('hp', gain);
    }
};

export const item407: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio *2);
    }
};

export const item408: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 2);
    }
};

export const item409: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*2);
    }
};

export const item410: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 20);
        attr.add('def', 1 * ratio * 20);
    }
};

export const item411: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 3);
    }
};

export const item412: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 3);
    }
};

export const item413: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*3);
    }
};

export const item414: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 30);
        attr.add('def', 1 * ratio * 30);
    }
};

export const item415: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 4);
    }
};

export const item416: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 4);
    }
};

export const item417: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*4);
    }
};

export const item418: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 40);
        attr.add('def', 1 * ratio * 40);
    }
};

export const item419: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 5);
    }
};

export const item420: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 5);
    }
};

export const item421: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*5);
    }
};

export const item422: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 50);
        attr.add('def', 1 * ratio * 50);
        attr.add('mdef', 5 * ratio * 50);
    }
};

export const item423: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 6);
    }
};

export const item424: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 6);
    }
};

export const item425: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*6);
    }
};

export const item426: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 60);
        attr.add('def', 1 * ratio * 60);
        attr.add('mdef', 5 * ratio * 60);
    }
};

export const item427: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 7);
    }
};

export const item428: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 7);
    }
};

export const item429: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*7);
    }
};

export const item430: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 70);
        attr.add('def', 1 * ratio * 70);
        attr.add('mdef', 5 * ratio * 70);
    }
};

export const item431: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 8);
    }
};

export const item432: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 8);
    }
};

export const item433: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*8);
    }
};

export const item434: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 80);
        attr.add('def', 1 * ratio * 80);
        attr.add('mdef', 5 * ratio * 80);
    }
};

export const item435: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*2);
    }
};

export const item436: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*4);
    }
};

export const item437: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*6);
    }
};

export const item438: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*8);
    }
};

export const item439: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*10);
    }
};

export const item440: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*20);
    }
};

export const item441: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 50);
    }
};

export const item442: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*100);
    }
};

export const item443: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*200);
    }
};

export const item444: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*400);
    }
};

export const item445: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*600);
    }
};

export const item446: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio*800);
    }
};

export const item638: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 9);
    }
};

export const item639: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 9);
    }
};

export const item640: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*9);
    }
};

export const item641: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 90);
        attr.add('def', 1 * ratio * 90);
        attr.add('mdef', 5 * ratio * 90);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 10);
    }
};

export const item642: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 10);
    }
};

export const item643: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 10);
    }
};

export const item644: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*10);
    }
};

export const item645: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 100);
        attr.add('def', 1 * ratio * 100);
        attr.add('mdef', 5 * ratio * 100);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 20);
    }
};

export const item646: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 11);
    }
};

export const item647: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 11);
    }
};

export const item648: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*11);
    }
};

export const item649: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 110);
        attr.add('def', 1 * ratio * 110);
        attr.add('mdef', 5 * ratio * 110);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 30);
    }
};

export const item650: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 12);
    }
};

export const item651: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 12);
    }
};

export const item652: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*12);
    }
};

export const item653: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 120);
        attr.add('def', 1 * ratio * 120);
        attr.add('mdef', 5 * ratio * 120);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 40);
    }
};

export const item654: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 13);
    }
};

export const item655: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 13);
    }
};

export const item656: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*13);
    }
};

export const item657: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 200);
        attr.add('def', 1 * ratio * 200);
        attr.add('mdef', 5 * ratio * 200);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 100);
    }
};

export const item658: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 14);
    }
};

export const item659: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 14);
    }
};

export const item660: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*14);
    }
};

export const item661: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 400);
        attr.add('def', 1 * ratio * 400);
        attr.add('mdef', 5 * ratio * 400);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 200);
    }
};

export const item662: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 15);
    }
};

export const item663: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 15);
    }
};

export const item664: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*15);
    }
};

export const item665: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 500);
        attr.add('def', 1 * ratio * 500);
        attr.add('mdef', 5 * ratio * 500);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 300);
    }
};

export const item666: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('atk', 1 * ratio * 16);
    }
};

export const item667: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('def', 1 * ratio * 16);
    }
};

export const item668: ItemEffect = {
    attrEffect(attr, ratio) {
        void ratio;
        attr.add('mdef', 5 * ratio*16);
    }
};

export const item669: ItemEffect = {
    useEffect(_item, state) {
        const attr = state.hero.getModifiableAttribute();
        const ratio = state.hero.location.map?.ratio ?? 1;
        void ratio;
        attr.add('atk', 1 * ratio * 1000);
        attr.add('def', 1 * ratio * 1000);
        attr.add('mdef', 5 * ratio * 1000);
        attr.add('hp', state.flags.getFieldValueDefaults('greenPotion', 200) * ratio * 500);
    }
};

function canUseCandidateItem(state: ICoreState, id: string): number | null {
    const num = state.tileStore.num(id);
    if (num === undefined) return null;
    if (state.hero.items.itemCount(num) <= 0) return null;
    const raw = state.itemStore.getData(num);
    if (!raw) return null;
    const ok = raw.effect?.canUse?.(raw, state) ?? true;
    return ok ? num : null;
}

export const item1048: ItemEffect = {
    canUse(_item, state) {
        const candidates = [
            'icePickaxe',
            'freezeBadge',
            'earthquake',
            'upFly',
            'downFly',
            'jumpShoes',
            'poisonWine',
            'weakWine',
            'curseWine',
            'superWine'
        ];
        for (const id of candidates) {
            if (canUseCandidateItem(state, id) !== null) {
                return true;
            }
        }
        return false;
    },
    useEffect(_item, state) {
        const candidates = [
            'icePickaxe',
            'freezeBadge',
            'earthquake',
            'upFly',
            'downFly',
            'jumpShoes',
            'poisonWine',
            'weakWine',
            'curseWine',
            'superWine'
        ];
        for (const id of candidates) {
            const num = canUseCandidateItem(state, id);
            if (num !== null) {
                state.hero.items.useItem(num, true);
                return;
            }
        }
    }
};
