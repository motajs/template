import {
    DefaultProps,
    ITransitionedController,
    transitioned,
    transitionedColor
} from '@motajs/render-vue';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    defineComponent,
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    ref
} from 'vue';
import {
    getViewportFullLoc,
    HALF_WIDTH,
    MAIN_HEIGHT,
    viewport
} from '@/client';
import {
    getStateReseter,
    importLocalReplay,
    notifyParentWindow,
    parseUrlReplayParams,
    reportStartGame,
    resolveReplaySnapshotFromUrl,
    SETTING_BGM_ENABLED,
    SETTING_SOUND_ENABLED,
    startReplayFromSnapshot
} from '@/client/misc';
import { ElementLocator, Font } from '@motajs/render';
import {
    ExitFullscreen,
    Fullscreen,
    IGameUIPropsBase,
    SoundVolume,
    triggerFullscreen,
    useKey
} from '@user/client-base';
import { IClientConfig } from '@user/client-modules';
import { saveLoad } from './save';
import { MainSceneUI } from './main';
import { openReplayVerify } from './replayVerify';
import { adjustCover } from '@user/client-base';
import { cosh, CurveMode, linear } from '@motajs/animate';
import { sleep } from '@motajs/common';
import { ICoreStateCoreConfig } from '@user/data-state';
import { runCommonEvent } from '@/data/event';
import { tryRunFirstArrive } from '@/data/hero';

/** 标题图 */
export const TITLE_BACKGROUND_IMAGE = 'bg.jpg';

/** 标题文字中心横坐标 */
export const TITLE_X = HALF_WIDTH;
/** 标题文字中心纵坐标 */
export const TITLE_Y = 100;
/** 标题文字的填充颜色 */
export const TITLE_FILL = 'white';
/** 标题文字的描边颜色 */
export const TITLE_STROKE = 'black';
/** 标题文字的描边宽度 */
export const TITLE_STROKE_WIDTH = 2;

/** 标题界面按钮宽度，如果文字被裁剪可以考虑扩大此值 */
export const BUTTONS_WIDTH = 160;
/** 标题界面按钮高度，如果文字被裁剪可以考虑扩大此值 */
export const BUTTONS_HEIGHT = 200;
/** 标题界面按钮中心横坐标 */
export const BUTTONS_X = HALF_WIDTH;
/** 标题界面按钮左上角纵坐标 */
export const BUTTONS_Y = MAIN_HEIGHT - BUTTONS_HEIGHT;

const enum TitleButton {
    StartGame,
    LoadGame,
    Replay
}

interface ButtonItem {
    code: TitleButton;
    name: string;
    color: string;
}

interface ButtonOption {
    code: number;
    color: string;
    name: string;
    hard: string;
    colorTrans: ITransitionedController<string>;
}

export interface GameTitleProps extends DefaultProps, IGameUIPropsBase {}

const gameTitleProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<GameTitleProps>;

/** 确保单次页面加载期间仅自动消费一次 URL 录像参数，避免回标题后重复触发 */
let urlReplayConsumed = false;

