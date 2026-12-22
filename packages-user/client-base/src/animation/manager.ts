import { IExcitable, IExcitableController, IExcitation } from '@motajs/animate';
import { ISoundPlayer } from '@motajs/audio';
import { IAnimationParsedData } from '@motajs/render-anim';
import { IHeroLocation } from '@user/data-base';
import { isNil } from 'lodash-es';
import { Ref, shallowRef } from 'vue';
import { IMapHeroRenderer, IMapRenderer } from '../map';
import {
    AnimationTarget,
    IAnimationManager,
    IAnimationPlayHandle,
    IAnimationPlayInstance,
    IAnimationPlayOptions
} from './types';

interface IInternalPlayEntry {
    /** 对外暴露的实例状态 */
    readonly instance: IAnimationPlayInstance;
    /** 已触发过音效的最后一帧编号 */
    lastSoundFrame: number;
    /** 结束 Promise 的兑现回调 */
    readonly resolve: () => void;
}

const DEFAULT_INTERVAL = 50;

export class AnimationManager implements IAnimationManager, IExcitable<number> {
    readonly instances: Ref<readonly IAnimationPlayInstance[]> = shallowRef([]);

    /** 已注册的动画资产表 */
    private readonly store: Map<string, IAnimationParsedData> = new Map();
    /** 运行中的播放实例表 */
    private readonly entries: Map<string, IInternalPlayEntry> = new Map();
    /** 激励源绑定控制器（用于跟踪跟随勇士动画的实时位置） */
    private excitationController: IExcitableController<number> | null = null;
    /** 自动分配 id 的自增计数 */
    private idCounter: number = 0;

    constructor(
        private readonly soundPlayer: ISoundPlayer,
        private readonly heroRenderer: IMapHeroRenderer,
        private readonly mapRenderer: IMapRenderer,
        excitation: IExcitation<number>,
        private readonly getHeroLocation?: () => IHeroLocation | null
    ) {
        this.excitationController = excitation.add(this);
    }

    private emitInstances(): void {
        const list: IAnimationPlayInstance[] = [];
        for (const entry of this.entries.values()) {
            list.push(entry.instance);
        }
        this.instances.value = list;
    }

    /**
     * 获取勇士当前的像素中心坐标
     */
    private getHeroPixelCenter(): { readonly x: number; readonly y: number } {
        const cw = this.mapRenderer.cellWidth || 32;
        const ch = this.mapRenderer.cellHeight || 32;
        const visual = this.heroRenderer.getHeroVisualPos();
        if (visual) {
            return {
                x: (visual.x + 0.5) * cw,
                y: (visual.y + 0.5) * ch
            };
        }
        const loc = this.getHeroLocation?.() ?? null;
        if (loc) {
            return {
                x: (loc.x + 0.5) * cw,
                y: (loc.y + 0.5) * ch
            };
        }
        return { x: cw * 0.5, y: ch * 0.5 };
    }

    /**
     * 计算播放实例的初始绘制原点坐标
     */
    private resolveInitialPosition(options: IAnimationPlayOptions): {
        readonly x: number;
        readonly y: number;
        readonly offsetX: number;
        readonly offsetY: number;
    } {
        const target = options.target ?? AnimationTarget.Map;
        if (target === AnimationTarget.Hero) {
            const offsetX = options.x ?? 0;
            const offsetY = options.y ?? 0;
            const center = this.getHeroPixelCenter();
            return {
                x: center.x + offsetX,
                y: center.y + offsetY,
                offsetX,
                offsetY
            };
        }

        if (target === AnimationTarget.Screen) {
            return {
                x: options.x ?? 0,
                y: options.y ?? 0,
                offsetX: 0,
                offsetY: 0
            };
        }

        // Map 模式：缺省坐标时落在勇士当前位置
        const cw = this.mapRenderer.cellWidth || 32;
        const ch = this.mapRenderer.cellHeight || 32;
        if (isNil(options.x) && isNil(options.y)) {
            const center = this.getHeroPixelCenter();
            return { x: center.x, y: center.y, offsetX: 0, offsetY: 0 };
        }
        const rawX = options.x ?? 0;
        const rawY = options.y ?? 0;
        if (options.pixel) {
            return { x: rawX, y: rawY, offsetX: 0, offsetY: 0 };
        }
        return {
            x: (rawX + 0.5) * cw,
            y: (rawY + 0.5) * ch,
            offsetX: 0,
            offsetY: 0
        };
    }

