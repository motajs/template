import { HeroMoveCode } from '@user/data-base';
import {
    FaceDirection,
    IReplayStepHandler,
    IReplayCommand,
    ReplayParamValue,
    ReplayCommandResult,
    ReplayCommandType
} from '@user/data-common';
import { IStateSystem } from '@user/data-system';
import {
    equipWithEvents,
    flyToFloor,
    pickNextItem,
    turnHeroDirection,
    unequipWithEvents,
    waitLastItemUseEvent
} from '../hero';
import {
    canAccessShopForTrade,
    IShopPlugin,
    ShopTradeResult,
    triggerQuickShopEvent
} from '../plugin/shop';
import { ICoreState } from '@user/data-state';
import { dataLogger } from '../logger';

//#region 指令基类

export abstract class BaseReplayCommand implements IReplayCommand {
    /** 当前的状态对象 */
    protected readonly state: IStateSystem;

    /** 此录像步的字符串名称 */
    protected abstract readonly name: string;
    /** 预期的参数类型列表 */
    protected abstract readonly paramTypes: readonly string[];

    /** 当前指令执行前是否保留由事件打开的商店会话 */
    protected readonly keepOpenShop: boolean = false;

    abstract readonly type: ReplayCommandType;

    constructor(state: IStateSystem) {
        this.state = state;
    }

    /**
     * 判断指令参数是否符合预期
     * @param command 指令的名称
     * @param parameter 指令读取到的参数列表
     * @param expect 指令的预期参数列表
     */
    protected assertParameter(
        command: string,
        parameter: readonly ReplayParamValue[],
        expect: readonly string[]
    ) {
        if (parameter.length !== expect.length) {
            const e = expect.length.toString();
            const p = parameter.length.toString();
            dataLogger.error(4, command, e, p);
            return false;
        }

        return parameter.every((v, i) => {
            const type = typeof v;
            if (type === expect[i]) {
                return true;
            } else {
                dataLogger.error(5, command, i.toString(), expect[i], type);
                return false;
            }
        });
    }

    /**
     * 执行录像步，已进行必要的参数校验，内部仅包含录像逻辑，不必包含参数校验
     * @param step 当前录像步信息
     */
    abstract wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult>;

    protected logStepFailure(step: IReplayStepHandler, detail: string): void {
        const loc = this.state.hero.location;
        const pos = `${loc.floorId ?? 'unknown'}(${loc.x},${loc.y})`;
        const params = JSON.stringify(step.params);
        dataLogger.log(
            `[Replay(${this.name})] step #${step.index} (code=${step.command}, params=${params}) failed at ${pos}: ${detail}`
        );
    }

    execute(step: IReplayStepHandler): Promise<ReplayCommandResult> {
        if (!this.keepOpenShop) {
            const core = this.state as Partial<ICoreState>;
            const plugin =
                core.getDataPlugin?.<IShopPlugin>('data-shop-plugin');
            plugin?.plugin.shop.closeShop();
        }
        if (!this.assertParameter(this.name, step.params, this.paramTypes)) {
            return Promise.resolve(ReplayCommandResult.Failed);
        } else {
            return this.wrappedExecute(step);
        }
    }
}

//#endregion

//#region 移动指令

