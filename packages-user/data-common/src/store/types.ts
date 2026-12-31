import { SelectKey } from '@motajs/common';
import { FaceDirection, IFacedTileLocator } from '../common';
import { IReadonlyGameEvent } from '../event';

//#region tile

export const enum TileType {
    /** 未知或尚未归类的图块 */
    Unknown,
    /** 空白图块 */
    None,
    /** 普通图块 */
    Terrain,
    /** 道具类图块 */
    Item,
    /** 怪物类图块 */
    Enemy,
    /** NPC 类图块 */
    Npc,
    /** 自动元件 */
    Autotile,
    /** Tileset 切片图块 */
    Tileset
}

export const enum PassBit {
    /** 上方向掩码 */
    Up = 0b0001,
    /** 右方向掩码 */
    Right = 0b0010,
    /** 下方向掩码 */
    Down = 0b0100,
    /** 左方向掩码 */
    Left = 0b1000
}

export interface ITilePassData {
    /** 是否仅当图块处在事件层时生效 */
    readonly onlyEvents: boolean;
    /** 可以离开的方向 */
    readonly outPass: number;
    /** 可以进入的方向 */
    readonly inPass: number;
}

export interface ITileDoorInfo {
    /** 开门所需并消耗的钥匙及数量，例如 `{ yellowKey: 1 }` */
    readonly keys?: Readonly<Record<string, number>>;
    /** 开门需要持有但不消耗的钥匙及最低数量，例如 `{ masterKey: 1 }` */
    readonly requireKeys?: Readonly<Record<string, number>>;
    /** 是否允许直接撞击开启（不填时：配置了 `keys` 或 `requireKeys` 默认 `true`，否则默认 `false`） */
    readonly canOpen?: boolean;
    /** 开关门动画每帧间隔（ms），不填回退默认间隔 */
    readonly time?: number;
    /** 开门音效名，不填回退默认 `'door.opus'` */
    readonly openSound?: string;
    /** 关门音效名，不填回退默认 `'door.opus'` */
    readonly closeSound?: string;
}

export interface ITileRawData {
    /** 图块数字 */
    readonly num: number;
    /** 图块字符串 id */
    readonly id: string;
    /** 默认事件，键表示优先级，值表示事件 id */
    readonly events: Record<number, string>;
    /** 图块逻辑类型 */
    readonly type: TileType;
    /** 图块的通行性对象 */
    readonly pass: ITilePassData;
    /**
     * 事件可通行性，当为 `false` 时，玩家会通过撞击触发图块的触发器，
     * 当为 `true` 时，玩家会通过走上去触发图块的触发器。类似于旧样板的 `noPass`
     */
    readonly eventPass: boolean;
    /**
     * 图块是否包含半透明像素，对于只有完全不透明和完全透明像素的素材，此项为 `false`，否则应为 `true`。
     * 不要将不满足条件的素材设为 `true`，这会大幅拖慢地图渲染速度。
     */
    readonly translucence: boolean;
    /** 当前图块的朝向绑定信息，如果其他图块的朝向绑定也包含此图块，那么会合并，若产生冲突则所有绑定均失效 */
    readonly faceIds: [dir: FaceDirection, num: number][];
    /** 门类图块的开门配置（钥匙需求、动画帧间隔、开关门音效等） */
    readonly doorInfo?: ITileDoorInfo;
    /** 是否可被破墙镐或地震卷轴破坏（为 true 时允许破坏） */
    readonly canBreak?: boolean;
    /** 是否可被冰冻徽章冻结消除（为 true 时允许消除） */
    readonly canFreeze?: boolean;
}

export interface ITileStore {
    /**
     * 获取指定图块数字对应的完整原始定义
     * @param num 图块数字
     */
    getData(num: number): ITileRawData | null;

    /**
     * 获取指定图块数字对应的事件列表
     * @param num 图块数字
     */
    getEvent(num: number): ReadonlyMap<number, string>;

    /**
     * 获取指定图块数字对应的图块类型
     * @param num 图块数字
     */
    getType(num: number): TileType;

