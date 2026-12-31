import { IClientCore } from '@user/client-modules';
import { IDataMainPlugin, MAIN_DATA_PLUGIN_ID } from '@/data';
import { ClientLightController } from './controller';
import {
    EventAddLight,
    EventClearLights,
    EventModifyLight,
    EventRemoveLight,
    EventSetLightAmbient
} from './events';
import { MapLightPostEffect } from './postEffect';
import {
    CLIENT_LIGHT_PLUGIN_ID,
    IClientLightController,
    IClientLightPlugin
} from './types';

/**
 * 光照后处理在 MapRenderer 后处理链中的优先级（数值越大越先执行）：
 * 置于天气（fog=130, rain=100, snow=90）之前，使雨雪云雾自然叠加在光照之上。
 */
const LIGHT_POST_EFFECT_PRIORITY = 200;

export class ClientLightPlugin implements IClientLightPlugin {
    id: string = CLIENT_LIGHT_PLUGIN_ID;
    clientDeps: readonly string[] = [];
    dataDeps: readonly string[] = [];

    light!: IClientLightController;

    private controller!: ClientLightController;
    private postEffect!: MapLightPostEffect;

    awake(state: IClientCore): void {
        this.postEffect = new MapLightPostEffect(state.mainMapRenderer);
        this.controller = new ClientLightController(state, this.postEffect);
        this.light = this.controller;

        // 动态向事件解释器注册 5 条光照内建指令
        state.eventSystem.executor.interpreter.registerBuiltInFunctions([
            new EventSetLightAmbient(this.controller),
            new EventAddLight(this.controller),
            new EventModifyLight(this.controller),
            new EventRemoveLight(this.controller),
            new EventClearLights(this.controller)
        ]);

        state.addSaveableContent('client-light', this.controller);
    }

    async initialize(): Promise<void> {}

    async afterLoad(state: IClientCore): Promise<void> {
        if (!state.verifyMode) {
            state.mainMapRenderer.addPostEffect(
                this.postEffect,
                LIGHT_POST_EFFECT_PRIORITY
            );
        }
        this.controller.init();

        const dataPlugin =
            state.getDataPlugin<IDataMainPlugin>(MAIN_DATA_PLUGIN_ID);
        if (dataPlugin) {
            dataPlugin.plugin.reseter.addResetHook(() => {
                this.controller.reset();
            });
        }
    }
}
