import {
    ExcitationCurve2D,
    IExcitable,
    IExcitableController,
    IExcitation
} from '@motajs/animate';
import { IHookController } from '@motajs/common';
import {
    IDynamicTile,
    IMapLayer,
    IMapLayerHookController,
    IMapLayerHooks
} from '@user/data-base';
import {
    FaceDirection,
    IObjectMover,
    IObjectMoverHooks,
    IRoleFaceBinder,
    ObjectMoveStep,
    ObjectMoveType
} from '@user/data-common';
import { RenderBlockMover } from '../moving';
import { IMapRenderer, IOverlayBlock, IRenderBlockMover } from '../types';
import { IMapDynamicTileRenderer } from './types';

interface IDynamicTileRenderEntry {
    /** 绑定的动态图块数据对象 */
    readonly tile: IDynamicTile;
    /** 主地图覆盖层渲染图块 */
    readonly block: IOverlayBlock;
    /** 覆盖层平滑移动控制器 */
    readonly mover: IRenderBlockMover;
    /** 动态图块移动器钩子控制器 */
    readonly moverHook: IHookController<IObjectMoverHooks<IDynamicTile>>;
    /** 当前是否处于移动流程中 */
    moving: boolean;
}

/**
 * 动态图块渲染器：监听事件层动态图块的创建、移动与销毁，
 * 在主地图覆盖层播放平滑位移动画（覆盖阻击、捕捉及 `moveBlock` 指令）
 */
