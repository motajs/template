import {
    FaceDirection,
    FaceGroup,
    IFaceManager,
    IObjectMover,
    IObjectMoverHooks,
    IRoleFaceBinder,
    ObjectAnimDirection,
    ObjectMoveStep,
    ObjectMoveType,
    TileType
} from '@user/data-common';
import {
    HeroMoveCode,
    IGameMap,
    IHeroLocation,
    IHeroLocationHooks,
    IMapLayer
} from '@user/data-base';
import { IMapRenderer, IOverlayBlock, IRenderBlockMover } from '../types';
import { RenderBlockMover } from '../moving';
import { clamp, isNil } from 'lodash-es';
import { IFaceHandler, IHookController } from '@motajs/common';
import { IMaterialFramedData } from '../../material';
import { ITexture, ITextureSplitter, TextureRowSplitter } from '@motajs/render';
import {
    IMapHeroFollowerInfo,
    IMapHeroFollowerSave,
    IMapHeroRenderer,
    IMapHeroRendererSave
} from './types';
import {
    ExcitationCurve,
    ExcitationCurve2D,
    IExcitable,
    IExcitableController,
    IExcitation,
    linear
} from '@motajs/animate';
import { clientBaseLogger } from '../../logger';

/** 默认的移动时长 */
const DEFAULT_TIME = 100;
/** 默认线性插值曲线 */
const LINEAR_CURVE: ExcitationCurve = linear();

interface IHeroAlphaTransition {
    /** 起始不透明度 */
    readonly startAlpha: number;
    /** 目标不透明度 */
    readonly targetAlpha: number;
    /** 过渡时长（毫秒） */
    readonly duration: number;
    /** 速率曲线 */
    readonly curve: ExcitationCurve;
    /** 起始时间戳，首次激励时写入 */
    startTime: number | null;
    /** 过渡结束或被中止时的回调 */
    readonly resolve: () => void;
}

interface IHeroRenderEntity {
    /** 覆盖层图块对象 */
    readonly block: IOverlayBlock;
    /** 覆盖层图块移动器 */
    readonly mover: IRenderBlockMover;
    /** 图块数字，勇士自身为 0，跟随者为其图块数字 */
    readonly tile: number;
    /** 标识符，用于判定跟随者 */
    readonly identifier: string;
    /** 不透明度，切层重建时保留 */
    alpha: number;
    /** 目标横坐标，移动时有效 */
    targetX: number;
    /** 目标纵坐标，移动时有效 */
    targetY: number;
    /** 当前的移动朝向 */
    direction: FaceDirection;
    /** 下一个跟随者的移动方向 */
    nextDirection: FaceDirection;

    /** 当前是否正在移动 */
    moving: boolean;
    /** 当前是否正在动画，移动跟动画要分开，有的操作比如跳跃就是在移动中但是没动画 */
    animating: boolean;
    /** 帧动画间隔 */
    animateInterval: number;
    /** 上一次动画时刻 */
    lastAnimateTime: number;
    /** 当前的动画帧数 */
    animateFrame: number;
    /** 移动的 `Promise`，移动完成时兑现，如果停止，则一直是兑现状态 */
    promise: Promise<void>;
    /** 勇士移动的动画方向 */
    animateDirection: ObjectAnimDirection;
}

export class MapHeroRenderer implements IMapHeroRenderer, IExcitable<number> {
    private static readonly splitter: ITextureSplitter<number> =
        new TextureRowSplitter();

