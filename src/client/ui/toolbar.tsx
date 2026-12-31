import { ElementLocator, Font } from '@motajs/render';
import {
    computed,
    defineComponent,
    nextTick,
    onMounted,
    onUnmounted,
    ref,
    watch
} from 'vue';
import {
    DoubleArrow,
    emitVirtualKey,
    getVirtualKeyOnce,
    IClientBaseExtended,
    NumpadIcon,
    PauseIcon,
    PlayIcon,
    ReplayIcon,
    RetweetIcon,
    RollbackIcon,
    StepForward,
    ViewMapIcon
} from '@user/client-base';
import { linear } from '@motajs/animate';
import { Progress } from '@user/client-base';
import { KeyCode, SetupComponentOptions } from '@motajs/system';
import { applySaveToState, isSaveForbidden, saveSave, saveLoad } from './save';
import { hasActiveTextbox } from './textbox';
import { isActionLockActive } from '@/data/misc';
import { STATUS_BAR_WIDTH } from '../uiConstant';
import {
    BOTTOM_TOOLBAR_HEIGHT,
    getViewportFullLoc,
    getViewportKeyboardLayout,
    getViewportMenuLoc,
    getViewportModalLoc,
    PORTRAIT_MAIN_WIDTH
} from '../viewport';
import { openViewMap } from './viewmap';
import { confirmStopReplay, openReplay, openSettings } from './menu';
import { DefaultProps, transitioned } from '@motajs/render-vue';
import {
    IReplaySandbox,
    IReplaySandboxHooks,
    IReplaySystem
} from '@user/data-common';
import { BookUI } from './book';
import { openQuickShop } from '../plugin/shop';
import { openFlyUI } from './viewmap';
import { DEFAULT_EQUIP_ATTRIBUTES, EquipBoxUI } from './equipbox';
import { ToolBoxUI } from './toolbox';
import {
    rewindReplay,
    stepReplayForward,
    stepReplaySpeedDown,
    stepReplaySpeedUp,
    toggleReplayPlayPause
} from '../misc';

/** 状态栏的高度 */
export const TOOLBAR_HEIGHT = 113;

/** 图标盒子的宽度 */
const ICON_BOX_WIDTH = 34;
/** 图标盒子的高度 */
const ICON_BOX_HEIGHT = 36;
/** 图标的左侧与上侧起始位置 */
const ICON_POS_START = 21;
/** 大图标尺寸 */
const ICON_SIZE_BIG = 32;
/** 中图标尺寸 */
const ICON_SIZE_MIDDLE = 28;
/** 小图标尺寸 */
const ICON_SIZE_SMALL = 24;

/** 录像进度条距离状态栏边缘的距离 */
const PROGRESS_PAD = 12;
/** 录像进度条的宽度 */
const PROGRESS_LENGTH = STATUS_BAR_WIDTH - PROGRESS_PAD * 2;
/** 录像进度条的高度 */
const PROGRESS_HEIGHT = 4;
/** 进度条的定位 */
const PROGRESS_LOC: ElementLocator = [
    PROGRESS_PAD,
    TOOLBAR_HEIGHT - PROGRESS_PAD,
    PROGRESS_LENGTH,
    PROGRESS_HEIGHT
];
/** 进度条与进度条显示文字的间距 */
const PROGRESS_TEXT_INTERVAL = PROGRESS_HEIGHT / 2 + 2;
/** 进度条显示文字的底部纵坐标 */
const PROGRESS_TEXT_Y = TOOLBAR_HEIGHT - PROGRESS_PAD - PROGRESS_TEXT_INTERVAL;

/** Ctrl 按钮的定位 */
const CTRL_LOC: ElementLocator = [41, 81, 36, 24];
/** Ctrl 按钮的文字定位 */
const CTRL_TEXT_LOC: ElementLocator = [
    CTRL_LOC[0]! + CTRL_LOC[2]! / 2,
    CTRL_LOC[1]! + CTRL_LOC[3]! / 2
];
/** Shift 按钮的定位 */
const SHIFT_LOC: ElementLocator = [86, 81, 44, 24];
/** Shift 按钮的文字定位 */
const SHIFT_TEXT_LOC: ElementLocator = [
    SHIFT_LOC[0]! + SHIFT_LOC[2]! / 2,
    SHIFT_LOC[1]! + SHIFT_LOC[3]! / 2
];
/** Alt 按钮的定位 */
const ALT_LOC: ElementLocator = [139, 81, 30, 24];
/** Alt 按钮的文字定位 */
const ALT_TEXT_LOC: ElementLocator = [
    ALT_LOC[0]! + ALT_LOC[2]! / 2,
    ALT_LOC[1]! + ALT_LOC[3]! / 2
];

