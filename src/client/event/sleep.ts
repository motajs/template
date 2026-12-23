import { BuiltInFunction } from '@motajs/anon-tokyo';
import { KeyCode } from '@motajs/system';
import { IClientCore } from '@user/client-modules';
import { IBlockEventEnv } from '@user/data-system';
import { ISleepEventParam } from '@/data/event';

/**
 * 渲染端延时事件（覆写数据端无头 `sleep`）：
 * 在原有验证模式跳过、回放倍速缩短与后台异步取消的基础上，支持按住或按下 Ctrl 快进跳过（`noSkip: true` 除外）
 */
export class ClientEventSleep implements BuiltInFunction<
    ISleepEventParam,
    IBlockEventEnv
> {
    name: string = 'sleep';

    constructor(private readonly state: IClientCore) {}

    func(param: ISleepEventParam, env: IBlockEventEnv) {
        if (this.state.verifyMode) {
            return;
        }
        if (
            !param.noSkip &&
            this.state.hotkey.system.holding.includes(KeyCode.Ctrl)
        ) {
            return;
        }
        const rawDuration = Math.max(0, param.time);
        const sandbox = this.state.replaySystem.sandbox;
        const speed =
            sandbox && sandbox.playing && sandbox.speed > 0 ? sandbox.speed : 1;
        const duration = rawDuration / speed;
        if (duration <= 0) {
            return;
        }

        let timer: ReturnType<typeof setTimeout> | null = null;
        let finish: (() => void) | null = null;
        let onKeyDown: ((ev: KeyboardEvent) => void) | null = null;

        const task = new Promise<void>(resolve => {
            finish = () => {
                if (timer !== null) {
                    clearTimeout(timer);
                    timer = null;
                }
                if (onKeyDown) {
                    window.removeEventListener('keydown', onKeyDown);
                    onKeyDown = null;
                }
                resolve();
            };
            if (!param.noSkip) {
                onKeyDown = (ev: KeyboardEvent) => {
                    if (ev.key === 'Control') {
                        finish?.();
                    }
                };
                window.addEventListener('keydown', onKeyDown);
            }
            timer = setTimeout(() => {
                timer = null;
                if (onKeyDown) {
                    window.removeEventListener('keydown', onKeyDown);
                    onKeyDown = null;
                }
                resolve();
            }, duration);
        });

        if (param.async) {
            env.system.asyncManager.track(task, () => {
                finish?.();
            });
            return;
        }
        return task;
    }
}
