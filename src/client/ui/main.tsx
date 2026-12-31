import {
    AnimationLayer,
    IClientBase,
    IGameUIPropsBase,
    MapText,
    Tip,
    TipExpose,
    useKey
} from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import {
    defineComponent,
    inject,
    markRaw,
    onMounted,
    onUnmounted,
    ref
} from 'vue';
import {
    FaceDirection,
    ignoreCurrentReplaySafety,
    IMoverController,
    IReplaySandbox,
    ObjectMoveType
} from '@user/data-common';
import {
    HeroMoveCode,
    IFlagCommonField,
    IFlagCommonFieldHooks
} from '@user/data-base';
import { appendDragWaypoint, buildDragPostfixSteps } from '@user/data-system';
import { IHookController, ITileLocator } from '@motajs/common';
import {
    ElementAnchor,
    IActionEvent,
    IWheelEvent,
    MouseType,
    Transform
} from '@motajs/render';
import {
    GameUI,
    IHotkeyEmitInfo,
    KeyCode,
    SetupComponentOptions
} from '@motajs/system';
import { DefaultProps } from '@motajs/render-vue';
import {
    BOTTOM_TOOLBAR_HEIGHT,
    CELL_HEIGHT,
    CELL_WIDTH,
    ENABLE_RIGHT_STATUS_BAR,
    getViewportFullLoc,
    getViewportMenuLoc,
    getViewportModalLoc,
    IMainClientPlugin,
    MAIN_CLIENT_PLUGIN_ID,
    MAIN_HEIGHT,
    MAP_HEIGHT,
    MAP_WIDTH,
    PORTRAIT_MAIN_WIDTH,
    RIGHT_STATUS_POS,
    STATUS_BAR_HEIGHT,
    STATUS_BAR_WIDTH,
    TOP_STATUS_BAR_HEIGHT,
    viewport
} from '@/client';
import { getMapAttachedData } from '@/data/map';
import { isActionLockActive } from '@/data/misc';
import {
    equipWithEvents,
    pickNextItem,
    turnHeroDirection,
    unequipWithEvents
} from '@/data/hero';
import {
    REPLAY_PRESET_SPEEDS,
    rewindReplay,
    setReplaySpeed,
    stepReplayForward,
    stepReplaySpeedDown,
    stepReplaySpeedUp,
    stopReplay,
    toggleReplayPlayPause
} from '../misc';
import { hasActiveTextbox } from './textbox';
import { LeftStatusBar, RightStatusBar, TopStatusBar } from './statusBar';
import { MixedToolbar } from './toolbar';
import { BookUI } from './book';
import { hasBookOrExempt } from '../hook/damage';
import { DEFAULT_EQUIP_ATTRIBUTES, EquipBoxUI } from './equipbox';
import { ToolBoxUI } from './toolbox';
import { applySaveToState, isSaveForbidden, saveLoad, saveSave } from './save';
import { openFlyUI, openViewMap } from './viewmap';
import { openQuickShop } from '../plugin/shop';
import {
    confirmStopReplay,
    openReplay,
    openSettings,
    returnToGameTitle
} from './menu';
import { openStatistics } from './statistics';
import { HelpUI } from './help';
import { getConfirm } from './choices';
import {
    MapClickRippleKind,
    MapPathFeedbackController,
    PathFeedbackLayer
} from './pathFeedback';
import { ImageOverlayLayer } from './imageOverlay';
import { useItemInteractive, useSmartItemInteractive } from './itemInteract';
import { clientLogger } from '../logger';

/** 确认弹窗锚点 */
const CONFIRM_ANC: ElementAnchor = [0.5, 0.5];
/** 方向移动指令与朝向的映射 */
const MOVE_COMMANDS: readonly (readonly [string, FaceDirection])[] = [
    ['@game/up', FaceDirection.Up],
    ['@game/right', FaceDirection.Right],
    ['@game/down', FaceDirection.Down],
    ['@game/left', FaceDirection.Left]
];

interface MainSceneProps extends IGameUIPropsBase, DefaultProps {}

const mainSceneProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<MainSceneProps>;

interface ReplayHotkeyScopeProps {
    state: IClientBase;
}

const replayHotkeyScopeProps = {
    props: ['state']
} satisfies SetupComponentOptions<ReplayHotkeyScopeProps>;

/**
 * 录像回放专属按键作用域组件：在存在活跃回放沙箱期间接管主场景按键，
 * 提供播放/暂停、停止、加减速、单步、回退以及只读/安全界面快捷入口
 */