    /** 当前绑定的地图图层 */
    layer: IMapLayer | null = null;
    /** 当前绑定的勇士位置对象 */
    private hero: IHeroLocation | null = null;
    /** 勇士位置钩子 */
    private locationController: IHookController<IHeroLocationHooks> | null =
        null;
    /** 勇士移动钩子 */
    private moverController: IHookController<
        IObjectMoverHooks<IHeroLocation>
    > | null = null;
    /** 激励源控制器 */
    private excitationController: IExcitableController<number> | null = null;
    /** 最近一次激励时间戳 */
    private lastTimestamp: number = 0;
    /** 最近一次移动结束时间戳，用于原子单步连走时保持行走帧相位 */
    private lastMoveEndTime: number = -1;
    /** 是否跳过移动/跳跃动画直接落位 */
    private skipAnimate: boolean = false;
    /** 勇士不透明度，切层重建时保留 */
    private heroAlpha: number = 1;
    /** 当前进行中的勇士不透明度过渡任务 */
    private alphaTransition: IHeroAlphaTransition | null = null;
    /** 勇士是否可见，切层重建时保留 */
    private heroVisible: boolean = true;
    /** 勇士自定义贴图别名，空字符串表示使用默认贴图 */
    private heroIcon: string = '';
    /** 勇士默认贴图别名 */
    private defaultIcon: string = '';
    /** 尚未绑定图层时暂存的跟随者列表（如读档或未切层前添加） */
    private pendingFollowers: IMapHeroFollowerSave[] = [];
    /** 自动生成跟随者标识符的自增计数 */
    private followerIdCounter: number = 0;

    /** 勇士每个朝向的贴图对象 */
    readonly textureMap: Map<FaceDirection, IMaterialFramedData> = new Map();
    /**
     * 渲染实体，索引 0 表示勇士，后续索引依次表示跟随的跟随者。
     * 整体是一个状态机，而且下一个跟随者只与上一个跟随者有关，下一个跟随者移动的方向就是上一个跟随者上一步移动后指向的方向。
     */
    readonly entities: IHeroRenderEntity[] = [];

    constructor(
        readonly renderer: IMapRenderer,
        readonly excitation: IExcitation<number>,
        readonly faceManager: IFaceManager,
        readonly roleFace: IRoleFaceBinder
    ) {
        this.excitationController = this.excitation.add(this);
    }

    /**
     * 获取四向朝向处理器
     */
    private getDir4(): IFaceHandler<FaceDirection> | null {
        return this.faceManager.get<FaceDirection>(FaceGroup.Dir4) ?? null;
    }

    /**
     * 获取当前勇士实体
     */
    private getHeroEntity(): IHeroRenderEntity | null {
        return this.entities.length > 0 ? this.entities[0] : null;
    }

    /**
     * 获取结合可见性与不透明度后的勇士最终绘制不透明度
     */
    private getEffectiveHeroAlpha(): number {
        return this.heroVisible ? this.heroAlpha : 0;
    }

    /**
     * 按别名解析并应用勇士贴图
     * @param alias 贴图别名
     */
    private applyIconAlias(alias: string): void {
        if (alias === '') return;
        const tex = this.renderer.manager.getImageByAlias(alias);
        if (!tex) return;
        this.setImage(tex);
    }

    bindHero(hero: IHeroLocation | null): void {
        if (this.hero === hero) return;
        if (this.locationController) {
            this.locationController.unload();
            this.locationController = null;
        }
        if (this.moverController) {
            this.moverController.unload();
            this.moverController = null;
        }
        this.clearEntities();
        this.hero = hero;
        if (!hero) {
            this.layer = null;
            return;
        }
        this.locationController = hero.addHook(
            new MapHeroLocationHook(this, hero)
        );
        this.moverController = hero.mover.addHook(new MapHeroMoverHook(this));
        const floor = hero.map;
        this.bindLayer(floor ? floor.eventLayer : null);
    }

    bindLayer(layer: IMapLayer | null): void {
        if (this.layer === layer && this.entities.length > 0) return;
        const savedFollowers: IMapHeroFollowerSave[] =
            this.entities.length > 1
                ? this.entities.slice(1).map(v => ({
                      tile: v.tile,
                      id: v.identifier,
                      alpha: v.alpha
                  }))
                : this.pendingFollowers.slice();
        this.clearEntities();
        this.layer = layer;
        if (!layer || !this.hero) {
            this.pendingFollowers = savedFollowers;
            return;
        }

        this.pendingFollowers = [];
        const heroEntity = this.createHeroEntity(layer, this.hero);
        this.entities.push(heroEntity);

        for (const item of savedFollowers) {
            this.addFollower(item.tile, item.id);
            const alpha = item.alpha ?? 1;
            if (alpha !== 1) {
                this.setFollowerAlpha(item.id, alpha);
            }
        }
    }