export class ReplayMove extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'move';
    protected readonly paramTypes: readonly string[] = [];

    constructor(
        state: IStateSystem,
        private readonly direction: FaceDirection
    ) {
        super(state);
    }

    async wrappedExecute(): Promise<ReplayCommandResult> {
        // Parameter: []
        const mover = this.state.hero.location.mover;
        if (mover.moving) {
            dataLogger.error(6);
            return ReplayCommandResult.Failed;
        }
        let firstCode: number | null = null;
        const stepHook = mover.addHook({
            onStepStart: async code => {
                if (firstCode === null) {
                    firstCode = code;
                }
            }
        });
        mover.step(this.direction);
        const controller = mover.start();
        if (!controller) {
            stepHook.unload();
            dataLogger.error(7);
            return ReplayCommandResult.Failed;
        }
        await controller.onEnd;
        stepHook.unload();

        if (
            firstCode === HeroMoveCode.CannotMove ||
            firstCode === HeroMoveCode.Stop
        ) {
            const strictVerify = Boolean(
                (this.state as Partial<ICoreState>).verifyMode
            );
            return strictVerify
                ? ReplayCommandResult.Failed
                : ReplayCommandResult.Ignored;
        }
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 瞬移指令

export class ReplayTeleport
    extends BaseReplayCommand
    implements IReplayCommand
{
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'teleport';
    protected readonly paramTypes: readonly string[] = ['number', 'number'];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [number x, number y]
        const [x, y] = step.params as [number, number];
        const loc = this.state.hero.location;
        if (loc.x === x && loc.y === y) {
            return ReplayCommandResult.Success;
        }
        const result = this.state.pathfinding.teleportTo({ x, y });
        if (!result) {
            dataLogger.error(8, x.toString(), y.toString());
            return ReplayCommandResult.Failed;
        }
        await result.controller.onEnd;
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 使用物品指令

export class ReplayUseItem extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'use-item';
    protected readonly paramTypes: readonly string[] = ['number'];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [number item]
        const item = step.params[0] as number;
        if (!this.state.hero.items.useItem(item)) {
            dataLogger.error(9, item.toString());
            return ReplayCommandResult.Failed;
        }
        await waitLastItemUseEvent(this.state as ICoreState);
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 装备指令

export class ReplayEquip extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'equip';
    protected readonly paramTypes: readonly string[] = [
        'number',
        'number',
        'boolean'
    ];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [number uid, number slot, boolean autoUnload]
        const [uid, slot, autoUnload] = step.params as [
            number,
            number,
            boolean
        ];
        const res = await equipWithEvents(
            this.state,
            uid,
            slot,
            autoUnload,
            false
        );
        if (!res.equipped) {
            dataLogger.error(10, uid.toString(), slot.toString());
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 卸下装备指令

export class ReplayUnequip extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'unequip';
    protected readonly paramTypes: readonly string[] = ['number'];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [number slot]
        const slot = step.params[0] as number;
        await unequipWithEvents(this.state, slot, false);
        if (this.state.hero.equip.getEquipped(slot) !== void 0) {
            dataLogger.error(11, slot.toString());
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 轻按拾取与原地转向指令

export class ReplayPick extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'pick';
    protected readonly paramTypes: readonly string[] = [];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: []
        const picked = await pickNextItem(this.state);
        if (!picked) {
            this.logStepFailure(
                step,
                `pickNextItem returned false (moving=${this.state.hero.location.mover.moving}, face=${this.state.hero.location.mover.faceDirection})`
            );
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

export class ReplayTurn extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'turn';
    protected readonly paramTypes: readonly string[] = ['number'];

    override execute(step: IReplayStepHandler): Promise<ReplayCommandResult> {
        if (step.params.length === 0) {
            return this.wrappedExecute(step);
        }
        return super.execute(step);
    }

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [] (顺时针转向) 或 [number direction] (转向指定方向；Unknown 亦视为顺时针转向)
        const rawDir =
            step.params.length > 0
                ? (step.params[0] as FaceDirection)
                : FaceDirection.Unknown;
        const direction = rawDir === FaceDirection.Unknown ? undefined : rawDir;
        const turned = turnHeroDirection(this.state, direction);
        if (turned === null) {
            this.logStepFailure(
                step,
                `turnHeroDirection returned null (moving=${this.state.hero.location.mover.moving}, targetDir=${rawDir})`
            );
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 楼层传送指令

export class ReplayFly extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'fly';
    protected readonly paramTypes: readonly string[] = ['string'];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [string floorId]
        const floorId = step.params[0] as string;
        const result = await flyToFloor(this.state, floorId);
        if (!result.ok) {
            this.logStepFailure(
                step,
                `flyToFloor('${floorId}') failed: ${result.reason ?? 'unknown'}`
            );
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 商店交易与快捷商店指令

export class ReplayShopBuy extends BaseReplayCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'shop-buy';
    protected readonly keepOpenShop: boolean = true;
    protected readonly paramTypes: readonly string[] = [
        'string',
        'number',
        'number'
    ];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [string shopId, number itemNum, number count]
        const [shopId, itemNum, count] = step.params as [
            string,
            number,
            number
        ];
        const core = this.state as Partial<ICoreState>;
        const plugin = core.getDataPlugin?.<IShopPlugin>('data-shop-plugin');
        if (!plugin) {
            this.logStepFailure(step, 'data-shop-plugin missing');
            return ReplayCommandResult.Failed;
        }
        const shopState = plugin.plugin.manager.getShop(shopId);
        if (!shopState) {
            this.logStepFailure(step, `shop '${shopId}' not found`);
            return ReplayCommandResult.Failed;
        }
        if (
            !canAccessShopForTrade(core as ICoreState, shopState, plugin.plugin)
        ) {
            this.logStepFailure(step, `shop '${shopId}' is not accessible`);
            return ReplayCommandResult.Failed;
        }

        const prev = plugin.plugin.shop.getCurrentShop();
        plugin.plugin.shop.openShop(shopState);
        const result = plugin.plugin.shop.buyItem(itemNum, count);
        if (prev) {
            plugin.plugin.shop.openShop(prev);
        } else {
            plugin.plugin.shop.closeShop();
        }
        if (result !== ShopTradeResult.Success) {
            this.logStepFailure(
                step,
                `buyItem(shop='${shopId}', item=${itemNum}, count=${count}) returned ${result}`
            );
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

export class ReplayShopSell
    extends BaseReplayCommand
    implements IReplayCommand
{
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'shop-sell';
    protected readonly keepOpenShop: boolean = true;
    protected readonly paramTypes: readonly string[] = [
        'string',
        'number',
        'number'
    ];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [string shopId, number itemNum, number count]
        const [shopId, itemNum, count] = step.params as [
            string,
            number,
            number
        ];
        const core = this.state as Partial<ICoreState>;
        const plugin = core.getDataPlugin?.<IShopPlugin>('data-shop-plugin');
        if (!plugin) {
            this.logStepFailure(step, 'data-shop-plugin missing');
            return ReplayCommandResult.Failed;
        }
        const shopState = plugin.plugin.manager.getShop(shopId);
        if (!shopState) {
            this.logStepFailure(step, `shop '${shopId}' not found`);
            return ReplayCommandResult.Failed;
        }
        if (
            !canAccessShopForTrade(core as ICoreState, shopState, plugin.plugin)
        ) {
            this.logStepFailure(step, `shop '${shopId}' is not accessible`);
            return ReplayCommandResult.Failed;
        }

        const prev = plugin.plugin.shop.getCurrentShop();
        plugin.plugin.shop.openShop(shopState);
        const result = plugin.plugin.shop.sellItem(itemNum, count);
        if (prev) {
            plugin.plugin.shop.openShop(prev);
        } else {
            plugin.plugin.shop.closeShop();
        }
        if (result !== ShopTradeResult.Success) {
            this.logStepFailure(
                step,
                `sellItem(shop='${shopId}', item=${itemNum}, count=${count}) returned ${result}`
            );
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

export class ReplayQuickShop
    extends BaseReplayCommand
    implements IReplayCommand
{
    readonly type: ReplayCommandType = ReplayCommandType.Active;

    protected readonly name: string = 'quick-shop';
    protected readonly paramTypes: readonly string[] = ['string'];

    async wrappedExecute(
        step: IReplayStepHandler
    ): Promise<ReplayCommandResult> {
        // Parameter: [string eventId]
        const eventId = step.params[0] as string;
        const ok = await triggerQuickShopEvent(this.state, eventId);
        if (!ok) {
            this.logStepFailure(
                step,
                `triggerQuickShopEvent('${eventId}') returned false`
            );
            return ReplayCommandResult.Failed;
        }
        return ReplayCommandResult.Success;
    }
}

//#endregion

//#region 被动指令占位

export class ReplayPassiveCommand implements IReplayCommand {
    readonly type: ReplayCommandType = ReplayCommandType.Passive;

    execute(): Promise<ReplayCommandResult> {
        return Promise.resolve(ReplayCommandResult.Ignored);
    }
}

//#endregion
