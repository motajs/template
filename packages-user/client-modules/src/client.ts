import {
    CoreState,
    IPluginOrderResult,
    orderPlugins,
    PluginStatus
} from '@user/data-state';
import {
    IClientCore,
    IClientCoreConfig,
    IClientPlugin,
    IClientPluginDefine
} from './types';
import {
    IMotaAudioContext,
    ISoundPlayer,
    IBGMPlayer,
    MotaAudioContext,
    SoundPlayer,
    BGMPlayer
} from '@motajs/audio';
import { IRenderItem, IRenderTreeRoot, MotaRenderer } from '@motajs/render';
import {
    AnimationManager,
    IAnimationManager,
    ITextureManager,
    TextureManager,
    ISaveSystem,
    SaveSystem,
    IGameUIPropsBase,
    ClientHotkey,
    IClientHotkey,
    MapRenderItem,
    IMapRendererInitConfig,
    TextboxManager,
    ITextboxManager,
    ISettingSystem,
    SettingSystem
} from '@user/client-base';
import {
    IMapDoorRenderer,
    IMapDynamicTileRenderer,
    IMapHeroRenderer,
    IMapRenderer,
    IMapTextManager,
    MapDoorRenderer,
    MapDynamicTileRenderer,
    MapHeroRenderer,
    MapRenderer,
    MapTextManager
} from '@user/client-base';
import {
    ExcitationDivider,
    ExcitationVariator,
    IExcitation,
    IExcitationDivider,
    IExcitationVariator,
    RafExcitation
} from '@motajs/animate';
import { IUIController, UIController } from '@motajs/system';
import { createUIPropsBase } from './ui/func';
import { IWeatherController, WeatherController } from './render';
import { App, markRaw } from 'vue';
import { createRendererFor } from '@motajs/render-vue';
import { clientModulesLogger } from './logger';

/** 移动端常见 User-Agent 关键字 */
const MOBILE_UA_PATTERN =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|HarmonyOS/i;

/**
 * 判定当前运行环境是否为桌面端（PC）
 */
function detectIsPC(): boolean {
    if (typeof navigator === 'undefined') return true;
    const uaData = (
        navigator as Navigator & {
            readonly userAgentData?: { mobile?: boolean };
        }
    ).userAgentData;
    if (uaData && typeof uaData.mobile === 'boolean') {
        return !uaData.mobile;
    }
    const ua = navigator.userAgent ?? '';
    if (MOBILE_UA_PATTERN.test(ua)) {
        return false;
    }
    // iPadOS 桌面模式 Safari 的 platform 为 MacIntel 但具备多点触控
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
        return false;
    }
    if (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function'
    ) {
        const coarse = window.matchMedia('(pointer: coarse)').matches;
        const noHover = window.matchMedia('(hover: none)').matches;
        if (coarse && noHover) {
            return false;
        }
    }
    return true;
}

export class ClientCore extends CoreState implements IClientCore {
    // Layer 4 渲染基础层
    readonly save: ISaveSystem;
    readonly audioContext: IMotaAudioContext;
    readonly soundPlayer: ISoundPlayer;
    readonly bgmPlayer: IBGMPlayer;
    readonly rafExcitation: IExcitation<number>;
    readonly gameExcitation: IExcitationVariator;
    readonly excitationDivider: IExcitationDivider<number>;
    readonly renderer: IRenderTreeRoot;
    readonly materials: ITextureManager;
    readonly mainMapRenderer: IMapRenderer;
    readonly expandMapRenderer: IMapRenderer;
    readonly doorRenderer: IMapDoorRenderer;
    readonly dynamicTileRenderer: IMapDynamicTileRenderer;
    readonly heroRenderer: IMapHeroRenderer;
    readonly mainMapTextManager: IMapTextManager;
    readonly animationManager: IAnimationManager;
    readonly sceneController: IUIController<IGameUIPropsBase>;
    readonly mainUIController: IUIController<IGameUIPropsBase>;
    readonly hotkey: IClientHotkey;
    readonly vueApp: App<IRenderItem>;
    readonly mainTextboxManager: ITextboxManager;
    readonly mainSettings: ISettingSystem;

    readonly isPC: boolean;

    // Layer 5 渲染顶层
    readonly weather: IWeatherController;

    /** 已注册的渲染端插件 */
    private readonly clientPlugins: Map<string, IClientPlugin> = new Map();
    /** 排序后的渲染端插件 */
    private readonly orderedClientPlugins: IPluginOrderResult;

