import './styles.less';
import { WebLoadStarter } from '@motajs/loader';
import { logReplaySafetyDetail } from '@user/data-common';
import { createClientCore } from './client/entry';
import { IClientCore } from '@user/client-modules';
import { LoadSceneUI } from './client/ui/load';

declare global {
    interface Window {
        mainClient: IClientCore;
        logReplaySafetyDetail: typeof logReplaySafetyDetail;
    }
}

const client = createClientCore(new WebLoadStarter());

// 游戏副作用启动
window.mainClient = client;
window.logReplaySafetyDetail = logReplaySafetyDetail;
client.sceneController.open(LoadSceneUI, {});

if (import.meta.env.DEV) {
    void import('./dev/hotReload').then(mod => {
        mod.attachDevHotReload(client);
    });
}
