import { watch } from 'vue';
import {
    IClientConfig,
    IClientCore,
    IClientPluginDefine,
    RenderLoaderHooks
} from '@user/client-modules';
import { ICoreStateCoreConfig } from '@user/data-state';
import { ExcitationVariator } from '@motajs/animate';
import { registerLayoutElements } from '@motajs/layout';
import {
    beginReplaySafetyCollection,
    endReplaySafetyCollection,
    SaveCompression
} from '@user/data-common';
import { IClientHotkeySave, ISettingSystemSave } from '@user/client-base';
import {
    DEBUG_VARIATOR,
    VARIATOR_DEBUG_SPEED,
    DEBUG_DIVIDER,
    DIVIDER_DEBUG_DIVIDER,
    MAIN_CLIENT_PLUGIN_ID
} from './constant';
import {
    BlockTransitionController,
    IBlockTransitionController,
    IImageOverlayController,
    IMapViewportEventController,
    ImageOverlayController,
    IScreenEffectController,
    MapViewportEventController,
    ScreenEffectController
} from './effect';
import { registerClientEvents, triggerGameLose } from './event';
import { ClientLoaderHook, IClientLoaderHook } from './loader';
import {
    attachReplayRewindController,
    getEventAudioVolumes,
    GLOBAL_SETTINGS_KEY,
    initializeHotkey,
    initializeSettings,
    installBrowserLoggerTipSink,
    isEventBgmKeep,
    resetEventAudioVolumes,
    setEventAudioVolume,
    setEventBgmKeep
} from './misc';
import { IDataMainPlugin, MAIN_DATA_PLUGIN_ID } from '@/data';
import { initializeClientHooks } from './hook';
import { MainBackgroundUI } from './ui/background';
import { MainSceneUI } from './ui/main';
import { syncViewportFromWindow, viewport } from './viewport';
import { clearTextboxQueue } from './ui/textbox';
import { clientLogger } from './logger';

export interface IMainClientPlugin extends IClientPluginDefine {
    /** 画面特效控制器（幕布、闪屏与震屏） */
    readonly screenEffect: IScreenEffectController;
    /** 地图视口控制器 */
    readonly viewportController: IMapViewportEventController;
    /** 图片 / 立绘覆盖层控制器 */
    readonly imageOverlay: IImageOverlayController;
    /** 图块渐变过渡控制器 */
    readonly blockTransition: IBlockTransitionController;
}

export class MainClientPlugin implements IMainClientPlugin {
    id: string = MAIN_CLIENT_PLUGIN_ID;
    clientDeps: readonly string[] = [];
    dataDeps: readonly string[] = [];

    screenEffect!: IScreenEffectController;
    viewportController!: IMapViewportEventController;
    imageOverlay!: IImageOverlayController;
    blockTransition!: IBlockTransitionController;

    /** 加载器钩子 */
    private readonly loaderHook: IClientLoaderHook = new ClientLoaderHook();