/** 部分图标会出现的文字字体 */
const ICON_FONT = new Font('Verdana', 12);
/** 数字你能的字体 */
const NUMPAD_FONT = new Font('Verdana', 14);

/** 竖屏底部工具栏图标尺寸与网格参数（416 x 128，2 行 x 7 列） */
const P_PLAY_COLS = 7;
const P_PLAY_CELL_W = Math.floor(PORTRAIT_MAIN_WIDTH / P_PLAY_COLS);
const P_PLAY_ROW_H = BOTTOM_TOOLBAR_HEIGHT / 2;
const P_PLAY_START_X = Math.floor(
    (PORTRAIT_MAIN_WIDTH - P_PLAY_CELL_W * P_PLAY_COLS) / 2
);
const P_ICON_BIG = 38;
const P_ICON_MID = 34;

/** 竖屏底部录像工具栏按钮参数（顶行 10 项，底行进度条） */
const P_REPLAY_COLS = 10;
const P_REPLAY_CELL_W = Math.floor(PORTRAIT_MAIN_WIDTH / P_REPLAY_COLS);
const P_REPLAY_START_X = Math.floor(
    (PORTRAIT_MAIN_WIDTH - P_REPLAY_CELL_W * P_REPLAY_COLS) / 2
);
const P_REPLAY_BTN_Y = 38;
const P_REPLAY_PAD = 14;
const P_REPLAY_BAR_Y = BOTTOM_TOOLBAR_HEIGHT - 16;
const P_REPLAY_TEXT_Y = P_REPLAY_BAR_Y - 12;

/** 竖屏底部数字键参数 */
const P_NUM_CELL_W = Math.floor((PORTRAIT_MAIN_WIDTH - 16) / 10);
const P_NUM_BTN_W = P_NUM_CELL_W - 6;
const P_NUM_BTN_H = 44;

const pPlayBox = (col: number, row: number, size: number): ElementLocator => {
    const cx = P_PLAY_START_X + col * P_PLAY_CELL_W + P_PLAY_CELL_W / 2;
    const cy = row * P_PLAY_ROW_H + P_PLAY_ROW_H / 2;
    return [cx - size / 2, cy - size / 2, size, size];
};

const pPlayMid = (col: number, row: number, size?: number): ElementLocator => {
    const cx = P_PLAY_START_X + col * P_PLAY_CELL_W + P_PLAY_CELL_W / 2;
    const cy = row * P_PLAY_ROW_H + P_PLAY_ROW_H / 2;
    return [cx, cy, size, size];
};

const pReplayBox = (col: number, size: number): ElementLocator => {
    const cx = P_REPLAY_START_X + col * P_REPLAY_CELL_W + P_REPLAY_CELL_W / 2;
    return [cx - size / 2, P_REPLAY_BTN_Y - size / 2, size, size];
};

const pReplayMid = (col: number, size?: number): ElementLocator => {
    const cx = P_REPLAY_START_X + col * P_REPLAY_CELL_W + P_REPLAY_CELL_W / 2;
    return [cx, P_REPLAY_BTN_Y, size, size];
};

interface ToolbarProps extends DefaultProps, IClientBaseExtended {
    /** 是否以移动端竖屏底部横排样式渲染 */
    portrait?: boolean;
}

type ToolbarEmits = {
    numpad: () => void;
};

const toolbarProps = {
    props: ['state', 'portrait'],
    emits: ['numpad']
} satisfies SetupComponentOptions<
    ToolbarProps,
    ToolbarEmits,
    keyof ToolbarEmits
>;

const icb = (col: number, row: number): ElementLocator => {
    const start = ICON_POS_START - ICON_SIZE_BIG / 2;
    return [
        start + ICON_BOX_WIDTH * col,
        start + ICON_BOX_HEIGHT * row,
        ICON_SIZE_BIG,
        ICON_SIZE_BIG
    ];
};

const icm = (col: number, row: number): ElementLocator => {
    const start = ICON_POS_START - ICON_SIZE_MIDDLE / 2;
    return [
        start + ICON_BOX_WIDTH * col,
        start + ICON_BOX_HEIGHT * row,
        ICON_SIZE_MIDDLE,
        ICON_SIZE_MIDDLE
    ];
};