export class MapDynamicTileRenderer
    implements IMapDynamicTileRenderer, IExcitable<number>
{
    /** 当前绑定的地图图层 */
    layer: IMapLayer | null = null;
    /** 图层钩子控制器 */
    private layerController: IMapLayerHookController | null = null;
    /** 激励源控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 动态图块到覆盖层渲染实体的映射 */
    private readonly entries: Map<IDynamicTile, IDynamicTileRenderEntry> =
        new Map();
    /** 是否跳过动态图块位移动画直接同步落位 */
    private skipAnimate: boolean = false;

    constructor(
        readonly renderer: IMapRenderer,
        readonly excitation: IExcitation<number>,
        readonly roleFace: IRoleFaceBinder,
        layer: IMapLayer | null = null
    ) {
        this.excitationController = this.excitation.add(this);
        if (layer) {
            this.bindLayer(layer);
        }
    }

    bindLayer(layer: IMapLayer | null): void {
        if (this.layer === layer) return;
        if (this.layerController) {
            this.layerController.unload();
            this.layerController = null;
        }
        this.clearEntries();
        this.layer = layer;
        if (!layer) return;

        this.layerController = layer.addHook(new MapDynamicLayerHook(this));
        for (const tile of layer.iterateDynamicTiles()) {
            this.attachTile(tile);
        }
    }

    isMoving(): boolean {
        for (const entry of this.entries.values()) {
            if (entry.moving || entry.tile.mover.moving) {
                return true;
            }
        }
        return false;
    }

    setSkipAnimate(skip: boolean): void {
        this.skipAnimate = skip;
        if (skip) {
            for (const entry of this.entries.values()) {
                entry.mover.endMoving();
            }
        }
    }

    excited(time: number): void {
        for (const entry of this.entries.values()) {
            entry.mover.excited(time);
        }
    }

    /**
     * 按角色朝向表同步覆盖层图块贴图
     */
    private updateTileFace(
        entry: IDynamicTileRenderEntry,
        direction: FaceDirection
    ): void {
        const num = entry.tile.num();
        if (num <= 0) return;
        const faced = this.roleFace.getFaceOf(num, direction);
        const tex = this.renderer.manager.getTile(
            faced ? faced.identifier : num
        );
        if (tex) {
            entry.block.setTexture(tex);
        }
    }

    /**
     * 生成与勇士跳跃一致的抛物线跳跃轨迹
     */
    private generateJumpFn(dx: number, dy: number): ExcitationCurve2D {
        const distance = Math.hypot(dx, dy);
        const peak = 3 + distance;

        return (progress: number) => {
            const x = dx * progress;
            const y = progress * dy + (progress ** 2 - progress) * peak;
            return [x, y];
        };
    }

    /**
     * 为新创建的动态图块建立覆盖层实体并挂载移动动画钩子
     */
    attachTile(tile: IDynamicTile): void {
        if (!this.layer || this.entries.has(tile)) return;
        const num = tile.num();
        if (num <= 0) return;
        const tex = this.renderer.manager.getTile(num);
        if (!tex) return;

        const block = this.renderer.addOverlayBlock(
            this.layer,
            tex,
            tile.x,
            tile.y
        );
        const mover = new RenderBlockMover(this.excitation);
        mover.bind(block);

        const entry: IDynamicTileRenderEntry = {
            tile,
            block,
            mover,
            moverHook: tile.mover.addHook({
                onMoveStart: async () => {
                    entry.moving = true;
                },
                onMoveEnd: async () => {
                    entry.moving = false;
                },
                onStepStart: async (
                    _code: number,
                    step: Readonly<ObjectMoveStep>,
                    targetTile: IDynamicTile,
                    tileMover: IObjectMover<IDynamicTile>
                ) => {
                    await this.animateStep(entry, step, targetTile, tileMover);
                },
                onSetFaceDir: dir => {
                    this.updateTileFace(entry, dir);
                }
            }),
            moving: tile.mover.moving
        };

        this.entries.set(tile, entry);
    }

    /**
     * 执行单步动态图块的平滑位移、跳跃或瞬移渲染
     */
    private async animateStep(
        entry: IDynamicTileRenderEntry,
        step: Readonly<ObjectMoveStep>,
        tile: IDynamicTile,
        mover: IObjectMover<IDynamicTile>
    ): Promise<void> {
        switch (step.type) {
            case ObjectMoveType.Dir:
            case ObjectMoveType.DirFace:
            case ObjectMoveType.Special: {
                this.updateTileFace(entry, mover.faceDirection);
                const { x: dx, y: dy } = mover.faceHandler.movement(
                    mover.moveDirection
                );
                if (dx === 0 && dy === 0) return;
                await entry.mover.lineTo(
                    tile.x + dx,
                    tile.y + dy,
                    this.skipAnimate ? 0 : mover.currentSpeed
                );
                return;
            }
            case ObjectMoveType.Face: {
                this.updateTileFace(entry, step.value);
                return;
            }
            case ObjectMoveType.Teleport: {
                const tx = step.rel ? tile.x + step.x : step.x;
                const ty = step.rel ? tile.y + step.y : step.y;
                entry.block.setPos(tx, ty);
                return;
            }
            case ObjectMoveType.Jump: {
                const tx = step.rel ? tile.x + step.x : step.x;
                const ty = step.rel ? tile.y + step.y : step.y;
                const dx = tx - entry.block.x;
                const dy = ty - entry.block.y;
                const fn = this.generateJumpFn(dx, dy);
                await entry.mover.moveRelative(
                    fn,
                    this.skipAnimate ? 0 : mover.currentSpeed
                );
                return;
            }
            case ObjectMoveType.AnimDir:
            case ObjectMoveType.Speed:
                return;
        }
    }

    /**
     * 销毁指定动态图块对应的覆盖层实体与移动钩子
     */
    detachTile(tile: IDynamicTile): void {
        const entry = this.entries.get(tile);
        if (!entry) return;
        entry.moving = false;
        entry.mover.endMoving(true);
        entry.moverHook.unload();
        entry.block.destroy();
        this.entries.delete(tile);
    }

    /**
     * 当动态图块在非移动器驱动下直接改坐标时同步覆盖层位置
     */
    syncTilePosition(tile: IDynamicTile): void {
        const entry = this.entries.get(tile);
        if (!entry || entry.moving || tile.mover.moving) return;
        entry.block.setPos(tile.x, tile.y);
    }

    private clearEntries(): void {
        for (const tile of [...this.entries.keys()]) {
            this.detachTile(tile);
        }
    }

    destroy(): void {
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
        if (this.layerController) {
            this.layerController.unload();
            this.layerController = null;
        }
        this.clearEntries();
        this.layer = null;
    }
}

class MapDynamicLayerHook implements Partial<IMapLayerHooks> {
    constructor(readonly renderer: MapDynamicTileRenderer) {}

    onCreateDynamic(tile: IDynamicTile): void {
        this.renderer.attachTile(tile);
    }

    async onDeleteDynamic(tile: IDynamicTile): Promise<void> {
        this.renderer.detachTile(tile);
    }

    onUpdateDynamicPosition(tile: IDynamicTile): void {
        this.renderer.syncTilePosition(tile);
    }
}