    awake(state: IClientCore): void {
        installBrowserLoggerTipSink();
        registerLayoutElements(state.renderer);
        state.loader.addHook(new RenderLoaderHooks());
        state.loader.addHook(this.loaderHook);
        // 渲染调试配置
        const divider = state.excitationDivider;
        if (DEBUG_VARIATOR) {
            const variator = new ExcitationVariator();
            variator.bindExcitation(state.rafExcitation);
            variator.setSpeed(VARIATOR_DEBUG_SPEED);
            divider.bindExcitation(variator);
        } else {
            divider.bindExcitation(state.rafExcitation);
        }

        if (DEBUG_DIVIDER) {
            divider.setDivider(DIVIDER_DEBUG_DIVIDER);
        }

        // 根据页面尺寸与横竖屏布局自动更新渲染器逻辑尺寸和缩放比例
        const applyViewportLayout = () => {
            syncViewportFromWindow();
            const renderW = viewport.width.value;
            const renderH = viewport.height.value;
            if (
                state.renderer.width !== renderW ||
                state.renderer.height !== renderH
            ) {
                state.renderer.size(renderW, renderH);
            }
            if (typeof window === 'undefined') return;
            const viewW = window.innerWidth;
            const viewH = window.innerHeight;
            if (viewW <= 0 || viewH <= 0 || renderW <= 0 || renderH <= 0) {
                return;
            }
            const scale = Math.min(viewW / renderW, viewH / renderH);
            state.renderer.setScale(scale);
        };
        applyViewportLayout();
        watch([viewport.width, viewport.height], () => {
            applyViewportLayout();
        });
        if (typeof window !== 'undefined') {
            window.addEventListener('resize', applyViewportLayout);
            window.addEventListener('orientationchange', applyViewportLayout);
        }

        // 初始化快捷键、系统设置项、画面特效与渲染端事件
        initializeHotkey(state);
        initializeSettings(state);
        this.screenEffect = new ScreenEffectController(state.gameExcitation);
        this.viewportController = new MapViewportEventController(
            state.mainMapRenderer,
            state.gameExcitation
        );
        this.imageOverlay = new ImageOverlayController(
            state.gameExcitation,
            state.materials
        );
        this.blockTransition = new BlockTransitionController(
            state.gameExcitation
        );

        // 挂载回放分层快照回退控制器
        attachReplayRewindController(state);

        // 开发模式在热键与指针交互同步边界接入录像安全检查，支持嵌套重入（如虚拟键盘点击触发热键）
        if (import.meta.env.DEV) {
            let safetyDepth = 0;
            let safetyActive = false;

            const enterSafetyScope = () => {
                if (safetyDepth === 0) {
                    const inMainScene = state.sceneController.stack.some(
                        ins => ins.ui === MainSceneUI
                    );
                    if (inMainScene && !state.replaySystem.replaying) {
                        beginReplaySafetyCollection(state.replaySystem);
                        safetyActive = true;
                    }
                }
                safetyDepth++;
            };

            const leaveSafetyScope = () => {
                if (safetyDepth <= 0) return;
                safetyDepth--;
                if (safetyDepth === 0 && safetyActive) {
                    safetyActive = false;
                    endReplaySafetyCollection();
                }
            };

            state.hotkey.system.addHook({
                onBeforeEmit: enterSafetyScope,
                onAfterEmit: leaveSafetyScope
            });
            state.renderer.addHook({
                onBeforeDispatchAction: enterSafetyScope,
                onAfterDispatchAction: leaveSafetyScope
            });
        }

        // 将录像沙箱的倍速联动到统一游戏动画时钟，释放沙箱时自动恢复原速
        let activeSpeedHook: { unload(): void } | null = null;
        state.replaySystem.addHook({
            onCreateSandbox: sandbox => {
                activeSpeedHook?.unload();
                state.gameExcitation.setSpeed(
                    sandbox.speed > 0 ? sandbox.speed : 1
                );
                activeSpeedHook = sandbox.addHook({
                    onSpeedSet: speed => {
                        state.gameExcitation.setSpeed(speed > 0 ? speed : 1);
                    }
                });
            },
            onReleaseSandbox: () => {
                activeSpeedHook?.unload();
                activeSpeedHook = null;
                state.gameExcitation.setSpeed(1);
            }
        });
        state.addSaveableContent('image-overlay', this.imageOverlay);
        state.addSaveableContent('screen-effect', this.screenEffect);
        state.addSaveableContent('viewport', this.viewportController);
        state.addSaveableContent('bgm', {
            saveState: () => {
                const eventVol = getEventAudioVolumes(state);
                return {
                    bgm: state.bgmPlayer.playingBGM ?? null,
                    speed: state.bgmPlayer.getSpeed(),
                    keep: isEventBgmKeep(state),
                    eventBgmVolume: eventVol.bgm,
                    eventSoundVolume: eventVol.sound
                };
            },
            loadState: (saved: {
                readonly bgm?: string | null;
                readonly speed?: number;
                readonly keep?: boolean;
                readonly eventBgmVolume?: number;
                readonly eventSoundVolume?: number;
            }) => {
                const speed =
                    typeof saved?.speed === 'number' && saved.speed > 0
                        ? saved.speed
                        : 1;
                state.bgmPlayer.setSpeed(speed);
                setEventBgmKeep(state, Boolean(saved?.keep));
                setEventAudioVolume(
                    state,
                    typeof saved?.eventBgmVolume === 'number'
                        ? saved.eventBgmVolume
                        : 1,
                    typeof saved?.eventSoundVolume === 'number'
                        ? saved.eventSoundVolume
                        : 1
                );
                if (saved?.bgm) {
                    state.bgmPlayer.play(saved.bgm);
                } else {
                    state.bgmPlayer.stop();
                }
            }
        });
        registerClientEvents(
            state,
            this.screenEffect,
            this.viewportController,
            this.imageOverlay,
            this.blockTransition
        );
        state.mainUIController.setBackground(MainBackgroundUI, {});
    }

    async initialize(): Promise<void> {}

