import {
    IExcitation,
    IExcitationDivider,
    IExcitationVariator
} from '@motajs/animate';
import { IRenderItem, IRenderTreeRoot } from '@motajs/render';
import {
    IUIController,
    IUIDefaultPropsBase,
    UIComponent
} from '@motajs/system';
import { IBGMPlayer, IMotaAudioContext, ISoundPlayer } from '@motajs/audio';
import { ICoreState } from '@user/data-state';
import { ISaveSystem } from './save';
import { ITextureManager } from './material';
import {
    IMapDoorRenderer,
    IMapDynamicTileRenderer,
    IMapHeroRenderer,
    IMapRenderer,
    IMapTextManager
} from './map';
import { IClientHotkey } from './hotkey';
import { App } from 'vue';
import { IAnimationManager } from './animation';
import { ITextboxManager } from './components';
import { ISettingSystem } from './setting';

export interface IGameUIPropsBase<
    T extends UIComponent = UIComponent
> extends IUIDefaultPropsBase<T, IGameUIPropsBase<T>> {
    readonly state: IClientBase;
}

export interface IClientBase extends ICoreState {
    /** 存档系统 */
    readonly save: ISaveSystem;
    /** 音频上下文 */
    readonly audioContext: IMotaAudioContext;
    /** 音效播放器 */
    readonly soundPlayer: ISoundPlayer;
    /** BGM 播放器 */
    readonly bgmPlayer: IBGMPlayer;
    /** 素材管理器 */
    readonly materials: ITextureManager;
    /** 渲染画面的根元素 */
    readonly renderer: IRenderTreeRoot;
    /** 用于渲染系统的 Raf 激励源 */
    readonly rafExcitation: IExcitation<number>;
    /** 受录像倍速等驱动的统一游戏逻辑动画时钟（基于 `rafExcitation` 变速） */
    readonly gameExcitation: IExcitationVariator;
    /** 用于渲染系统的激励源分频器 */
    readonly excitationDivider: IExcitationDivider<number>;
    /** 主地图渲染器，主要用于渲染游戏画面中的地图 */
    readonly mainMapRenderer: IMapRenderer;
    /** 副地图渲染器，主要用于渲染缩略图、浏览地图等内容 */
    readonly expandMapRenderer: IMapRenderer;
    /** 主地图门渲染器 */
    readonly doorRenderer: IMapDoorRenderer;
    /** 主地图动态图块渲染器 */
    readonly dynamicTileRenderer: IMapDynamicTileRenderer;
    /** 主地图勇士渲染器 */
    readonly heroRenderer: IMapHeroRenderer;
    /** 主地图文字管理器（用于地图显伤等地图附着文字） */
    readonly mainMapTextManager: IMapTextManager;
    /** 动画资源与播放管理器（支持跟随勇士、地图与非地图屏幕层） */
    readonly animationManager: IAnimationManager;
    /** 主场景的 UI 控制器，管理游戏主场景的 UI 显示 */
    readonly sceneController: IUIController<IGameUIPropsBase>;
    /** 主界面的 UI 控制器，管理游戏主界面的 UI 显示 */
    readonly mainUIController: IUIController<IGameUIPropsBase>;
    /** 渲染端主按键系统 */
    readonly hotkey: IClientHotkey;
    /** 当前渲染端主对象使用的 vue app */
    readonly vueApp: App<IRenderItem>;
    /** 主对话框管理器 */
    readonly mainTextboxManager: ITextboxManager;
    /** 主设置对象 */
    readonly mainSettings: ISettingSystem;

    /** 是否是 PC 端 */
    readonly isPC: boolean;
}

export interface IClientBaseExtended {
    /** 当前对象的渲染端基本层对象（Layer 4 对象） */
    readonly state: IClientBase;
}