    /**
     * 添加一个图块定义；若 `num` 或 `id` 冲突则警告并覆盖
     * @param data 图块原始定义
     */
    addTile(data: ITileRawData): void;

    /**
     * 静默写入或覆盖一个图块定义，不输出冲突警告
     * @param data 图块原始定义
     */
    setTile(data: ITileRawData): void;

    /**
     * 按图块数字删除图块定义及其双向索引
     * @param num 图块数字
     */
    deleteTile(num: number): void;

    /**
     * 根据图块 id 查询对应图块数字
     * @param id 图块 id
     */
    idToNumber(id: string): number | undefined;

    /**
     * 根据图块数字查询对应图块 id
     * @param num 图块数字
     */
    numberToId(num: number): string | undefined;

    /**
     * 传入图块数字或 id，返回图块数字
     * @param token 图块数字或 id
     */
    num(token: number | string): number | undefined;

    /**
     * 传入图块数字或 id，返回图块 id
     * @param token 图块数字或 id
     */
    id(token: number | string): string | undefined;

    /**
     * 传入图块数字或 id，返回图块数字和 id
     * @param token 图块数字或 id
     */
    identity(token: number | string): [number, string] | [];
}

//#endregion

//#region item

export const enum ItemCategory {
    /** 未知或尚未归类的道具 */
    Unknown,
    /** 永久道具，使用后不会消耗 */
    Constant,
    /** 一次性道具，使用后消耗 */
    Consumable,
    /** 即捡即用道具，捡到立刻生效 */
    Pick,
    /** 装备类道具，可装备 / 卸下 */
    Equipment
}

export interface IItemEffect<THero, State = unknown, Attr = unknown> {
    /**
     * 道具使用事件内容对于 `Pick` 类型，会在拾取时触发；
     * 对于 `Constant` 和 `Consumable` 类型，会在使用时触发。
     */
    readonly useEvent?: string;

    /**
     * 消耗类道具是否由 `useEvent` / `useEffect` 自行控制数量扣减（默认 false，使用一次自动扣减 1）
     */
    readonly manualConsume?: boolean;

    /**
     * 纯勇士属性修改效果，用于血瓶、宝石等直接修改勇士属性的道具。
     * 可与 `useEffect` 共存，也会被数据统计等功能在隔离属性对象上无副作用模拟调用。
     * @param attr 可修改的勇士属性对象
     * @param ratio 当前楼层倍率
     * @param item 当前道具数据
     */
    attrEffect?(attr: Attr, ratio: number, item: IItemRawData<THero>): void;

    /**
     * 道具使用效果，使用道具时调用。对于 `Pick` 类型，会在拾取时触发；
     * 对于 `Constant` 和 `Consumable` 类型，会在使用时触发。
     * @param item 当前道具数据
     * @param state 当前的数据端对象，即 `CoreState` 对象
     */
    useEffect?(item: IItemRawData<THero>, state: State): void;

    /**
     * 能否使用道具，仅对 `Constant` 和 `Consumable` 类型的道具生效
     * @param item 当前道具数据
     * @param state 当前的数据端对象，即 `CoreState` 对象
     */
    canUse?(item: IItemRawData<THero>, state: State): boolean;

    /**
     * 获取动态道具说明文本，优先于 `item.jsonc` 中的静态 `text` 字段
     * @param item 当前道具数据
     * @param state 当前的数据端对象，即 `CoreState` 对象
     */
    getText?(item: IItemRawData<THero>, state: State): string;
}

export interface IItemEquipData<THero> {
    /** 可以装备至的装备槽，`number` 表示指定索引装备槽，`string` 表示指定装备槽名称，每个装备槽之间为或的关系 */
    readonly slots: (number | string)[];
    /** 动画 id */
    readonly animate: string;
    /** 数值加成 */
    readonly value: Record<SelectKey<THero, number>, number>;
    /** 百分比加成 */
    readonly percentage: Record<SelectKey<THero, number>, number>;
    /** 穿上装备事件 */
    readonly loadEvent: unknown;
    /** 脱下装备事件 */
    readonly unloadEvent: unknown;
}