const ics = (col: number, row: number): ElementLocator => {
    const start = ICON_POS_START - ICON_SIZE_SMALL / 2;
    return [
        start + ICON_BOX_WIDTH * col,
        start + ICON_BOX_HEIGHT * row,
        ICON_SIZE_SMALL,
        ICON_SIZE_SMALL
    ];
};

const middle = (col: number, row: number, size?: number): ElementLocator => {
    return [
        ICON_POS_START + ICON_BOX_WIDTH * col,
        ICON_POS_START + ICON_BOX_HEIGHT * row,
        size,
        size
    ];
};

export const PlayingToolbar = defineComponent<
    ToolbarProps,
    ToolbarEmits,
    keyof ToolbarEmits
>((props, { emit }) => {
    const materials = props.state.materials;
    const bookIcon = materials.getImageByAlias('icon-book.png');
    const flyIcon = materials.getImageByAlias('icon-fly.png');
    const toolIcon = materials.getImageByAlias('icon-toolbox.png');
    const equipIcon = materials.getImageByAlias('icon-equipbox.png');
    const keyIcon = materials.getImageByAlias('icon-keyboard.png');
    const shopIcon = materials.getImageByAlias('icon-shop.png');
    const saveIcon = materials.getImageByAlias('icon-save.png');
    const loadIcon = materials.getImageByAlias('icon-load.png');
    const setIcon = materials.getImageByAlias('icon-settings.png');

    const book = () => {
        props.state.mainUIController.open(BookUI, {});
    };
    const tool = () => {
        props.state.mainUIController.open(ToolBoxUI, {
            heroState: props.state.hero
        });
    };
    const fly = () => {
        openFlyUI(
            props.state.mainUIController,
            props.state,
            getViewportFullLoc()
        );
    };
    const save = () => {
        if (isSaveForbidden(props.state)) {
            props.state.emitTip('当前禁止存档！');
            return;
        }
        saveSave(props.state.mainUIController, getViewportFullLoc());
    };
    const load = () => {
        saveLoad(props.state.mainUIController, getViewportFullLoc());
    };
    const equip = () => {
        props.state.mainUIController.open(EquipBoxUI, {
            heroState: props.state.hero,
            attributes: DEFAULT_EQUIP_ATTRIBUTES
        });
    };
    const shop = () => {
        openQuickShop(props.state.mainUIController, props.state);
    };
    const key = async () => {
        const kb = getViewportKeyboardLayout();
        const result = await getVirtualKeyOnce(
            props.state.mainUIController,
            kb.loc,
            kb.anc,
            { backdropLoc: getViewportFullLoc() }
        );
        if (!result) return;
        await nextTick();
        emitVirtualKey(props.state.hotkey.system, result);
    };
    const isActionLocked = () => {
        const s = props.state;
        return (
            isActionLockActive(s) ||
            s.hero.location.mover.moving ||
            s.dynamicTileRenderer.isMoving() ||
            s.eventSystem.executor.executing ||
            hasActiveTextbox(s)
        );
    };
    const undo = async () => {
        if (isActionLocked()) return;
        const data = props.state.save.undoAutosave(props.state);
        if (!data) {
            props.state.soundPlayer.play('error.opus');
            props.state.emitTip('没有可撤回的自动存档！');
            return;
        }
        await applySaveToState(props.state, data);
        void props.state.save.saveAutosaveToDB();
        props.state.soundPlayer.play('load.opus');
        props.state.emitTip('撤回成功！');
    };
    const redo = async () => {
        if (isActionLocked()) return;
        const data = props.state.save.redoAutosave(props.state);
        if (!data) {
            props.state.soundPlayer.play('error.opus');
            props.state.emitTip('没有可重做的自动存档！');
            return;
        }
        await applySaveToState(props.state, data);
        void props.state.save.saveAutosaveToDB();
        props.state.soundPlayer.play('load.opus');
        props.state.emitTip('重做成功！');
    };
    const numpad = () => emit('numpad');
    const view = () => {
        openViewMap(props.state.mainUIController, getViewportFullLoc());
    };
    const replay = () => {
        openReplay(props.state.mainUIController, getViewportModalLoc());
    };
    const settings = () => {
        openSettings(props.state.mainUIController, getViewportMenuLoc());
    };

    return () => {
        if (props.portrait) {
            return (
                <container>
                    <image
                        image={bookIcon}
                        loc={pPlayBox(0, 0, P_ICON_BIG)}
                        noanti
                        onClick={book}
                        cursor="pointer"
                    />
                    <image
                        image={toolIcon}
                        loc={pPlayBox(1, 0, P_ICON_BIG)}
                        noanti
                        onClick={tool}
                        cursor="pointer"
                    />
                    <image
                        image={flyIcon}
                        loc={pPlayBox(2, 0, P_ICON_BIG)}
                        noanti
                        onClick={fly}
                        cursor="pointer"
                    />
                    <image
                        image={saveIcon}
                        loc={pPlayBox(3, 0, P_ICON_BIG)}
                        noanti
                        onClick={save}
                        cursor="pointer"
                    />
                    <image
                        image={loadIcon}
                        loc={pPlayBox(4, 0, P_ICON_BIG)}
                        noanti
                        onClick={load}
                        cursor="pointer"
                    />
                    <image
                        image={equipIcon}
                        loc={pPlayBox(5, 0, P_ICON_BIG)}
                        noanti
                        onClick={equip}
                        cursor="pointer"
                    />
                    <image
                        image={shopIcon}
                        loc={pPlayBox(6, 0, P_ICON_BIG)}
                        noanti
                        onClick={shop}
                        cursor="pointer"
                    />
                    <image
                        image={keyIcon}
                        loc={pPlayBox(0, 1, P_ICON_BIG)}
                        noanti
                        onClick={key}
                        cursor="pointer"
                    />
                    <RollbackIcon
                        loc={pPlayBox(1, 1, P_ICON_MID)}
                        strokeStyle="#eee"
                        onClick={undo}
                        cursor="pointer"
                    />
                    <RetweetIcon
                        loc={pPlayBox(2, 1, P_ICON_MID)}
                        strokeStyle="#eee"
                        onClick={redo}
                        cursor="pointer"
                    />
                    <NumpadIcon
                        loc={pPlayBox(3, 1, P_ICON_MID)}
                        strokeStyle="#eee"
                        onClick={numpad}
                        cursor="pointer"
                    />
                    <ViewMapIcon
                        loc={pPlayBox(4, 1, P_ICON_MID)}
                        strokeStyle="#eee"
                        onClick={view}
                        cursor="pointer"
                    />
                    <ReplayIcon
                        loc={pPlayBox(5, 1, P_ICON_MID)}
                        strokeStyle="#eee"
                        onClick={replay}
                        cursor="pointer"
                    />
                    <text
                        text="R"
                        loc={pPlayMid(5, 1)}
                        anc={[0.5, 0.5]}
                        font={ICON_FONT}
                        noevent
                    />
                    <image
                        image={setIcon}
                        loc={pPlayBox(6, 1, P_ICON_BIG)}
                        noanti
                        onClick={settings}
                        cursor="pointer"
                    />
                </container>
            );
        }
        return (
            <container>
                <image
                    image={bookIcon}
                    loc={icb(0, 0)}
                    noanti
                    onClick={book}
                    cursor="pointer"
                />
                <image
                    image={toolIcon}
                    loc={icb(1, 0)}
                    noanti
                    onClick={tool}
                    cursor="pointer"
                />
                <image
                    image={flyIcon}
                    loc={icb(2, 0)}
                    noanti
                    onClick={fly}
                    cursor="pointer"
                />
                <image
                    image={saveIcon}
                    loc={icb(3, 0)}
                    noanti
                    onClick={save}
                    cursor="pointer"
                />
                <image
                    image={loadIcon}
                    loc={icb(4, 0)}
                    noanti
                    onClick={load}
                    cursor="pointer"
                />
                <image
                    image={equipIcon}
                    loc={icb(0, 1)}
                    noanti
                    onClick={equip}
                    cursor="pointer"
                />
                <image
                    image={shopIcon}
                    loc={icb(1, 1)}
                    noanti
                    onClick={shop}
                    cursor="pointer"
                />
                <image
                    image={keyIcon}
                    loc={icb(2, 1)}
                    noanti
                    onClick={key}
                    cursor="pointer"
                />
                <RollbackIcon
                    loc={icm(3, 1)}
                    strokeStyle="#eee"
                    onClick={undo}
                    cursor="pointer"
                />
                <RetweetIcon
                    loc={icm(4, 1)}
                    strokeStyle="#eee"
                    onClick={redo}
                    cursor="pointer"
                />
                <NumpadIcon
                    loc={icm(0, 2)}
                    strokeStyle="#eee"
                    onClick={numpad}
                    cursor="pointer"
                />
                <ViewMapIcon
                    loc={icm(1, 2)}
                    strokeStyle="#eee"
                    onClick={view}
                    cursor="pointer"
                />
                <ReplayIcon
                    loc={icm(3, 2)}
                    strokeStyle="#eee"
                    onClick={replay}
                    cursor="pointer"
                />
                <text
                    text="R"
                    loc={middle(3, 2)}
                    anc={[0.5, 0.5]}
                    font={ICON_FONT}
                    noevent
                />
                <image
                    image={setIcon}
                    loc={icb(4, 2)}
                    noanti
                    onClick={settings}
                    cursor="pointer"
                />
            </container>
        );
    };
}, toolbarProps);

