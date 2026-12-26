import {
    ExcitationCurve,
    IExcitable,
    IExcitableController,
    IExcitation
} from '@motajs/animate';
import { IMapLayer } from '@user/data-base';
import { clamp } from 'lodash-es';
import { CurveInput, resolveCurve } from './easing';

const enum BlockFadeMode {
    /** 空白格上直接淡入新图块 */
    FadeIn,
    /** 旧图块渐变淡出后移除 */
    FadeOut,
    /** 旧图块先淡出，再切换为新图块淡入 */
    CrossFade
}

interface IBlockFadeTask {
    /** 目标图层 */
    readonly layer: IMapLayer;
    /** 图块横坐标 */
    readonly x: number;
    /** 图块纵坐标 */
    readonly y: number;
    /** 图块格索引 */
    readonly cellIndex: number;
    /** 目标图块数字，0 表示移除 */
    readonly targetNum: number;
    /** 过渡模式 */
    readonly mode: BlockFadeMode;
    /** 过渡总时长（毫秒） */
    readonly duration: number;
    /** 速率曲线 */
    readonly curve: ExcitationCurve;
    /** CrossFade 模式中是否已切换至新图块 */
    swapped: boolean;
    /** 起始时间戳，首次激励时写入 */
    startTime: number | null;
    /** 过渡结束或被中止时的回调 */
    readonly resolve: () => void;
}

export interface IBlockTransitionController {
    /**
     * 在指定图层格子上平滑淡入、淡出或交叉切换图块
     * @param layer 目标地图图层
     * @param x 目标横坐标
     * @param y 目标纵坐标
     * @param tileNum 目标图块数字，0 表示淡出并移除
     * @param duration 过渡时长（毫秒），小于等于 0 时立即生效
     * @param curve 可选速率曲线
     */
    animateSetBlock(
        layer: IMapLayer,
        x: number,
        y: number,
        tileNum: number,
        duration: number,
        curve?: CurveInput
    ): Promise<void>;

    /**
     * 中止指定格子上进行中的图块渐变过渡
     * @param layer 目标地图图层
     * @param x 目标横坐标
     * @param y 目标纵坐标
     * @param snapToTarget 为 true 时立即落位到目标图块与完整不透明度，默认 true
     */
    stopBlock(
        layer: IMapLayer,
        x: number,
        y: number,
        snapToTarget?: boolean
    ): void;

    /**
     * 清空全部进行中的图块渐变过渡
     * @param snapToTarget 为 true 时先落位到目标图块，默认 false
     */
    reset(snapToTarget?: boolean): void;

    /**
     * 销毁控制器并解绑激励源
     */
    destroy(): void;
}

/**
 * 基于统一游戏时钟的图块渐变过渡控制器：
 * 统一接管图块淡入、淡出与交叉切换的逐帧插值，支持按格中止与场景重置清理。
 */