    /**
     * 销毁所有当前覆盖层实体
     */
    private clearEntities(): void {
        for (const entity of this.entities) {
            entity.mover.endMoving(true);
            entity.block.destroy();
        }
        this.entities.length = 0;
    }

    /**
     * 在指定图层上创建勇士渲染实体
     */
    private createHeroEntity(
        layer: IMapLayer,
        hero: IHeroLocation
    ): IHeroRenderEntity {
        const dir4 = this.getDir4();
        const face = hero.getCurrentFaceDirection();
        const degraded = dir4 ? dir4.degrade(face) : face;
        const tex =
            this.textureMap.get(degraded) ??
            this.textureMap.get(FaceDirection.Down) ??
            this.textureMap.values().next().value;
        const block = tex
            ? this.renderer.addOverlayBlock(layer, tex, hero.x, hero.y)
            : this.renderer.addOverlayBlock(layer, 0, hero.x, hero.y);
        block.useSpecifiedFrame(0);
        const effectiveAlpha = this.getEffectiveHeroAlpha();
        if (effectiveAlpha !== 1) {
            block.setAlpha(effectiveAlpha);
        }
        const mover = new RenderBlockMover(this.excitation);
        mover.bind(block);
        return {
            block,
            mover,
            tile: 0,
            identifier: '',
            alpha: effectiveAlpha,
            targetX: hero.x,
            targetY: hero.y,
            direction: face,
            nextDirection: FaceDirection.Unknown,
            moving: false,
            animating: false,
            animateInterval: 0,
            lastAnimateTime: 0,
            animateFrame: 0,
            promise: Promise.resolve(),
            animateDirection: ObjectAnimDirection.Forward
        };
    }

    /**
     * 更新勇士贴图
     * @param image 勇士使用的贴图，包含四个方向
     */
    private updateHeroTexture(image: ITexture): void {
        const textures = [
            ...image.split(MapHeroRenderer.splitter, image.height / 4)
        ];
        if (textures.length !== 4) {
            clientBaseLogger.warn(11, 'hero');
            return;
        }
        const faceList = [
            FaceDirection.Down,
            FaceDirection.Left,
            FaceDirection.Right,
            FaceDirection.Up
        ];
        faceList.forEach((v, i) => {
            const dirImage = textures[i];
            const data: IMaterialFramedData = {
                offset: dirImage.width / 4,
                texture: dirImage,
                tileType: TileType.Unknown,
                frames: 4,
                defaultFrame: 0
            };
            this.textureMap.set(v, data);
        });
    }

    excited(time: number): void {
        this.lastTimestamp = time;
        for (const entity of this.entities) {
            entity.mover.excited(time);
        }
        this.tickAlphaTransition(time);
        this.tick(time);
    }

    /**
     * 推进进行中的勇士不透明度过渡动画
     * @param time 当前时间戳
     */
    private tickAlphaTransition(time: number): void {
        const task = this.alphaTransition;
        if (!task) return;
        if (task.startTime === null) {
            task.startTime = time;
        }
        const elapsed = time - task.startTime;
        const ratio = clamp(elapsed / task.duration, 0, 1);
        const eased = task.curve(ratio);
        const nextAlpha =
            task.startAlpha + (task.targetAlpha - task.startAlpha) * eased;
        this.applyHeroAlpha(nextAlpha);
        if (ratio >= 1) {
            this.alphaTransition = null;
            this.applyHeroAlpha(task.targetAlpha);
            task.resolve();
        }
    }

