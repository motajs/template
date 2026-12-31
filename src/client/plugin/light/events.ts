import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IBlockEventEnv } from '@user/data-system';
import {
    IAddLightEventParam,
    IClearLightsEventParam,
    IClientLightController,
    IModifyLightEventParam,
    IRemoveLightEventParam,
    ISetLightAmbientEventParam
} from './types';

/** 设置指定楼层的环境暗幕、浸墙深度与柔化模糊半径 */
export class EventSetLightAmbient implements BuiltInFunction<
    ISetLightAmbientEventParam,
    IBlockEventEnv
> {
    name: string = 'setLightAmbient';

    constructor(private readonly light: IClientLightController) {}

    func(param: ISetLightAmbientEventParam, env: IBlockEventEnv) {
        const task = this.light.setAmbient(param.color, {
            floorId: param.floorId,
            enabled: param.enabled,
            immerse: param.immerse,
            blur: param.blur,
            time: param.time
        });
        if (param.async) {
            env.system.asyncManager.track(task);
            return;
        }
        return task;
    }
}

/** 在指定楼层或跨层全局添加（或覆盖）一个点光源 */
export class EventAddLight implements BuiltInFunction<
    IAddLightEventParam,
    IBlockEventEnv
> {
    name: string = 'addLight';

    constructor(private readonly light: IClientLightController) {}

    func(param: IAddLightEventParam) {
        this.light.addLight(param, param.floorId);
    }
}

/** 修改指定 id 的点光源参数，支持平滑渐变过渡 */
export class EventModifyLight implements BuiltInFunction<
    IModifyLightEventParam,
    IBlockEventEnv
> {
    name: string = 'modifyLight';

    constructor(private readonly light: IClientLightController) {}

    func(param: IModifyLightEventParam, env: IBlockEventEnv) {
        const task = this.light.modifyLight(param.id, param, {
            floorId: param.floorId,
            time: param.time
        });
        if (param.async) {
            env.system.asyncManager.track(task);
            return;
        }
        return task;
    }
}

/** 移除指定 id 的点光源 */
export class EventRemoveLight implements BuiltInFunction<
    IRemoveLightEventParam,
    IBlockEventEnv
> {
    name: string = 'removeLight';

    constructor(private readonly light: IClientLightController) {}

    func(param: IRemoveLightEventParam) {
        return this.light.removeLight(param.id, param.floorId);
    }
}

/** 清空指定楼层光源并可选关闭该层光照或清空全局光源 */
export class EventClearLights implements BuiltInFunction<
    IClearLightsEventParam,
    IBlockEventEnv
> {
    name: string = 'clearLights';

    constructor(private readonly light: IClientLightController) {}

    func(param: IClearLightsEventParam = {}) {
        this.light.clearLights(
            param.floorId,
            param.disable ?? true,
            param.includeGlobal ?? false
        );
    }
}
