import { IHeroItemsHooks } from '@user/data-base';
import { ItemCategory } from '@user/data-common';
import { IClientCore } from '@user/client-modules';
import { resolveItemText } from '@/data/misc';
import { FULL_LOC } from '../uiConstant';
import { BookUI } from '../ui/book';
import { showTextbox } from '../ui/textbox';
import { openFlyUI } from '../ui/viewmap';

/** 宝石类道具 id，用于匹配拾取音效 */
const GEM_ITEM_IDS = new Set(['redGem', 'blueGem', 'greenGem', 'yellowGem']);
/** 血瓶类道具 id，用于匹配拾取音效 */
const POTION_ITEM_IDS = new Set([
    'redPotion',
    'bluePotion',
    'greenPotion',
    'yellowPotion',
    'superPotion'
]);

/**
 * 根据道具标识与分类解析拾取音效 id
 */
function resolveItemPickupSound(id: string, category: ItemCategory): string {
    if (GEM_ITEM_IDS.has(id)) return 'gem.opus';
    if (POTION_ITEM_IDS.has(id)) return 'recovery.opus';
    if (category === ItemCategory.Equipment) return 'equip.opus';
    return 'item.opus';
}

/**
 * 根据道具标识与分类生成首次拾取弹窗末尾的使用说明
 */
function resolveItemUsageNote(id: string, category: ItemCategory): string {
    if (id.endsWith('Key')) {
        return '（钥匙类道具，遇到对应的门时自动打开）';
    }
    if (category === ItemCategory.Consumable) {
        return '（消耗类道具，请按T在道具栏使用）';
    }
    if (category === ItemCategory.Constant) {
        return '（永久类道具，请按T在道具栏使用）';
    }
    if (category === ItemCategory.Equipment) {
        return '（装备类道具，请按Q在装备栏进行装备）';
    }
    return '';
}

/** 道具使用音效映射表 */
const ITEM_USE_SOUNDS: Record<string, string> = {
    pickaxe: 'pickaxe.opus',
    icePickaxe: 'icePickaxe.opus',
    bomb: 'bomb.opus',
    centerFly: 'centerFly.opus',
    upFly: 'centerFly.opus',
    downFly: 'centerFly.opus',
    jumpShoes: 'jump.opus',
    bigKey: 'door.opus',
    earthquake: 'bomb.opus',
    freezeBadge: 'icePickaxe.opus',
    superPotion: 'recovery.opus',
    poisonWine: 'recovery.opus',
    weakWine: 'recovery.opus',
    curseWine: 'recovery.opus',
    superWine: 'recovery.opus',
    lifeWand: 'recovery.opus'
};

/**
 * 渲染端道具获得与使用钩子：负责拾取/使用音效、首次获得说明弹窗及永久道具（手册/楼传）界面打开
 */
export class ClientHeroItemHooks implements IHeroItemsHooks {
    constructor(readonly state: IClientCore) {}

    onUseItem(num: number): void {
        const state = this.state;
        const id = state.tileStore.numberToId(num) ?? '';
        const sound = ITEM_USE_SOUNDS[id];
        if (sound) {
            state.soundPlayer.play(sound);
        }

        if (state.replaySystem.replaying) return;
        if (id === 'book') {
            state.mainUIController.open(BookUI, {});
        } else if (id === 'fly') {
            openFlyUI(state.mainUIController, state, FULL_LOC);
        }
    }

    onAddItem(num: number): void {
        const state = this.state;
        const raw = state.itemStore.getData(num);
        if (!raw) return;

        const id = state.tileStore.numberToId(num) ?? '';
        const sound = resolveItemPickupSound(id, raw.category);
        state.soundPlayer.play(sound);

        if (state.replaySystem.replaying) return;
        const enableHint = state.flags.getFieldValueDefaults('itemHint', false);
        if (!enableHint || raw.category === ItemCategory.Pick) return;
        if (!id) return;

        const seenField = state.flags.getOrInsert<string[]>('__itemHint__', []);
        const seen = seenField.get();
        if (seen.includes(id)) return;
        seenField.set([...seen, id]);

        const desc = resolveItemText(raw, state) || '该道具暂无描述';
        const note = resolveItemUsageNote(id, raw.category);
        const text = note ? `${desc}\n${note}` : desc;
        void showTextbox(state, {
            title: raw.name,
            icon: raw.num,
            text
        });
    }
}
