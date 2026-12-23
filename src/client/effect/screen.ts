import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import { clamp } from 'lodash-es';
import { Ref, ref, shallowRef } from 'vue';
import {
    IScreenEffectController,
    IScreenEffectSave,
    IScreenLightConfig,
    VibrateDirection
} from './types';

type RgbaTuple = readonly [r: number, g: number, b: number, a: number];

interface ICurtainTask {
    /** 起始颜色 RGBA */
    readonly start: RgbaTuple;
    /** 目标颜色 RGBA */
    readonly target: RgbaTuple;
    /** 起始时间戳（毫秒），首次激励时初始化 */
    startTime: number;
    /** 持续时长（毫秒） */
    readonly duration: number;
    /** 结束回调 */
    readonly resolve: () => void;
}

/**
 * 解析常见 CSS 颜色字符串为 `[r, g, b, a]`（支持 `#rgb`/`#rgba`/`#rrggbb`/`#rrggbbaa`/`rgb`/`rgba`/`transparent`/空串）
 */
function parseRgbaColor(raw: string): RgbaTuple | null {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || trimmed === 'transparent') {
        return [0, 0, 0, 0];
    }
    if (trimmed.startsWith('#')) {
        const hex = trimmed.slice(1);
        if (hex.length === 3 || hex.length === 4) {
            const r = parseInt(hex[0] + hex[0], 16);
            const g = parseInt(hex[1] + hex[1], 16);
            const b = parseInt(hex[2] + hex[2], 16);
            const a =
                hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
            return [r, g, b, a];
        }
        if (hex.length === 6 || hex.length === 8) {
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            const a =
                hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
            return [r, g, b, a];
        }
        return null;
    }
    const rgbMatch =
        /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(
            trimmed
        );
    if (rgbMatch) {
        const r = clamp(Number(rgbMatch[1]), 0, 255);
        const g = clamp(Number(rgbMatch[2]), 0, 255);
        const b = clamp(Number(rgbMatch[3]), 0, 255);
        const a =
            rgbMatch[4] !== undefined ? clamp(Number(rgbMatch[4]), 0, 1) : 1;
        return [r, g, b, a];
    }
    return null;
}

/**
 * 将 RGBA 格式化为 CSS 颜色字符串；透明度归零时返回空字符串以隐藏幕布
 */