    /**
     * 写入勇士不透明度并同步到当前勇士覆盖层图块（不中断过渡任务）
     * @param alpha 目标不透明度
     */
    private applyHeroAlpha(alpha: number): void {
        this.heroAlpha = clamp(alpha, 0, 1);
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return;
        const effective = this.getEffectiveHeroAlpha();
        heroEntity.alpha = effective;
        heroEntity.block.setAlpha(effective);
    }

    /**
     * 按当前动画方向推进一步行走动画帧并刷新计时起点
     * @param entity 渲染实体
     * @param time 当前时间戳
     */
    private advanceAnimateFrame(entity: IHeroRenderEntity, time: number): void {
        if (entity.animateDirection === ObjectAnimDirection.Forward) {
            entity.animateFrame++;
        } else {
            entity.animateFrame--;
            if (entity.animateFrame < 0) {
                // 小于 0，则加上帧数的整数倍，就写个 10000 倍吧
                entity.animateFrame += entity.block.texture.frames * 10000;
            }
        }
        entity.lastAnimateTime = time;
        entity.block.useSpecifiedFrame(entity.animateFrame);
    }

    private tick(time: number): void {
        for (const v of this.entities) {
            if (v.animating && v.animateInterval > 0) {
                const dt = time - v.lastAnimateTime;
                if (dt >= v.animateInterval) {
                    this.advanceAnimateFrame(v, time);
                }
            } else if (
                !v.animating &&
                v.animateFrame !== 0 &&
                time > this.lastMoveEndTime
            ) {
                v.animateFrame = 0;
                v.block.useSpecifiedFrame(0);
            }
        }
    }

    setImage(image: ITexture): void {
        this.updateHeroTexture(image);
        const heroEntity = this.getHeroEntity();
        if (!heroEntity || !this.hero) return;
        const dir4 = this.getDir4();
        const face = this.hero.getCurrentFaceDirection();
        const degraded = dir4 ? dir4.degrade(face) : face;
        const tex = this.textureMap.get(degraded);
        if (!tex) return;
        heroEntity.block.setTexture(tex);
    }

    setDefaultIcon(alias: string): void {
        this.defaultIcon = alias;
        if (this.heroIcon === '') {
            this.applyIconAlias(alias);
        }
    }

    setIcon(alias: string): void {
        this.heroIcon = alias;
        const target = alias !== '' ? alias : this.defaultIcon;
        this.applyIconAlias(target);
    }

    getIcon(): string {
        return this.heroIcon;
    }

    getAlpha(): number {
        return this.heroAlpha;
    }

    getVisible(): boolean {
        return this.heroVisible;
    }

    setVisible(visible: boolean): void {
        this.heroVisible = visible;
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return;
        const effective = this.getEffectiveHeroAlpha();
        heroEntity.alpha = effective;
        heroEntity.block.setAlpha(effective);
    }

    setAlpha(alpha: number): void {
        this.stopAlphaTransition(false);
        this.applyHeroAlpha(alpha);
    }

    transitionAlpha(
        alpha: number,
        time: number = 0,
        curve: ExcitationCurve = LINEAR_CURVE
    ): Promise<void> {
        const targetAlpha = clamp(alpha, 0, 1);
        this.stopAlphaTransition(false);
        if (time <= 0 || this.skipAnimate) {
            this.applyHeroAlpha(targetAlpha);
            return Promise.resolve();
        }
        const startAlpha = this.heroAlpha;
        return new Promise<void>(resolve => {
            this.alphaTransition = {
                startAlpha,
                targetAlpha,
                duration: time,
                curve,
                startTime: null,
                resolve
            };
        });
    }

    stopAlphaTransition(snapToTarget: boolean = true): void {
        const task = this.alphaTransition;
        if (!task) return;
        this.alphaTransition = null;
        if (snapToTarget) {
            this.applyHeroAlpha(task.targetAlpha);
        }
        task.resolve();
    }

    setPosition(x: number, y: number): void {
        for (const v of this.entities) {
            v.mover.endMoving(true);
            v.block.setPos(x, y);
            v.nextDirection = FaceDirection.Unknown;
        }
    }