export interface ReplayingProps extends ToolbarProps {
    /** 录像播放状态 */
    sandbox?: IReplaySandbox;
    /** 录像系统 */
    replaySystem?: IReplaySystem;
}

const replayingProps = {
    props: ['sandbox', 'replaySystem', 'state', 'portrait']
} satisfies SetupComponentOptions<ReplayingProps>;

export const ReplayingToolbar = defineComponent<ReplayingProps>(props => {
    const playing = ref(
        Boolean(
            props.sandbox && props.sandbox.playing && !props.sandbox.pausing
        )
    );
    const speed = ref(props.sandbox?.speed ?? 1);
    const played = ref(props.sandbox?.getReplayed() ?? 0);
    const total = ref(props.sandbox?.route.length ?? 0);

    const sandboxHook: IReplaySandboxHooks = {
        onStartReplay() {
            playing.value = true;
        },
        onStopReplay() {
            playing.value = false;
        },
        onPauseReplay() {
            playing.value = false;
        },
        onResumeReplay() {
            playing.value = true;
        },
        onSpeedSet(value) {
            speed.value = value;
        },
        async onStep() {
            played.value = props.sandbox?.getReplayed() ?? 0;
        }
    };

    watch(
        () => props.sandbox,
        (sandbox, prev) => {
            playing.value = Boolean(
                sandbox && sandbox.playing && !sandbox.pausing
            );
            speed.value = sandbox?.speed ?? 1;
            played.value = sandbox?.getReplayed() ?? 0;
            total.value = sandbox?.route.length ?? 0;
            prev?.removeHook(sandboxHook);
            sandbox?.addHook(sandboxHook);
        }
    );

    onMounted(() => {
        props.sandbox?.addHook(sandboxHook);
    });

    onUnmounted(() => {
        props.sandbox?.removeHook(sandboxHook);
    });

    const materials = props.state.materials;
    const bookIcon = materials.getImageByAlias('icon-book.png');
    const saveIcon = materials.getImageByAlias('icon-save.png');
    const font1 = Font.defaults({ size: 16 });
    const font2 = new Font('Verdana', 12);

    const speedText = computed(() => `${speed.value}速`);
    const progress = computed(() =>
        total.value > 0 ? played.value / total.value : 0
    );
    const progressText1 = computed(() => `${played.value}/${total.value}`);
    const progressText2 = computed(
        () => `${(progress.value * 100).toFixed(2)}%`
    );

    const play = () => {
        toggleReplayPlayPause(props.state);
    };
    const pause = () => {
        props.sandbox?.pause();
    };
    const stop = () => {
        void confirmStopReplay(props.state);
    };
    const speedDown = () => {
        stepReplaySpeedDown(props.state);
    };
    const speedUp = () => {
        stepReplaySpeedUp(props.state);
    };
    let openingPanel = false;
    const pauseBeforeOpen = async (action: () => void) => {
        if (openingPanel) return;
        const sandbox = props.sandbox ?? props.state.replaySystem.sandbox;
        if (!sandbox) {
            action();
            return;
        }
        openingPanel = true;
        if ((sandbox.playing && !sandbox.pausing) || sandbox.pausePending) {
            await sandbox.pause();
        }
        openingPanel = false;
        if (props.state.replaySystem.sandbox !== sandbox || sandbox.ended) {
            return;
        }
        action();
    };
    const book = () => {
        void pauseBeforeOpen(() => {
            props.state.mainUIController.open(BookUI, {});
        });
    };
    const save = () => {
        if (isSaveForbidden(props.state)) {
            props.state.emitTip('当前禁止存档！');
            return;
        }
        void pauseBeforeOpen(() => {
            saveSave(props.state.mainUIController, getViewportFullLoc());
        });
    };
    const view = () => {
        void pauseBeforeOpen(() => {
            openViewMap(props.state.mainUIController, getViewportFullLoc());
        });
    };
    const rewind = () => {
        rewindReplay(props.state, 1);
    };
    const step = () => {
        stepReplayForward(props.state);
    };

    return () => {
        if (props.portrait) {
            return (
                <container cursor="pointer">
                    {playing.value ? (
                        <PauseIcon
                            loc={pReplayBox(0, P_ICON_MID)}
                            onClick={pause}
                            cursor="pointer"
                        />
                    ) : (
                        <PlayIcon
                            loc={pReplayBox(0, P_ICON_MID)}
                            onClick={play}
                            cursor="pointer"
                        />
                    )}
                    <g-rectr
                        loc={pReplayMid(1, 16)}
                        anc={[0.5, 0.5]}
                        circle={[2]}
                        onClick={stop}
                        cursor="pointer"
                    />
                    <DoubleArrow
                        loc={pReplayMid(2, P_ICON_MID)}
                        anc={[0.5, 0.5]}
                        scale={[-1, 1]}
                        onClick={speedDown}
                        cursor="pointer"
                    />
                    <text
                        text={speedText.value}
                        loc={pReplayMid(3)}
                        anc={[0.5, 0.5]}
                        font={font1}
                    />
                    <DoubleArrow
                        loc={pReplayBox(4, P_ICON_MID)}
                        onClick={speedUp}
                        cursor="pointer"
                    />
                    <image
                        image={bookIcon}
                        loc={pReplayBox(5, P_ICON_BIG)}
                        noanti
                        onClick={book}
                        cursor="pointer"
                    />
                    <image
                        image={saveIcon}
                        loc={pReplayBox(6, P_ICON_BIG)}
                        noanti
                        onClick={save}
                        cursor="pointer"
                    />
                    <ViewMapIcon
                        loc={pReplayBox(7, P_ICON_MID)}
                        onClick={view}
                        cursor="pointer"
                    />
                    <StepForward
                        loc={pReplayMid(8, P_ICON_MID)}
                        anc={[0.5, 0.5]}
                        scale={[-1, 1]}
                        onClick={rewind}
                        cursor="pointer"
                    />
                    <StepForward
                        loc={pReplayBox(9, P_ICON_MID)}
                        onClick={step}
                        cursor="pointer"
                    />
                    <text
                        text={progressText1.value}
                        loc={[P_REPLAY_PAD, P_REPLAY_TEXT_Y]}
                        anc={[0, 1]}
                        font={font2}
                    />
                    <text
                        text={progressText2.value}
                        loc={[
                            PORTRAIT_MAIN_WIDTH - P_REPLAY_PAD,
                            P_REPLAY_TEXT_Y
                        ]}
                        anc={[1, 1]}
                        font={font2}
                    />
                    <Progress
                        loc={[
                            P_REPLAY_PAD,
                            P_REPLAY_BAR_Y,
                            PORTRAIT_MAIN_WIDTH - P_REPLAY_PAD * 2,
                            PROGRESS_HEIGHT
                        ]}
                        anc={[0, 0.5]}
                        progress={progress.value}
                        lineWidth={PROGRESS_HEIGHT}
                        success="lightgreen"
                    />
                </container>
            );
        }
        return (
            <container cursor="pointer">
                {playing.value ? (
                    <PauseIcon
                        loc={icm(0, 0)}
                        onClick={pause}
                        cursor="pointer"
                    />
                ) : (
                    <PlayIcon loc={icm(0, 0)} onClick={play} cursor="pointer" />
                )}
                <g-rectr
                    loc={middle(1, 0, 16)}
                    anc={[0.5, 0.5]}
                    circle={[2]}
                    onClick={stop}
                    cursor="pointer"
                />
                <DoubleArrow
                    loc={middle(2, 0, ICON_SIZE_MIDDLE)}
                    anc={[0.5, 0.5]}
                    scale={[-1, 1]}
                    onClick={speedDown}
                    cursor="pointer"
                />
                <text
                    text={speedText.value}
                    loc={middle(3, 0)}
                    anc={[0.5, 0.5]}
                    font={font1}
                />
                <DoubleArrow
                    loc={icm(4, 0)}
                    onClick={speedUp}
                    cursor="pointer"
                />
                <image
                    image={bookIcon}
                    loc={icb(0, 1)}
                    noanti
                    onClick={book}
                    cursor="pointer"
                />
                <image
                    image={saveIcon}
                    loc={icb(1, 1)}
                    noanti
                    onClick={save}
                    cursor="pointer"
                />
                <ViewMapIcon loc={icm(2, 1)} onClick={view} cursor="pointer" />
                <StepForward
                    loc={middle(3, 1, ICON_SIZE_MIDDLE)}
                    anc={[0.5, 0.5]}
                    scale={[-1, 1]}
                    onClick={rewind}
                    cursor="pointer"
                />
                <StepForward loc={icm(4, 1)} onClick={step} cursor="pointer" />
                <text
                    text={progressText1.value}
                    loc={[PROGRESS_PAD, PROGRESS_TEXT_Y]}
                    anc={[0, 1]}
                    font={font2}
                />
                <text
                    text={progressText2.value}
                    loc={[STATUS_BAR_WIDTH - PROGRESS_PAD, PROGRESS_TEXT_Y]}
                    anc={[1, 1]}
                    font={font2}
                />
                <Progress
                    loc={PROGRESS_LOC}
                    anc={[0, 0.5]}
                    progress={progress.value}
                    lineWidth={PROGRESS_HEIGHT}
                    success="lightgreen"
                />
            </container>
        );
    };
}, replayingProps);