function formatRgbaColor(rgba: RgbaTuple): string {
    if (rgba[3] <= 0) return '';
    const r = Math.round(rgba[0]);
    const g = Math.round(rgba[1]);
    const b = Math.round(rgba[2]);
    const a = Number(clamp(rgba[3], 0, 1).toFixed(4));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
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

const enum FloorTransitionPhase {
    Full,
    FadeIn,
    FadeOut
}

interface IFloorTransitionTask {
    /** 起始时间戳（毫秒） */
    startTime: number;
    /** 阶段或总时长（毫秒） */
    readonly duration: number;
    /** 过渡阶段类型 */
    readonly phase: FloorTransitionPhase;
    /** 结束回调 */
    readonly resolve: () => void;
}

export class ScreenEffectController
    implements IScreenEffectController, IExcitable<number>
{
    readonly curtainColor: Ref<string> = ref('');
    readonly flashColor: Ref<string> = ref('#ffffff');
    readonly flashAlpha: Ref<number> = ref(0);
    readonly vibrateOffsetX: Ref<number> = ref(0);
    readonly vibrateOffsetY: Ref<number> = ref(0);
    readonly floorTransitionTitle: Ref<string> = ref('');
    readonly floorTransitionAlpha: Ref<number> = ref(0);
    readonly light: Ref<IScreenLightConfig | null> = shallowRef(null);

    /** 是否启用闪屏与震动特效 */
    private effectsEnabled: boolean = true;
    /** 当前幕布是否在切层时保持 */
    private keepCurtain: boolean = false;

    get curtainKeep(): boolean {
        return this.keepCurtain;
    }

    /** 当前幕布 RGBA 状态（用于平滑插值起点） */
    private curtainRgba: RgbaTuple = [0, 0, 0, 0];
    /** 激励源绑定控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 当前进行中的幕布过渡任务 */
    private curtainTask: ICurtainTask | null = null;
    /** 当前进行中的闪屏任务 */
    private flashTask: IFlashTask | null = null;
    /** 当前进行中的震屏任务 */
    private vibrateTask: IVibrateTask | null = null;
    /** 当前进行中的切层过渡任务 */
    private floorTransitionTask: IFloorTransitionTask | null = null;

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
        const cur: RgbaTuple = [
            task.start[0] + (task.target[0] - task.start[0]) * progress,
            task.start[1] + (task.target[1] - task.start[1]) * progress,
            task.start[2] + (task.target[2] - task.start[2]) * progress,
            task.start[3] + (task.target[3] - task.start[3]) * progress
        ];
        this.curtainRgba = cur;
        this.curtainColor.value = formatRgbaColor(cur);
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

    private tickFloorTransition(time: number): void {
        const task = this.floorTransitionTask;
        if (!task) return;
        if (task.startTime < 0) {
            task.startTime = time;
        }
        const elapsed = time - task.startTime;
        if (task.phase === FloorTransitionPhase.FadeIn) {
            const fadeInDuration = task.duration * 0.24;
            if (elapsed >= fadeInDuration) {
                this.floorTransitionAlpha.value = 1;
                this.floorTransitionTask = null;
                task.resolve();
                return;
            }
            this.floorTransitionAlpha.value = elapsed / fadeInDuration;
            return;
        }
        if (task.phase === FloorTransitionPhase.FadeOut) {
            const holdDuration = task.duration * 0.32;
            const fadeOutDuration = task.duration * 0.44;
            const totalDuration = holdDuration + fadeOutDuration;
            if (elapsed >= totalDuration) {
                this.floorTransitionAlpha.value = 0;
                this.floorTransitionTask = null;
                task.resolve();
                return;
            }
            if (elapsed < holdDuration) {
                this.floorTransitionAlpha.value = 1;
            } else {
                this.floorTransitionAlpha.value =
                    1 - (elapsed - holdDuration) / fadeOutDuration;
            }
            return;
        }
        if (elapsed >= task.duration) {
            this.floorTransitionAlpha.value = 0;
            this.floorTransitionTask = null;
            task.resolve();
            return;
        }
        const ratio = elapsed / task.duration;
        // 前 24% 淡入至不透明，中间 32% 停留展示楼层标题，后 44% 淡出
        if (ratio < 0.24) {
            this.floorTransitionAlpha.value = ratio / 0.24;
        } else if (ratio < 0.56) {
            this.floorTransitionAlpha.value = 1;
        } else {
            this.floorTransitionAlpha.value = 1 - (ratio - 0.56) / 0.44;
        }
    }

    excited(payload: number): void {
        this.tickCurtain(payload);
        this.tickFlash(payload);
        this.tickVibrate(payload);
        this.tickFloorTransition(payload);
    }

    setCurtain(
        color: string = '',
        time: number = 0,
        keep?: boolean
    ): Promise<void> {
        this.stopCurtain();
        const parsed = parseRgbaColor(color);
        const isClearing =
            parsed !== null ? parsed[3] <= 0 : color.trim().length === 0;
        if (isClearing) {
            this.keepCurtain = false;
        } else if (keep !== undefined) {
            this.keepCurtain = keep;
        }

        if (time <= 0 || !parsed) {
            if (parsed) {
                this.curtainRgba = parsed;
                this.curtainColor.value = formatRgbaColor(parsed);
            } else {
                this.curtainRgba = [0, 0, 0, 1];
                this.curtainColor.value = color.trim();
            }
            return Promise.resolve();
        }

        // 从全透明淡入目标颜色时，沿用目标 RGB 仅渐变透明度，避免出现灰黑色过渡边
        const start: RgbaTuple =
            this.curtainRgba[3] <= 0
                ? [parsed[0], parsed[1], parsed[2], 0]
                : this.curtainRgba;
        // 淡出至全透明时，保持当前 RGB 仅渐变透明度
        const target: RgbaTuple =
            parsed[3] <= 0 ? [start[0], start[1], start[2], 0] : parsed;

        return new Promise<void>(resolve => {
            this.curtainTask = {
                start,
                target,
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

    setEffectsEnabled(enabled: boolean): void {
        this.effectsEnabled = enabled;
        if (!enabled) {
            this.stopFlash();
            this.stopVibrate();
        }
    }

    drawLight(config: IScreenLightConfig | null): void {
        this.light.value = config
            ? {
                  ...config,
                  extraLights: config.extraLights
                      ? config.extraLights.map(p => ({ ...p }))
                      : void 0
              }
            : null;
    }

    clearLight(): void {
        this.light.value = null;
    }

    screenFlash(
        color: string,
        alpha: number,
        time: number,
        times: number = 1
    ): Promise<void> {
        this.stopFlash();
        if (!this.effectsEnabled) {
            return Promise.resolve();
        }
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
        if (!this.effectsEnabled || time <= 0 || intensity <= 0) {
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

    playFloorTransition(title: string, duration: number = 500): Promise<void> {
        this.stopFloorTransition();
        this.floorTransitionTitle.value = title;
        if (duration <= 0) {
            this.floorTransitionAlpha.value = 0;
            return Promise.resolve();
        }
        this.floorTransitionAlpha.value = 0;
        return new Promise<void>(resolve => {
            this.floorTransitionTask = {
                startTime: -1,
                duration,
                phase: FloorTransitionPhase.Full,
                resolve
            };
        });
    }

    fadeInFloorTransition(
        title: string,
        duration: number = 500
    ): Promise<void> {
        this.stopFloorTransition();
        this.floorTransitionTitle.value = title;
        if (duration <= 0) {
            this.floorTransitionAlpha.value = 0;
            return Promise.resolve();
        }
        this.floorTransitionAlpha.value = 0;
        return new Promise<void>(resolve => {
            this.floorTransitionTask = {
                startTime: -1,
                duration,
                phase: FloorTransitionPhase.FadeIn,
                resolve
            };
        });
    }

    fadeOutFloorTransition(duration: number = 500): Promise<void> {
        if (this.floorTransitionTask) {
            const prev = this.floorTransitionTask;
            this.floorTransitionTask = null;
            prev.resolve();
        }
        if (duration <= 0) {
            this.floorTransitionAlpha.value = 0;
            return Promise.resolve();
        }
        this.floorTransitionAlpha.value = 1;
        return new Promise<void>(resolve => {
            this.floorTransitionTask = {
                startTime: -1,
                duration,
                phase: FloorTransitionPhase.FadeOut,
                resolve
            };
        });
    }

    isFloorTransitioning(): boolean {
        return (
            this.floorTransitionTask !== null ||
            this.floorTransitionAlpha.value > 0
        );
    }

    stopFloorTransition(): void {
        this.floorTransitionAlpha.value = 0;
        if (!this.floorTransitionTask) return;
        const task = this.floorTransitionTask;
        this.floorTransitionTask = null;
        task.resolve();
    }

    reset(): void {
        this.stopCurtain();
        this.keepCurtain = false;
        this.curtainRgba = [0, 0, 0, 0];
        this.curtainColor.value = '';
        this.stopFlash();
        this.stopVibrate();
        this.stopFloorTransition();
        this.floorTransitionTitle.value = '';
        this.light.value = null;
    }

    saveState(): IScreenEffectSave {
        return {
            curtainColor: this.curtainColor.value,
            curtainKeep: this.keepCurtain,
            light: this.light.value
                ? {
                      ...this.light.value,
                      extraLights: this.light.value.extraLights
                          ? this.light.value.extraLights.map(p => ({ ...p }))
                          : void 0
                  }
                : null
        };
    }

    loadState(save: IScreenEffectSave): void {
        this.stopCurtain();
        this.stopFlash();
        this.stopVibrate();
        this.stopFloorTransition();
        void this.setCurtain(
            save?.curtainColor ?? '',
            0,
            Boolean(save?.curtainKeep)
        );
        this.drawLight(save?.light ?? null);
    }

    destroy(): void {
        this.reset();
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
    }
}
