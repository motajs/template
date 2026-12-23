import {
    defineBooleanSetting,
    defineNumberSetting,
    defineRangeSetting,
    defineSubPageSetting
} from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import {
    ignoreCurrentReplaySafety,
    ItemCategory,
    SaveCompression,
    TileType
} from '@user/data-common';
import { ILayerLocation } from '@user/data-base';
import { HotkeySettingsUI } from '../ui/hotkey';
import { MAIN_CLIENT_PLUGIN_ID } from '../constant';
import { IMainClientPlugin } from '../initialize';
import { setReplayRewindMaxSize } from './replayRewind';
import {
    applyEffectiveBgmVolume,
    applyEffectiveSoundVolume,
    SETTING_BGM_VOLUME,
    SETTING_SOUND_VOLUME
} from './audioVolume';

/** 全局设置项持久化键名 */
export const GLOBAL_SETTINGS_KEY = '@system/settings';
/** 背景音乐开关设置项 id */
export const SETTING_BGM_ENABLED = 'audio.bgmEnabled';
/** 音效开关设置项 id */
export const SETTING_SOUND_ENABLED = 'audio.soundEnabled';
export {
    applyEffectiveBgmVolume,
    applyEffectiveSoundVolume,
    getEventAudioVolumes,
    isEventBgmKeep,
    resetEventAudioVolumes,
    setEventAudioVolume,
    setEventBgmKeep,
    SETTING_BGM_VOLUME,
    SETTING_SOUND_VOLUME
} from './audioVolume';
/** 渲染分频设置项 id */
export const SETTING_RENDER_DIVIDER = 'display.divider';
/** 地图显示怪物伤害开关设置项 id */
export const SETTING_DISPLAY_ENEMY_DAMAGE = 'display.enemyDamage';
/** 地图显示怪物临界开关设置项 id */
export const SETTING_DISPLAY_CRITICAL = 'display.critical';
/** 地图显示领域/激光/夹击等地图伤害开关设置项 id */
export const SETTING_DISPLAY_EXTRA_DAMAGE = 'display.extraDamage';
/** 地图显示宝石血瓶装备属性加成开关设置项 id */
export const SETTING_DISPLAY_ITEM_DETAIL = 'display.itemDetail';
/** 怪物手册防御减伤按楼层倍率计算开关设置项 id */
export const SETTING_DEF_DAMAGE_BY_RATIO = 'display.defDamageByRatio';
/** 切层过渡动画时长设置项 id */
export const SETTING_FLOOR_CHANGE_TIME = 'display.floorChangeTime';
/** 抗锯齿开关设置项 id */
export const SETTING_ANTI_ALIAS = 'display.antiAlias';
/** 天气后处理特效开关设置项 id */
export const SETTING_WEATHER_ENABLED = 'display.weatherEnabled';
/** 画面震动与闪屏特效开关设置项 id */
export const SETTING_SCREEN_EFFECT_ENABLED = 'display.screenEffectEnabled';
/** 勇士移动步时设置项 id */
export const SETTING_MOVE_SPEED = 'control.moveSpeed';
/** 血瓶绕路开关设置项 id */
export const SETTING_POTION_DETOUR = 'control.potionDetour';
/** 单击地图瞬移开关设置项 id */
export const SETTING_CLICK_TELEPORT = 'control.clickTeleport';
/** 按键设置子页 id */
export const SETTING_HOTKEY_PAGE = 'control.hotkey';
/** 自动存档撤回上限设置项 id */
export const SETTING_AUTOSAVE_LIMIT = 'system.autosaveLimit';
/** 录像路线折叠开关设置项 id */
export const SETTING_ROUTE_FOLDING = 'system.routeFolding';

/** 启用血瓶绕路时，给加血消耗/拾取道具格赋予的额外寻路代价 */
const POTION_DETOUR_COST = 1000;

/**
 * 将当前设置系统状态持久化到全局存储
 */
function persistSettings(state: IClientCore): void {
    if (!state.save.db) return;
    const saved = state.mainSettings.saveState(SaveCompression.NoCompression);
    void state.save.setGlobal(GLOBAL_SETTINGS_KEY, saved);
}

/**
 * 判断地图某格是否为会增加勇士生命值的拾取类血瓶道具（用于血瓶绕路代价函数）
 */
function isHpRestoreTile(state: IClientCore, block: ILayerLocation): boolean {
    const num = block.tile;
    if (num <= 0) return false;
    if (state.tileStore.getType(num) !== TileType.Item) return false;
    const raw = state.itemStore.getData(num);
    if (!raw || raw.category !== ItemCategory.Pick || !raw.effect?.attrEffect) {
        return false;
    }
    const isolated = state.hero.getIsolatedAttribute();
    const beforeHp = isolated.getBaseAttribute('hp');
    raw.effect.attrEffect(isolated, state.hero.location.map?.ratio ?? 1, raw);
    return isolated.getBaseAttribute('hp') > beforeHp;
}

/**
 * 根据设置开关应用或清除血瓶绕路寻路代价函数
 */
