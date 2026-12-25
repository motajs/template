import { ElementAnchor, ElementLocator } from '@motajs/render';
import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import { defineComponent, nextTick } from 'vue';
import {
    emitVirtualKey,
    getVirtualKeyOnce,
    IClientBase,
    IGameUIPropsBase,
    useKey
} from '@user/client-base';
import { ICoreStateCoreConfig } from '@user/data-state';
import {
    ChoiceItem,
    ChoiceKey,
    Choices,
    ChoicesProps,
    getConfirm
} from './choices';
import { getInput } from './inputBox';
import { waitbox } from './waitBox';
import { openStatistics } from './statistics';
import { HelpUI } from './help';
import { selectExistSave } from './save';
import { openViewMap } from './viewmap';
import { SettingPageUI } from './setting';
import { GameTitleUI } from './title';
import { clearTextboxQueue } from './textbox';
import { MAIN_CLIENT_PLUGIN_ID } from '../constant';
import { IMainClientPlugin } from '../initialize';
import { IClientCore } from '@user/client-modules';
import {
    downloadAllSaves,
    downloadCurrentReplay,
    downloadCurrentSave,
    importLocalReplay,
    importLocalSave,
    ImportLocalSaveResult,
    isSaveHeroLocationMatch,
    resumeReplayBetweenSaves,
    selectLocalFile,
    startReplayFromBeginning,
    startReplayFromSave,
    startReplayRestFromSave,
    stopReplay,
    syncLoadFromServer,
    SyncLoadStatus,
    syncUploadAllSaves,
    syncUploadCurrentSave,
    SyncUploadStatus
} from '@/client/misc';
import { IReplaySystemSave, SaveCompression } from '@user/data-common';
import { openReplayVerify } from './replayVerify';
import {
    CENTER_LOC,
    FULL_LOC,
    HALF_HEIGHT,
    HALF_WIDTH,
    MAIN_HEIGHT,
    MAIN_WIDTH,
    POP_BOX_WIDTH
} from '@/client';

/** 菜单选择项的垂直间隔 */
const MENU_INTERVAL = 8;
/** 主菜单选择框的最大高度 */
const MAIN_MENU_MAX_HEIGHT = MAIN_HEIGHT - 64;
/** 菜单选择框的默认锚点 */
const MENU_ANC: ElementAnchor = [0.5, 0.5];
/** 确认框的位置与尺寸 */
const CONFIRM_LOC: ElementLocator = [HALF_WIDTH, HALF_HEIGHT, POP_BOX_WIDTH, 0];
/** 确认框的锚点 */
const CONFIRM_ANC: ElementAnchor = [0.5, 0.5];
/** 虚拟键盘面板的位置与尺寸（按主键盘区 2.36:1 比例预留标题栏与充裕按键面积） */
const VIRTUAL_KEY_LOC: ElementLocator = [8, HALF_HEIGHT, MAIN_WIDTH - 16, 290];
/** 虚拟键盘面板的锚点 */
const VIRTUAL_KEY_ANC: ElementAnchor = [0, 0.5];

/** 记录当前正在弹出退出录像确认框的状态，避免重复堆叠弹窗 */
const confirmingStopReplayStates = new WeakSet<IClientBase>();

/**
 * 弹出二次确认后停止当前录像回放并切回手操模式；弹出前自动暂停播放，取消时保持暂停态
 * @param state 客户端主状态对象
 * @param message 自定义确认文案
 */
export async function confirmStopReplay(
    state: IClientBase,
    message: string = '确认要停止录像回放并切回手操模式吗？'
): Promise<boolean> {
    const sandbox = state.replaySystem.sandbox;
    if (!sandbox || confirmingStopReplayStates.has(state)) return false;

    confirmingStopReplayStates.add(state);
    if (sandbox.playing && !sandbox.pausing) {
        await sandbox.pause();
    }
    const confirmed = await getConfirm(
        state.mainUIController,
        message,
        CONFIRM_LOC,
        CONFIRM_ANC
    ).finally(() => {
        confirmingStopReplayStates.delete(state);
    });
    if (!confirmed || state.replaySystem.sandbox !== sandbox) {
        return false;
    }
    await stopReplay(state);
    state.emitTip('已停止录像回放，切回手操模式！');
    return true;
}

