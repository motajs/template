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
import { defineComponent, inject, onMounted, onUnmounted, ref } from 'vue';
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
import { IHookController } from '@motajs/common';
import {
    ElementAnchor,
    ElementLocator,
    IActionEvent,
    IWheelEvent,
    MotaOffscreenCanvas2D,
    Transform
} from '@motajs/render';
import { GameUI, KeyCode, SetupComponentOptions } from '@motajs/system';
import { DefaultProps } from '@motajs/render-vue';
import {
    CELL_HEIGHT,
    CELL_WIDTH,
    ENABLE_RIGHT_STATUS_BAR,
    FULL_LOC,
    HALF_HEIGHT,
    HALF_WIDTH,
    IMainClientPlugin,
    MAIN_CLIENT_PLUGIN_ID,
    MAIN_HEIGHT,
    MAIN_WIDTH,
    MAP_HEIGHT,
    MAP_WIDTH,
    POP_BOX_WIDTH,
    RIGHT_STATUS_POS,
    STATUS_BAR_HEIGHT,
    STATUS_BAR_WIDTH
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
import { LeftStatusBar, RightStatusBar } from './statusBar';
import { BookUI } from './book';
import { hasBookOrExempt } from '../hook/damage';
import { DEFAULT_EQUIP_ATTRIBUTES, EquipBoxUI } from './equipbox';
import { ToolBoxUI } from './toolbox';
import { applySaveToState, isSaveForbidden, saveLoad, saveSave } from './save';
import { openFlyUI, openViewMap } from './viewmap';
import { openQuickShop } from '../plugin/shop';
import { openReplay, openSettings, returnToGameTitle } from './menu';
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

/** 菜单弹窗定位 */
const MENU_LOC: ElementLocator = [
    HALF_WIDTH,
    HALF_HEIGHT,
    POP_BOX_WIDTH,
    MAIN_HEIGHT - 72
];
/** 录像菜单弹窗定位 */
const REPLAY_LOC: ElementLocator = [HALF_WIDTH, HALF_HEIGHT, POP_BOX_WIDTH, 0];
/** 确认弹窗定位 */
const CONFIRM_LOC: ElementLocator = [HALF_WIDTH, HALF_HEIGHT, POP_BOX_WIDTH, 0];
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

    /** 打开只读/辅助界面前自动暂停正在播放的录像 */
    const pauseBeforeOpen = (action: () => void) => {
        const sandbox = state.replaySystem.sandbox;
        if (sandbox && sandbox.playing && !sandbox.pausing) {
            void sandbox.pause();
        }
        action();
    };

    replayKey.implement('@replay/play-pause', () => {
        toggleReplayPlayPause(state);
    });
    replayKey.implement('@replay/stop', () => {
        void stopReplay(state);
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
            saveSave(state.mainUIController, FULL_LOC);
        });
    });
    replayKey.implement('@ui/view-map', () => {
        pauseBeforeOpen(() => {
            state.soundPlayer.play('open_ui.opus');
            openViewMap(state.mainUIController, FULL_LOC);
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
    const viewportController =
        mainClientPlugin?.plugin.viewportController ?? null;
    const imageOverlay = mainClientPlugin?.plugin.imageOverlay ?? null;
    /** 提示组件引用 */
    const tipRef = ref<TipExpose>();

    const hideStatus = ref(
        props.state.flags.getFieldValueDefaults('hideStatusBar', false)
    );
    let hideStatusFieldHook: IHookController<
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

    bindHideStatusField(state.flags.getField('hideStatusBar'));

    const flagHook = state.flags.addHook({
        onInsertField: (key, field) => {
            if (key === 'hideStatusBar') {
                bindHideStatusField(field);
            }
        },
        onDeleteField: key => {
            if (key === 'hideStatusBar') {
                bindHideStatusField(null);
            }
        },
        onClearFields: () => {
            bindHideStatusField(null);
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
        sandboxOutcomeHook = sandbox.addHook({
            onCompleteReplay: () => {
                if (state.replaySystem.sandbox !== sandbox) return;
                void (async () => {
                    const exitReplay = await getConfirm(
                        state.mainUIController,
                        '录像播放完毕，是否退出回放并继续游玩？（取消则保持当前状态以便回退）',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                    if (exitReplay && state.replaySystem.sandbox === sandbox) {
                        state.replaySystem.releaseSandbox();
                        state.emitTip('录像播放完毕，已切回手操模式！');
                    }
                })();
            },
            onReplayError: result => {
                if (state.replaySystem.sandbox !== sandbox) return;
                void (async () => {
                    const doRewind = await getConfirm(
                        state.mainUIController,
                        `录像在第 ${result.replayed + 1}/${result.total} 步出现异常，是否回退至上一个检查点？（取消则中止回放）`,
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                    if (state.replaySystem.sandbox !== sandbox) return;
                    if (doRewind) {
                        await rewindReplay(state, 1);
                    } else {
                        await stopReplay(state);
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

    /** 灯光遮罩刷新计数（勇士移动或切层时触发重绘） */
    const lightTick = ref(0);
    const lightMoveHook = state.hero.location.mover.addHook({
        onStepEnd: async () => {
            pathFeedback.advanceWalkGuide(
                state.hero.location.x,
                state.hero.location.y
            );
            if (screenEffect?.light.value) {
                lightTick.value++;
            }
        },
        onMoveEnd: async () => {
            pathFeedback.clearWalkGuide();
        },
        onSetPos: () => {
            if (screenEffect?.light.value) {
                lightTick.value++;
            }
        }
    });
    const lightFloorHook = state.hero.location.addHook({
        onSetFloor: () => {
            pathFeedback.clearAll();
            if (screenEffect?.light.value) {
                lightTick.value++;
            }
        }
    });

    const renderLightOverlay = (canvas: MotaOffscreenCanvas2D) => {
        const ctx = canvas.ctx;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const light = screenEffect?.light.value;
        if (!light) return;

        ctx.save();
        ctx.fillStyle = light.color;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'destination-out';

        const offsetX = viewportController ? viewportController.offsetX : 0;
        const offsetY = viewportController ? viewportController.offsetY : 0;

        const drawHole = (cx: number, cy: number, radius: number) => {
            if (radius <= 0) return;
            const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
            grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
            grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.85)');
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.fill();
        };

        if (light.followHero !== false) {
            const visual = state.heroRenderer.getHeroVisualPos();
            const hx = visual ? visual.x : state.hero.location.x;
            const hy = visual ? visual.y : state.hero.location.y;
            const cx = (hx + 0.5) * CELL_WIDTH - offsetX;
            const cy = (hy + 0.5) * CELL_HEIGHT - offsetY;
            drawHole(cx, cy, light.radius);
        } else if (light.x !== undefined && light.y !== undefined) {
            drawHole(light.x - offsetX, light.y - offsetY, light.radius);
        }

        if (light.extraLights) {
            for (const p of light.extraLights) {
                drawHole(p.x - offsetX, p.y - offsetY, p.radius);
            }
        }
        ctx.restore();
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
        flagHook.unload();
        tipHook.unload();
        sandboxOutcomeHook?.unload();
        replayScopeHook.unload();
        moverHook.unload();
        lightMoveHook.unload();
        lightFloorHook.unload();
        pathFeedbackHook.unload();
        pathFeedback.destroy();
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

    const clickMap = async (ev: IActionEvent) => {
        // 回放模式下点击主地图切换播放 / 暂停，不触发寻路移动
        if (state.replaySystem.sandbox) {
            toggleReplayPlayPause(state);
            return;
        }
        if (isActionLocked()) return;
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
        const x = Math.floor(mapPx / CELL_WIDTH);
        const y = Math.floor(mapPy / CELL_HEIGHT);
        const map = state.hero.location.map;
        if (!map) return;
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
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
    const handleQuickEquip = async () => {
        if (state.hero.location.mover.moving || isActionLocked()) return;
        const holding = state.hotkey.system.holding;
        let digitIndex = -1;
        for (const code of holding) {
            if (code >= KeyCode.Digit0 && code <= KeyCode.Digit9) {
                digitIndex = code - KeyCode.Digit0;
                break;
            }
        }
        if (digitIndex < 0) return;

        const slotKey = String(digitIndex);
        const slotLabel = digitIndex === 0 ? '10' : slotKey;
        const shiftHeld = holding.includes(KeyCode.Shift);
        const savedMap: Record<string, (number | null)[]> = {
            ...(state.flags.getFieldValue<Record<string, (number | null)[]>>(
                'quickEquips'
            ) ?? {})
        };
        const currentEquips = state.hero.equip.getEquips();
        const currentNums = currentEquips.map(eq => (eq ? eq.item.num : null));
        const existing = savedMap[slotKey];

        if (shiftHeld || !existing) {
            savedMap[slotKey] = currentNums;
            ignoreCurrentReplaySafety();
            state.flags.setFieldValue('quickEquips', savedMap);
            state.soundPlayer.play('equip.opus');
            state.emitTip(`已保存快捷套装 ${slotLabel}！`);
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
        state.emitTip(`已切换至快捷套装 ${slotLabel}！`);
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
    key.implement('@game/quick-equip', () => {
        void handleQuickEquip();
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
        saveSave(state.mainUIController, FULL_LOC);
    });
    key.implement('@ui/load', () => {
        state.soundPlayer.play('open_ui.opus');
        saveLoad(state.mainUIController, FULL_LOC);
    });
    key.implement('@ui/menu', () => {
        state.soundPlayer.play('open_ui.opus');
        openSettings(state.mainUIController, MENU_LOC);
    });
    key.implement('@ui/view-map', () => {
        state.soundPlayer.play('open_ui.opus');
        openViewMap(state.mainUIController, FULL_LOC);
    });
    key.implement('@ui/fly', () => {
        openFlyUI(state.mainUIController, state, FULL_LOC);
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
        openReplay(state.mainUIController, REPLAY_LOC);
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
            CONFIRM_LOC,
            CONFIRM_ANC
        );
        if (confirm) {
            await returnToGameTitle(state);
        }
    });

    //#endregion

    return () => (
        <container
            id="main-scene"
            width={MAIN_WIDTH}
            height={MAIN_HEIGHT}
            noanti
            nocache
        >
            <LeftStatusBar
                loc={[0, 0, STATUS_BAR_WIDTH, STATUS_BAR_HEIGHT]}
                hidden={hideStatus.value}
                state={props.state}
            ></LeftStatusBar>
            <g-line
                line={[STATUS_BAR_WIDTH, 0, STATUS_BAR_WIDTH, MAIN_HEIGHT]}
                lineWidth={1}
            />
            <container
                id="map-draw"
                loc={[
                    STATUS_BAR_WIDTH +
                        (screenEffect ? screenEffect.vibrateOffsetX.value : 0),
                    screenEffect ? screenEffect.vibrateOffsetY.value : 0,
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
                    onClick={clickMap}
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
                {screenEffect && screenEffect.light.value ? (
                    <custom
                        id="main-light"
                        loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                        zIndex={8}
                        noevent
                        render={renderLightOverlay}
                        bindings={[screenEffect.light.value, lightTick.value]}
                    />
                ) : null}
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
                        hidden={screenEffect.floorTransitionAlpha.value <= 0}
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
            <g-line
                line={[RIGHT_STATUS_POS, 0, RIGHT_STATUS_POS, MAP_HEIGHT]}
                lineWidth={1}
            />
            <RightStatusBar
                loc={[RIGHT_STATUS_POS, 0, STATUS_BAR_WIDTH, STATUS_BAR_HEIGHT]}
                hidden={!ENABLE_RIGHT_STATUS_BAR || hideStatus.value}
                state={props.state}
            ></RightStatusBar>
            {activeSandbox.value ? <ReplayHotkeyScope state={state} /> : null}
            <container
                loc={[0, 0, MAIN_WIDTH, MAIN_HEIGHT]}
                hidden={!props.state.mainUIController.active.value}
                zIndex={200}
            >
                {props.state.mainUIController.render()}
            </container>
            <g-rect
                loc={[0, 0, MAIN_WIDTH, MAIN_HEIGHT]}
                hidden={hideStatus.value}
                zIndex={100}
                stroke
                noevent
            ></g-rect>
            <g-line
                line={[STATUS_BAR_WIDTH, 0, RIGHT_STATUS_POS, 0]}
                hidden={!hideStatus.value}
                zIndex={100}
            />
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
        </container>
    );
}, mainSceneProps);

export const MainSceneUI = new GameUI('main-scene', MainScene);