    async afterLoad(state: IClientCore): Promise<void> {
        const core = state.loader.getConfig<ICoreStateCoreConfig>('core');
        const client = state.loader.getConfig<IClientConfig>('client');
        if (!core) {
            clientLogger.error(1, 'Data');
            return;
        }
        if (!client) {
            clientLogger.error(1, 'Client');
            return;
        }

        await this.loaderHook.registerAll(state);

        // 将网页标题同步为游戏标题
        document.title = core.title || core.name;

        // 存档初始化
        state.save.init(`@game/${core.name}`);

        // 按键不是跟随存档的，而是跟随游戏的，所以不进 state 的 addSaveableContent，而是单独调用 global
        const hotkey =
            await state.save.getGlobal<IClientHotkeySave>('@system/hotkey');
        if (hotkey) {
            state.hotkey.loadState(hotkey, SaveCompression.NoCompression);
        }

        const savedSettings =
            await state.save.getGlobal<ISettingSystemSave>(GLOBAL_SETTINGS_KEY);
        if (savedSettings) {
            state.mainSettings.loadState(
                savedSettings,
                SaveCompression.NoCompression
            );
        }

        // 设置勇士默认贴图
        state.heroRenderer.setDefaultIcon(client.heroImage);

        // 绑定大地图摄像机自动跟随勇士（大地图随勇士居中平滑卷屏，事件调用 setViewport 时自动暂停）
        this.viewportController.bindFollowTarget(() => {
            const map = state.hero.location.map;
            if (!map) return null;
            const visual = state.heroRenderer.getHeroVisualPos();
            return {
                x: visual ? visual.x : state.hero.location.x,
                y: visual ? visual.y : state.hero.location.y,
                mapWidth: map.width,
                mapHeight: map.height
            };
        });

        // 绑定主地图与辅助地图的图集数据
        state.mainMapRenderer.useAsset(state.materials.trackedAsset);
        state.expandMapRenderer.useAsset(state.materials.trackedAsset);

        // 绑定主地图、门/动态图块渲染器与渲染端钩子，先注册切层钩子再绑定勇士渲染器，确保切层时主地图先于勇士覆盖层更新
        const initFloor = state.hero.location.map;
        const initEventLayer = initFloor ? initFloor.eventLayer : null;
        state.mainMapRenderer.setGameMap(initFloor);
        state.doorRenderer.bindLayer(initEventLayer);
        state.dynamicTileRenderer.bindLayer(initEventLayer);
        initializeClientHooks(state);
        state.heroRenderer.bindHero(state.hero.location);

        // 全局死亡判定：任意扣血导致生命值 <= 0 且本微任务末仍 <= 0 时自动触发失败结算
        let deathCheckScheduled = false;
        state.hero.attribute.addHook({
            onUpdateAttribute: (name, value) => {
                if (name !== 'hp' || (value as number) > 0) return;
                if (deathCheckScheduled) return;
                if (state.flags.getFieldValueDefaults('lose', false)) return;
                const inMainScene = state.sceneController.stack.some(
                    ins => ins.ui === MainSceneUI
                );
                if (!inMainScene) return;
                deathCheckScheduled = true;
                queueMicrotask(() => {
                    deathCheckScheduled = false;
                    if (state.flags.getFieldValueDefaults('lose', false)) {
                        return;
                    }
                    if (state.hero.attribute.getFinalAttribute('hp') > 0) {
                        return;
                    }
                    void triggerGameLose(
                        state,
                        this.screenEffect,
                        this.viewportController,
                        this.imageOverlay
                    );
                });
            }
        });

        // 注册渲染端状态重置钩子：从头开始游戏时同步清理外观、跟随者、特效、天气、弹窗队列与自动存档撤回栈
        const dataPlugin =
            state.getDataPlugin<IDataMainPlugin>(MAIN_DATA_PLUGIN_ID);
        if (dataPlugin) {
            dataPlugin.plugin.reseter.addResetHook(() => {
                state.heroRenderer.stopAnimate();
                state.heroRenderer.setAlpha(1);
                state.heroRenderer.setVisible(true);
                state.heroRenderer.setIcon('');
                state.heroRenderer.removeAllFollowers();
                this.imageOverlay.reset();
                this.screenEffect.reset();
                this.viewportController.reset();
                this.blockTransition.reset();
                resetEventAudioVolumes(state);
                state.weather.clearWeather();
                state.animationManager.stopAll();
                state.mainTextboxManager.resetDefaultStyle();
                clearTextboxQueue(state);
                state.save.clearAutosaveStack();
            });
        }
    }
}