export interface IItemRawData<THero> {
    /** 道具在地图上的图块数字 */
    readonly num: number;
    /** 道具分类 */
    readonly category: ItemCategory;
    /** 道具显示名称 */
    readonly name: string;
    /** 道具描述文本 */
    readonly text: string;

    /** 是否在道具栏中隐藏 */
    readonly hideInToolbox: boolean;

    /** 道具效果对象（非 Equipment 类型） */
    readonly effect?: IItemEffect<THero>;
    /** 装备道具属性（Equipment 类型） */
    readonly equip?: IItemEquipData<THero>;
}

export interface IItemStore<THero> {
    /**
     * 获取指定图块数字或图块 id 对应的道具原始数据
     * @param token 道具图块数字或图块 id
     */
    getData(token: number | string): IItemRawData<THero> | null;

    /**
     * 获取指定图块数字对应的道具分类
     * @param num 道具图块数字
     */
    getCategory(num: number): ItemCategory;

    /**
     * 添加一个道具原始数据定义
     * @param data 道具原始数据
     */
    addItem(data: IItemRawData<THero>): void;

    /**
     * 静默写入或覆盖道具原始数据定义，不输出冲突警告
     * @param data 道具原始数据
     */
    setItem(data: IItemRawData<THero>): void;

    /**
     * 按图块数字删除道具原始数据定义
     * @param num 道具图块数字
     */
    deleteItem(num: number): void;
}

//#endregion

//#region map

export const enum ChangeFloorType {
    /** 指定具体位置的楼层切换方式 */
    Specified,
    /** 仅指定相对关系的楼层切换方式 */
    Related
}

export const enum ChangeFloorTarget {
    /** 切换至前一层 */
    Previous,
    /** 切换至后一层 */
    Next
}

export const enum ChangeFloorPos {
    /** 原地不动 */
    Stand,
    /** 左右对称位置 */
    SymmetryX,
    /** 上下对称位置 */
    SymmetryY,
    /** 中心对称位置 */
    CentralSymmetry
}

export interface IChangeFloorData {
    /** 切换至的楼层 id 的切换方式 */
    readonly floorType: ChangeFloorType;
    /** 指定具体位置的切换楼层方式下，切换至的具体楼层 */
    readonly targetFloor?: string;
    /** 相对关系的楼层切换方式下，切换至的楼层代号 */
    readonly relatedFloor?: ChangeFloorTarget;

    /** 切换至的目标位置的切换方式 */
    readonly posType: ChangeFloorType;
    /** 指定具体位置的位置切换方式下，切换至的具体位置，朝向填写 `FaceDirection.Unknown` 视为维持 */
    readonly targetPos?: IFacedTileLocator;
    /** 相对关系的位置切换方式下，切换至的位置代号 */
    readonly relatedPos?: ChangeFloorPos;
}

export interface IMapImageData {
    /** 图片名称 */
    readonly name: string;
    /** 横坐标 */
    readonly x: number;
    /** 纵坐标 */
    readonly y: number;
    /** 是否隐藏该楼层贴图，默认 false */
    readonly disabled?: boolean;
}

