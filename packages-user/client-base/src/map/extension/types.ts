import { ExcitationCurve } from '@motajs/animate';
import { ITexture } from '@motajs/render';
import { IHeroLocation, IMapLayer } from '@user/data-base';
import { ISaveableContent } from '@user/data-common';

export interface IMapHeroFollowerSave {
    /** 跟随者图块数字 */
    readonly tile: number;
    /** 跟随者唯一标识符 */
    readonly id: string;
    /** 跟随者不透明度，缺省为 1 */
    readonly alpha?: number;
}

export interface IMapHeroFollowerInfo {
    /** 跟随者图块数字 */
    readonly tile: number;
    /** 跟随者唯一标识符 */
    readonly id: string;
    /** 跟随者不透明度 */
    readonly alpha: number;
}

export interface IMapHeroRendererSave {
    /** 勇士不透明度 */
    readonly alpha: number;
    /** 勇士是否可见，缺省为 true */
    readonly visible?: boolean;
    /** 勇士自定义贴图别名，缺省为空字符串（使用默认贴图） */
    readonly icon?: string;
    /** 跟随者列表，缺省为空 */
    readonly followers?: readonly IMapHeroFollowerSave[];
}

export interface IMapHeroRenderer extends ISaveableContent<IMapHeroRendererSave> {
    /** 当前绑定的地图图层 */
    readonly layer: IMapLayer | null;

    /**
     * 绑定勇士位置对象，监听其位置、楼层与移动事件
     * @param hero 勇士位置对象，`null` 表示解绑
     */
    bindHero(hero: IHeroLocation | null): void;

    /**
     * 切换当前渲染所在的地图图层，会自动迁移勇士与跟随者的覆盖层图块
     * @param layer 目标图层，`null` 表示仅销毁当前覆盖层图块
     */
    bindLayer(layer: IMapLayer | null): void;

    /**
     * 设置勇士图片
     * @param image 勇士使用的图片
     */
    setImage(image: ITexture): void;

    /**
     * 设置勇士默认贴图别名，当自定义贴图别名为空时使用该贴图
     * @param alias 默认贴图别名
     */
    setDefaultIcon(alias: string): void;

    /**
     * 设置勇士自定义贴图别名，空字符串表示恢复默认贴图
     * @param alias 贴图别名
     */
    setIcon(alias: string): void;

    /**
     * 获取当前勇士自定义贴图别名，空字符串表示使用默认贴图
     */
    getIcon(): string;

    /**
     * 获取当前勇士不透明度（不含可见性状态）
     */
    getAlpha(): number;

    /**
     * 获取当前勇士是否可见
     */
    getVisible(): boolean;

    /**
     * 设置勇士是否可见
     * @param visible 是否可见
     */
    setVisible(visible: boolean): void;

    /**
     * 添加跟随者
     * @param image 跟随者图块数字
     * @param id 跟随者的 id，不传则自动分配
     */
    addFollower(image: number, id?: string): string;

    /**
     * 获取当前跟随者数量
     */
    getFollowerCount(): number;

    /**
     * 获取当前跟随者快照列表
     */
    getFollowerList(): readonly IMapHeroFollowerInfo[];

    /**
     * 按索引移除跟随者（从 0 开始计数）
     * @param index 跟随者索引
     * @param animate 是否播放后续跟随者补位动画
     */
    removeFollowerByIndex(index: number, animate: boolean): Promise<void>;

    /**
     * 移除指定图块数字对应的全部跟随者
     * @param tile 跟随者图块数字
     * @param animate 是否播放后续跟随者补位动画
     */
    removeFollowersByTile(tile: number, animate: boolean): Promise<void>;

    /**
     * 取消跟随者
     * @param follower 跟随者的 id
     * @param animate 填 `true` 的话，如果删除了中间的跟随者，后续跟随者会使用移动动画移动到下一格，否则瞬移至下一格
     */
    removeFollower(follower: string, animate: boolean): Promise<void>;

    /**
     * 移除所有跟随者
     */
    removeAllFollowers(): void;

    /**
     * 设置勇士不透明度
     * @param alpha 不透明度
     */
    setAlpha(alpha: number): void;

    /**
     * 在指定时长内将勇士不透明度平滑过渡至目标值
     * @param alpha 目标不透明度（0 到 1）
     * @param time 过渡时长（毫秒），小于等于 0 时立即生效
     * @param curve 速率曲线，默认线性
     */
    transitionAlpha(
        alpha: number,
        time?: number,
        curve?: ExcitationCurve
    ): Promise<void>;

    /**
     * 立即中止进行中的勇士不透明度过渡
     * @param snapToTarget 为 true 时立即落位到目标不透明度，默认 true
     */
    stopAlphaTransition(snapToTarget?: boolean): void;

    /**
     * 设置跟随者的不透明度
     * @param identifier 跟随者标识符
     * @param alpha 跟随者不透明度
     */
    setFollowerAlpha(identifier: string, alpha: number): void;

    /**
     * 获取勇士当前的实时视觉网格坐标（含移动中的小数插值），未绑定图层时返回 null
     */
    getHeroVisualPos(): { readonly x: number; readonly y: number } | null;

    /**
     * 暂停勇士及跟随者的行走帧动画并恢复至站立帧（不中断已有位移动画）
     */
    stopAnimate(): void;

    /**
     * 设置是否跳过移动与跳跃过渡动画（供录像回退补跑等场景直接同步落位）
     * @param skip 为 true 时立即同步落位
     */
    setSkipAnimate(skip: boolean): void;

    /**
     * 摧毁这个勇士渲染器，释放相关资源
     */
    destroy(): void;
}

export interface IMapDoorRenderer {
    /** 当前绑定的地图图层 */
    readonly layer: IMapLayer | null;

    /**
     * 切换当前绑定的地图图层，自动解绑旧图层钩子并绑定新图层钩子
     * @param layer 目标图层，`null` 表示仅解绑
     */
    bindLayer(layer: IMapLayer | null): void;

    /**
     * 开启指定位置的门，播放开门动画
     * @param x 门横坐标
     * @param y 门纵坐标
     */
    openDoor(x: number, y: number): Promise<void>;

    /**
     * 在指定位置执行关门动画
     * @param num 门图块数字
     * @param x 门横坐标
     * @param y 门纵坐标
     */
    closeDoor(num: number, x: number, y: number): Promise<void>;

    /**
     * 设置开关门动画两帧之间的间隔
     * @param interval 开门动画间隔
     */
    setAnimateInterval(interval: number): void;

    /**
     * 设置是否跳过开关门帧动画等待（供录像回退补跑等场景直接完成）
     * @param skip 为 true 时立即跳过等待
     */
    setSkipAnimate(skip: boolean): void;

    /**
     * 摧毁这个门动画渲染器，释放相关资源
     */
    destroy(): void;
}

export interface IMapDynamicTileRenderer {
    /** 当前绑定的地图图层 */
    readonly layer: IMapLayer | null;

    /**
     * 切换当前绑定的地图图层，自动解绑旧图层钩子并绑定新图层钩子
     * @param layer 目标图层，`null` 表示仅解绑
     */
    bindLayer(layer: IMapLayer | null): void;

    /**
     * 判断当前是否存在正在执行移动动画的动态图块
     */
    isMoving(): boolean;

    /**
     * 设置是否跳过动态图块位移动画（供录像回退补跑等场景直接同步落位）
     * @param skip 为 true 时立即同步落位
     */
    setSkipAnimate(skip: boolean): void;

    /**
     * 摧毁这个动态图块渲染器，释放相关资源
     */
    destroy(): void;
}