function applyPotionDetour(state: IClientCore, enabled: boolean): void {
    if (!enabled) {
        state.pathfinding.finder.useCostFunction(null);
        return;
    }
    state.pathfinding.finder.useCostFunction(block => {
        return isHpRestoreTile(state, block) ? POTION_DETOUR_COST : 1;
    });
}

/**
 * 应用画布抗锯齿 CSS 渲染模式
 */
function applyAntiAlias(state: IClientCore, enabled: boolean): void {
    const canvas = state.renderer.getCanvas?.();
    if (canvas && canvas.style) {
        canvas.style.imageRendering = enabled ? 'auto' : 'pixelated';
    }
}

/**
 * 初始化默认客户端设置项并绑定音频、操作、显示与系统行为
 * @param state 渲染端主对象
 */
export function initializeSettings(state: IClientCore): void {
    const settings = state.mainSettings;

    //#region 音频设置

    const bgmEnabled = defineBooleanSetting({
        id: SETTING_BGM_ENABLED,
        name: '背景音乐开关',
        description: '开启或关闭游戏背景音乐播放',
        defaultValue: true
    });
    bgmEnabled.addHook({
        onUpdateValue: value => {
            state.bgmPlayer.setEnabled(value);
            persistSettings(state);
        }
    });

    const bgmVolume = defineRangeSetting({
        id: SETTING_BGM_VOLUME,
        name: '背景音乐音量',
        description: '调整背景音乐的播放音量',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 1
    });
    bgmVolume.addHook({
        onUpdateValue: () => {
            applyEffectiveBgmVolume(state);
            persistSettings(state);
        }
    });

    const soundEnabled = defineBooleanSetting({
        id: SETTING_SOUND_ENABLED,
        name: '音效开关',
        description: '开启或关闭界面与游戏音效播放',
        defaultValue: true
    });
    soundEnabled.addHook({
        onUpdateValue: value => {
            state.soundPlayer.setEnabled(value);
            persistSettings(state);
        }
    });

    const soundVolume = defineRangeSetting({
        id: SETTING_SOUND_VOLUME,
        name: '音效音量',
        description: '调整界面与游戏音效的播放音量',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 1
    });
    soundVolume.addHook({
        onUpdateValue: () => {
            applyEffectiveSoundVolume(state);
            persistSettings(state);
        }
    });

    //#endregion

    //#region 操作设置

    const hotkeyPage = defineSubPageSetting({
        id: SETTING_HOTKEY_PAGE,
        name: '按键设置',
        description: '查看并自定义游戏与界面快捷键',
        defaultValue: void 0,
        page: HotkeySettingsUI,
        props: {}
    });

    const moveSpeed = defineRangeSetting({
        id: SETTING_MOVE_SPEED,
        name: '移动步时',
        description: '调整勇士每走一格的耗时（毫秒），越小移动越快',
        min: 40,
        max: 200,
        step: 10,
        defaultValue: 100
    });
    moveSpeed.addHook({
        onUpdateValue: value => {
            if (state.hero?.location?.mover) {
                state.hero.location.mover.speed(value);
            }
            persistSettings(state);
        }
    });

    const potionDetour = defineBooleanSetting({
        id: SETTING_POTION_DETOUR,
        name: '血瓶绕路',
        description: '开启后自动寻路将优先避开加血类血瓶，除非终点本身是血瓶',
        defaultValue: false
    });
    potionDetour.addHook({
        onUpdateValue: value => {
            applyPotionDetour(state, value);
            persistSettings(state);
        }
    });

    const clickTeleport = defineBooleanSetting({
        id: SETTING_CLICK_TELEPORT,
        name: '单击瞬移',
        description: '开启后点击远处可达格子允许触发自动瞬移，关闭后仅逐步寻路',
        defaultValue: true
    });
    clickTeleport.addHook({
        onUpdateValue: value => {
            ignoreCurrentReplaySafety();
            state.flags.setFieldValue('enableTeleport', value);
            persistSettings(state);
        }
    });

    //#endregion

    //#region 显示与特效设置

    const renderDivider = defineNumberSetting({
        id: SETTING_RENDER_DIVIDER,
        name: '渲染分频',
        description: '降低帧率以节省性能，1 为满帧，越大帧率越低',
        min: 1,
        max: 4,
        defaultValue: 1
    });
    renderDivider.addHook({
        onUpdateValue: value => {
            state.excitationDivider.setDivider(Math.max(1, Math.round(value)));
            persistSettings(state);
        }
    });

    const floorChangeTime = defineRangeSetting({
        id: SETTING_FLOOR_CHANGE_TIME,
        name: '切层过渡时长',
        description: '上下楼黑屏与楼层标题淡入淡出时长（毫秒），0 为关闭过渡',
        min: 0,
        max: 800,
        step: 50,
        defaultValue: 500
    });
    floorChangeTime.addHook({
        onUpdateValue: () => {
            persistSettings(state);
        }
    });

    const antiAlias = defineBooleanSetting({
        id: SETTING_ANTI_ALIAS,
        name: '画面抗锯齿',
        description: '开启平滑插值缩放；关闭时采用清晰像素风邻近采样',
        defaultValue: false
    });
    antiAlias.addHook({
        onUpdateValue: value => {
            applyAntiAlias(state, value);
            persistSettings(state);
        }
    });

    const weatherEnabled = defineBooleanSetting({
        id: SETTING_WEATHER_ENABLED,
        name: '天气后处理特效',
        description: '开启或关闭雨雪云雾等 WebGL2 后处理天气效果（关闭可省电）',
        defaultValue: true
    });
    weatherEnabled.addHook({
        onUpdateValue: value => {
            state.weather.setEnabled(value);
            persistSettings(state);
        }
    });

    const screenEffectEnabled = defineBooleanSetting({
        id: SETTING_SCREEN_EFFECT_ENABLED,
        name: '闪屏与震动特效',
        description: '关闭后屏蔽画面剧烈闪屏与震动效果，提升视觉舒适度',
        defaultValue: true
    });
    screenEffectEnabled.addHook({
        onUpdateValue: value => {
            const plugin = state.getClientPlugin<IMainClientPlugin>(
                MAIN_CLIENT_PLUGIN_ID
            );
            plugin?.plugin.screenEffect.setEffectsEnabled(value);
            persistSettings(state);
        }
    });

    const displayEnemyDamage = defineBooleanSetting({
        id: SETTING_DISPLAY_ENEMY_DAMAGE,
        name: '显示怪物伤害',
        description: '在地图上的怪物左下角显示战斗伤害数值',
        defaultValue: true
    });
    displayEnemyDamage.addHook({
        onUpdateValue: () => {
            persistSettings(state);
        }
    });

    const displayCritical = defineBooleanSetting({
        id: SETTING_DISPLAY_CRITICAL,
        name: '显示临界值',
        description: '在地图上的怪物伤害上方显示下一临界所需攻击力',
        defaultValue: true
    });
    displayCritical.addHook({
        onUpdateValue: () => {
            persistSettings(state);
        }
    });

    const displayExtraDamage = defineNumberSetting({
        id: SETTING_DISPLAY_EXTRA_DAMAGE,
        name: '地图伤害显伤模式',
        description:
            '0 为隐藏，1 为仅显示伤害数值，2 为显示类型简标与伤害数值（域/夹/激/阻/血）',
        min: 0,
        max: 2,
        defaultValue: 2
    });
    displayExtraDamage.addHook({
        onUpdateValue: () => {
            persistSettings(state);
        }
    });

    const displayItemDetail = defineBooleanSetting({
        id: SETTING_DISPLAY_ITEM_DETAIL,
        name: '宝石血瓶显伤',
        description: '在地图上显示宝石、血瓶与装备增加的属性数值',
        defaultValue: true
    });
    displayItemDetail.addHook({
        onUpdateValue: () => {
            persistSettings(state);
        }
    });

    const defDamageByRatio = defineBooleanSetting({
        id: SETTING_DEF_DAMAGE_BY_RATIO,
        name: '手册按楼层倍率算防',
        description:
            '开启后怪物手册按当前楼层倍率计算防御减伤（ratio 防）；关闭则固定按 1 防计算',
        defaultValue: false
    });
    defDamageByRatio.addHook({
        onUpdateValue: () => {
            persistSettings(state);
        }
    });

    //#endregion

    //#region 系统设置

    const autosaveLimit = defineNumberSetting({
        id: SETTING_AUTOSAVE_LIMIT,
        name: '撤回步数上限',
        description: '内存中最多保留多少步自动存档用于撤回与重做（10 到 200）',
        min: 10,
        max: 200,
        defaultValue: 50
    });
    autosaveLimit.addHook({
        onUpdateValue: value => {
            const clamped = Math.max(10, Math.min(200, Math.round(value)));
            state.save.config({ autosaveStackSize: clamped });
            setReplayRewindMaxSize(state, clamped);
            persistSettings(state);
        }
    });

    const routeFolding = defineBooleanSetting({
        id: SETTING_ROUTE_FOLDING,
        name: '录像路线折叠',
        description: '开启后自动折叠相邻且无任何副作用的来回空走录像步',
        defaultValue: false
    });
    routeFolding.addHook({
        onUpdateValue: value => {
            ignoreCurrentReplaySafety();
            state.flags.setFieldValue('enableRouteFolding', value);
            persistSettings(state);
        }
    });

    //#endregion

    settings.setGroup('audio', '音频设置', [
        bgmEnabled,
        bgmVolume,
        soundEnabled,
        soundVolume
    ]);
    settings.setGroup('control', '操作设置', [
        hotkeyPage,
        moveSpeed,
        potionDetour,
        clickTeleport
    ]);
    settings.setGroup('display', '显示与特效', [
        renderDivider,
        floorChangeTime,
        antiAlias,
        weatherEnabled,
        screenEffectEnabled,
        displayEnemyDamage,
        displayCritical,
        displayExtraDamage,
        displayItemDetail,
        defDamageByRatio
    ]);
    settings.setGroup('system', '系统设置', [autosaveLimit, routeFolding]);
}