export class BlockTransitionController
    implements IBlockTransitionController, IExcitable<number>
{
    /** 按图层与格索引索引的进行中渐变任务 */
    private readonly layerTasks: Map<IMapLayer, Map<number, IBlockFadeTask>> =
        new Map();
    /** 激励源挂载句柄（仅存在进行中任务时挂载） */
    private excitationController: IExcitableController<number> | null = null;

    constructor(private readonly excitation: IExcitation<number>) {}

    private applyFinalBlock(
        layer: IMapLayer,
        x: number,
        y: number,
        tileNum: number
    ): void {
        if (tileNum === 0) {
            layer.removeBlock(x, y);
        } else {
            layer.setBlock(tileNum, x, y);
        }
        layer.setBlockAlpha(x, y, 1);
    }

    animateSetBlock(
        layer: IMapLayer,
        x: number,
        y: number,
        tileNum: number,
        duration: number,
        curve?: CurveInput
    ): Promise<void> {
        if (!layer.inMap(x, y)) return Promise.resolve();

        this.stopBlock(layer, x, y, false);

        if (duration <= 0) {
            this.applyFinalBlock(layer, x, y, tileNum);
            return Promise.resolve();
        }

        const prevBlock = layer.getBlock(x, y);
        let mode: BlockFadeMode;
        if (tileNum === 0) {
            mode = BlockFadeMode.FadeOut;
        } else if (prevBlock > 0 && prevBlock !== tileNum) {
            mode = BlockFadeMode.CrossFade;
        } else {
            mode = BlockFadeMode.FadeIn;
            layer.setBlock(tileNum, x, y);
            layer.setBlockAlpha(x, y, 0);
        }

        const cellIndex = y * layer.width + x;
        const resolvedCurve = resolveCurve(curve);

        return new Promise<void>(resolve => {
            let cellMap = this.layerTasks.get(layer);
            if (!cellMap) {
                cellMap = new Map();
                this.layerTasks.set(layer, cellMap);
            }
            cellMap.set(cellIndex, {
                layer,
                x,
                y,
                cellIndex,
                targetNum: tileNum,
                mode,
                duration,
                curve: resolvedCurve,
                swapped: false,
                startTime: null,
                resolve
            });
            this.ensureExcitationBound();
        });
    }

    stopBlock(
        layer: IMapLayer,
        x: number,
        y: number,
        snapToTarget: boolean = true
    ): void {
        const cellMap = this.layerTasks.get(layer);
        if (!cellMap) return;
        const cellIndex = y * layer.width + x;
        const task = cellMap.get(cellIndex);
        if (!task) return;

        cellMap.delete(cellIndex);
        if (cellMap.size === 0) {
            this.layerTasks.delete(layer);
        }
        if (snapToTarget) {
            this.applyFinalBlock(task.layer, task.x, task.y, task.targetNum);
        }
        task.resolve();
        this.releaseExcitationIfIdle();
    }

    reset(snapToTarget: boolean = false): void {
        const tasks: IBlockFadeTask[] = [];
        for (const cellMap of this.layerTasks.values()) {
            for (const task of cellMap.values()) {
                tasks.push(task);
            }
        }
        this.layerTasks.clear();
        this.releaseExcitationIfIdle();

        for (const task of tasks) {
            if (snapToTarget) {
                this.applyFinalBlock(
                    task.layer,
                    task.x,
                    task.y,
                    task.targetNum
                );
            }
            task.resolve();
        }
    }

    excited(timestamp: number): void {
        if (this.layerTasks.size === 0) {
            this.releaseExcitationIfIdle();
            return;
        }

        const finished: IBlockFadeTask[] = [];
        for (const cellMap of this.layerTasks.values()) {
            for (const task of cellMap.values()) {
                if (task.startTime === null) {
                    task.startTime = timestamp;
                }
                const elapsed = timestamp - task.startTime;
                const ratio = clamp(elapsed / task.duration, 0, 1);

                if (task.mode === BlockFadeMode.FadeOut) {
                    const eased = task.curve(ratio);
                    task.layer.setBlockAlpha(task.x, task.y, 1 - eased);
                } else if (task.mode === BlockFadeMode.FadeIn) {
                    const eased = task.curve(ratio);
                    task.layer.setBlockAlpha(task.x, task.y, eased);
                } else {
                    if (ratio < 0.5) {
                        const sub = task.curve(ratio * 2);
                        task.layer.setBlockAlpha(task.x, task.y, 1 - sub);
                    } else {
                        if (!task.swapped) {
                            task.swapped = true;
                            task.layer.setBlock(task.targetNum, task.x, task.y);
                        }
                        const sub = task.curve((ratio - 0.5) * 2);
                        task.layer.setBlockAlpha(task.x, task.y, sub);
                    }
                }

                if (ratio >= 1) {
                    finished.push(task);
                }
            }
        }

        for (const task of finished) {
            const cellMap = this.layerTasks.get(task.layer);
            if (cellMap) {
                cellMap.delete(task.cellIndex);
                if (cellMap.size === 0) {
                    this.layerTasks.delete(task.layer);
                }
            }
            this.applyFinalBlock(task.layer, task.x, task.y, task.targetNum);
            task.resolve();
        }
        this.releaseExcitationIfIdle();
    }

    destroy(): void {
        this.reset(false);
    }

    private ensureExcitationBound(): void {
        if (this.excitationController) return;
        this.excitationController = this.excitation.add(this);
    }

    private releaseExcitationIfIdle(): void {
        if (this.layerTasks.size > 0 || !this.excitationController) return;
        this.excitationController.revoke();
        this.excitationController = null;
    }
}
