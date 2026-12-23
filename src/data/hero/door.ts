import { IMapLayer, IStateBase } from '@user/data-base';
import { EventTrigger, ITileDoorInfo } from '@user/data-common';
import { IGameEventSystem } from '@user/data-system';

/**
 * 判断指定图块数字是否配置了门信息（即属于门类图块）
 */
export function isDoorTile(state: IStateBase, num: number): boolean {
    if (num <= 0) return false;
    return state.tileStore.getData(num)?.doorInfo !== undefined;
}

/**
 * 判断门配置中是否声明了任意钥匙条件
 */
function hasAnyKeyRequirement(doorInfo: ITileDoorInfo): boolean {
    if (doorInfo.keys) {
        for (const count of Object.values(doorInfo.keys)) {
            if (count > 0) return true;
        }
    }
    if (doorInfo.requireKeys) {
        for (const count of Object.values(doorInfo.requireKeys)) {
            if (count > 0) return true;
        }
    }
    return false;
}

/**
 * 校验勇士是否满足一组钥匙持有要求，不足时弹出提示并返回 false
 */
function checkKeyRequirements(
    state: IStateBase,
    requirements: Readonly<Record<string, number>> | undefined
): boolean {
    if (!requirements) return true;
    for (const [keyId, needCount] of Object.entries(requirements)) {
        if (needCount <= 0) continue;
        const owned = state.hero.items.itemCount(keyId);
        if (owned < needCount) {
            const keyRaw = state.itemStore.getData(keyId);
            const keyName = keyRaw ? keyRaw.name : keyId;
            if (needCount === 1) {
                state.emitTip(`你没有${keyName}！`, keyRaw?.num);
            } else {
                state.emitTip(`你的${keyName}不足！`, keyRaw?.num);
            }
            return false;
        }
    }
    return true;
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

    const doorInfo = state.tileStore.getData(block)?.doorInfo;
    if (needKey && !doorInfo) return false;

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

    if (needKey && doorInfo) {
        const tileId = state.tileStore.numberToId(block);
        const steelDoorBypass =
            tileId === 'steelDoor' &&
            state.flags.getFieldValueDefaults('steelDoorWithoutKey', false);
        if (!steelDoorBypass) {
            const canOpen = doorInfo.canOpen ?? hasAnyKeyRequirement(doorInfo);
            if (!canOpen) {
                state.emitTip('该门无法直接开启！', block);
                return false;
            }
            // 先完成全部不消耗钥匙与消耗钥匙校验，避免多钥匙门出现部分扣除
            if (!checkKeyRequirements(state, doorInfo.requireKeys)) {
                return false;
            }
            if (!checkKeyRequirements(state, doorInfo.keys)) {
                return false;
            }
            if (doorInfo.keys) {
                for (const [keyId, count] of Object.entries(doorInfo.keys)) {
                    if (count > 0) {
                        state.hero.items.addItem(keyId, -count);
                    }
                }
            }
        }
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