export const NumpadToolbar = defineComponent<
    ToolbarProps,
    ToolbarEmits,
    keyof ToolbarEmits
>((props, { emit }) => {
    const numpad = () => emit('numpad');
    const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

    const ctrlEnabled = ref(false);
    const shiftEnabled = ref(false);
    const altEnabled = ref(false);

    const ctrlAlpha = transitioned(0, 100, linear())!;
    const shiftAlpha = transitioned(0, 100, linear())!;
    const altAlpha = transitioned(0, 100, linear())!;

    const ctrlColor = computed(
        () => `rgba(221,221,221,${ctrlAlpha.ref.value})`
    );
    const ctrlTextColor = computed(() => {
        const rgb = Math.floor(255 - ctrlAlpha.ref.value * 255);
        return `rgba(${rgb},${rgb},${rgb},1)`;
    });

    const shiftColor = computed(
        () => `rgba(221,221,221,${shiftAlpha.ref.value})`
    );
    const shiftTextColor = computed(() => {
        const rgb = Math.floor(255 - shiftAlpha.ref.value * 255);
        return `rgba(${rgb},${rgb},${rgb},1)`;
    });

    const altColor = computed(() => `rgba(221,221,221,${altAlpha.ref.value})`);
    const altTextColor = computed(() => {
        const rgb = Math.floor(255 - altAlpha.ref.value * 255);
        return `rgba(${rgb},${rgb},${rgb},1)`;
    });

    const clickCtrl = () => {
        ctrlEnabled.value = !ctrlEnabled.value;
        ctrlAlpha.set(ctrlEnabled.value ? 1 : 0);
    };

    const clickShift = () => {
        shiftEnabled.value = !shiftEnabled.value;
        shiftAlpha.set(shiftEnabled.value ? 1 : 0);
    };

    const clickAlt = () => {
        altEnabled.value = !altEnabled.value;
        altAlpha.set(altEnabled.value ? 1 : 0);
    };

    const clickNum = (num: number) => {
        const hotkey = props.state.hotkey.system;
        const modifiers: KeyCode[] = [];
        if (ctrlEnabled.value) modifiers.push(KeyCode.Ctrl);
        if (shiftEnabled.value) modifiers.push(KeyCode.Shift);
        if (altEnabled.value) modifiers.push(KeyCode.Alt);
        for (const mod of modifiers) {
            hotkey.down(mod);
        }
        hotkey.down(KeyCode.Digit0 + num);
        hotkey.up(KeyCode.Digit0 + num);
        for (let i = modifiers.length - 1; i >= 0; i--) {
            hotkey.up(modifiers[i]);
        }
    };

    return () => {
        if (props.portrait) {
            return (
                <container>
                    {nums
                        .map((v, i) => {
                            const x = 8 + i * P_NUM_CELL_W + 3;
                            const y = 12;
                            return [
                                <g-rectr
                                    loc={[x, y, P_NUM_BTN_W, P_NUM_BTN_H]}
                                    circle={[6]}
                                    stroke
                                    onClick={() => clickNum(v)}
                                    cursor="pointer"
                                />,
                                <text
                                    text={v.toString()}
                                    loc={[
                                        x + P_NUM_BTN_W / 2,
                                        y + P_NUM_BTN_H / 2
                                    ]}
                                    anc={[0.5, 0.5]}
                                    font={NUMPAD_FONT}
                                    noevent
                                />
                            ];
                        })
                        .flat()}
                    <NumpadIcon
                        loc={[16, 75, P_ICON_MID, P_ICON_MID]}
                        strokeStyle="gold"
                        onClick={numpad}
                        cursor="pointer"
                    />
                    <g-rectr
                        loc={[72, 70, 96, 44]}
                        circle={[6]}
                        stroke
                        fill
                        fillStyle={ctrlColor.value}
                        onClick={clickCtrl}
                        cursor="pointer"
                    />
                    <text
                        text="Ctrl"
                        loc={[120, 92]}
                        anc={[0.5, 0.5]}
                        fillStyle={ctrlTextColor.value}
                        font={NUMPAD_FONT}
                        noevent
                    />
                    <g-rectr
                        loc={[184, 70, 96, 44]}
                        circle={[6]}
                        stroke
                        fill
                        fillStyle={shiftColor.value}
                        onClick={clickShift}
                        cursor="pointer"
                    />
                    <text
                        text="Shift"
                        loc={[232, 92]}
                        anc={[0.5, 0.5]}
                        fillStyle={shiftTextColor.value}
                        font={NUMPAD_FONT}
                        noevent
                    />
                    <g-rectr
                        loc={[296, 70, 96, 44]}
                        circle={[6]}
                        stroke
                        fill
                        fillStyle={altColor.value}
                        onClick={clickAlt}
                        cursor="pointer"
                    />
                    <text
                        text="Alt"
                        loc={[344, 92]}
                        anc={[0.5, 0.5]}
                        fillStyle={altTextColor.value}
                        font={NUMPAD_FONT}
                        noevent
                    />
                </container>
            );
        }
        return (
            <container>
                <container loc={[0, 0, 180, 81]}>
                    {nums
                        .map((v, i) => {
                            const col = i % 5;
                            const row = Math.floor(i / 5);
                            return [
                                <g-rectr
                                    loc={ics(col, row)}
                                    circle={[4]}
                                    stroke
                                    onClick={() => clickNum(v)}
                                    cursor="pointer"
                                />,
                                <text
                                    text={v.toString()}
                                    loc={middle(col, row)}
                                    anc={[0.5, 0.5]}
                                    font={NUMPAD_FONT}
                                    noevent
                                />
                            ];
                        })
                        .flat()}
                </container>
                <g-rectr
                    loc={CTRL_LOC}
                    circle={[4]}
                    stroke
                    fill
                    fillStyle={ctrlColor.value}
                    onClick={clickCtrl}
                    cursor="pointer"
                ></g-rectr>
                <text
                    text="Ctrl"
                    loc={CTRL_TEXT_LOC}
                    anc={[0.5, 0.5]}
                    fillStyle={ctrlTextColor.value}
                    font={NUMPAD_FONT}
                    noevent
                />
                <g-rectr
                    loc={SHIFT_LOC}
                    circle={[4]}
                    stroke
                    fill
                    fillStyle={shiftColor.value}
                    onClick={clickShift}
                    cursor="pointer"
                ></g-rectr>
                <text
                    text="Shift"
                    loc={SHIFT_TEXT_LOC}
                    anc={[0.5, 0.5]}
                    fillStyle={shiftTextColor.value}
                    font={NUMPAD_FONT}
                    noevent
                />
                <g-rectr
                    loc={ALT_LOC}
                    circle={[4]}
                    stroke
                    fill
                    fillStyle={altColor.value}
                    onClick={clickAlt}
                    cursor="pointer"
                ></g-rectr>
                <text
                    text="Alt"
                    loc={ALT_TEXT_LOC}
                    anc={[0.5, 0.5]}
                    fillStyle={altTextColor.value}
                    font={NUMPAD_FONT}
                    noevent
                />
                <NumpadIcon
                    loc={icm(0, 2)}
                    strokeStyle="gold"
                    onClick={numpad}
                    cursor="pointer"
                />
            </container>
        );
    };
}, toolbarProps);

export const MixedToolbar = defineComponent<ReplayingProps>(props => {
    const inNumpad = ref(false);

    const onNumpad = () => {
        inNumpad.value = !inNumpad.value;
    };

    return () =>
        inNumpad.value ? (
            <NumpadToolbar
                onNumpad={onNumpad}
                state={props.state}
                portrait={props.portrait}
            />
        ) : props.sandbox ? (
            <ReplayingToolbar
                sandbox={props.sandbox}
                state={props.state}
                replaySystem={props.replaySystem}
                portrait={props.portrait}
            />
        ) : (
            <PlayingToolbar
                onNumpad={onNumpad}
                state={props.state}
                portrait={props.portrait}
            />
        );
}, replayingProps);
