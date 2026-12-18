import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import { clamp } from 'lodash-es';
import { Ref, ref } from 'vue';
import { IScreenEffectController, VibrateDirection } from './types';

interface ICurtainTask {
    /** 起始不透明度 */
    readonly startAlpha: number;
    /** 目标不透明度 */
    readonly targetAlpha: number;
    /** 起始时间戳（毫秒），首次激励时初始化 */
    startTime: number;
    /** 持续时长（毫秒） */
    readonly duration: number;
    /** 结束回调 */
    readonly resolve: () => void;
}

interface IFlashTask {
    /** 峰值不透明度 */
    readonly peakAlpha: number;
    /** 单次闪屏时长（毫秒） */
    readonly cycleDuration: number;
    /** 总次数 */
    readonly times: number;
    /** 起始时间戳（毫秒） */
    startTime: number;
    /** 结束回调 */
    readonly resolve: () => void;
}

interface IVibrateTask {
    /** 震动幅度（像素） */
    readonly intensity: number;
    /** 震动方向 */
    readonly direction: VibrateDirection;
    /** 持续时长（毫秒） */
    readonly duration: number;
    /** 起始时间戳（毫秒） */
    startTime: number;
    /** 结束回调 */
    readonly resolve: () => void;
}

export class ScreenEffectController
    implements IScreenEffectController, IExcitable<number>
{
    readonly curtainColor: Ref<string> = ref('#000000');
    readonly curtainAlpha: Ref<number> = ref(0);
    readonly flashColor: Ref<string> = ref('#ffffff');
    readonly flashAlpha: Ref<number> = ref(0);
    readonly vibrateOffsetX: Ref<number> = ref(0);
    readonly vibrateOffsetY: Ref<number> = ref(0);

    /** 激励源绑定控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 当前进行中的幕布过渡任务 */
    private curtainTask: ICurtainTask | null = null;
    /** 当前进行中的闪屏任务 */
    private flashTask: IFlashTask | null = null;
    /** 当前进行中的震屏任务 */
    private vibrateTask: IVibrateTask | null = null;

    constructor(excitation: IExcitation<number>) {
        this.excitationController = excitation.add(this);
    }

    private tickCurtain(time: number): void {
        const task = this.curtainTask;
        if (!task) return;
        if (task.startTime < 0) {
            task.startTime = time;
        }
        const elapsed = time - task.startTime;
        const progress = clamp(elapsed / task.duration, 0, 1);
        this.curtainAlpha.value =
            task.startAlpha + (task.targetAlpha - task.startAlpha) * progress;
        if (progress >= 1) {
            this.curtainTask = null;
            task.resolve();
        }
    }

    private tickFlash(time: number): void {
        const task = this.flashTask;
        if (!task) return;
        if (task.startTime < 0) {
            task.startTime = time;
        }
        const elapsed = time - task.startTime;
        const total = task.cycleDuration * task.times;
        if (elapsed >= total) {
            this.flashAlpha.value = 0;
            this.flashTask = null;
            task.resolve();
            return;
        }
        const cycleProgress =
            (elapsed % task.cycleDuration) / task.cycleDuration;
        // 前半周期淡入至峰值，后半周期淡出归零
        const wave =
            cycleProgress < 0.5 ? cycleProgress * 2 : (1 - cycleProgress) * 2;
        this.flashAlpha.value = task.peakAlpha * wave;
    }

    private tickVibrate(time: number): void {
        const task = this.vibrateTask;
        if (!task) return;
        if (task.startTime < 0) {
            task.startTime = time;
        }
        const elapsed = time - task.startTime;
        if (elapsed >= task.duration) {
            this.vibrateOffsetX.value = 0;
            this.vibrateOffsetY.value = 0;
            this.vibrateTask = null;
            task.resolve();
            return;
        }
        const decay = 1 - elapsed / task.duration;
        const amp = task.intensity * decay;
        const angle = elapsed * 0.08;
        const ox = Math.sin(angle) * amp;
        const oy = Math.cos(angle * 1.37) * amp;

        if (task.direction === VibrateDirection.Horizontal) {
            this.vibrateOffsetX.value = ox;
            this.vibrateOffsetY.value = 0;
        } else if (task.direction === VibrateDirection.Vertical) {
            this.vibrateOffsetX.value = 0;
            this.vibrateOffsetY.value = oy;
        } else {
            this.vibrateOffsetX.value = ox;
            this.vibrateOffsetY.value = oy;
        }
    }

    excited(payload: number): void {
        this.tickCurtain(payload);
        this.tickFlash(payload);
        this.tickVibrate(payload);
    }

    setCurtain(color: string, alpha: number, time: number = 0): Promise<void> {
        this.stopCurtain();
        const targetAlpha = clamp(alpha, 0, 1);
        this.curtainColor.value = color;

        if (time <= 0) {
            this.curtainAlpha.value = targetAlpha;
            return Promise.resolve();
        }

        const startAlpha = this.curtainAlpha.value;
        return new Promise<void>(resolve => {
            this.curtainTask = {
                startAlpha,
                targetAlpha,
                startTime: -1,
                duration: time,
                resolve
            };
        });
    }

    stopCurtain(): void {
        if (!this.curtainTask) return;
        const task = this.curtainTask;
        this.curtainTask = null;
        task.resolve();
    }

    screenFlash(
        color: string,
        alpha: number,
        time: number,
        times: number = 1
    ): Promise<void> {
        this.stopFlash();
        const peakAlpha = clamp(alpha, 0, 1);
        const count = Math.max(1, Math.floor(times));
        this.flashColor.value = color;

        if (time <= 0 || peakAlpha <= 0) {
            this.flashAlpha.value = 0;
            return Promise.resolve();
        }

        return new Promise<void>(resolve => {
            this.flashTask = {
                peakAlpha,
                cycleDuration: time,
                times: count,
                startTime: -1,
                resolve
            };
        });
    }

    stopFlash(): void {
        this.flashAlpha.value = 0;
        if (!this.flashTask) return;
        const task = this.flashTask;
        this.flashTask = null;
        task.resolve();
    }

    vibrate(
        time: number,
        intensity: number = 4,
        direction: VibrateDirection = VibrateDirection.Both
    ): Promise<void> {
        this.stopVibrate();
        if (time <= 0 || intensity <= 0) {
            return Promise.resolve();
        }

        return new Promise<void>(resolve => {
            this.vibrateTask = {
                intensity,
                direction,
                duration: time,
                startTime: -1,
                resolve
            };
        });
    }

    stopVibrate(): void {
        this.vibrateOffsetX.value = 0;
        this.vibrateOffsetY.value = 0;
        if (!this.vibrateTask) return;
        const task = this.vibrateTask;
        this.vibrateTask = null;
        task.resolve();
    }

    reset(): void {
        this.stopCurtain();
        this.curtainAlpha.value = 0;
        this.stopFlash();
        this.stopVibrate();
    }

    destroy(): void {
        this.reset();
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
    }
}
