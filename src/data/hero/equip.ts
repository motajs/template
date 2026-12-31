import { IStateBase } from '@user/data-base';
import { EventTrigger } from '@user/data-common';
import {
    BlockEventType,
    IBlockEventEnv,
    IGameEventSystem,
    IStateSystem
} from '@user/data-system';
import { isNil } from 'lodash-es';

export interface IEquipWithEventsResult {
    /** 本次穿戴是否成功落入目标槽位 */
    readonly equipped: boolean;
    /** 若目标槽位原有装备被替换，返回被卸下装备的 uid */
    readonly unloadedUid: number | undefined;
}

/**
 * 解析装备槽索引（支持数字下标或槽位名称）
 */
function resolveSlotIndex(state: IStateBase, slot: number | string): number {
    if (typeof slot === 'number') return slot;
    return state.hero.equip.slots.indexOf(slot);
}

/**
 * 执行指定装备实例的穿戴或卸下事件
 */
async function triggerEquipEvent(
    state: IStateBase,
    eventSystem: IGameEventSystem | undefined,
    uid: number | undefined,
    kind: 'loadEvent' | 'unloadEvent'
): Promise<void> {
    if (isNil(uid)) return;
    const item = state.hero.items.equipment.get(uid);
    const eventId = item?.item.equip?.[kind];
    if (typeof eventId !== 'string' || eventId.length === 0) return;
    const system = eventSystem ?? (state as Partial<IStateSystem>).eventSystem;
    if (!system) return;
    if (!state.eventStore.getEvent(eventId)) return;

    const floorId = state.hero.location.floorId;
    const map = floorId ? state.maps.getMap(floorId) : null;
    const layer = map?.eventLayer ?? null;
    const env: IBlockEventEnv = {
        state,
        type: BlockEventType.PointEvent,
        trigger: EventTrigger.None,
        system,
        heroLocator: state.hero.location,
        heroFloor: floorId,
        triggerLocator: {
            x: state.hero.location.x,
            y: state.hero.location.y
        },
        tile: null,
        layer,
        map
    };
    await system.executor.execute<void>([{ id: eventId, env }], { custom: {} });
}

/**
 * 穿戴装备到指定槽位，并在成功穿戴后统一执行原装备的 `unloadEvent` 与新装备的 `loadEvent`。
 * @param state 数据端状态对象
 * @param uid 装备实例 uid
 * @param slot 目标槽位下标或槽位名称
 * @param autoUnload 若装备已在其它槽位上是否自动卸下，默认 true
 * @param noRoute 为 true 时不记录本次换装录像（供事件脚本调用），默认 false
 * @param eventSystem 可选事件系统（未传时从 `state.eventSystem` 读取）
 */
export async function equipWithEvents(
    state: IStateBase,
    uid: number,
    slot: number | string,
    autoUnload: boolean = true,
    noRoute: boolean = false,
    eventSystem?: IGameEventSystem
): Promise<IEquipWithEventsResult> {
    const slotIndex = resolveSlotIndex(state, slot);
    const prevUid =
        slotIndex >= 0 ? state.hero.equip.getEquipped(slotIndex) : undefined;

    if (noRoute) {
        state.replaySystem.disable();
    }
    const unloadedUid = state.hero.equip.equip(uid, slot, autoUnload);
    if (noRoute) {
        state.replaySystem.revert();
    }

    const equipped =
        slotIndex >= 0 && state.hero.equip.getEquipped(slotIndex) === uid;
    if (!equipped) {
        return { equipped: false, unloadedUid };
    }

    const equippedItem = state.hero.items.equipment.get(uid)?.item;
    if (equippedItem) {
        state.emitTip(`已装备：${equippedItem.name}`, equippedItem.num);
    }

    const replacedUid = unloadedUid ?? prevUid;
    if (!isNil(replacedUid) && replacedUid !== uid) {
        await triggerEquipEvent(state, eventSystem, replacedUid, 'unloadEvent');
    }
    await triggerEquipEvent(state, eventSystem, uid, 'loadEvent');

    return { equipped: true, unloadedUid };
}

/**
 * 卸下指定槽位的装备，并统一执行其 `unloadEvent`。
 * @param state 数据端状态对象
 * @param slot 目标槽位下标
 * @param noRoute 为 true 时不记录本次卸装录像（供事件脚本调用），默认 false
 * @param eventSystem 可选事件系统（未传时从 `state.eventSystem` 读取）
 */
export async function unequipWithEvents(
    state: IStateBase,
    slot: number,
    noRoute: boolean = false,
    eventSystem?: IGameEventSystem
): Promise<number | undefined> {
    if (noRoute) {
        state.replaySystem.disable();
    }
    const unloadedUid = state.hero.equip.unequip(slot);
    if (noRoute) {
        state.replaySystem.revert();
    }

    if (!isNil(unloadedUid)) {
        const unloadedItem = state.hero.items.equipment.get(unloadedUid)?.item;
        if (unloadedItem) {
            state.emitTip(`已卸下：${unloadedItem.name}`, unloadedItem.num);
        }
        await triggerEquipEvent(state, eventSystem, unloadedUid, 'unloadEvent');
    }
    return unloadedUid;
}
