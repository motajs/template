import { IHookController } from '@motajs/common';
import {
    HeroMoveCode,
    IFlagCommonField,
    IHeroLocation,
    IMapLayer,
    IMapLayerHookController
} from '@user/data-base';
import {
    FaceDirection,
    IObjectMover,
    IObjectMoverHooks,
    ObjectMoveStep,
    ObjectMoveType,
    ReplayCode
} from '@user/data-common';
import { ICoreState } from '@user/data-state';

/** 常规移动步必然写入的标志键名，不作为副作用脏标记触发源 */
const IGNORED_FLAG_KEYS = new Set<PropertyKey>(['steps', 'enableRouteFolding']);

interface IPendingStep {
    /** 迈步前所在楼层 */
    readonly floorId: string;
    /** 迈步前坐标 */
    readonly fromX: number;
    readonly fromY: number;
    /** 本步移动方向 */
    readonly dir: FaceDirection;
    /** 本步对应录像码 */
    readonly code: ReplayCode;
    /** 迈步刚写入本步后的录像长度 */
    readonly replayLength: number;
}

interface ICleanMoveRecord {
    /** 移动方向 */
    readonly dir: FaceDirection;
    /** 录像码 */
    readonly code: ReplayCode;
    /** 所在楼层 */
    readonly floorId: string;
    /** 出发坐标 */
    readonly fromX: number;
    readonly fromY: number;
    /** 该步在录像数组中的索引 */
    readonly replayIndex: number;
}

/** 将四向朝向转换为录像移动指令码 */
function dirToReplayCode(dir: FaceDirection): ReplayCode | null {
    switch (dir) {
        case FaceDirection.Up:
            return ReplayCode.Up;
        case FaceDirection.Right:
            return ReplayCode.Right;
        case FaceDirection.Down:
            return ReplayCode.Down;
        case FaceDirection.Left:
            return ReplayCode.Left;
        default:
            return null;
    }
}

/** 判断两个方向是否互为精确反方向 */
function isOppositeDir(a: FaceDirection, b: FaceDirection): boolean {
    if (a === FaceDirection.Up && b === FaceDirection.Down) return true;
    if (a === FaceDirection.Down && b === FaceDirection.Up) return true;
    if (a === FaceDirection.Left && b === FaceDirection.Right) return true;
    if (a === FaceDirection.Right && b === FaceDirection.Left) return true;
    return false;
}

/**
 * 基于引擎子系统钩子驱动的录像路线折叠器（仅在 `flags.enableRouteFolding` 开启时生效）：
 * - 监听事件执行、战斗、勇士属性、道具背包、非 `steps` Flag 写删、当前楼层事件层图块/动态块变化、切层与非移动录像指令；
 * - 只要单步执行期间未触发任何上述状态变更，即视为严格无副作用洁净步，压入洁净步栈；
 * - 若新洁净步与栈顶互为精确反方向并回到原坐标，则弹出录像末尾两步与栈顶，支持多层嵌套折返（如右右左左、右下上左）折叠；
 * - 一旦发生任意状态副作用或穿插其他指令，立即标记脏并清空洁净步栈，避免跨副作用误折。
 */
export class ReplayRouteFoldingHooks implements IObjectMoverHooks<IHeroLocation> {
    /** 当前迈步上下文 */
    private pending: IPendingStep | null = null;
    /** 当前步执行期间是否触发了任意状态变更 */
    private stepDirty: boolean = false;
    /** 连续无副作用洁净步栈 */
    private readonly cleanStack: ICleanMoveRecord[] = [];
    /** 持久子系统钩子卸载列表 */
    private readonly hooks: Array<IHookController<any>> = [];
    /** 已监听的 Flag 字段钩子映射 */
    private readonly flagFieldHooks: Map<PropertyKey, IHookController<any>> =
        new Map();
    /** 当前楼层事件层钩子 */
    private layerHook: IMapLayerHookController | null = null;
    /** 当前已绑定的事件层引用 */
    private boundLayer: IMapLayer | null = null;

    constructor(private readonly state: ICoreState) {
        this.bindSubsystemHooks();
        this.bindEventLayer(state.hero.location.map?.eventLayer ?? null);
    }

    /** 标记当前步存在副作用并清空可折叠栈 */
    private markDirty(): void {
        this.stepDirty = true;
        this.cleanStack.length = 0;
    }

    /** 为单个非忽略 Flag 字段挂载值变更监听 */
    private watchFlagField(
        key: PropertyKey,
        field: IFlagCommonField<unknown>
    ): void {
        if (IGNORED_FLAG_KEYS.has(key)) return;
        this.flagFieldHooks.get(key)?.unload();
        const ctrl = field.addHook({
            onSetValue: () => {
                this.markDirty();
            }
        });
        this.flagFieldHooks.set(key, ctrl);
    }

    /** 清理全部 Flag 字段级监听 */
    private clearFlagFieldHooks(): void {
        for (const ctrl of this.flagFieldHooks.values()) {
            ctrl.unload();
        }
        this.flagFieldHooks.clear();
    }

    /** 绑定当前楼层事件层的图块与动态图块变更监听 */
    private bindEventLayer(layer: IMapLayer | null): void {
        if (this.boundLayer === layer) return;
        this.layerHook?.unload();
        this.layerHook = null;
        this.boundLayer = layer;
        if (!layer) return;

        this.layerHook = layer.addHook({
            onUpdateBlock: () => {
                this.markDirty();
            },
            onUpdateArea: () => {
                this.markDirty();
            },
            onCreateDynamic: () => {
                this.markDirty();
            },
            onDeleteDynamic: async () => {
                this.markDirty();
            }
        });
    }