    /**
     * 移动指定渲染实体，不会影响其他渲染实体。多次调用时会按顺序依次移动
     * @param entity 渲染实体
     * @param direction 移动方向
     * @param time 移动时长
     */
    private moveEntity(
        entity: IHeroRenderEntity,
        direction: FaceDirection,
        time: number
    ): void {
        if (!this.hero) return;
        const { x: dx, y: dy } =
            this.hero.mover.faceHandler.movement(direction);
        if (dx === 0 && dy === 0) return;
        const block = entity.block;
        const tx = block.x + dx;
        const ty = block.y + dy;
        let nextTex: IMaterialFramedData | null = null;
        if (entity.tile === 0) {
            const dir4 = this.getDir4();
            const degraded = dir4 ? dir4.degrade(direction) : direction;
            nextTex = this.textureMap.get(degraded) ?? null;
        } else {
            const nextTile = this.roleFace.getFaceOf(entity.tile, direction);
            nextTex = this.renderer.manager.getTile(
                nextTile ? nextTile.identifier : entity.tile
            );
        }
        // 四帧行走贴图每走一格推进两帧（迈步 -> 站立），连续走两格完成左右脚循环
        entity.animateInterval = time / 2;
        entity.promise = entity.promise.then(async () => {
            const starting = !entity.animating;
            entity.moving = true;
            entity.animating = true;
            entity.direction = direction;
            if (nextTex) block.setTexture(nextTex);
            if (starting) {
                this.advanceAnimateFrame(entity, this.lastTimestamp);
            }
            await entity.mover.lineTo(tx, ty, time);
            entity.moving = false;
            entity.nextDirection = entity.direction;
        });
    }

    /**
     * 生成跳跃曲线
     * @param dx 横向偏移量
     * @param dy 纵向偏移量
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
     * 将指定渲染实体跳跃至目标点，多次调用时会按顺序依次执行，可以与 `moveEntity` 混用
     * @param entity 渲染实体
     * @param x 目标横坐标
     * @param y 目标纵坐标
     * @param time 跳跃时长
     */
    private jumpEntity(
        entity: IHeroRenderEntity,
        x: number,
        y: number,
        time: number
    ): void {
        const block = entity.block;
        entity.promise = entity.promise.then(async () => {
            const dx = x - block.x;
            const dy = y - block.y;
            const fn = this.generateJumpFn(dx, dy);
            entity.moving = true;
            entity.animating = false;
            entity.animateFrame = 0;
            await entity.mover.moveRelative(fn, time);
            entity.moving = false;
        });
    }

    startMove(): void {
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return;
        heroEntity.lastAnimateTime = this.lastTimestamp;
    }

    private endEntityMoving(entity: IHeroRenderEntity): void {
        entity.moving = false;
        entity.animating = false;
        entity.animateFrame = 0;
        entity.block.useSpecifiedFrame(0);
    }

    async waitMoveEnd(): Promise<void> {
        await Promise.all(this.entities.map(v => v.promise));
        this.lastMoveEndTime = this.lastTimestamp;
        for (const v of this.entities) {
            v.moving = false;
            v.animating = false;
            if (this.skipAnimate) {
                v.animateFrame = 0;
                v.block.useSpecifiedFrame(0);
            }
        }
    }

    setSkipAnimate(skip: boolean): void {
        this.skipAnimate = skip;
        if (skip) {
            this.stopMove();
        }
    }

    stopMove(): void {
        for (const v of this.entities) {
            v.mover.endMoving();
            this.endEntityMoving(v);
        }
    }

    stopAnimate(): void {
        for (const v of this.entities) {
            v.animating = false;
            v.animateFrame = 0;
            v.block.useSpecifiedFrame(0);
        }
    }

    async move(direction: FaceDirection, time: number): Promise<void> {
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return;
        const effectiveTime = this.skipAnimate ? 0 : time;
        this.moveEntity(heroEntity, direction, effectiveTime);
        for (let i = 1; i < this.entities.length; i++) {
            const last = this.entities[i - 1];
            this.moveEntity(
                this.entities[i],
                last.nextDirection,
                effectiveTime
            );
        }
        await Promise.all(this.entities.map(v => v.promise));
    }

