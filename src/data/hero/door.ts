import { IMapLayer, IStateBase } from '@user/data-base';
import { EventTrigger } from '@user/data-common';
import { IGameEventSystem } from '@user/data-system';

/** 标准门图块 id 到所需钥匙道具 id 的映射 */
const DOOR_KEY_MAP: Readonly<Record<string, string>> = {
    yellowDoor: 'yellowKey',
    tallYellowDoor: 'yellowKey',
    blueDoor: 'blueKey',
    tallBlueDoor: 'blueKey',
    redDoor: 'redKey',
    tallRedDoor: 'redKey',
    greenDoor: 'greenKey',
    tallGreenDoor: 'greenKey'
};

/** 只能由事件开启的特殊门 / 铁门图块 id */
const SPECIAL_DOOR_IDS = new Set([
    'specialDoor',
    'tallSpecialDoor',
    'steelDoor',
    'tallSteelDoor'
]);

/**
 * 判断指定图块 id 是否属于门类图块
 */
export function isDoorTileId(id: string): boolean {
    return id in DOOR_KEY_MAP || SPECIAL_DOOR_IDS.has(id);
}

/**
 * 执行带事件触发的开门流程：`OnBeforeOpenDoor` -> 钥匙校验与扣除 -> `layer.openDoor` -> `OnAfterOpenDoor`
 * @param state 数据层状态对象
 * @param eventSystem 游戏事件系统
 * @param layer 目标地图图层
 * @param x 门横坐标
 * @param y 门纵坐标
 * @param needKey 是否校验并消耗对应钥匙（撞门时为 true，脚本强制开门时为 false）
 * @returns 是否成功开启门
 */
export async function openDoorWithEvents(
    state: IStateBase,
    eventSystem: IGameEventSystem,
    layer: IMapLayer,
    x: number,
    y: number,
    needKey: boolean = false
): Promise<boolean> {
    if (!layer.inMap(x, y)) return false;
    const block = layer.getBlock(x, y);
    if (block <= 0) return false;

    const tileId = state.tileStore.numberToId(block) ?? '';
    if (needKey && !isDoorTileId(tileId)) return false;

    const beforeEvents = eventSystem.collectEvent(
        layer,
        EventTrigger.OnBeforeOpenDoor,
        x,
        y
    );
    if (beforeEvents.length > 0) {
        const results = await eventSystem.executor.execute<unknown[]>(
            beforeEvents,
            { custom: {} }
        );
        if (Array.isArray(results) && results.some(v => v === false)) {
            return false;
        }
    }

    if (needKey) {
        const keyId = DOOR_KEY_MAP[tileId];
        if (!keyId) {
            state.emitTip('该门无法直接开启！', block);
            return false;
        }
        const keyCount = state.hero.items.itemCount(keyId);
        if (keyCount < 1) {
            const keyRaw = state.itemStore.getData(keyId);
            const keyName = keyRaw ? keyRaw.name : keyId;
            state.emitTip(`你没有${keyName}！`, keyRaw?.num);
            return false;
        }
        state.hero.items.addItem(keyId, -1);
    }

    // 先收集开门后事件，避免 openDoor 移除静态图块后丢失图块自带事件
    const afterEvents = eventSystem.collectEvent(
        layer,
        EventTrigger.OnAfterOpenDoor,
        x,
        y
    );
    await layer.openDoor(x, y);

    if (afterEvents.length > 0) {
        await eventSystem.executor.execute<void>(afterEvents, { custom: {} });
    }
    return true;
}