const ReplayHotkeyScope = defineComponent<ReplayHotkeyScopeProps>(props => {
    const state = props.state;
    const replayKey = useKey(state.hotkey.system, true)!;

    let openingPanel = false;
    /** 打开只读/辅助界面前自动暂停正在播放的录像，待当前步完全落稳后再打开 */
    const pauseBeforeOpen = async (action: () => void) => {
        if (openingPanel) return;
        const sandbox = state.replaySystem.sandbox;
        if (!sandbox) return;
        openingPanel = true;
        if ((sandbox.playing && !sandbox.pausing) || sandbox.pausePending) {
            await sandbox.pause();
        }
        openingPanel = false;
        if (state.replaySystem.sandbox !== sandbox || sandbox.ended) {
            return;
        }
        action();
    };

    replayKey.implement('@replay/play-pause', () => {
        toggleReplayPlayPause(state);
    });
    replayKey.implement('@replay/stop', () => {
        void confirmStopReplay(state);
    });
    replayKey.implement('@replay/speed-up', () => {
        stepReplaySpeedUp(state);
    });
    replayKey.implement('@replay/speed-down', () => {
        stepReplaySpeedDown(state);
    });
    replayKey.implement('@replay/step', () => {
        stepReplayForward(state);
    });
    replayKey.implement('@replay/rewind', () => {
        void rewindReplay(state, 1);
    });
    for (let i = 0; i < REPLAY_PRESET_SPEEDS.length; i++) {
        const speed = REPLAY_PRESET_SPEEDS[i];
        replayKey.implement(`@replay/speed-${i + 1}`, () => {
            setReplaySpeed(state, speed);
        });
    }
    replayKey.implement('@ui/book', () => {
        if (!hasBookOrExempt(state)) {
            state.soundPlayer.play('error.opus');
            state.emitTip('你没有怪物手册！');
            return;
        }
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            state.mainUIController.open(BookUI, {});
        });
    });
    replayKey.implement('@ui/save', () => {
        if (isSaveForbidden(state)) {
            state.soundPlayer.play('error.opus');
            state.emitTip('当前禁止存档！');
            return;
        }
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            saveSave(state.mainUIController, getViewportFullLoc());
        });
    });
    replayKey.implement('@ui/view-map', () => {
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            openViewMap(state.mainUIController, getViewportFullLoc());
        });
    });
    replayKey.implement('@ui/toolbox', () => {
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            state.mainUIController.open(ToolBoxUI, {
                heroState: state.hero
            });
        });
    });
    replayKey.implement('@ui/command', () => {
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            state.mainUIController.open(EquipBoxUI, {
                heroState: state.hero,
                attributes: DEFAULT_EQUIP_ATTRIBUTES
            });
        });
    });
    replayKey.implement('@ui/statistics', () => {
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            void openStatistics(state.mainUIController, state);
        });
    });
    replayKey.implement('@ui/help', () => {
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            state.mainUIController.open(HelpUI, {});
        });
    });

    return () => <container noevent />;
}, replayHotkeyScopeProps);