    constructor(config: IClientCoreConfig) {
        super(config);

        if (!config.eventFallback) {
            this.eventSystem.setFallback(name => {
                clientModulesLogger.warn(2, name);
            });
        }

        this.save = markRaw(new SaveSystem());
        this.audioContext = markRaw(new MotaAudioContext());
        this.soundPlayer = markRaw(new SoundPlayer(this.audioContext));
        this.bgmPlayer = markRaw(new BGMPlayer(this.audioContext));
        this.materials = markRaw(
            new TextureManager(this, config.tilesetReserve, config.tilesetUnit)
        );
        this.hotkey = markRaw(new ClientHotkey());

        this.rafExcitation = markRaw(config.excitation ?? new RafExcitation());
        this.gameExcitation = markRaw(new ExcitationVariator());
        this.gameExcitation.bindExcitation(this.rafExcitation);
        this.excitationDivider = markRaw(new ExcitationDivider<number>());

        this.renderer = markRaw(
            new MotaRenderer({
                canvas: config.rendererCanvas,
                width: config.renderWidth,
                height: config.renderHeight,
                // 使用分频器，用户可以在设置中调整，如果设备性能较差调高分频有助于提高性能表现
                excitation: this.excitationDivider
            })
        );
        const mapRendererConfig: IMapRendererInitConfig = {
            manager: this.materials,
            initBlockWidth: config.mapBlockWidth,
            initBlockHeight: config.mapBlockHeight,
            initCellWidth: config.mapCellWidth,
            initCellHeight: config.mapCellHeight
        };
        this.mainMapRenderer = markRaw(new MapRenderer(mapRendererConfig));
        this.expandMapRenderer = markRaw(new MapRenderer(mapRendererConfig));
        this.doorRenderer = markRaw(
            new MapDoorRenderer(this.mainMapRenderer, null, this.gameExcitation)
        );
        this.dynamicTileRenderer = markRaw(
            new MapDynamicTileRenderer(
                this.mainMapRenderer,
                this.gameExcitation,
                this.roleFace
            )
        );
        this.heroRenderer = markRaw(
            new MapHeroRenderer(
                this.mainMapRenderer,
                this.gameExcitation,
                this.faceManager,
                this.roleFace
            )
        );
        this.mainMapTextManager = markRaw(
            new MapTextManager(this.mainMapRenderer)
        );
        this.animationManager = markRaw(
            new AnimationManager(
                this.soundPlayer,
                this.heroRenderer,
                this.mainMapRenderer,
                this.gameExcitation,
                () => this.hero.location ?? null
            )
        );
        this.sceneController = new UIController<IGameUIPropsBase>();
        this.mainUIController = new UIController<IGameUIPropsBase>();
        const pbCreator = createUIPropsBase(this);
        this.sceneController.setPropsBaseCreator(pbCreator);
        this.mainUIController.setPropsBaseCreator(pbCreator);
        this.expandMapRenderer.setCanvasSize(
            config.expandMapRendererWidth,
            config.expandMapRendererHeight
        );
        // 辅助渲染器为保证跨组件引用的一致性，不允许修改画布尺寸
        this.expandMapRenderer.freezeCanvasSize();

        this.renderer.registerElement('map-render', () => new MapRenderItem());

        // 初始化 vue app
        const { createApp } = createRendererFor(this.renderer);
        this.vueApp = createApp(config.createInitialComponent(this));
        this.vueApp.mount(this.renderer);

        this.vueApp.provide('@default/materials', this.materials);
        this.vueApp.provide(
            '@default/expandMapRenderer',
            this.expandMapRenderer
        );
        this.vueApp.provide(
            '@default/mainMapTextManager',
            this.mainMapTextManager
        );
        this.vueApp.provide('@default/maps', this.maps);
        this.vueApp.provide('@default/state', this);

        this.mainTextboxManager = new TextboxManager(
            this.materials,
            this.gameExcitation
        );
        this.mainSettings = new SettingSystem();
        this.weather = markRaw(
            new WeatherController(
                this.mainMapRenderer,
                this.rafExcitation,
                this.materials
            )
        );

        this.isPC = detectIsPC();

        this.loader.addCoreConfig('client', config.clientURL);

        // 渲染端插件注册表
        for (const define of config.clientPlugins) {
            if (this.clientPlugins.has(define.id)) {
                clientModulesLogger.error(4, define.id);
                continue;
            }
            this.clientPlugins.set(define.id, {
                status: PluginStatus.NotAwakened,
                plugin: define
            });
        }
        const deps = new Map<string, readonly string[]>();
        for (const [id, plugin] of this.clientPlugins) {
            deps.set(id, plugin.plugin.clientDeps);
        }
        this.orderedClientPlugins = orderPlugins(deps);
    }