/**
 * 统一执行完整清场并返回标题场景（中止事件、清理对话框队列/动画/特效/视口/天气与录像沙箱）
 * @param state 客户端主状态对象
 */
export async function returnToGameTitle(state: IClientBase): Promise<void> {
    await state.eventSystem.abortAll();
    clearTextboxQueue(state);
    state.animationManager.stopAll();
    state.heroRenderer.stopAnimate();
    const core = state as Partial<IClientCore>;
    const mainPlugin = core.getClientPlugin?.<IMainClientPlugin>(
        MAIN_CLIENT_PLUGIN_ID
    );
    mainPlugin?.plugin.screenEffect.reset();
    mainPlugin?.plugin.viewportController.reset();
    mainPlugin?.plugin.imageOverlay.reset();
    core.weather?.clearWeather();
    state.replaySystem.releaseSandbox();
    state.mainUIController.closeAll();
    state.sceneController.closeAll();
    state.sceneController.open(GameTitleUI, {});
}

export interface MainSettingsProps
    extends
        Partial<Omit<ChoicesProps, keyof IGameUIPropsBase>>,
        IGameUIPropsBase {
    loc: ElementLocator;
    anc?: ElementAnchor;
}

const mainSettingsProps = {
    props: ['loc', 'anc', 'controller', 'instance', 'state']
} satisfies SetupComponentOptions<MainSettingsProps>;

//#region 主菜单

const enum MainChoice {
    SystemSetting,
    VirtualKey,
    ViewMap,
    /** @see {@link ReplaySettings} */
    Replay,
    /** @see {@link SyncSave} */
    SyncSave,
    /** @see {@link GameInfo} */
    GameInfo,
    Help,
    Restart,
    Back
}