const MainScene = defineComponent<MainSceneProps>(props => {
    /** 主地图渲染器 */
    const mainMapRenderer = props.state.mainMapRenderer;
    /** 游戏状态对象 */
    const state = props.state;
    /** 渲染端核心对象，用于读取画面特效控制器 */
    const clientCore = inject<IClientCore>('@default/state');
    const mainClientPlugin = clientCore?.getClientPlugin<IMainClientPlugin>(
        MAIN_CLIENT_PLUGIN_ID
    );
    const screenEffect = mainClientPlugin?.plugin.screenEffect ?? null;
    const imageOverlay = mainClientPlugin?.plugin.imageOverlay ?? null;
    /** 提示组件引用 */
    const tipRef = ref<TipExpose>();

    const hideStatus = ref(
        props.state.flags.getFieldValueDefaults('hideStatusBar', false)
    );
    const hideToolbox = ref(
        props.state.flags.getFieldValueDefaults('hideToolbox', false)
    );
    let hideStatusFieldHook: IHookController<
        IFlagCommonFieldHooks<unknown>
    > | null = null;
    let hideToolboxFieldHook: IHookController<
        IFlagCommonFieldHooks<unknown>
    > | null = null;

    const bindHideStatusField = (field: IFlagCommonField<unknown> | null) => {
        if (hideStatusFieldHook) {
            hideStatusFieldHook.unload();
            hideStatusFieldHook = null;
        }
        if (!field) {
            hideStatus.value = false;
            return;
        }
        hideStatus.value = Boolean(field.get());
        hideStatusFieldHook = field.addHook({
            onSetValue: value => {
                hideStatus.value = Boolean(value);
            }
        });
    };

    const bindHideToolboxField = (field: IFlagCommonField<unknown> | null) => {
        if (hideToolboxFieldHook) {
            hideToolboxFieldHook.unload();
            hideToolboxFieldHook = null;
        }
        if (!field) {
            hideToolbox.value = false;
            return;
        }
        hideToolbox.value = Boolean(field.get());
        hideToolboxFieldHook = field.addHook({
            onSetValue: value => {
                hideToolbox.value = Boolean(value);
            }
        });
    };

    bindHideStatusField(state.flags.getField('hideStatusBar'));
    bindHideToolboxField(state.flags.getField('hideToolbox'));

    const flagHook = state.flags.addHook({
        onInsertField: (key, field) => {
            if (key === 'hideStatusBar') {
                bindHideStatusField(field);
            } else if (key === 'hideToolbox') {
                bindHideToolboxField(field);
            }
        },
        onDeleteField: key => {
            if (key === 'hideStatusBar') {
                bindHideStatusField(null);
            } else if (key === 'hideToolbox') {
                bindHideToolboxField(null);
            }
        },
        onClearFields: () => {
            bindHideStatusField(null);
            bindHideToolboxField(null);
        }
    });

    //#region 提示桥接与初始音乐

    const tipHook = state.addHook({
        onTip: (tip, icon) => {
            tipRef.value?.drawTip(tip, icon);
        }
    });

    const activeSandbox = ref<IReplaySandbox | null>(
        state.replaySystem.sandbox
    );
    let sandboxOutcomeHook: { unload(): void } | null = null;
    const bindSandboxOutcomeHooks = (sandbox: IReplaySandbox | null) => {
        sandboxOutcomeHook?.unload();
        sandboxOutcomeHook = null;
        if (!sandbox || state.verifyMode) return;
        let confirmingComplete = false;
        sandboxOutcomeHook = sandbox.addHook({
            onCompleteReplay: () => {
                if (
                    confirmingComplete ||
                    state.replaySystem.sandbox !== sandbox
                ) {
                    return;
                }
                confirmingComplete = true;
                void (async () => {
                    const exitReplay = await getConfirm(
                        state.mainUIController,
                        '录像已播放完毕，是否停止回放并继续游玩？（取消则保持暂停以便回退查看）',
                        getViewportModalLoc(),
                        CONFIRM_ANC
                    ).finally(() => {
                        confirmingComplete = false;
                    });
                    if (exitReplay && state.replaySystem.sandbox === sandbox) {
                        await stopReplay(state);
                        state.emitTip('录像播放完毕，已切回手操模式！');
                    }
                })();
            },
            onReplayError: result => {
                if (state.replaySystem.sandbox !== sandbox) return;
                const failed = result.failedStep;
                const stepDesc = failed
                    ? `（指令码 ${failed.command}，参数 ${JSON.stringify(failed.params)}）`
                    : '';
                clientLogger.log(
                    `[ReplayError] step ${result.replayed + 1}/${result.total}${stepDesc} at ${state.hero.location.floorId ?? 'unknown'}(${state.hero.location.x},${state.hero.location.y})`
                );
                void (async () => {
                    const doRewind = await getConfirm(
                        state.mainUIController,
                        `录像在第 ${result.replayed + 1}/${result.total} 步${stepDesc}出现异常，是否回退至上一个检查点？（取消则确认是否中止回放）`,
                        getViewportModalLoc(),
                        CONFIRM_ANC
                    );
                    if (state.replaySystem.sandbox !== sandbox) return;
                    if (doRewind) {
                        await rewindReplay(state, 1);
                    } else {
                        await confirmStopReplay(
                            state,
                            '确认要中止录像回放并切回手操模式吗？（取消则停留在异常现场以便检查）'
                        );
                    }
                })();
            }
        });
    };
    bindSandboxOutcomeHooks(state.replaySystem.sandbox);

    const replayScopeHook = state.replaySystem.addHook({
        onCreateSandbox: sandbox => {
            activeSandbox.value = sandbox;
            bindSandboxOutcomeHooks(sandbox);
        },
        onReleaseSandbox: () => {
            activeSandbox.value = null;
            bindSandboxOutcomeHooks(null);
        }
    });

    /** 地图点击圆圈与瞬移虚线轨迹反馈控制器 */
    const pathFeedback = new MapPathFeedbackController(state.rafExcitation);
    const pathFeedbackHook = state.pathfinding.addHook({
        onBeforeTeleportTo: result => {
            pathFeedback.showTeleportTrail(result.path);
        }
    });

    const pathMoveHook = state.hero.location.mover.addHook({
        onStepEnd: async () => {
            pathFeedback.advanceWalkGuide(
                state.hero.location.x,
                state.hero.location.y
            );
        },
        onMoveEnd: async () => {
            pathFeedback.clearWalkGuide();
        }
    });
    /** 当前拖拽寻路是否激活 */
    let dragActive = false;
    /** 触发当前拖拽的指针标识 */
    let dragIdentifier: number | null = null;
    /** 当前拖拽已采集的四连通格子顶点序列 */
    let dragPoints: ITileLocator[] = [];
    /** 开始拖拽时所在楼层 id，切层时自动取消 */
    let dragFloorId: string | undefined = undefined;
    /** 回放模式下按下主地图的指针标识 */
    let replayClickId: number | null = null;

    const cancelDrag = () => {
        dragActive = false;
        dragIdentifier = null;
        dragPoints = [];
        dragFloorId = undefined;
        replayClickId = null;
        pathFeedback.clearDragPreview();
    };

    const pathFloorHook = state.hero.location.addHook({
        onSetFloor: () => {
            cancelDrag();
            pathFeedback.clearAll();
        }
    });

    const onWindowPointerEnd = () => {
        replayClickId = null;
        if (!dragActive) return;
        if (dragPoints.length >= 2) {
            void commitDrag();
        } else {
            cancelDrag();
        }
    };
    const onWindowBlur = () => {
        cancelDrag();
    };

    onMounted(() => {
        const floor = state.hero.location.map;
        if (floor) {
            state.mainMapRenderer.setGameMap(floor);
            const attached = getMapAttachedData(floor);
            if (attached && attached.bgm) {
                state.bgmPlayer.play(attached.bgm);
            }
        }
        if (typeof window !== 'undefined') {
            window.addEventListener('mouseup', onWindowPointerEnd);
            window.addEventListener('touchend', onWindowPointerEnd);
            window.addEventListener('touchcancel', onWindowBlur);
            window.addEventListener('blur', onWindowBlur);
        }
    });

    /** 当前由方向键驱动的移动控制器 */
    let keyMoveController: IMoverController | null = null;
    /** 最近一次受阻方向，用于防止按住撞墙时每帧重复触发 */
    let lastBlockedDir: FaceDirection = FaceDirection.Unknown;
    /** 最近一次受阻时刻 */
    let lastBlockedTime = 0;

    /**
     * 按按键系统的按下顺序栈查找当前最后按下的方向键，松开后自动回退到上一个按住的方向
     */
    const getLastHeldMoveDir = (): FaceDirection | null => {
        const hotkeySystem = state.hotkey.system;
        const holding = hotkeySystem.holding;
        let latestIndex = -1;
        let latestDir: FaceDirection | null = null;

        for (const [cmdId, dir] of MOVE_COMMANDS) {
            const cmd = hotkeySystem.getCommand(cmdId);
            if (!cmd) continue;
            for (const [, keys] of cmd.iterateKeyCombinations()) {
                if (keys.length === 0) continue;
                let maxIndex = -1;
                let allHeld = true;
                for (const keyCode of keys) {
                    const idx = holding.indexOf(keyCode);
                    if (idx === -1) {
                        allHeld = false;
                        break;
                    }
                    if (idx > maxIndex) maxIndex = idx;
                }
                if (allHeld && maxIndex > latestIndex) {
                    latestIndex = maxIndex;
                    latestDir = dir;
                }
            }
        }
        return latestDir;
    };

    /** 判断当前是否应锁定玩家主动操作（显式行为锁、动态图块移动中、事件执行中、切层黑屏过渡中或存在模态文本框） */
    const isActionLocked = (): boolean => {
        return (
            isActionLockActive(state) ||
            state.dynamicTileRenderer.isMoving() ||
            state.eventSystem.executor.executing ||
            Boolean(screenEffect?.isFloorTransitioning()) ||
            hasActiveTextbox(state)
        );
    };

    const moverHook = state.hero.location.mover.addHook({
        onStepStart: async (code, _step, _tile, mover) => {
            if (code === HeroMoveCode.Step) {
                lastBlockedDir = FaceDirection.Unknown;
            } else {
                lastBlockedDir = mover.faceDirection;
                lastBlockedTime = state.rafExcitation.payload();
            }
        },
        onBeforeMoveEnd: async (_tile, _mover, controller) => {
            if (controller !== keyMoveController) return;
            if (state.mainUIController.active.value) return;
            if (isActionLocked()) return;
            const nextDir = getLastHeldMoveDir();
            if (nextDir === null) return;
            controller.push({
                type: ObjectMoveType.Dir,
                move: nextDir
            });
        },
        onMoveEnd: async () => {
            keyMoveController = null;
        }
    });

    onUnmounted(() => {
        if (hideStatusFieldHook) {
            hideStatusFieldHook.unload();
            hideStatusFieldHook = null;
        }
        if (hideToolboxFieldHook) {
            hideToolboxFieldHook.unload();
            hideToolboxFieldHook = null;
        }
        flagHook.unload();
        tipHook.unload();
        sandboxOutcomeHook?.unload();
        replayScopeHook.unload();
        moverHook.unload();
        pathMoveHook.unload();
        pathFloorHook.unload();
        pathFeedbackHook.unload();
        cancelDrag();
        pathFeedback.destroy();
        if (typeof window !== 'undefined') {
            window.removeEventListener('mouseup', onWindowPointerEnd);
            window.removeEventListener('touchend', onWindowPointerEnd);
            window.removeEventListener('touchcancel', onWindowBlur);
            window.removeEventListener('blur', onWindowBlur);
        }
    });

    //#endregion

    //#region 移动与地图点击交互

    const moveHero = async (dir: FaceDirection) => {
        if (isActionLocked()) return;
        const activeDir = getLastHeldMoveDir() ?? dir;
        const mover = state.hero.location.mover;
        // 正在由方向键连续移动时交由 onBeforeMoveEnd 在当前步结束瞬间决定是否追加下一步
        if (keyMoveController && !keyMoveController.done) return;
        const now = state.rafExcitation.payload();
        if (
            lastBlockedDir === activeDir &&
            now - lastBlockedTime < mover.currentSpeed
        ) {
            return;
        }
        await state.pathfinding.interrupt();
        if (mover.moving || isActionLocked()) return;
        keyMoveController = mover.clear().step(activeDir, 1).start();
    };

    const turnHero = () => {
        if (isActionLocked()) return;
        turnHeroDirection(state);
    };

    const undoAutosave = async () => {
        if (state.hero.location.mover.moving || isActionLocked()) {
            return;
        }
        const data = state.save.undoAutosave(state);
        if (!data) {
            state.soundPlayer.play('error.opus');
            state.emitTip('没有可撤回的自动存档！');
            return;
        }
        await applySaveToState(state, data);
        void state.save.saveAutosaveToDB();
        state.soundPlayer.play('load.opus');
        state.emitTip('撤回成功！');
    };

    const redoAutosave = async () => {
        if (state.hero.location.mover.moving || isActionLocked()) {
            return;
        }
        const data = state.save.redoAutosave(state);
        if (!data) {
            state.soundPlayer.play('error.opus');
            state.emitTip('没有可重做的自动存档！');
            return;
        }
        await applySaveToState(state, data);
        void state.save.saveAutosaveToDB();
        state.soundPlayer.play('load.opus');
        state.emitTip('重做成功！');
    };

    const resolveMapTile = (
        ev: IActionEvent,
        clampToBound: boolean
    ): ITileLocator | null => {
        const map = state.hero.location.map;
        if (!map) return null;
        const { renderWidth, renderHeight } = mainMapRenderer;
        const [a, b, , c, d, , e, f] = mainMapRenderer.transform.mat;
        const ratioX = renderHeight > 0 ? renderWidth / renderHeight : 1;
        const ratioY = renderWidth > 0 ? renderHeight / renderWidth : 1;
        const tx = ((1 - a + c + e) * renderWidth) / 2;
        const ty = ((1 + b - d - f) * renderHeight) / 2;
        const viewTransform = new Transform();
        viewTransform.setTransform(a, -b * ratioY, -c * ratioX, d, tx, ty);
        const [mapPx, mapPy] = viewTransform.untransformed(
            ev.offsetX,
            ev.offsetY
        );
        const rawX = Math.floor(mapPx / CELL_WIDTH);
        const rawY = Math.floor(mapPy / CELL_HEIGHT);
        if (clampToBound) {
            return {
                x: Math.max(0, Math.min(rawX, map.width - 1)),
                y: Math.max(0, Math.min(rawY, map.height - 1))
            };
        }
        if (rawX < 0 || rawY < 0 || rawX >= map.width || rawY >= map.height) {
            return null;
        }
        return { x: rawX, y: rawY };
    };

    const executeMapClick = async (tile: ITileLocator) => {
        if (isActionLocked()) return;
        const map = state.hero.location.map;
        if (!map) return;
        const { x, y } = tile;
        // 点击勇士当前所处格子原地转向
        if (x === state.hero.location.x && y === state.hero.location.y) {
            turnHero();
            return;
        }
        if (keyMoveController && !keyMoveController.done) {
            await keyMoveController.stop();
        }
        await state.pathfinding.interrupt();
        if (isActionLocked()) return;
        const attached = getMapAttachedData(map);
        const forbidTeleport =
            Boolean(attached?.cannotMoveDirectly) ||
            state.flags.getFieldValueDefaults('cannotMoveDirectly', false);
        const useTeleport =
            !forbidTeleport &&
            state.flags.getFieldValueDefaults('enableTeleport', true);
        let didTeleport = false;
        const tpProbe = useTeleport
            ? state.pathfinding.addHook({
                  onBeforeTeleportTo: () => {
                      didTeleport = true;
                  }
              })
            : null;
        const result = useTeleport
            ? state.pathfinding.teleportTo({ x, y })
            : state.pathfinding.moveTo({ x, y });
        tpProbe?.unload();

        if (!result) {
            pathFeedback.triggerRipple(x, y, MapClickRippleKind.Blocked);
            return;
        }
        pathFeedback.triggerRipple(x, y, MapClickRippleKind.Valid);
        if (didTeleport) {
            pathFeedback.showTeleportTrail(result.path.path);
        } else {
            pathFeedback.setWalkGuide(result.path.path);
        }
    };

    const executeMapDrag = async (points: readonly ITileLocator[]) => {
        if (isActionLocked() || points.length < 2) return;
        const map = state.hero.location.map;
        if (!map) return;
        const start = points[0];
        const end = points[points.length - 1];
        const postfix = buildDragPostfixSteps(points);
        if (postfix.length === 0) {
            await executeMapClick(start);
            return;
        }
        if (keyMoveController && !keyMoveController.done) {
            await keyMoveController.stop();
        }
        await state.pathfinding.interrupt();
        if (isActionLocked()) return;
        const result = state.pathfinding.moveToWithPostfix(start, postfix);
        if (!result) {
            pathFeedback.triggerRipple(
                start.x,
                start.y,
                MapClickRippleKind.Blocked
            );
            return;
        }
        pathFeedback.triggerRipple(end.x, end.y, MapClickRippleKind.Valid);
        pathFeedback.setWalkGuide(result.path.path);
    };

    const commitDrag = async () => {
        const points = dragPoints;
        const floorId = dragFloorId;
        cancelDrag();
        if (
            state.replaySystem.sandbox ||
            points.length === 0 ||
            state.hero.location.floorId !== floorId
        ) {
            return;
        }
        if (points.length === 1) {
            await executeMapClick(points[0]);
            return;
        }
        await executeMapDrag(points);
    };

    const downMap = (ev: IActionEvent) => {
        if (!ev.touch && ev.type !== MouseType.Left) return;
        if (state.replaySystem.sandbox) {
            replayClickId = ev.identifier;
            return;
        }
        if (isActionLocked()) return;
        const tile = resolveMapTile(ev, false);
        if (!tile) return;
        dragActive = true;
        dragIdentifier = ev.identifier;
        dragPoints = [tile];
        dragFloorId = state.hero.location.floorId;
        pathFeedback.setDragPreview(dragPoints);
    };

    const moveMap = (ev: IActionEvent) => {
        if (!dragActive || ev.identifier !== dragIdentifier) return;
        if (!ev.touch && (ev.buttons & MouseType.Left) === 0) {
            cancelDrag();
            return;
        }
        if (
            state.replaySystem.sandbox ||
            isActionLocked() ||
            state.hero.location.floorId !== dragFloorId
        ) {
            cancelDrag();
            return;
        }
        const tile = resolveMapTile(ev, true);
        if (!tile) return;
        if (appendDragWaypoint(dragPoints, tile)) {
            pathFeedback.setDragPreview(dragPoints);
        }
    };

    const upMap = async (ev: IActionEvent) => {
        if (!ev.touch && ev.type !== MouseType.Left) return;
        if (replayClickId !== null && ev.identifier === replayClickId) {
            replayClickId = null;
            if (state.replaySystem.sandbox) {
                toggleReplayPlayPause(state);
            }
            return;
        }
        if (!dragActive || ev.identifier !== dragIdentifier) return;
        await commitDrag();
    };

    const wheelMap = (ev: IWheelEvent) => {
        if (!state.replaySystem.sandbox) return;
        if (ev.wheelY < 0) {
            stepReplaySpeedUp(state);
        } else if (ev.wheelY > 0) {
            stepReplaySpeedDown(state);
        }
    };

    //#endregion

    //#region 主场景快捷键

    const key = useKey(state.hotkey.system)!;
    key.implement('@game/up', () => void moveHero(FaceDirection.Up));
    key.implement('@game/right', () => void moveHero(FaceDirection.Right));
    key.implement('@game/down', () => void moveHero(FaceDirection.Down));
    key.implement('@game/left', () => void moveHero(FaceDirection.Left));
    key.implement('@game/turn', turnHero);
    key.implement('@game/undo', () => void undoAutosave());
    key.implement('@game/redo', () => void redoAutosave());
    const handleQuickEquip = async (info: IHotkeyEmitInfo) => {
        if (state.hero.location.mover.moving || isActionLocked()) return;
        // KeyUp 触发时主键已从 holding 中移出，须直接从触发组合 info.keys 末位取数字键
        const mainKey = info.keys.at(-1);
        if (
            mainKey === undefined ||
            mainKey < KeyCode.Digit0 ||
            mainKey > KeyCode.Digit9
        ) {
            return;
        }
        const digitIndex = mainKey - KeyCode.Digit0;

        const slotKey = String(digitIndex);
        const savedMap =
            state.flags.getFieldValue<Record<string, (number | null)[]>>(
                'quickEquips'
            ) ?? {};
        const existing = savedMap[slotKey];
        // 游戏态 Alt+数字 仅负责读取已保存套装，不在地图上直接覆盖保存（保存统一在装备栏完成）
        if (!Array.isArray(existing)) {
            state.soundPlayer.play('error.opus');
            state.emitTip(`快捷套装 ${slotKey} 尚未保存！`);
            return;
        }

        // 先卸下与目标套装不同的槽位，再从背包匹配对应装备穿上（统一触发穿脱事件）
        const beforeEquips = state.hero.equip.getEquips();
        for (let slot = 0; slot < existing.length; slot++) {
            const cur = beforeEquips[slot];
            if (cur && cur.item.num !== existing[slot]) {
                await unequipWithEvents(state, slot, false);
            }
        }
        const afterUnequip = state.hero.equip.getEquips();
        for (let slot = 0; slot < existing.length; slot++) {
            const wantNum = existing[slot];
            if (wantNum === null) continue;
            const cur = afterUnequip[slot];
            if (cur && cur.item.num === wantNum) continue;
            const candidates = state.hero.items.equipment.instancesOf(wantNum);
            const candidate = candidates.find(
                c => !state.hero.equip.equipped(c.uid)
            );
            if (candidate) {
                await equipWithEvents(state, candidate.uid, slot, true, false);
            }
        }
        state.soundPlayer.play('equip.opus');
        state.emitTip(`已切换至快捷套装 ${slotKey}！`);
    };

    const toggleDebugPass = () => {
        if (!import.meta.env.DEV) return;
        const next = !state.flags.getFieldValueDefaults('debugPass', false);
        ignoreCurrentReplaySafety();
        state.flags.setFieldValue('debugPass', next);
        state.emitTip(next ? '已开启调试穿墙！' : '已关闭调试穿墙！');
    };

    key.implement('@game/get-next', () => {
        if (state.hero.location.mover.moving || isActionLocked()) {
            return;
        }
        pickNextItem(state);
    });
    const runQuickItem = (itemId: string) => {
        if (state.hero.location.mover.moving || isActionLocked()) return;
        useItemInteractive(state.mainUIController, state, itemId);
    };
    key.implement('@game/use-pickaxe', () => runQuickItem('pickaxe'));
    key.implement('@game/use-bomb', () => runQuickItem('bomb'));
    key.implement('@game/use-center-fly', () => runQuickItem('centerFly'));
    key.implement('@game/use-smart-item', () => {
        if (state.hero.location.mover.moving || isActionLocked()) return;
        useSmartItemInteractive(state.mainUIController, state);
    });
    key.implement('@game/use-skill1', () => runQuickItem('skill1'));
    key.implement('@game/quick-equip', info => {
        handleQuickEquip(info);
    });
    key.implement('@game/debug-pass', toggleDebugPass);

    key.implement('@ui/book', () => {
        if (!hasBookOrExempt(state)) {
            state.soundPlayer.play('error.opus');
            state.emitTip('你没有怪物手册！');
            return;
        }
        state.soundPlayer.play('open_ui.opus');
        state.mainUIController.open(BookUI, {});
    });
    key.implement('@ui/save', () => {
        if (isSaveForbidden(state)) {
            state.soundPlayer.play('error.opus');
            state.emitTip('当前禁止存档！');
            return;
        }
        state.soundPlayer.play('open_ui.opus');
        saveSave(state.mainUIController, getViewportFullLoc());
    });
    key.implement('@ui/load', () => {
        state.soundPlayer.play('open_ui.opus');
        saveLoad(state.mainUIController, getViewportFullLoc());
    });
    key.implement('@ui/menu', () => {
        state.soundPlayer.play('open_ui.opus');
        openSettings(state.mainUIController, getViewportMenuLoc());
    });
    key.implement('@ui/view-map', () => {
        state.soundPlayer.play('open_ui.opus');
        openViewMap(state.mainUIController, getViewportFullLoc());
    });
    key.implement('@ui/fly', () => {
        openFlyUI(state.mainUIController, state, getViewportFullLoc());
    });
    key.implement('@ui/shop', () => {
        void openQuickShop(state.mainUIController, state);
    });
    key.implement('@ui/toolbox', () => {
        state.soundPlayer.play('open_ui.opus');
        state.mainUIController.open(ToolBoxUI, {
            heroState: state.hero
        });
    });
    key.implement('@ui/command', () => {
        state.soundPlayer.play('open_ui.opus');
        state.mainUIController.open(EquipBoxUI, {
            heroState: state.hero,
            attributes: DEFAULT_EQUIP_ATTRIBUTES
        });
    });
    key.implement('@ui/replay', () => {
        state.soundPlayer.play('open_ui.opus');
        openReplay(state.mainUIController, getViewportModalLoc());
    });
    key.implement('@ui/statistics', () => {
        state.soundPlayer.play('open_ui.opus');
        void openStatistics(state.mainUIController, state);
    });
    key.implement('@ui/help', () => {
        state.soundPlayer.play('open_ui.opus');
        state.mainUIController.open(HelpUI, {});
    });
    key.implement('@system/restart', async () => {
        const confirm = await getConfirm(
            state.mainUIController,
            '确认要返回标题吗？',
            getViewportModalLoc(),
            CONFIRM_ANC
        );
        if (confirm) {
            await returnToGameTitle(state);
        }
    });

    //#endregion

    return () => {
        const portrait = viewport.isPortrait.value;
        const vibX = screenEffect ? screenEffect.vibrateOffsetX.value : 0;
        const vibY = screenEffect ? screenEffect.vibrateOffsetY.value : 0;
        const mapBaseX = portrait ? 0 : STATUS_BAR_WIDTH;
        const mapBaseY = portrait ? TOP_STATUS_BAR_HEIGHT : 0;
        const bottomToolbarY = TOP_STATUS_BAR_HEIGHT + MAP_HEIGHT;

        return (
            <container
                id="main-scene"
                width={viewport.width.value}
                height={viewport.height.value}
                noanti
                nocache
            >
                {portrait ? (
                    <TopStatusBar
                        loc={[0, 0, PORTRAIT_MAIN_WIDTH, TOP_STATUS_BAR_HEIGHT]}
                        hidden={hideStatus.value}
                        state={props.state}
                    />
                ) : (
                    <LeftStatusBar
                        loc={[0, 0, STATUS_BAR_WIDTH, STATUS_BAR_HEIGHT]}
                        hidden={hideStatus.value}
                        state={props.state}
                    />
                )}
                {portrait ? (
                    <g-line
                        line={[
                            0,
                            TOP_STATUS_BAR_HEIGHT,
                            PORTRAIT_MAIN_WIDTH,
                            TOP_STATUS_BAR_HEIGHT
                        ]}
                        lineWidth={1}
                        hidden={hideStatus.value}
                    />
                ) : (
                    <g-line
                        line={[
                            STATUS_BAR_WIDTH,
                            0,
                            STATUS_BAR_WIDTH,
                            MAIN_HEIGHT
                        ]}
                        lineWidth={1}
                    />
                )}
                <container
                    id="map-draw"
                    loc={[
                        mapBaseX + vibX,
                        mapBaseY + vibY,
                        MAP_WIDTH,
                        MAP_HEIGHT
                    ]}
                    zIndex={10}
                    noanti
                >
                    <map-render
                        renderer={mainMapRenderer}
                        loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                        zIndex={0}
                        onDown={downMap}
                        onMove={moveMap}
                        onUp={upMap}
                        onWheel={wheelMap}
                    >
                        <MapText
                            loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                            manager={state.mainMapTextManager}
                            renderer={mainMapRenderer}
                        />
                        <PathFeedbackLayer
                            controller={pathFeedback}
                            loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                            zIndex={1}
                        />
                        {imageOverlay ? (
                            <ImageOverlayLayer
                                controller={imageOverlay}
                                materials={state.materials}
                                onMap
                                loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                                zIndex={2}
                            />
                        ) : null}
                        <AnimationLayer
                            manager={state.animationManager}
                            onMap
                            loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                            zIndex={4}
                        />
                    </map-render>
                    {imageOverlay ? (
                        <ImageOverlayLayer
                            controller={imageOverlay}
                            materials={state.materials}
                            onMap={false}
                            loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                            zIndex={5}
                        />
                    ) : null}
                    <AnimationLayer
                        manager={state.animationManager}
                        onMap={false}
                        loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                        zIndex={6}
                    />
                    <container
                        loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                        zIndex={10}
                        noevent
                    >
                        {state.mainTextboxManager.ui.render()}
                    </container>
                    {screenEffect ? (
                        <g-rect
                            id="main-curtain"
                            loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                            zIndex={15}
                            fill
                            noevent
                            fillStyle={screenEffect.curtainColor.value}
                            hidden={!screenEffect.curtainColor.value}
                        />
                    ) : null}
                    {screenEffect ? (
                        <g-rect
                            id="main-flash"
                            loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                            zIndex={16}
                            fill
                            noevent
                            fillStyle={screenEffect.flashColor.value}
                            alpha={screenEffect.flashAlpha.value}
                            hidden={screenEffect.flashAlpha.value <= 0}
                        />
                    ) : null}
                    {screenEffect ? (
                        <container
                            id="floor-change"
                            loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                            zIndex={50}
                            alpha={screenEffect.floorTransitionAlpha.value}
                            hidden={
                                screenEffect.floorTransitionAlpha.value <= 0
                            }
                            noevent
                        >
                            <g-rect
                                loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                                fill
                                fillStyle="#000000"
                                noevent
                            />
                            <text
                                text={screenEffect.floorTransitionTitle.value}
                                loc={[MAP_WIDTH / 2, MAP_HEIGHT / 2]}
                                anc={[0.5, 0.5]}
                                fillStyle="#ffffff"
                                noevent
                            />
                        </container>
                    ) : null}
                    <Tip
                        ref={tipRef}
                        id="main-tip"
                        zIndex={20}
                        loc={[8, 8, 200, 32]}
                        pad={[12, 6]}
                        corner={16}
                    />
                </container>
                {portrait ? (
                    <g-line
                        line={[
                            0,
                            bottomToolbarY,
                            PORTRAIT_MAIN_WIDTH,
                            bottomToolbarY
                        ]}
                        lineWidth={1}
                        hidden={hideStatus.value || hideToolbox.value}
                    />
                ) : (
                    <g-line
                        line={[
                            RIGHT_STATUS_POS,
                            0,
                            RIGHT_STATUS_POS,
                            MAP_HEIGHT
                        ]}
                        lineWidth={1}
                    />
                )}
                {portrait ? (
                    <MixedToolbar
                        loc={[
                            0,
                            bottomToolbarY,
                            PORTRAIT_MAIN_WIDTH,
                            BOTTOM_TOOLBAR_HEIGHT
                        ]}
                        hidden={hideStatus.value || hideToolbox.value}
                        portrait
                        state={props.state}
                        sandbox={activeSandbox.value ?? undefined}
                        replaySystem={markRaw(state.replaySystem)}
                    />
                ) : (
                    <RightStatusBar
                        loc={[
                            RIGHT_STATUS_POS,
                            0,
                            STATUS_BAR_WIDTH,
                            STATUS_BAR_HEIGHT
                        ]}
                        hidden={!ENABLE_RIGHT_STATUS_BAR || hideStatus.value}
                        state={props.state}
                    />
                )}
                {activeSandbox.value ? (
                    <ReplayHotkeyScope state={state} />
                ) : null}
                <container
                    loc={viewport.fullLoc.value}
                    hidden={!props.state.mainUIController.active.value}
                    zIndex={200}
                >
                    {props.state.mainUIController.render()}
                </container>
                <g-rect
                    loc={viewport.fullLoc.value}
                    hidden={hideStatus.value}
                    zIndex={100}
                    stroke
                    noevent
                />
                {!portrait && (
                    <g-line
                        line={[STATUS_BAR_WIDTH, 0, RIGHT_STATUS_POS, 0]}
                        hidden={!hideStatus.value}
                        zIndex={100}
                    />
                )}
                {!portrait && (
                    <g-line
                        line={[
                            STATUS_BAR_WIDTH,
                            MAP_HEIGHT,
                            RIGHT_STATUS_POS,
                            MAP_HEIGHT
                        ]}
                        hidden={!hideStatus.value}
                        zIndex={100}
                    />
                )}
            </container>
        );
    };
}, mainSceneProps);

export const MainSceneUI = new GameUI('main-scene', MainScene);
