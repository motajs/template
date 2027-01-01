import { IGameMap, IMapLayer, IMapLayerHookController } from '@user/data-base';
import { IReplayStepHandler } from '@user/data-common';
import { IClientBase } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import {
    isFloorTransitioning,
    isScriptedDoorOpen,
    onFloorTransitionSettled
} from '@/data/hero';
import { AUTOSAVE_FLUSH_INTERVAL } from '../constant';
import {
    SETTING_AUTOSAVE_ON_DOOR,
    SETTING_AUTOSAVE_ON_FLOOR,
    SETTING_AUTOSAVE_ON_ITEM
} from '../misc';

/** 按客户端实例追踪自动存档栈是否存在尚未落盘到 IndexedDB 的更新 */
const dirtyMap = new WeakMap<IClientBase, boolean>();

/**
 * 判断当前是否禁止存档（检查全局 `flags.forbidSave`）
 */
export function isAutosaveForbidden(state: IClientBase): boolean {
    return Boolean(state.flags.getFieldValueDefaults('forbidSave', false));
}

/**
 * 标记当前客户端存在待落盘的自动存档变更
 */
export function markAutosaveDirty(state: IClientBase): void {
    dirtyMap.set(state, true);
}

/**
 * 若存在待落盘的自动存档，则立即异步写入 IndexedDB
 */
export function flushAutosaveToDB(state: IClientBase): void {
    if (!dirtyMap.get(state)) return;
    dirtyMap.set(state, false);
    void state.save.saveAutosaveToDB();
}

/**
 * 在非回放、非验证、且未禁止存档时记录一条内存自动存档，可选立即落盘。
 * 当 `excludePendingHit` 为 `true`（战前/开门前自动存档）时，若勇士正处于撞击步（`HeroMoveCode.Hit`）
 * 且录像末尾恰好是本步刚刚写入的方向指令，则在快照期间暂时弹出该指令并在落内存后写回，
 * 避免撤回至战前/开门前时在录像中残留未实际发生的幽灵移动步。
 */
export function triggerAutosaveIfAllowed(
    state: IClientBase,
    persistNow: boolean = false,
    excludePendingHit: boolean = false
): boolean {
    if (state.replaySystem.replaying || state.verifyMode) return false;
    if (isAutosaveForbidden(state)) return false;

    const pendingHit = excludePendingHit
        ? (state.hero?.location?.mover?.getPendingStepReplay?.() ??
          state.hero?.location?.mover?.getPendingHitReplay?.() ??
          null)
        : null;
    const array = state.replaySystem?.array;
    const canStripHit = Boolean(
        pendingHit &&
        array &&
        pendingHit.index >= 0 &&
        pendingHit.index < array.length &&
        array.get(pendingHit.index).command === pendingHit.code
    );

    if (canStripHit && pendingHit && array) {
        // 剥离从在途撞击步起的全部尾部录像（含 OnTouch / OnBeforeOpenDoor 产生的被动步），存档后再按原序还原
        const stripped: IReplayStepHandler[] = [];
        while (array.length > pendingHit.index) {
            const popped = array.pop();
            if (!popped) break;
            stripped.push(popped);
        }
        state.save.autosave(state);
        for (let i = stripped.length - 1; i >= 0; i--) {
            const step = stripped[i];
            array.add(step.command, [...step.params]);
        }
    } else {
        state.save.autosave(state);
    }

    dirtyMap.set(state, true);
    if (persistNow) {
        flushAutosaveToDB(state);
    }
    return true;
}

/**
 * 读取指定自动存档时机设置项是否开启，未注册时采用默认值
 */
export function isAutosaveTriggerEnabled(
    state: IClientCore,
    settingId: string,
    defaultValue: boolean
): boolean {
    const setting = state.mainSettings.getSetting(settingId);
    if (!setting) return defaultValue;
    return setting.getValue() === true;
}

/**
 * 渲染端自动存档扩展钩子：
 * 1. 在切层、开门与拾取道具后自动记录撤回快照（严格遵守 `forbidSave` 与非回放条件）；
 * 2. 监听窗口 `blur` / `visibilitychange` 与低频定时器，防丢落盘到 IndexedDB。
 */
export class ClientAutosaveHooks {
    /** 当前楼层事件层开门钩子 */
    private doorHook: IMapLayerHookController | null = null;
    /** 上一次所在楼层 id */
    private lastFloorId: string | null = null;
    /** 拾取道具微任务合并标志（避免一次事件给多个道具时连存多份） */
    private itemSaveScheduled: boolean = false;
    /** 在事件或切层到达事件执行期间触发的自动存档延后标记，待静默稳态后统一落一次快照 */
    private deferredSave: boolean = false;
    /** 定期落盘定时器 */
    private flushTimer: ReturnType<typeof setInterval> | null = null;
    /** 清理回调集合 */
    private readonly cleanups: (() => void)[] = [];