    async jumpTo(
        x: number,
        y: number,
        time: number,
        waitFollower: boolean
    ): Promise<void> {
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return;
        const effectiveTime = this.skipAnimate ? 0 : time;
        const followerTime = this.skipAnimate ? 0 : DEFAULT_TIME;
        // 首先要把所有的跟随者移动到勇士所在位置
        for (let i = 1; i < this.entities.length; i++) {
            // 对于每一个跟随者，需要向前遍历每一个跟随者，然后朝向移动，这样就可以聚集在一起了
            const now = this.entities[i];
            for (let j = i - 1; j >= 0; j--) {
                const last = this.entities[j];
                this.moveEntity(now, last.nextDirection, followerTime);
            }
        }
        for (const v of this.entities) {
            this.jumpEntity(v, x, y, effectiveTime);
        }
        if (waitFollower) {
            await Promise.all(this.entities.map(v => v.promise));
        } else {
            return heroEntity.promise;
        }
    }

    addFollower(image: number, id?: string): string {
        const identifier = id ?? `follower-${this.followerIdCounter++}`;
        if (!this.layer || !this.hero || this.entities.length === 0) {
            this.pendingFollowers.push({ tile: image, id: identifier });
            return identifier;
        }
        const last = this.entities[this.entities.length - 1];
        if (last.moving) {
            clientBaseLogger.warn(13);
            return identifier;
        }
        const dir4 = this.getDir4();
        const degraded = dir4
            ? dir4.degrade(last.nextDirection)
            : last.nextDirection;
        const nowFace =
            degraded === FaceDirection.Unknown ? FaceDirection.Down : degraded;
        const faced = this.roleFace.getFaceOf(image, nowFace);
        const tex = this.renderer.manager.getTile(
            faced ? faced.identifier : image
        );
        if (!tex) {
            clientBaseLogger.warn(12, image.toString());
            return identifier;
        }
        const handler = this.hero.mover.faceHandler;
        const { x: dxn, y: dyn } = handler.movement(last.nextDirection);
        const { x: dx, y: dy } = handler.movement(last.direction);
        const x = last.block.x - dxn;
        const y = last.block.y - dyn;
        const block = this.renderer.addOverlayBlock(this.layer, tex, x, y);
        block.useSpecifiedFrame(0);
        const mover = new RenderBlockMover(this.excitation);
        mover.bind(block);
        const entity: IHeroRenderEntity = {
            block,
            mover,
            tile: image,
            identifier,
            alpha: 1,
            targetX: last.targetX - dx,
            targetY: last.targetY - dy,
            direction: nowFace,
            nextDirection: FaceDirection.Unknown,
            moving: false,
            animating: false,
            animateInterval: 0,
            lastAnimateTime: 0,
            animateFrame: 0,
            promise: Promise.resolve(),
            animateDirection: ObjectAnimDirection.Forward
        };
        this.entities.push(entity);
        return identifier;
    }

    getFollowerCount(): number {
        if (this.entities.length > 0) {
            return this.entities.length - 1;
        }
        return this.pendingFollowers.length;
    }

    getFollowerList(): readonly IMapHeroFollowerInfo[] {
        if (this.entities.length > 0) {
            return this.entities.slice(1).map(v => ({
                tile: v.tile,
                id: v.identifier,
                alpha: v.alpha
            }));
        }
        return this.pendingFollowers.map(v => ({
            tile: v.tile,
            id: v.id,
            alpha: v.alpha ?? 1
        }));
    }

    async removeFollowerByIndex(
        index: number,
        animate: boolean
    ): Promise<void> {
        if (index < 0) return;
        if (this.entities.length === 0) {
            if (index < this.pendingFollowers.length) {
                this.pendingFollowers.splice(index, 1);
            }
            return;
        }
        const entity = this.entities[index + 1];
        if (!entity) return;
        await this.removeFollower(entity.identifier, animate);
    }

