import { FaceDirection, ReplayCode } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import {
    ReplayEquip,
    ReplayMove,
    ReplayPassiveCommand,
    ReplayPick,
    ReplayTeleport,
    ReplayUnequip,
    ReplayUseItem
} from './commands';

/**
 * 初始化录像指令
 * @param state 数据端主对象
 */
export function initializeReplay(state: ICoreState) {
    const replay = state.replaySystem;

    const up = new ReplayMove(state, FaceDirection.Up);
    const right = new ReplayMove(state, FaceDirection.Right);
    const down = new ReplayMove(state, FaceDirection.Down);
    const left = new ReplayMove(state, FaceDirection.Left);
    const teleport = new ReplayTeleport(state);
    const useItem = new ReplayUseItem(state);
    const equip = new ReplayEquip(state);
    const unequip = new ReplayUnequip(state);
    const pick = new ReplayPick(state);
    const passive = new ReplayPassiveCommand();

    replay.registerCommand(ReplayCode.Up, up);
    replay.registerCommand(ReplayCode.Right, right);
    replay.registerCommand(ReplayCode.Down, down);
    replay.registerCommand(ReplayCode.Left, left);
    replay.registerCommand(ReplayCode.Teleport, teleport);
    replay.registerCommand(ReplayCode.UseItem, useItem);
    replay.registerCommand(ReplayCode.Equip, equip);
    replay.registerCommand(ReplayCode.Unequip, unequip);
    replay.registerCommand(ReplayCode.Pick, pick);

    // 被动交互指令统一交由对应交互流程通过 sandbox.getPassive() 消费
    replay.registerCommand(ReplayCode.Choice, passive);
    replay.registerCommand(ReplayCode.Confirm, passive);
    replay.registerCommand(ReplayCode.Input, passive);
    replay.registerCommand(ReplayCode.Wait, passive);
    replay.registerCommand(ReplayCode.ShopBuy, passive);
    replay.registerCommand(ReplayCode.ShopSell, passive);
}
