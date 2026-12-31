import { IMotaDataLoader, IMotaDataLoaderHooks } from '@user/data-state';
import { IClientConfig } from '../common';
import { clientModulesLogger } from '../logger';

export class RenderLoaderHooks implements IMotaDataLoaderHooks {
    onCoreConfigLoaded?(loader: IMotaDataLoader): Promise<void> {
        const client = loader.getConfig<IClientConfig>('client');
        if (!client) {
            clientModulesLogger.error(1, 'Client');
            return Promise.resolve();
        }

        const content = client.content;
        loader.addExtraConfig('texture-list', content.textureListDir);
        loader.addExtraConfig('audio-list', content.audioListDir);
        loader.addExtraConfig('animation-list', content.animationListDir);
        loader.addExtraConfig('font-list', content.fontListDir);
        const defaults = content.defaults;
        loader.addExtraConfig('texture-default', defaults.textureDefault);
        loader.addExtraConfig('audio-default', defaults.audioDefault);
        loader.addExtraConfig('animation-default', defaults.animationDefault);
        loader.addExtraConfig('font-default', defaults.fontDefault);

        return Promise.resolve();
    }
}
