import { BuiltInFunction } from '@motajs/anon-tokyo';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import { isNil } from 'lodash-es';
import {
    getPossibleLayer,
    IAnimateSetBlockEventParam,
    runEventTask
} from '@/data/event';
import { IBlockTransitionController } from '../effect';
import { clientLogger } from '../logger';

/**
 * 渲染端图块渐变过渡事件（覆写数据端无头 `animateSetBlock`）：
 * 委托 `BlockTransitionController` 在统一游戏时钟上执行淡入、淡出或交叉切换，录像回放时自动跳过过渡。
 */
export class ClientEventAnimateSetBlock implements BuiltInFunction<
    IAnimateSetBlockEventParam,
    IBlockEventEnv
> {
    name: string = 'animateSetBlock';

    constructor(
        private readonly state: IClientCore,
        private readonly blockTransition: IBlockTransitionController
    ) {}

    func(param: IAnimateSetBlockEventParam, env: IBlockEventEnv) {
        const layer = getPossibleLayer(env, param.floorId, param.layer);
        if (!layer || !layer.inMap(param.x, param.y)) return;

        const num =
            param.tile === 0 || param.tile === ''
                ? 0
                : env.state.tileStore.num(param.tile);
        if (isNil(num)) {
            clientLogger.warn(2, String(param.tile));
            return;
        }

        const replaying =
            this.state.replaySystem.replaying ||
            Boolean(this.state.replaySystem.sandbox?.playing);
        const duration = replaying ? 0 : (param.time ?? 500);

        const task = this.blockTransition.animateSetBlock(
            layer,
            param.x,
            param.y,
            num,
            duration
        );
        if (duration <= 0) return;

        return runEventTask(env, task, param.async, () => {
            this.blockTransition.stopBlock(layer, param.x, param.y, true);
        });
    }
}
