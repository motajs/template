import { ITexture } from '@motajs/render';
import { IHeroLocation, IMapLayer } from '@user/data-base';

export interface IMapHeroRenderer {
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
     * 添加跟随者
     * @param image 跟随者图块数字
     * @param id 跟随者的 id，用于删除操作
     */
    addFollower(image: number, id: string): void;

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
     * 设置跟随者的不透明度
     * @param identifier 跟随者标识符
     * @param alpha 跟随者不透明度
     */
    setFollowerAlpha(identifier: string, alpha: number): void;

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
     * 摧毁这个门动画渲染器，释放相关资源
     */
    destroy(): void;
}
