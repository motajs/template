import { ElementLocator, Font } from '@motajs/render';
import {
    computed,
    defineComponent,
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
import {
    FULL_LOC,
    HALF_HEIGHT,
    HALF_WIDTH,
    MAIN_HEIGHT,
    MAIN_WIDTH,
    POP_BOX_WIDTH,
    STATUS_BAR_WIDTH
} from '../uiConstant';
import { openViewMap } from './viewmap';
import { openReplay, openSettings } from './menu';
import { DefaultProps, transitioned } from '@motajs/render-vue';
import {
    IReplaySandbox,
    IReplaySandboxHooks,
    IReplaySystem
} from '@user/data-common';
import { isNil } from 'lodash-es';
import { BookUI } from './book';
import { openQuickShop } from '../plugin/shop';
import { openFlyUI } from './viewmap';
import { DEFAULT_EQUIP_ATTRIBUTES, EquipBoxUI } from './equipbox';
import { ToolBoxUI } from './toolbox';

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

interface ToolbarProps extends DefaultProps, IClientBaseExtended {}

type ToolbarEmits = {
    numpad: () => void;
};

const toolbarProps = {
    props: ['state'],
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
        openFlyUI(props.state.mainUIController, props.state, FULL_LOC);
    };
    const save = () => {
        if (isSaveForbidden(props.state)) {
            props.state.emitTip('当前禁止存档！');
            return;
        }
        saveSave(props.state.mainUIController, FULL_LOC);
    };
    const load = () => {
        saveLoad(props.state.mainUIController, FULL_LOC);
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
        const result = await getVirtualKeyOnce(
            props.state.mainUIController,
            [12, HALF_HEIGHT, MAIN_WIDTH - 24, 140],
            [0, 0.5]
        );
        if (!result) return;
        emitVirtualKey(props.state.hotkey.system, result);
    };
    const isActionLocked = () => {
        const s = props.state;
        return (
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
            props.state.emitTip('没有可撤回的自动存档！');
            return;
        }
        await applySaveToState(props.state, data);
        props.state.emitTip('撤回成功！');
    };
    const redo = async () => {
        if (isActionLocked()) return;
        const data = props.state.save.redoAutosave(props.state);
        if (!data) {
            props.state.emitTip('没有可重做的自动存档！');
            return;
        }
        await applySaveToState(props.state, data);
        props.state.emitTip('重做成功！');
    };
    const numpad = () => emit('numpad');
    const view = () => {
        openViewMap(props.state.mainUIController, FULL_LOC);
    };
    const replay = () => {
        openReplay(props.state.mainUIController, [
            HALF_WIDTH,
            HALF_HEIGHT,
            POP_BOX_WIDTH,
            0
        ]);
    };
    const settings = () => {
        openSettings(props.state.mainUIController, [
            HALF_WIDTH,
            HALF_HEIGHT,
            POP_BOX_WIDTH,
            MAIN_HEIGHT - 72
        ]);
    };

    return () => (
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
}, toolbarProps);

export interface ReplayingProps extends ToolbarProps {
    /** 录像播放状态 */
    sandbox?: IReplaySandbox;
    /** 录像系统 */
    replaySystem?: IReplaySystem;
}

const replayingProps = {
    props: ['sandbox', 'replaySystem', 'state']
} satisfies SetupComponentOptions<ReplayingProps>;

export const ReplayingToolbar = defineComponent<ReplayingProps>(props => {
    const playing = ref(!props.sandbox?.pausing);
    const speed = ref(props.sandbox?.speed ?? 1);
    const played = ref(props.sandbox?.getReplayed() ?? 0);
    const total = ref(props.sandbox?.route.length ?? 0);

    const sandboxHook: IReplaySandboxHooks = {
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
            playing.value = sandbox?.playing ?? false;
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
        if (!props.sandbox) return;
        if (props.sandbox.playing) {
            props.sandbox.resume();
        } else {
            props.sandbox.play();
        }
    };
    const pause = () => {
        props.sandbox?.pause();
    };
    const stop = () => {
        props.sandbox?.stop();
        props.replaySystem?.releaseSandbox();
    };
    const speedDown = () => {
        if (!props.sandbox) return;
        const speedArray = [0.2, 0.5, 1, 2, 3, 6, 12, 24];
        const curr = props.sandbox.speed;
        const index = speedArray.findIndex(v => v >= curr);
        const next = speedArray[index - 1];
        if (!isNil(next)) {
            props.sandbox.setSpeed(next);
        }
        props.state.emitTip(`当前播放速度：${props.sandbox.speed}`);
    };
    const speedUp = () => {
        if (!props.sandbox) return;
        const speedArray = [0.2, 0.5, 1, 2, 3, 6, 12, 24];
        const curr = props.sandbox.speed;
        const index = speedArray.findIndex(v => v >= curr);
        const next = speedArray[index + 1];
        if (!isNil(next)) {
            props.sandbox.setSpeed(next);
        }
        props.state.emitTip(`当前播放速度：${props.sandbox.speed}`);
    };
    const book = () => {
        props.state.mainUIController.open(BookUI, {});
    };
    const save = () => {
        if (isSaveForbidden(props.state)) {
            props.state.emitTip('当前禁止存档！');
            return;
        }
        saveSave(props.state.mainUIController, FULL_LOC);
    };
    const view = () => {
        openViewMap(props.state.mainUIController, FULL_LOC);
    };
    const rewind = () => {
        props.state.emitTip('录像回退功能尚未接入！');
    };
    const step = () => {
        if (!props.sandbox?.pausing) {
            props.state.emitTip('请先暂停录像播放再进行单步播放！');
            return;
        }
        props.sandbox?.step();
    };

    return () => (
        <container cursor="pointer">
            {playing.value ? (
                <PauseIcon loc={icm(0, 0)} onClick={pause} cursor="pointer" />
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
            <DoubleArrow loc={icm(4, 0)} onClick={speedUp} cursor="pointer" />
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

    return () => (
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
}, toolbarProps);

export const MixedToolbar = defineComponent<ReplayingProps>(props => {
    const inNumpad = ref(false);

    const onNumpad = () => {
        inNumpad.value = !inNumpad.value;
    };

    return () =>
        inNumpad.value ? (
            <NumpadToolbar onNumpad={onNumpad} state={props.state} />
        ) : props.sandbox ? (
            <ReplayingToolbar
                sandbox={props.sandbox}
                state={props.state}
                replaySystem={props.replaySystem}
            />
        ) : (
            <PlayingToolbar onNumpad={onNumpad} state={props.state} />
        );
}, replayingProps);
