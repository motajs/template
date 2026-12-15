import { logger } from '@motajs/common';
import {
    IClientCore,
    IClientCoreConfig,
    IClientPluginDefine,
    RenderLoaderHooks
} from '@user/client-modules';
import { ICoreStateCoreConfig } from '@user/data-state';
import { ExcitationVariator } from '@motajs/animate';
import { SaveCompression } from '@user/data-common';
import { IClientHotkeySave } from '@user/client-base';
import {
    DEBUG_VARIATOR,
    VARIATOR_DEBUG_SPEED,
    DEBUG_DIVIDER,
    DIVIDER_DEBUG_DIVIDER
} from './constant';
import { ClientLoaderHook, IClientLoaderHook } from './loader';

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
    }

    async initialize(): Promise<void> {}

    async afterLoad(state: IClientCore): Promise<void> {
        const core = state.loader.getConfig<ICoreStateCoreConfig>('core');
        const client = state.loader.getConfig<IClientCoreConfig>('client');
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

        // 绑定主地图门渲染器与勇士渲染器，并跟随勇士切层同步切换门渲染器绑定图层
        const initFloor = state.hero.location.floor;
        state.doorRenderer.bindLayer(initFloor ? initFloor.eventLayer : null);
        state.heroRenderer.bindHero(state.hero.location);
        state.hero.location.addHook({
            onSetFloor: map => {
                state.doorRenderer.bindLayer(map ? map.eventLayer : null);
            }
        });
    }
}
