import {
    defineBooleanSetting,
    defineNumberSetting,
    defineRangeSetting,
    defineSubPageSetting
} from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { SaveCompression } from '@user/data-common';
import { HotkeySettingsUI } from '../ui/hotkey';

/** 全局设置项持久化键名 */
export const GLOBAL_SETTINGS_KEY = '@system/settings';
/** 背景音乐开关设置项 id */
export const SETTING_BGM_ENABLED = 'audio.bgmEnabled';
/** 背景音乐音量设置项 id */
export const SETTING_BGM_VOLUME = 'audio.bgmVolume';
/** 音效开关设置项 id */
export const SETTING_SOUND_ENABLED = 'audio.soundEnabled';
/** 音效音量设置项 id */
export const SETTING_SOUND_VOLUME = 'audio.soundVolume';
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
/** 按键设置子页 id */
export const SETTING_HOTKEY_PAGE = 'control.hotkey';

/**
 * 将当前设置系统状态持久化到全局存储
 */
function persistSettings(state: IClientCore): void {
    if (!state.save.db) return;
    const saved = state.mainSettings.saveState(SaveCompression.NoCompression);
    void state.save.setGlobal(GLOBAL_SETTINGS_KEY, saved);
}

/**
 * 初始化默认客户端设置项并绑定音频与渲染分频行为
 * @param state 渲染端主对象
 */
export function initializeSettings(state: IClientCore): void {
    const settings = state.mainSettings;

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
        onUpdateValue: value => {
            state.bgmPlayer.setVolume(value);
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
        onUpdateValue: value => {
            state.soundPlayer.setVolume(value);
            persistSettings(state);
        }
    });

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

    const displayExtraDamage = defineBooleanSetting({
        id: SETTING_DISPLAY_EXTRA_DAMAGE,
        name: '显示地图伤害',
        description: '在地图格子中央显示领域、激光、夹击、阻击与捕捉等伤害提示',
        defaultValue: true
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

    const hotkeyPage = defineSubPageSetting({
        id: SETTING_HOTKEY_PAGE,
        name: '按键设置',
        description: '查看并自定义游戏与界面快捷键',
        defaultValue: void 0,
        page: HotkeySettingsUI,
        props: {}
    });

    settings.setGroup('audio', '音频设置', [
        bgmEnabled,
        bgmVolume,
        soundEnabled,
        soundVolume
    ]);
    settings.setGroup('control', '操作与显示', [
        hotkeyPage,
        renderDivider,
        displayEnemyDamage,
        displayCritical,
        displayExtraDamage,
        displayItemDetail
    ]);
}