    //#region 插件方法

    /**
     * 获取指定插件的所有渲染端插件依赖对象
     * @param plugin 目标插件定义对象
     */
    protected getClientDependencies(
        plugin: IClientPluginDefine
    ): IClientPlugin[] {
        const dependencies: IClientPlugin[] = [];
        for (const dependency of plugin.clientDeps) {
            const plugin = this.clientPlugins.get(dependency);
            if (plugin) dependencies.push(plugin);
        }
        return dependencies;
    }

    /**
     * 插件同步初始化
     */
    awake(): void {
        super.awake();
        // 渲染端内置存档项须在数据端（尤其是 @system/hero 切层）之后加载，避免切层清理刚恢复的天气与跟随者
        this.addSaveableContent('hero-render', this.heroRenderer);
        this.addSaveableContent('weather', this.weather);
        const result = this.orderedClientPlugins;
        if (result.cyclic.size > 0) {
            clientModulesLogger.error(2, [...result.cyclic].join(', '));
        }
        for (const [pluginId, lacked] of result.missing) {
            for (const dependency of lacked) {
                clientModulesLogger.error(3, pluginId, dependency);
            }
        }
        for (const id of result.order) {
            const holder = this.clientPlugins.get(id)!;
            const plugin = holder.plugin;
            if (!this.checkPluginStatus(holder, PluginStatus.NotAwakened)) {
                continue;
            }
            const dataDeps = this.getDataDependencies(plugin);
            const clientDeps = this.getClientDependencies(plugin);
            plugin.awake(this, dataDeps, clientDeps);
            holder.status = PluginStatus.Awakened;
        }
    }

    /**
     * 插件异步初始化
     */
    protected async initialize(): Promise<void> {
        await super.initialize();
        const result = this.orderedClientPlugins;
        for (const id of result.order) {
            const holder = this.clientPlugins.get(id)!;
            const plugin = holder.plugin;
            if (!this.checkPluginStatus(holder, PluginStatus.Awakened)) {
                continue;
            }
            const dataDeps = this.getDataDependencies(plugin);
            const clientDeps = this.getClientDependencies(plugin);
            await plugin.initialize(this, dataDeps, clientDeps);
            holder.status = PluginStatus.Initialized;
        }
    }

    /**
     * 插件加载初始化
     */
    protected async afterLoad(): Promise<void> {
        await super.afterLoad();
        const result = this.orderedClientPlugins;
        for (const id of result.order) {
            const holder = this.clientPlugins.get(id)!;
            const plugin = holder.plugin;
            if (!this.checkPluginStatus(holder, PluginStatus.Initialized)) {
                continue;
            }
            const dataDeps = this.getDataDependencies(plugin);
            const clientDeps = this.getClientDependencies(plugin);
            await plugin.afterLoad(this, dataDeps, clientDeps);
            holder.status = PluginStatus.Loaded;
        }
    }

    getClientPlugin<T extends IClientPluginDefine>(
        id: string
    ): Readonly<IClientPlugin<T>> | null {
        return (this.clientPlugins.get(id) as IClientPlugin<T>) ?? null;
    }

    async *load(): AsyncGenerator<number, void> {
        yield* super.load();
        for (const plugin of this.clientPlugins.values()) {
            if (plugin.status !== PluginStatus.Loaded) {
                clientModulesLogger.error(5, plugin.plugin.id);
            }
        }
    }

    //#endregion

    /**
     * 进行地图渲染拓展初始化
     */
    private async initMapExtensions() {
        // 算是一种妥协吧，等之后加载系统重构之后应该会清晰很多
        await this.materials.trackedAsset.then();

        this.mainMapRenderer.useAsset(this.materials.trackedAsset);
        // const layer = this.maps.getLayerByAlias('event');
        // if (layer) {
        //     this.mainMapExtension.addHero(this.hero.mover, layer);
        //     this.mainMapExtension.addDoor(layer);
        // }
        // this.mainMapExtension.addText();
    }
}