    /** 绑定全部数据子系统钩子 */
    private bindSubsystemHooks(): void {
        const state = this.state;

        this.hooks.push(
            state.eventSystem.executor.addHook({
                onBeforeExecuteEvent: events => {
                    if (events.length > 0) {
                        this.markDirty();
                    }
                }
            })
        );

        this.hooks.push(
            state.combat.addHook({
                onBeforeCombat: async () => {
                    this.markDirty();
                }
            })
        );

        this.hooks.push(
            state.hero.attribute.addHook({
                onUpdateAttribute: () => {
                    this.markDirty();
                },
                onAfterLoadState: () => {
                    this.markDirty();
                }
            })
        );

        this.hooks.push(
            state.hero.items.addHook({
                onAddItem: () => {
                    this.markDirty();
                },
                onItemCountChange: () => {
                    this.markDirty();
                },
                onUseItem: () => {
                    this.markDirty();
                }
            })
        );

        this.hooks.push(
            state.flags.addHook({
                onInsertField: (key, field) => {
                    this.watchFlagField(key, field);
                },
                onDeleteField: key => {
                    this.flagFieldHooks.get(key)?.unload();
                    this.flagFieldHooks.delete(key);
                    if (!IGNORED_FLAG_KEYS.has(key)) {
                        this.markDirty();
                    }
                },
                onClearFields: () => {
                    this.clearFlagFieldHooks();
                    this.markDirty();
                }
            })
        );

        this.hooks.push(
            state.hero.location.addHook({
                onSetFloor: map => {
                    this.markDirty();
                    this.bindEventLayer(map?.eventLayer ?? null);
                }
            })
        );

        this.hooks.push(
            state.replaySystem.addHook({
                onRecordCommand: code => {
                    const isMoveCode =
                        code === ReplayCode.Up ||
                        code === ReplayCode.Right ||
                        code === ReplayCode.Down ||
                        code === ReplayCode.Left;
                    // 非移动指令或移动步内部额外记录的指令一律阻断折叠
                    if (!isMoveCode || this.pending !== null) {
                        this.markDirty();
                    }
                }
            })
        );
    }

    /** 清空折叠历史 */
    reset(): void {
        this.pending = null;
        this.stepDirty = false;
        this.cleanStack.length = 0;
    }

    /** 卸载全部子系统钩子 */
    destroy(): void {
        this.reset();
        this.clearFlagFieldHooks();
        this.layerHook?.unload();
        this.layerHook = null;
        this.boundLayer = null;
        for (const ctrl of this.hooks) {
            ctrl.unload();
        }
        this.hooks.length = 0;
    }

    async onStepStart(
        code: number,
        step: Readonly<ObjectMoveStep>,
        tile: IHeroLocation,
        mover: IObjectMover<IHeroLocation>
    ): Promise<void> {
        this.pending = null;
        this.stepDirty = false;

        if (
            this.state.replaySystem.replaying ||
            (this.state.replaySystem.sandbox !== null &&
                !this.state.replaySystem.sandbox.ended)
        ) {
            this.cleanStack.length = 0;
            return;
        }
        if (
            !this.state.flags.getFieldValueDefaults('enableRouteFolding', false)
        ) {
            this.cleanStack.length = 0;
            return;
        }
        if (code !== HeroMoveCode.Step) {
            this.cleanStack.length = 0;
            return;
        }
        if (
            step.type !== ObjectMoveType.Dir &&
            step.type !== ObjectMoveType.DirFace &&
            step.type !== ObjectMoveType.Special
        ) {
            this.cleanStack.length = 0;
            return;
        }

        const dir = mover.moveDirection;
        const replayCode = dirToReplayCode(dir);
        const floorId = tile.floorId;
        if (replayCode === null || !floorId) {
            this.cleanStack.length = 0;
            return;
        }

        this.pending = {
            floorId,
            fromX: tile.x,
            fromY: tile.y,
            dir,
            code: replayCode,
            replayLength: this.state.replaySystem.array.length
        };
    }

    async onStepEnd(
        code: number,
        _step: Readonly<ObjectMoveStep>,
        tile: IHeroLocation
    ): Promise<void> {
        const snap = this.pending;
        this.pending = null;

        if (
            this.state.replaySystem.replaying ||
            (this.state.replaySystem.sandbox !== null &&
                !this.state.replaySystem.sandbox.ended)
        ) {
            this.cleanStack.length = 0;
            return;
        }
        if (!snap || this.stepDirty || code !== HeroMoveCode.Step) {
            this.cleanStack.length = 0;
            return;
        }
        if (
            !this.state.flags.getFieldValueDefaults('enableRouteFolding', false)
        ) {
            this.cleanStack.length = 0;
            return;
        }

        const array = this.state.replaySystem.array;
        if (
            array.length !== snap.replayLength ||
            tile.floorId !== snap.floorId
        ) {
            this.cleanStack.length = 0;
            return;
        }

        const currIndex = array.length - 1;
        const top =
            this.cleanStack.length > 0
                ? this.cleanStack[this.cleanStack.length - 1]
                : null;
        if (
            top &&
            top.floorId === snap.floorId &&
            top.replayIndex === currIndex - 1 &&
            isOppositeDir(top.dir, snap.dir) &&
            tile.x === top.fromX &&
            tile.y === top.fromY
        ) {
            const lastCmd = array.peekLast();
            if (lastCmd && lastCmd.command === snap.code) {
                array.pop();
                const prevCmd = array.peekLast();
                if (prevCmd && prevCmd.command === top.code) {
                    array.pop();
                }
            }
            this.cleanStack.pop();
            return;
        }

        this.cleanStack.push({
            dir: snap.dir,
            code: snap.code,
            floorId: snap.floorId,
            fromX: snap.fromX,
            fromY: snap.fromY,
            replayIndex: currIndex
        });
    }
}