export interface IMapRawData {
    /** 楼层 id */
    readonly floorId: string;
    /** 楼层名称 */
    readonly title: string;
    /** 地图宽度 */
    readonly width: number;
    /** 是否允许传送至此楼层 */
    readonly canFlyTo: boolean;
    /** 是否允许从本楼层传送出去 */
    readonly canFlyFrom: boolean;
    /** 是否允许使用快捷商店 */
    readonly canUseQuickShop: boolean;
    /** 是否禁止在浏览地图中查看本楼层 */
    readonly cannotViewMap: boolean;
    /** 是否禁止在此楼层瞬移 */
    readonly cannotMoveDirectly?: boolean;
    /** 是否为地下层 */
    readonly underGround?: boolean;
    /** 上楼点坐标 */
    readonly upFloor?: readonly [number, number];
    /** 下楼点坐标 */
    readonly downFloor?: readonly [number, number];
    /** 楼传落点坐标 */
    readonly flyPoint?: readonly [number, number];
    /** 默认地面图块 id */
    readonly defaultGround: string;
    /** 宝石与血瓶的显伤倍率 */
    readonly ratio: number;
    /** 本层背景音乐 */
    readonly bgm?: string;
    /** 楼层贴图列表 */
    readonly images?: readonly IMapImageData[];
    /** 楼层默认画面色调 RGBA */
    readonly color?: string;
    /** 楼层天气配置 */
    readonly weather?: readonly [string, number];
    /** 首次到达本楼层时触发的事件 id */
    readonly firstArrive?: string;
    /** 每次到达本楼层时触发的事件 id */
    readonly eachArrive?: string;
    /** 推完本楼层全部箱子后触发的事件 id */
    readonly afterPushBox?: string;
    /** 坐标级禁止离开方向映射，键为 `"x,y"`，值为禁止离开的方向列表 */
    readonly cannotMove?: Readonly<Record<string, readonly FaceDirection[]>>;
    /** 坐标级禁止进入方向映射，键为 `"x,y"`，值为禁止向该方向进入的方向列表 */
    readonly cannotMoveIn?: Readonly<Record<string, readonly FaceDirection[]>>;
    /** 地图数组 */
    readonly map: Record<number, number[]>;
    /** 每个地图图层的字符串别名 */
    readonly layerAlias: Record<number, string>;
    /** 每个地图图层中，指定位置坐标的点事件数据，外层键为图层纵深，中层键为图块位置索引，内层键为事件优先级 */
    readonly events: Record<number, Record<number, Record<number, string>>>;
    /** 每个地图图层中，指定位置图块实例的初始图块事件数据（随该图块移动或消除），外层键为图层纵深，中层键为图块位置索引，内层键为事件优先级 */
    readonly tileEvents?: Record<
        number,
        Record<number, Record<number, string>>
    >;
}

export interface IMapStore {
    /**
     * 根据地图 id 获取指定地图的原始数据
     * @param floorId 楼层 id
     */
    getMap(floorId: string): IMapRawData | null;

    /**
     * 添加地图的原始数据定义
     * @param map 地图原始数据
     */
    addMap(map: IMapRawData): void;
}

//#endregion

//#region event

export interface IGameEventStore {
    /**
     * 添加事件实例
     * @param id 事件 id
     * @param event 事件内容
     */
    addEvent(
        id: string,
        event: IReadonlyGameEvent<Record<string, any>, Record<string, any>, any>
    ): void;

    /**
     * 静默写入或覆盖事件实例，不输出冲突警告
     * @param id 事件 id
     * @param event 事件内容
     */
    setEvent(
        id: string,
        event: IReadonlyGameEvent<Record<string, any>, Record<string, any>, any>
    ): void;

    /**
     * 删除指定事件实例
     * @param id 事件 id
     */
    deleteEvent(id: string): void;

    /**
     * 根据事件 id 获取事件实例
     * @param id 事件 id
     */
    getEvent<
        P extends Record<string, any>,
        E extends Record<string, any>,
        R = void
    >(
        id: string
    ): IReadonlyGameEvent<P, E, R> | null;
}

//#endregion

//#region enemy

export interface IEnemyRawData<T> {
    /** 怪物的图块数字 */
    readonly num: number;
    /** 怪物数据定义 */
    readonly attribute: Readonly<T>;
    /** 怪物拥有的特殊属性，键表示特殊属性数字，值表示特殊属性数值 */
    readonly special: Record<number, any>;
}

export interface IEnemyStore<T> {
    /**
     * 添加怪物原始数据定义
     * @param enemy 怪物原始数据
     */
    addEnemy(enemy: IEnemyRawData<T>): void;

    /**
     * 静默写入或覆盖怪物原始数据定义，不输出冲突警告
     * @param enemy 怪物原始数据
     */
    setEnemy(enemy: IEnemyRawData<T>): void;

    /**
     * 按图块数字删除怪物原始数据定义
     * @param num 怪物图块数字
     */
    deleteEnemy(num: number): void;

    /**
     * 根据图块数字或图块 id 获取怪物原始数据
     * @param token 怪物的图块数字或图块 id
     */
    getEnemy(token: number | string): IEnemyRawData<T> | null;
}

//#endregion
