import { logger } from '@motajs/common';
import {
    IClientConfig,
    IClientCore,
    IClientPluginDefine,
    RenderLoaderHooks
} from '@user/client-modules';
import { ICoreStateCoreConfig } from '@user/data-state';
import { ExcitationVariator } from '@motajs/animate';
import { SaveCompression } from '@user/data-common';
import { IClientHotkeySave, ISettingSystemSave } from '@user/client-base';
import { getMapAttachedData } from '@/data/map';
import {
    DEBUG_VARIATOR,
    VARIATOR_DEBUG_SPEED,
    DEBUG_DIVIDER,
    DIVIDER_DEBUG_DIVIDER
} from './constant';
import { ClientLoaderHook, IClientLoaderHook } from './loader';
import {
    GLOBAL_SETTINGS_KEY,
    initializeHotkey,
    initializeSettings
} from './misc';
import { MainBackgroundUI } from './ui/background';

export class MainClientPlugin implements IClientPluginDefine {
    id: string = 'main-client-plugin';
    clientDeps: readonly string[] = [];
    dataDeps: readonly string[] = [];

    /** 加载器钩子 */
    private readonly loaderHook: IClientLoaderHook = new ClientLoaderHook();

    awake(state: IClientCore): void {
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

        // 根据页面尺寸与渲染器尺寸自动适配缩放比例，并在窗口缩放或全屏切换时同步更新
        if (typeof window !== 'undefined') {
            const updateScale = () => {
                const viewW = window.innerWidth;
                const viewH = window.innerHeight;
                const renderW = state.renderer.width;
                const renderH = state.renderer.height;
                if (viewW <= 0 || viewH <= 0 || renderW <= 0 || renderH <= 0) {
                    return;
                }
                const scale = Math.min(viewW / renderW, viewH / renderH);
                state.renderer.setScale(scale);
            };
            updateScale();
            window.addEventListener('resize', updateScale);
        }

        // 初始化快捷键、系统设置项与主 UI 背景
        initializeHotkey(state);
        initializeSettings(state);
        state.mainUIController.setBackground(MainBackgroundUI, {});
    }

    async initialize(): Promise<void> {}

    async afterLoad(state: IClientCore): Promise<void> {
        const core = state.loader.getConfig<ICoreStateCoreConfig>('core');
        const client = state.loader.getConfig<IClientConfig>('client');
        if (!core) {
            logger.error(79, 'Data');
            return;
        }
        if (!client) {
            logger.error(79, 'Client');
            return;
        }

        await this.loaderHook.registerAll(state);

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
        const heroTexture = state.materials.getImageByAlias(client.heroImage);
        if (heroTexture) {
            state.heroRenderer.setImage(heroTexture);
        }

        // 绑定主地图与辅助地图的图集数据
        state.mainMapRenderer.useAsset(state.materials.trackedAsset);
        state.expandMapRenderer.useAsset(state.materials.trackedAsset);

        // 绑定主地图、门渲染器与勇士渲染器，并跟随勇士切层同步切换
        // 先注册主地图切换钩子，再绑定勇士渲染器，确保切层时主地图渲染器先于勇士覆盖层更新
        const initFloor = state.hero.location.map;
        state.mainMapRenderer.setGameMap(initFloor);
        state.doorRenderer.bindLayer(initFloor ? initFloor.eventLayer : null);
        state.hero.location.addHook({
            onSetFloor: map => {
                state.mainMapRenderer.setGameMap(map);
                state.doorRenderer.bindLayer(map ? map.eventLayer : null);
                if (map) {
                    const attached = getMapAttachedData(map);
                    if (attached && attached.bgm) {
                        state.bgmPlayer.play(attached.bgm);
                    }
                }
            }
        });
        state.heroRenderer.bindHero(state.hero.location);
    }
}