    constructor(private readonly state: IClientCore) {}

    /**
     * 判断当前是否处于事件执行中或带事件切层流程中，此时不宜直接落自动存档
     */
    private isInTransientFlow(): boolean {
        return (
            Boolean(this.state.eventSystem?.executor?.executing) ||
            isFloorTransitioning(this.state)
        );
    }

    /**
     * 请求记录一条自动存档：若当前处于事件或切层流程中则延后至流程全部结束后统一保存
     */
    private requestAutosave(excludePendingHit: boolean = false): void {
        if (this.isInTransientFlow()) {
            this.deferredSave = true;
            return;
        }
        triggerAutosaveIfAllowed(this.state, false, excludePendingHit);
    }

    /**
     * 当事件与切层流程均归于静默时，补落一条延后的自动存档
     */
    private tryFlushDeferredAutosave(): void {
        if (!this.deferredSave) return;
        if (this.isInTransientFlow()) return;
        this.deferredSave = false;
        triggerAutosaveIfAllowed(this.state, false);
    }

    private bindDoorLayer(layer: IMapLayer | null): void {
        if (this.doorHook) {
            this.doorHook.unload();
            this.doorHook = null;
        }
        if (!layer) return;
        this.doorHook = layer.addHook({
            onOpenDoor: async () => {
                if (isScriptedDoorOpen(this.state)) return;
                if (
                    isAutosaveTriggerEnabled(
                        this.state,
                        SETTING_AUTOSAVE_ON_DOOR,
                        true
                    )
                ) {
                    this.requestAutosave(true);
                }
            }
        });
    }

    private handleFloorChange(map: IGameMap | null, silent?: boolean): void {
        const prev = this.lastFloorId;
        this.lastFloorId = map ? map.floorId : null;
        this.bindDoorLayer(map ? map.eventLayer : null);
        if (silent) {
            this.deferredSave = false;
            return;
        }
        if (
            map &&
            prev !== null &&
            prev !== map.floorId &&
            isAutosaveTriggerEnabled(
                this.state,
                SETTING_AUTOSAVE_ON_FLOOR,
                false
            )
        ) {
            this.requestAutosave();
        }
    }

    private scheduleItemAutosave(): void {
        if (this.itemSaveScheduled) return;
        this.itemSaveScheduled = true;
        queueMicrotask(() => {
            this.itemSaveScheduled = false;
            this.requestAutosave();
        });
    }

    init(): void {
        const initFloor = this.state.hero.location.map;
        this.lastFloorId = initFloor ? initFloor.floorId : null;
        this.bindDoorLayer(initFloor ? initFloor.eventLayer : null);

        const floorCtrl = this.state.hero.location.addHook({
            onSetFloor: (map, silent) => {
                this.handleFloorChange(map, silent);
            }
        });
        const itemCtrl = this.state.hero.items.addHook({
            onAddItem: (_num, count) => {
                if (
                    count > 0 &&
                    isAutosaveTriggerEnabled(
                        this.state,
                        SETTING_AUTOSAVE_ON_ITEM,
                        false
                    )
                ) {
                    this.scheduleItemAutosave();
                }
            }
        });
        const execCtrl = this.state.eventSystem?.executor?.addHook({
            onAfterExecuteEvent: () => {
                queueMicrotask(() => this.tryFlushDeferredAutosave());
            }
        });
        const unsubFloorSettled = onFloorTransitionSettled(this.state, () => {
            this.tryFlushDeferredAutosave();
        });
        this.cleanups.push(
            () => floorCtrl.unload(),
            () => itemCtrl.unload(),
            () => execCtrl?.unload(),
            unsubFloorSettled
        );

        const onBlur = () => {
            flushAutosaveToDB(this.state);
        };
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                flushAutosaveToDB(this.state);
            }
        };

        window.addEventListener('blur', onBlur);
        document.addEventListener('visibilitychange', onVisibilityChange);
        this.cleanups.push(
            () => window.removeEventListener('blur', onBlur),
            () =>
                document.removeEventListener(
                    'visibilitychange',
                    onVisibilityChange
                )
        );

        this.flushTimer = setInterval(() => {
            flushAutosaveToDB(this.state);
        }, AUTOSAVE_FLUSH_INTERVAL);
    }

    destroy(): void {
        if (this.flushTimer !== null) {
            clearInterval(this.flushTimer);
            this.flushTimer = null;
        }
        if (this.doorHook) {
            this.doorHook.unload();
            this.doorHook = null;
        }
        for (const fn of this.cleanups) {
            fn();
        }
        this.cleanups.length = 0;
        this.lastFloorId = null;
    }
}