export const GameTitle = defineComponent<GameTitleProps>(props => {
    const materials = props.state.materials;
    const coreConfig =
        props.state.loader.getConfig<ICoreStateCoreConfig>('core');
    const clientConfig = props.state.loader.getConfig<IClientConfig>('client');
    const bgAlias = clientConfig
        ? clientConfig.titleImage
        : TITLE_BACKGROUND_IMAGE;
    const bg = materials.getImageByAlias(bgAlias);

    //#region 计算背景图
    const bgSize = computed(() =>
        adjustCover(
            bg?.width ?? viewport.width.value,
            bg?.height ?? viewport.height.value,
            viewport.width.value,
            viewport.height.value
        )
    );

    //#region 标题设置

    /** 当前是否全屏 */
    const fullscreen = ref(!!document.fullscreenElement);
    /** 是否开启了声音 */
    const soundOpened = ref(true);
    /** 是否在选择难度界面 */
    const selectHard = ref(false);

    /** 开始界面按钮定义，你可以在这新增自己的按钮 */
    const buttonItems: ButtonItem[] = [
        {
            code: TitleButton.StartGame,
            color: 'rgb(40, 194, 255)',
            name: '开始游戏'
        },
        {
            code: TitleButton.LoadGame,
            color: 'rgb(0, 255, 55)',
            name: '读取存档'
        },
        {
            code: TitleButton.Replay,
            color: 'rgb(255, 251, 0)',
            name: '录像回放'
        }
    ];

    /** 开始界面按钮 */
    const buttons = buttonItems.map<ButtonOption>(v => {
        return {
            code: v.code,
            color: v.color,
            name: v.name,
            hard: '',
            colorTrans: transitionedColor(
                '#fff',
                400,
                cosh(2, CurveMode.EaseOut)
            )!
        };
    });

    /** 选择难度界面按钮 */
    const levelList = coreConfig ? coreConfig.levelChoose : [];
    const hard = levelList.map<ButtonOption>(v => {
        return {
            code: v.hard,
            color: v.color,
            name: v.title,
            hard: v.name,
            colorTrans: transitionedColor(
                '#fff',
                400,
                cosh(2, CurveMode.EaseOut)
            )!
        };
    });
    // 返回按钮
    hard.push({
        code: -1,
        color: '#aaa',
        name: '返回',
        hard: '',
        colorTrans: transitionedColor('#fff', 400, cosh(2, CurveMode.EaseOut))!
    });

    /** 声音设置按钮的颜色 */
    const soundColor = transitionedColor(
        '#ddd',
        400,
        cosh(2, CurveMode.EaseOut)
    )!;

    /** 开始界面按钮的不透明度，选择难度界面的不透明度使用 `1-buttonsAlpha` 计算 */
    const buttonsAlpha = transitioned(1, 300, linear())!;
    /** 开始界面的不透明度 */
    const mainAlpha = transitioned(0, 600, linear())!;

    const buttonFilter = `
        drop-shadow(3px 3px 5px rgba(0, 0, 0, 0.4))
        drop-shadow(0px 0px 2px rgba(255, 255, 255, 0.5))
    `;

    const titleFont = Font.defaults({ size: 72 });
    const portraitTitleFont = Font.defaults({ size: 52 });
    const buttonFont = Font.defaults({ size: 24, weight: 600 });

    /** 开始界面按钮的高度 */
    const buttonHeight = (buttons.length - 1) * 40 + 60;
    /** 选择难度界面按钮的高度 */
    const hardHeight = (hard.length - 1) * 40 + 60;
    /** 按钮的背景框高度 */
    const rectHeight = transitioned(
        buttonHeight,
        600,
        cosh(2, CurveMode.EaseOut)
    )!;

    //#region 按钮功能

    /**
     * 在开始界面和选择难度界面切换
     */
    const toggleHard = async () => {
        if (selectHard.value) {
            // 当前在难度界面，将要切换至开始界面
            enterMain(0);
            rectHeight.set(buttonHeight);
        } else {
            // 当前在开始界面，将要切换至难度界面
            enterHard(0);
            rectHeight.set(hardHeight);
        }
        buttonsAlpha.set(0);
        await sleep(300);
        selectHard.value = !selectHard.value;
        buttonsAlpha.set(1);
    };

    /**
     * 点击读取存档按钮
     */
    const loadGame = async () => {
        const loc: ElementLocator = getViewportFullLoc();
        const success = await saveLoad(props.controller, loc);
        if (success) {
            notifyParentWindow('loadSave', {
                name: coreConfig?.name ?? ''
            });
            props.controller.close(props.instance);
            props.controller.open(MainSceneUI, {});
            await nextTick();
            props.state.emitTip('读档成功！');
        }
    };

    /**
     * 点击录像回放按钮
     */
    const replay = async () => {
        const success = await importLocalReplay(props.state);
        if (success) {
            props.controller.close(props.instance);
            props.controller.open(MainSceneUI, {});
        }
    };

    /**
     * 选择难度并开始游戏
     * @param hardName 选择的难度标识
     */
    const startGame = async (hardName: string) => {
        mainAlpha.set(0);
        await sleep(600);
        const reseter = getStateReseter(props.state);
        if (reseter) {
            reseter.reset();
        }
        if (hardName) {
            props.state.flags.setFieldValue('hard', hardName);
            const level = coreConfig?.levelChoose.find(
                v => v.name === hardName
            );
            if (level) {
                props.state.flags.setFieldValue('hardTitle', level.title);
                props.state.flags.setFieldValue('hardColor', level.color);
            }
        }
        props.controller.close(props.instance);
        props.controller.open(MainSceneUI, {});
        void reportStartGame(props.state, hardName);

        // 依次执行开局事件与所选难度的附加事件
        const startEventId = coreConfig?.init.startEvent ?? '';
        if (startEventId) {
            await runCommonEvent(props.state, startEventId, { hard: hardName });
        }
        if (hardName && coreConfig) {
            const level = coreConfig.levelChoose.find(v => v.name === hardName);
            if (level?.event) {
                await runCommonEvent(props.state, level.event, {
                    hard: hardName
                });
            }
        }
        await tryRunFirstArrive(
            props.state,
            props.state.eventSystem,
            props.state.hero.location.floorId
        );
    };

    /**
     * 点击按钮时触发
     * @param code 选中的按钮的代码
     */
    const clickButton = (code: number, index: number) => {
        if (selectHard.value) {
            if (index === hard.length - 1) {
                // 选中了最后一个按钮
                toggleHard();
                return;
            }
            const item = hard[index];
            startGame(item.hard);
        } else {
            switch (code) {
                case TitleButton.StartGame:
                    if (levelList.length > 0) {
                        toggleHard();
                    } else {
                        startGame('');
                    }
                    break;
                case TitleButton.LoadGame:
                    loadGame();
                    break;
                case TitleButton.Replay:
                    replay();
                    break;
            }
        }
    };

    //#region 键盘操作

    const selected = ref(0);

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@ui/start-up', () => {
        selected.value--;
        if (selected.value < 0) {
            selected.value = 0;
        }
        if (selectHard.value) {
            enterHard(selected.value);
        } else {
            enterMain(selected.value);
        }
    });
    key.implement('@ui/start-down', () => {
        selected.value++;
        if (selectHard.value) {
            if (selected.value > hard.length - 1) {
                selected.value = hard.length - 1;
            }
            enterHard(selected.value);
        } else {
            if (selected.value > buttons.length - 1) {
                selected.value = buttons.length - 1;
            }
            enterMain(selected.value);
        }
    });
    key.implement('@common/confirm', () => {
        if (selectHard.value) {
            clickButton(hard[selected.value].code, selected.value);
        } else {
            clickButton(buttons[selected.value].code, selected.value);
        }
    });
    key.implement('@common/exit', () => {
        if (selectHard.value) {
            toggleHard();
        }
    });

    //#region 鼠标操作

    const bgmSetting = props.state.mainSettings.getSetting(SETTING_BGM_ENABLED);
    const soundSetting = props.state.mainSettings.getSetting(
        SETTING_SOUND_ENABLED
    );
    soundOpened.value = bgmSetting ? Boolean(bgmSetting.getValue()) : true;
    if (soundOpened.value) {
        soundColor.set('#ddd');
    } else {
        soundColor.set('#d22');
    }

    const enterMain = (index: number) => {
        buttons.forEach((v, i) => {
            if (index !== i) {
                v.colorTrans.set('#fff');
            } else {
                v.colorTrans.set(v.color);
            }
        });
        selected.value = index;
    };

    const enterHard = (index: number) => {
        hard.forEach((v, i) => {
            if (index !== i) {
                v.colorTrans.set('#fff');
            } else {
                v.colorTrans.set(v.color);
            }
        });
        selected.value = index;
    };

    const toggleSound = () => {
        soundOpened.value = !soundOpened.value;
        if (bgmSetting) {
            bgmSetting.setValue(soundOpened.value);
        }
        if (soundSetting) {
            soundSetting.setValue(soundOpened.value);
        }
        if (soundOpened.value) {
            soundColor.set('#ddd');
        } else {
            soundColor.set('#d22');
        }
    };

    const toggleFullscreen = async () => {
        await triggerFullscreen(!fullscreen.value);
        fullscreen.value = !!document.fullscreenElement;
    };

    const onFullscreenChange = () => {
        fullscreen.value = !!document.fullscreenElement;
    };

    onMounted(() => {
        document.addEventListener('fullscreenchange', onFullscreenChange);
        enterMain(0);
        mainAlpha.set(1);
        if (clientConfig && clientConfig.titleBGM) {
            if (props.state.bgmPlayer.playingBGM !== clientConfig.titleBGM) {
                props.state.bgmPlayer.play(clientConfig.titleBGM);
            }
        }
        if (!urlReplayConsumed) {
            const urlReq = parseUrlReplayParams();
            if (urlReq) {
                urlReplayConsumed = true;
                void resolveReplaySnapshotFromUrl(props.state, urlReq).then(
                    async snapshot => {
                        if (!snapshot) {
                            props.state.emitTip('链接中的录像解析失败！');
                            return;
                        }
                        if (urlReq.verify) {
                            openReplayVerify(
                                props.state.mainUIController,
                                snapshot,
                                '验证链接录像'
                            );
                            return;
                        }
                        if (
                            await startReplayFromSnapshot(props.state, snapshot)
                        ) {
                            props.controller.close(props.instance);
                            props.controller.open(MainSceneUI, {});
                        }
                    }
                );
            }
        }
    });

    onUnmounted(() => {
        document.removeEventListener('fullscreenchange', onFullscreenChange);
    });

    return () => {
        const isPortrait = viewport.isPortrait.value;
        const w = viewport.width.value;
        const h = viewport.height.value;
        const halfW = viewport.halfWidth.value;
        const halfH = viewport.halfHeight.value;
        const [bgW, bgH] = bgSize.value;
        const titleY = isPortrait ? 140 : TITLE_Y;
        const menuBottomY = h - (isPortrait ? 84 : 28);
        const menuMaxH = Math.max(BUTTONS_HEIGHT, buttonHeight, hardHeight);
        const itemHitW = BUTTONS_WIDTH - 12;
        const itemRowH = 40;
        return (
            <container loc={viewport.fullLoc.value} alpha={mainAlpha.ref.value}>
                <image
                    image={bg}
                    loc={[halfW, halfH, bgW, bgH]}
                    anc={[0.5, 0.5]}
                    zIndex={0}
                />
                <text
                    text={coreConfig?.title ?? ''}
                    loc={[halfW, titleY]}
                    anc={[0.5, 0.5]}
                    fillStyle={TITLE_FILL}
                    strokeStyle={TITLE_STROKE}
                    font={isPortrait ? portraitTitleFont : titleFont}
                    strokeWidth={TITLE_STROKE_WIDTH}
                />
                <container
                    zIndex={15}
                    loc={[halfW, menuBottomY, BUTTONS_WIDTH, menuMaxH]}
                    anc={[0.5, 1]}
                >
                    <g-rectr
                        loc={[2, menuMaxH - 2]}
                        width={BUTTONS_WIDTH - 4}
                        height={rectHeight.ref.value - 4}
                        anc={[0, 1]}
                        circle={[16]}
                        fill
                        stroke
                        fillStyle="rgba(50, 54, 159, 0.7)"
                        strokeStyle="rgba(255, 204, 0, 1)"
                        lineWidth={3}
                        zIndex={0}
                        noevent
                    />
                    <container
                        hidden={selectHard.value}
                        loc={[0, menuMaxH, BUTTONS_WIDTH, buttonHeight]}
                        anc={[0, 1]}
                        alpha={buttonsAlpha.ref.value}
                        zIndex={5}
                    >
                        {buttons.map((v, i) => {
                            const rowY = 10 + i * itemRowH;
                            return (
                                <container
                                    loc={[6, rowY, itemHitW, itemRowH]}
                                    cursor="pointer"
                                    onEnter={() => enterMain(i)}
                                    onClick={() => clickButton(v.code, i)}
                                >
                                    <g-rect
                                        loc={[0, 0, itemHitW, itemRowH]}
                                        fill
                                        fillStyle="rgba(0, 0, 0, 0.001)"
                                        cursor="pointer"
                                    />
                                    <text
                                        text={v.name}
                                        font={buttonFont}
                                        loc={[itemHitW / 2, itemRowH / 2]}
                                        anc={[0.5, 0.5]}
                                        filter={buttonFilter}
                                        fillStyle={v.colorTrans.ref.value}
                                        noevent
                                    />
                                </container>
                            );
                        })}
                    </container>
                    <container
                        hidden={!selectHard.value}
                        loc={[0, menuMaxH, BUTTONS_WIDTH, hardHeight]}
                        anc={[0, 1]}
                        alpha={buttonsAlpha.ref.value}
                        zIndex={5}
                    >
                        {hard.map((v, i) => {
                            const rowY = 10 + i * itemRowH;
                            return (
                                <container
                                    loc={[6, rowY, itemHitW, itemRowH]}
                                    cursor="pointer"
                                    onEnter={() => enterHard(i)}
                                    onClick={() => clickButton(v.code, i)}
                                >
                                    <g-rect
                                        loc={[0, 0, itemHitW, itemRowH]}
                                        fill
                                        fillStyle="rgba(0, 0, 0, 0.001)"
                                        cursor="pointer"
                                    />
                                    <text
                                        text={v.name}
                                        font={buttonFont}
                                        loc={[itemHitW / 2, itemRowH / 2]}
                                        anc={[0.5, 0.5]}
                                        filter={buttonFilter}
                                        fillStyle={v.colorTrans.ref.value}
                                        noevent
                                    />
                                </container>
                            );
                        })}
                    </container>
                </container>
                <container
                    zIndex={15}
                    loc={[w - 20, h - 20, 120, 40]}
                    anc={[1, 1]}
                >
                    <g-rectr
                        loc={[0, 0, 120, 40]}
                        circle={[20]}
                        fillStyle="rgba(0, 0, 0, 0.72)"
                    />
                    <container
                        loc={[20, 0, 40, 40]}
                        cursor="pointer"
                        onClick={toggleSound}
                    >
                        <SoundVolume
                            loc={[0, 0, 40, 40]}
                            strokeStyle={soundColor.ref.value}
                            noevent
                        />
                        <g-line
                            line={[5, 35, 35, 5]}
                            strokeStyle="gray"
                            lineWidth={3}
                            lineCap="round"
                            zIndex={5}
                            noevent
                            hidden={soundOpened.value}
                        />
                    </container>
                    <container
                        loc={[60, 0, 40, 40]}
                        cursor="pointer"
                        onClick={toggleFullscreen}
                    >
                        {!fullscreen.value ? (
                            <Fullscreen loc={[0, 0, 40, 40]} noevent />
                        ) : (
                            <ExitFullscreen loc={[0, 0, 40, 40]} noevent />
                        )}
                    </container>
                </container>
            </container>
        );
    };
}, gameTitleProps);

export const GameTitleUI = new GameUI('game-title', GameTitle);