    async removeFollowersByTile(tile: number, animate: boolean): Promise<void> {
        if (this.entities.length === 0) {
            this.pendingFollowers = this.pendingFollowers.filter(
                v => v.tile !== tile
            );
            return;
        }
        const ids: string[] = [];
        for (let i = this.entities.length - 1; i >= 1; i--) {
            if (this.entities[i].tile === tile) {
                ids.push(this.entities[i].identifier);
            }
        }
        for (const id of ids) {
            await this.removeFollower(id, animate);
        }
    }

    async removeFollower(follower: string, animate: boolean): Promise<void> {
        const index = this.entities.findIndex(v => v.identifier === follower);
        if (index <= 0) return;
        if (this.entities[index].moving) {
            clientBaseLogger.warn(14);
            return;
        }
        if (index === this.entities.length - 1) {
            this.entities[index].block.destroy();
            this.entities.splice(index, 1);
            return;
        }
        // 展示动画
        if (animate) {
            for (let i = index + 1; i < this.entities.length; i++) {
                const last = this.entities[i - 1];
                const moving = this.entities[i];
                this.moveEntity(moving, last.nextDirection, DEFAULT_TIME);
            }
            this.entities[index].block.destroy();
            this.entities.splice(index, 1);
            await Promise.all(this.entities.map(v => v.promise));
            return;
        }
        // 不展示动画
        for (let i = index + 1; i < this.entities.length; i++) {
            const last = this.entities[i - 1];
            const moving = this.entities[i];
            moving.block.setPos(last.block.x, last.block.y);
            const nextFace = this.roleFace.getFaceOf(
                moving.tile,
                last.nextDirection
            );
            if (!nextFace) continue;
            const tile = this.renderer.manager.getTile(nextFace.identifier);
            if (!tile) continue;
            moving.block.setTexture(tile);
            moving.direction = last.nextDirection;
            moving.nextDirection = moving.direction;
        }
        this.entities[index].block.destroy();
        this.entities.splice(index, 1);
    }

    removeAllFollowers(): void {
        this.pendingFollowers = [];
        for (let i = 1; i < this.entities.length; i++) {
            this.entities[i].mover.endMoving(true);
            this.entities[i].block.destroy();
        }
        if (this.entities.length > 1) {
            this.entities.length = 1;
        }
    }

    setFollowerAlpha(identifier: string, alpha: number): void {
        const clamped = clamp(alpha, 0, 1);
        if (this.entities.length === 0) {
            const idx = this.pendingFollowers.findIndex(
                v => v.id === identifier
            );
            if (idx !== -1) {
                this.pendingFollowers[idx] = {
                    ...this.pendingFollowers[idx],
                    alpha: clamped
                };
            }
            return;
        }
        const follower = this.entities.find(v => v.identifier === identifier);
        if (!follower) return;
        follower.alpha = clamped;
        follower.block.setAlpha(clamped);
    }

    saveState(): IMapHeroRendererSave {
        const followersList = this.getFollowerList().map(v => ({
            tile: v.tile,
            id: v.id,
            alpha: v.alpha !== 1 ? v.alpha : void 0
        }));
        return {
            alpha: this.heroAlpha,
            visible: this.heroVisible ? void 0 : false,
            icon: this.heroIcon !== '' ? this.heroIcon : void 0,
            followers: followersList.length > 0 ? followersList : void 0
        };
    }

    loadState(save: IMapHeroRendererSave): void {
        this.setAlpha(save.alpha);
        this.setVisible(save.visible ?? true);
        this.setIcon(save.icon ?? '');
        this.removeAllFollowers();
        if (save.followers) {
            for (const item of save.followers) {
                this.addFollower(item.tile, item.id);
                const alpha = item.alpha ?? 1;
                if (alpha !== 1) {
                    this.setFollowerAlpha(item.id, alpha);
                }
            }
        }
    }

    setHeroAnimateDirection(direction: ObjectAnimDirection): void {
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return;
        heroEntity.animateDirection = direction;
    }