export const MainSettings = defineComponent<MainSettingsProps>(props => {
    const choices: ChoiceItem[] = [
        [MainChoice.SystemSetting, '系统设置'],
        [MainChoice.VirtualKey, '虚拟键盘'],
        [MainChoice.ViewMap, '浏览地图'],
        [MainChoice.Replay, '录像回放'],
        [MainChoice.SyncSave, '同步存档'],
        [MainChoice.GameInfo, '游戏信息'],
        [MainChoice.Help, '操作说明'],
        [MainChoice.Restart, '返回标题'],
        [MainChoice.Back, '返回游戏']
    ];

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', () => props.controller.close(props.instance));

    const choose = async (choice: ChoiceKey) => {
        switch (choice) {
            case MainChoice.SystemSetting: {
                props.controller.open(SettingPageUI, {
                    system: props.state.mainSettings
                });
                break;
            }
            case MainChoice.VirtualKey: {
                // 虚拟键盘面向主场景按键：先关闭菜单等所有上层 UI 回到游戏界面，再弹出模态键盘并派发按键
                const controller = props.controller;
                const hotkeySystem = props.state.hotkey.system;
                controller.closeAll();
                await nextTick();
                const result = await getVirtualKeyOnce(
                    controller,
                    VIRTUAL_KEY_LOC,
                    VIRTUAL_KEY_ANC,
                    { backdropLoc: FULL_LOC }
                );
                if (!result) break;
                // 等虚拟键盘卸载释放按键作用域后再触发，确保按键落入主场景作用域
                await nextTick();
                emitVirtualKey(hotkeySystem, result);
                break;
            }
            case MainChoice.ViewMap: {
                openViewMap(props.controller, FULL_LOC);
                break;
            }
            case MainChoice.Replay: {
                props.controller.open(ReplaySettingsUI, {
                    loc: props.loc,
                    anc: props.anc
                });
                break;
            }
            case MainChoice.SyncSave: {
                props.controller.open(SyncSaveUI, {
                    loc: props.loc,
                    anc: props.anc
                });
                break;
            }
            case MainChoice.GameInfo: {
                props.controller.open(GameInfoUI, {
                    loc: props.loc,
                    anc: props.anc
                });
                break;
            }
            case MainChoice.Help: {
                props.controller.open(HelpUI, {});
                break;
            }
            case MainChoice.Restart: {
                const confirm = await getConfirm(
                    props.controller,
                    '确认要返回标题吗？',
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                if (confirm) {
                    await returnToGameTitle(props.state);
                }
                break;
            }
            case MainChoice.Back: {
                props.controller.close(props.instance);
                break;
            }
        }
    };

    return () => (
        <Choices
            loc={props.loc}
            anc={props.anc ?? MENU_ANC}
            choices={choices}
            onChoose={choose}
            maxHeight={MAIN_MENU_MAX_HEIGHT}
            interval={MENU_INTERVAL}
            freshScope={false}
        />
    );
}, mainSettingsProps);

//#endregion

//#region 录像回放菜单

const enum ReplayChoice {
    Start,
    StartFromSave,
    ResumeReplay,
    ReplayRest,
    ChooseReplay,
    VerifyCurrent,
    VerifyFile,
    Download,
    Back
}

export const ReplaySettings = defineComponent<MainSettingsProps>(props => {
    const choices: ChoiceItem[] = [
        [ReplayChoice.Start, '从头回放录像'],
        [ReplayChoice.StartFromSave, '从存档开始回放'],
        [ReplayChoice.ResumeReplay, '接续播放剩余录像'],
        [ReplayChoice.ReplayRest, '播放存档剩余录像'],
        [ReplayChoice.ChooseReplay, '选择录像文件'],
        [ReplayChoice.VerifyCurrent, '验证当前录像'],
        [ReplayChoice.VerifyFile, '导入录像验证'],
        [ReplayChoice.Download, '下载当前录像'],
        [ReplayChoice.Back, '返回游戏']
    ];

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', () => props.controller.close(props.instance));

    const choose = async (choice: ChoiceKey) => {
        switch (choice) {
            case ReplayChoice.Start: {
                props.controller.closeAll();
                await nextTick();
                startReplayFromBeginning(props.state);
                break;
            }
            case ReplayChoice.StartFromSave: {
                const index = await selectExistSave(props.controller, FULL_LOC);
                if (index === -2) break;
                props.controller.closeAll();
                await nextTick();
                await startReplayFromSave(props.state, index);
                break;
            }
            case ReplayChoice.ResumeReplay: {
                const index1 = await selectExistSave(
                    props.controller,
                    FULL_LOC
                );
                if (index1 === -2) break;
                const save1 = await props.state.save.load(index1);
                if (!save1) {
                    props.state.emitTip('无效的存档');
                    break;
                }
                if (!isSaveHeroLocationMatch(props.state, save1)) {
                    props.state.emitTip('楼层或坐标不一致！');
                    break;
                }
                const confirm = await getConfirm(
                    props.controller,
                    '[步骤2]请选择第二个存档。\n[c=yellow]该存档必须是前一个存档的后续。[/c]\n将尝试播放到此存档。',
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                if (!confirm) break;
                const index2 = await selectExistSave(
                    props.controller,
                    FULL_LOC
                );
                if (index2 === -2) break;
                const save2 = await props.state.save.load(index2);
                if (!save2) {
                    props.state.emitTip('无效的存档');
                    break;
                }
                props.controller.closeAll();
                await nextTick();
                resumeReplayBetweenSaves(props.state, save1, save2);
                break;
            }
            case ReplayChoice.ReplayRest: {
                const index = await selectExistSave(props.controller, FULL_LOC);
                if (index === -2) break;
                props.controller.closeAll();
                await nextTick();
                await startReplayRestFromSave(props.state, index);
                break;
            }
            case ReplayChoice.ChooseReplay: {
                props.controller.closeAll();
                await nextTick();
                await importLocalReplay(props.state);
                break;
            }
            case ReplayChoice.VerifyCurrent: {
                const snapshot = props.state.replaySystem.saveState(
                    SaveCompression.NoCompression
                );
                openReplayVerify(props.controller, snapshot, '验证当前录像');
                break;
            }
            case ReplayChoice.VerifyFile: {
                const file = await selectLocalFile('.h5route');
                if (!file) break;
                const bytes = new Uint8Array(await file.arrayBuffer());
                const decoded =
                    props.state.cbor.fromCBOR<IReplaySystemSave>(bytes);
                openReplayVerify(
                    props.controller,
                    decoded.data,
                    `验证录像：${file.name}`
                );
                break;
            }
            case ReplayChoice.Download: {
                downloadCurrentReplay(props.state);
                break;
            }
            case ReplayChoice.Back: {
                props.controller.close(props.instance);
                break;
            }
        }
    };

    return () => (
        <Choices
            loc={props.loc}
            anc={props.anc ?? MENU_ANC}
            choices={choices}
            onChoose={choose}
            interval={MENU_INTERVAL}
            freshScope={false}
        />
    );
}, mainSettingsProps);

//#endregion

//#region 游戏信息菜单

const enum GameInfoChoice {
    Statistics,
    About,
    Project,
    Tower,
    Download,
    Back
}

export const GameInfo = defineComponent<MainSettingsProps>(props => {
    const choices: ChoiceItem[] = [
        [GameInfoChoice.Statistics, '数据统计'],
        [GameInfoChoice.About, '关于游戏'],
        [GameInfoChoice.Project, '查看工程'],
        [GameInfoChoice.Tower, '游戏主页'],
        [GameInfoChoice.Download, '下载离线版本'],
        [GameInfoChoice.Back, '返回主菜单']
    ];

    const coreConfig =
        props.state.loader.getConfig<ICoreStateCoreConfig>('core');

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', () => props.controller.close(props.instance));

    const choose = async (choice: ChoiceKey) => {
        switch (choice) {
            case GameInfoChoice.Statistics: {
                openStatistics(props.controller, props.state);
                break;
            }
            case GameInfoChoice.About: {
                const title = coreConfig?.title || '未命名魔塔';
                const name = coreConfig?.name || '-';
                const infoLines = [
                    `游戏标题：${title}`,
                    `工程标识：${name}`,
                    '引擎：MotaJS Next (WebGL2 + Vue)'
                ];
                await getConfirm(
                    props.controller,
                    infoLines.join('\n'),
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                break;
            }
            case GameInfoChoice.Project: {
                if (props.state.isPC) {
                    window.open('editor.html', '_blank');
                } else {
                    const confirm = await getConfirm(
                        props.controller,
                        '即将离开本游戏，跳转至工程页面，确认跳转？',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                    if (confirm) {
                        window.location.href = 'editor-mobile.html';
                    }
                }
                break;
            }
            case GameInfoChoice.Tower: {
                const name = coreConfig ? coreConfig.name : '';
                const href = `/tower/?name=${name}`;
                if (props.state.isPC) {
                    window.open(href, '_blank');
                } else {
                    const confirm = await getConfirm(
                        props.controller,
                        '即将离开本游戏，跳转至评论页面，确认跳转？',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                    if (confirm) {
                        window.location.href = href;
                    }
                }
                break;
            }
            case GameInfoChoice.Download: {
                const name = coreConfig ? coreConfig.name : '';
                const href = `/games/${name}/${name}.zip`;
                if (props.state.isPC) {
                    window.open(href);
                } else {
                    window.location.href = href;
                }
                break;
            }
            case GameInfoChoice.Back: {
                props.controller.close(props.instance);
                break;
            }
        }
    };

    return () => (
        <Choices
            loc={props.loc}
            anc={props.anc ?? MENU_ANC}
            choices={choices}
            onChoose={choose}
            interval={MENU_INTERVAL}
            freshScope={false}
        />
    );
}, mainSettingsProps);

//#endregion

//#region 同步与管理存档菜单

const enum SyncSaveChoice {
    // ----- 主菜单
    ToServer,
    FromServer,
    ToLocal,
    FromLocal,
    ClearLocal,
    Back,
    // ----- 子菜单
    AllSaves,
    NowSave
}

export const SyncSave = defineComponent<MainSettingsProps>(props => {
    const choices: ChoiceItem[] = [
        [SyncSaveChoice.ToServer, '同步存档至服务器'],
        [SyncSaveChoice.FromServer, '从服务器加载存档'],
        [SyncSaveChoice.ToLocal, '存档至本地文件'],
        [SyncSaveChoice.FromLocal, '从本地文件读档'],
        [SyncSaveChoice.ClearLocal, '清空本地存档'],
        [SyncSaveChoice.Back, '返回上一级']
    ];

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', () => props.controller.close(props.instance));

    const choose = async (choice: ChoiceKey) => {
        switch (choice) {
            case SyncSaveChoice.ToServer: {
                props.controller.open(SyncSaveSelectUI, {
                    loc: props.loc,
                    anc: props.anc
                });
                break;
            }
            case SyncSaveChoice.FromServer: {
                const code = await getInput(
                    props.controller,
                    '请输入存档编号+密码',
                    CENTER_LOC,
                    POP_BOX_WIDTH
                );
                if (!code) break;
                const result = await waitbox(
                    props.controller,
                    CENTER_LOC,
                    POP_BOX_WIDTH,
                    syncLoadFromServer(props.state, code),
                    { text: '正在同步，请稍后...' }
                );
                if (result.status === SyncLoadStatus.Single) {
                    props.controller.closeAll();
                    props.state.emitTip('同步成功！');
                } else if (result.status === SyncLoadStatus.All) {
                    await getConfirm(
                        props.controller,
                        '同步成功！\n所有本地存档均已更新。',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                } else if (result.status === SyncLoadStatus.InvalidFormat) {
                    await getConfirm(
                        props.controller,
                        '不合法的存档编号+密码！请检查格式！',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                } else if (result.status === SyncLoadStatus.ParseError) {
                    await getConfirm(
                        props.controller,
                        '出错啦！\n存档解析失败。',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                } else {
                    const text = result.msg
                        ? `出错啦！\n${result.msg}`
                        : '出错啦！\n无法从服务器同步存档。';
                    await getConfirm(
                        props.controller,
                        text,
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                }
                break;
            }
            case SyncSaveChoice.ToLocal: {
                props.controller.open(DownloadSaveSelectUI, {
                    loc: props.loc,
                    anc: props.anc
                });
                break;
            }
            case SyncSaveChoice.FromLocal: {
                const result = await importLocalSave(props.state);
                if (result === ImportLocalSaveResult.Single) {
                    props.controller.closeAll();
                } else if (result === ImportLocalSaveResult.All) {
                    await getConfirm(
                        props.controller,
                        '全部存档已导入完成',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                }
                break;
            }
            case SyncSaveChoice.ClearLocal: {
                const confirm = await getConfirm(
                    props.controller,
                    '你确定要清除【当前游戏】的所有本地存档？此行为不可逆！！！',
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                if (confirm) {
                    await waitbox(
                        props.controller,
                        CENTER_LOC,
                        POP_BOX_WIDTH,
                        props.state.save.clearSaves(),
                        { text: '正在清空，请稍后...' }
                    );
                    await getConfirm(
                        props.controller,
                        '当前塔的存档已被清空',
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                }
                break;
            }
            case SyncSaveChoice.Back: {
                props.controller.close(props.instance);
                break;
            }
        }
    };

    return () => (
        <Choices
            loc={props.loc}
            anc={props.anc ?? MENU_ANC}
            choices={choices}
            onChoose={choose}
            interval={MENU_INTERVAL}
            freshScope={false}
        />
    );
}, mainSettingsProps);

export const SyncSaveSelect = defineComponent<MainSettingsProps>(props => {
    const choices: ChoiceItem[] = [
        [SyncSaveChoice.AllSaves, '同步全部存档'],
        [SyncSaveChoice.NowSave, '同步当前存档'],
        [SyncSaveChoice.Back, '返回上一级']
    ];

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', () => props.controller.close(props.instance));

    const formatUploadMessage = (status: SyncUploadStatus, msg: string) => {
        if (status === SyncUploadStatus.Success) {
            return `同步成功！\n${msg}`;
        }
        if (msg) {
            return `同步失败！\n${msg}`;
        }
        return '出错啦！\n无法同步存档至服务器。';
    };

    const choose = async (choice: ChoiceKey) => {
        switch (choice) {
            case SyncSaveChoice.AllSaves: {
                props.state.soundPlayer.play('confirm.opus');
                const confirm = await getConfirm(
                    props.controller,
                    '你确定要同步全部存档么？这可能在存档较多的时候比较慢。',
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                if (confirm) {
                    const result = await waitbox(
                        props.controller,
                        CENTER_LOC,
                        POP_BOX_WIDTH,
                        syncUploadAllSaves(props.state),
                        { text: '正在同步，请稍后...' }
                    );
                    await getConfirm(
                        props.controller,
                        formatUploadMessage(result.status, result.msg),
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                }
                break;
            }
            case SyncSaveChoice.NowSave: {
                props.state.soundPlayer.play('confirm.opus');
                const confirm = await getConfirm(
                    props.controller,
                    '确定要同步当前存档吗？',
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                if (confirm) {
                    const result = await waitbox(
                        props.controller,
                        CENTER_LOC,
                        POP_BOX_WIDTH,
                        syncUploadCurrentSave(props.state),
                        { text: '正在同步，请稍后...' }
                    );
                    await getConfirm(
                        props.controller,
                        formatUploadMessage(result.status, result.msg),
                        CONFIRM_LOC,
                        CONFIRM_ANC
                    );
                }
                break;
            }
            case SyncSaveChoice.Back: {
                props.controller.close(props.instance);
                break;
            }
        }
    };

    return () => (
        <Choices
            loc={props.loc}
            anc={props.anc ?? MENU_ANC}
            choices={choices}
            onChoose={choose}
            interval={MENU_INTERVAL}
            freshScope={false}
        />
    );
}, mainSettingsProps);

export const DownloadSaveSelect = defineComponent<MainSettingsProps>(props => {
    const choices: ChoiceItem[] = [
        [SyncSaveChoice.AllSaves, '下载全部存档'],
        [SyncSaveChoice.NowSave, '下载当前存档'],
        [SyncSaveChoice.Back, '返回上一级']
    ];

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', () => props.controller.close(props.instance));

    const choose = async (choice: ChoiceKey) => {
        switch (choice) {
            case SyncSaveChoice.AllSaves: {
                const confirm = await getConfirm(
                    props.controller,
                    '确认要下载所有存档吗？',
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                if (confirm) {
                    await waitbox(
                        props.controller,
                        CENTER_LOC,
                        POP_BOX_WIDTH,
                        downloadAllSaves(props.state),
                        { text: '请等待处理完毕' }
                    );
                }
                break;
            }
            case SyncSaveChoice.NowSave: {
                const confirm = await getConfirm(
                    props.controller,
                    '确认要下载当前存档吗？',
                    CONFIRM_LOC,
                    CONFIRM_ANC
                );
                if (confirm) {
                    downloadCurrentSave(props.state);
                }
                break;
            }
            case SyncSaveChoice.Back: {
                props.controller.close(props.instance);
                break;
            }
        }
    };

    return () => (
        <Choices
            loc={props.loc}
            anc={props.anc ?? MENU_ANC}
            choices={choices}
            onChoose={choose}
            interval={MENU_INTERVAL}
            freshScope={false}
        />
    );
}, mainSettingsProps);

//#endregion

//#region UI 注册与快捷入口

/** @see {@link MainSettings} */
export const MainSettingsUI = new GameUI('main-settings', MainSettings);
/** @see {@link ReplaySettings} */
export const ReplaySettingsUI = new GameUI('replay-settings', ReplaySettings);
/** @see {@link GameInfo} */
export const GameInfoUI = new GameUI('game-info', GameInfo);
/** @see {@link SyncSave} */
export const SyncSaveUI = new GameUI('sync-save', SyncSave);
/** @see {@link SyncSaveSelect} */
export const SyncSaveSelectUI = new GameUI('sync-save-select', SyncSaveSelect);
/** @see {@link DownloadSaveSelect} */
export const DownloadSaveSelectUI = new GameUI(
    'download-save-select',
    DownloadSaveSelect
);

export function openSettings(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    props?: Partial<MainSettingsProps>
) {
    controller.open(MainSettingsUI, {
        ...(props ?? {}),
        loc
    });
}

export function openReplay(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    props?: Partial<MainSettingsProps>
) {
    controller.open(ReplaySettingsUI, {
        ...(props ?? {}),
        loc
    });
}

//#endregion