    excited(): void {
        if (this.entries.size === 0) return;
        let hasHeroTarget = false;
        for (const entry of this.entries.values()) {
            if (entry.instance.target === AnimationTarget.Hero) {
                hasHeroTarget = true;
                break;
            }
        }
        if (!hasHeroTarget) return;

        const center = this.getHeroPixelCenter();
        let moved = false;
        for (const entry of this.entries.values()) {
            const inst = entry.instance;
            if (inst.target !== AnimationTarget.Hero) continue;
            const nextX = center.x + inst.offsetX;
            const nextY = center.y + inst.offsetY;
            if (inst.x !== nextX || inst.y !== nextY) {
                inst.x = nextX;
                inst.y = nextY;
                moved = true;
            }
        }
        if (moved) {
            this.emitInstances();
        }
    }

    registerAnimation(name: string, data: IAnimationParsedData): void {
        this.store.set(name, data);
    }

    getAnimation(name: string): IAnimationParsedData | null {
        return this.store.get(name) ?? null;
    }

    hasAnimation(name: string): boolean {
        return this.store.has(name);
    }

    play(options: IAnimationPlayOptions): IAnimationPlayHandle {
        const data = this.store.get(options.name);
        const id = options.id ?? `anim-${this.idCounter++}`;
        if (!data || data.frames.length === 0) {
            return {
                id,
                done: Promise.resolve(),
                stop: () => {}
            };
        }

        // 若同 id 动画仍在播放，先停止旧实例
        if (this.entries.has(id)) {
            this.stop(id);
        }

        const target = options.target ?? AnimationTarget.Map;
        const pos = this.resolveInitialPosition(options);
        const instance: IAnimationPlayInstance = {
            id,
            name: options.name,
            target,
            data,
            x: pos.x,
            y: pos.y,
            offsetX: pos.offsetX,
            offsetY: pos.offsetY,
            angle: options.angle ?? 0,
            ratio: options.ratio ?? 1,
            keep: options.keep ?? false,
            interval: options.interval ?? DEFAULT_INTERVAL,
            zIndex: options.zIndex ?? 0
        };

        let resolveDone: () => void = () => {};
        const done = new Promise<void>(resolve => {
            resolveDone = resolve;
        });

        this.entries.set(id, {
            instance,
            lastSoundFrame: 0,
            resolve: resolveDone
        });
        this.emitInstances();

        return {
            id,
            done,
            stop: () => this.stop(id)
        };
    }

    stop(id: string): void {
        const entry = this.entries.get(id);
        if (!entry) return;
        this.entries.delete(id);
        this.emitInstances();
        entry.resolve();
    }

    getPlayingAnimates(): readonly IAnimationPlayInstance[] {
        return this.instances.value;
    }

    stopAll(): void {
        if (this.entries.size === 0) return;
        const entries = [...this.entries.values()];
        this.entries.clear();
        this.emitInstances();
        for (const entry of entries) {
            entry.resolve();
        }
    }

    clearOnFloorChange(): void {
        if (this.entries.size === 0) return;
        const removed: IInternalPlayEntry[] = [];
        for (const [id, entry] of [...this.entries]) {
            if (entry.instance.target === AnimationTarget.Screen) continue;
            this.entries.delete(id);
            removed.push(entry);
        }
        if (removed.length === 0) return;
        this.emitInstances();
        for (const entry of removed) {
            entry.resolve();
        }
    }

    onInstanceFrame(id: string, frame: number): void {
        if (frame <= 0) return;
        const entry = this.entries.get(id);
        if (!entry) return;
        const frames = entry.instance.data.frames;
        if (frames.length === 0) return;
        if (frame <= entry.lastSoundFrame) return;

        // 对跳过的帧也补播音效，避免低帧率丢音
        const start = entry.lastSoundFrame + 1;
        entry.lastSoundFrame = frame;
        for (let f = start; f <= frame; f++) {
            const idx = (f - 1) % frames.length;
            const sounds = frames[idx].sound;
            if (!sounds) continue;
            for (const s of sounds) {
                this.soundPlayer.play(s.name, void 0, void 0, s.pitch);
            }
        }
    }

    onInstanceEnd(id: string): void {
        const entry = this.entries.get(id);
        if (!entry) return;
        if (entry.instance.keep) return;
        this.entries.delete(id);
        this.emitInstances();
        entry.resolve();
    }

    destroy(): void {
        this.stopAll();
        this.store.clear();
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
    }
}