    turn(direction?: FaceDirection): void {
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return;
        const dir4 = this.getDir4();
        let next: FaceDirection;
        if (isNil(direction)) {
            next = dir4
                ? dir4.next(heroEntity.direction)
                : heroEntity.direction;
        } else {
            next = dir4 ? dir4.degrade(direction) : direction;
        }
        const tex = this.textureMap.get(next);
        if (tex) {
            heroEntity.block.setTexture(tex);
            heroEntity.direction = next;
        }
    }

    getHeroVisualPos(): { readonly x: number; readonly y: number } | null {
        const heroEntity = this.getHeroEntity();
        if (!heroEntity) return null;
        return { x: heroEntity.block.x, y: heroEntity.block.y };
    }

    destroy(): void {
        this.stopAlphaTransition(false);
        if (this.excitationController) {
            this.excitationController.revoke();
            this.excitationController = null;
        }
        this.bindHero(null);
    }
}

class MapHeroLocationHook implements Partial<IHeroLocationHooks> {
    constructor(
        readonly hero: MapHeroRenderer,
        readonly location: IHeroLocation
    ) {}

    onSetPos(x: number, y: number): void {
        // 仅忽略移动器写回常规步落点的同步（该位移已由 MapHeroMoverHook.onStepStart 动画接管），
        // 移动期间由推箱子、战斗、切层或事件直接调用的 setPos 必须即时同步视觉位置
        if (this.location.mover.applyingStepPos) return;
        this.hero.setPosition(x, y);
    }

    onSetFloor(map: IGameMap | null): void {
        this.hero.bindLayer(map ? map.eventLayer : null);
    }
}

class MapHeroMoverHook implements Partial<IObjectMoverHooks<IHeroLocation>> {
    constructor(readonly hero: MapHeroRenderer) {}

    async onMoveStart(): Promise<void> {
        this.hero.startMove();
    }

    async onMoveEnd(): Promise<void> {
        await this.hero.waitMoveEnd();
    }

    async onStepStart(
        code: number,
        step: Readonly<ObjectMoveStep>,
        tile: IHeroLocation,
        mover: IObjectMover<IHeroLocation>
    ): Promise<void> {
        this.hero.setHeroAnimateDirection(mover.currAnimDir);
        if (code !== HeroMoveCode.Step) {
            if (
                step.type === ObjectMoveType.Dir ||
                step.type === ObjectMoveType.DirFace ||
                step.type === ObjectMoveType.Special
            ) {
                this.hero.turn(mover.faceDirection);
            }
            // 未发生跨格位移（如撞怪开战、开门、撞墙或触发事件）时立刻回归站立帧，避免等待期间原地踏步
            this.hero.stopAnimate();
            return;
        }
        switch (step.type) {
            case ObjectMoveType.Dir:
                return this.hero.move(step.move, mover.currentSpeed);
            case ObjectMoveType.DirFace:
                this.hero.turn(step.face);
                return this.hero.move(step.move, mover.currentSpeed);
            case ObjectMoveType.Special:
                return this.hero.move(mover.moveDirection, mover.currentSpeed);
            case ObjectMoveType.Face:
                this.hero.turn(step.value);
                break;
            case ObjectMoveType.Teleport: {
                const tx = step.rel ? tile.x + step.x : step.x;
                const ty = step.rel ? tile.y + step.y : step.y;
                this.hero.setPosition(tx, ty);
                break;
            }
            case ObjectMoveType.Jump: {
                const tx = step.rel ? tile.x + step.x : step.x;
                const ty = step.rel ? tile.y + step.y : step.y;
                return this.hero.jumpTo(tx, ty, mover.currentSpeed, false);
            }
            case ObjectMoveType.AnimDir:
                this.hero.setHeroAnimateDirection(step.dir);
                break;
            case ObjectMoveType.Speed:
                break;
        }
    }

    onSetFaceDir(dir: FaceDirection): void {
        this.hero.turn(dir);
    }
}
