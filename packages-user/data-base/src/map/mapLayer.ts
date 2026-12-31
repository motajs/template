import { clamp, isNil } from 'lodash-es';
import {
    IDynamicBlockSave,
    IDynamicTile,
    IGameMap,
    ILayerEventView,
    ILayerLocation,
    IMapLayerData,
    IMapLayerHookController,
    IMapLayerHooks,
    IMapLayerSave,
    IResizableMapLayer,
    IStaticBlockSave,
    IStaticTile
} from './types';
import { Hookable, HookController, ITileLocator } from '@motajs/common';
import {
    FaceDirection,
    IDataCommon,
    ILocationHelper,
    ILocationIndexer,
    IRoleFaceBinder,
    MapLocIndexer,
    SaveCompression,
    shouldReplay
} from '@user/data-common';
import { DynamicTile } from './dynamicTile';
import { LayerEventView } from './eventView';
import { StaticTile } from './staticTile';
import { dataBaseLogger } from '../logger';

export class MapLayer
    extends Hookable<IMapLayerHooks, IMapLayerHookController>
    implements IResizableMapLayer
{
    readonly state: IDataCommon;
    readonly indexer: ILocationHelper;

    width: number;
    height: number;
    empty: boolean = true;
    zIndex: number = 0;
    visible: boolean = true;

    faceBinder: IRoleFaceBinder;

    /** 静态图块不透明度稀疏映射，key = y * width + x，仅存小于 1 的值 */
    private readonly blockAlpha: Map<number, number> = new Map();

    /** 地图图块数组 */
    private mapArray: Uint32Array;
    /** 地图数据引用 */
    private mapData: IMapLayerData;
    /** 静态图块实例缓存，key = y * width + x */
    private readonly staticTileCache: Map<number, StaticTile> = new Map();
    /** 坐标到动态图块集合的映射，外层 key = y，内层 key = x */
    private readonly tilePosMap: Map<number, Map<number, Set<IDynamicTile>>> =
        new Map();
    /** 图层的所有已缓存位置的动态图块，目的是能够持有更新前的位置，从而在图块更新时能够更新内部存储 */
    private readonly cachedDynamics: Map<IDynamicTile, ITileLocator> =
        new Map();
    /** 图层脏标记 */
    private layerDirty: boolean = false;
    /** 图层参考基准，用于存档压缩对比 */
    private refArray: Uint32Array | null = null;
    /** 图层参考基准对应的宽度 */
    private refWidth: number = 0;
    /** 图层参考基准对应的高度 */
    private refHeight: number = 0;

    /** 点事件视图，key = y * width + x */
    private readonly pointEvents: Map<number, ILayerEventView> = new Map();
    /** 地图原始配置中各格静态图块实例的初始图块事件，key = y * width + x */
    private readonly initialTileEvents: Map<
        number,
        {
            readonly tileNum: number;
            readonly events: ReadonlyMap<number, string>;
        }
    > = new Map();

    constructor(
        width: number,
        height: number,
        readonly map: IGameMap,
        readonly alias: string
    ) {
        super();
        this.state = map.state;
        this.faceBinder = this.state.roleFace;
        this.width = width;
        this.height = height;
        const area = width * height;
        this.mapArray = new Uint32Array(area);
        this.mapData = {
            expired: false,
            array: this.mapArray
        };
        this.indexer = map.indexer;
    }

    protected createController(
        hook: Partial<IMapLayerHooks>
    ): IMapLayerHookController {
        return new MapLayerHookController(this, hook);
    }

    //#region 事件操作

    /**
     * 将所有已创建的点事件视图恢复到原始纯基准
     */
    private resetPointEvents(): void {
        this.pointEvents.forEach(v => v.reset());
    }

    event(x: number, y: number): ILayerEventView | null {
        if (!this.inMap(x, y)) return null;
        const index = this.indexer.index(x, y);
        let eventView = this.pointEvents.get(index);
        if (!eventView) {
            eventView = new LayerEventView();
            this.pointEvents.set(index, eventView);
        }
        return eventView;
    }

    getPointEvent(x: number, y: number): ReadonlyMap<number, string> | null {
        return this.event(x, y)?.get() ?? null;
    }

    setInitialTileEvents(
        x: number,
        y: number,
        events: ReadonlyMap<number, string>
    ): void {
        if (!this.inMap(x, y)) return;
        const index = this.indexer.index(x, y);
        const tileNum = this.mapArray[index];
        if (events.size === 0) {
            this.initialTileEvents.delete(index);
        } else {
            this.initialTileEvents.set(index, {
                tileNum,
                events: new Map(events)
            });
        }
        const cached = this.staticTileCache.get(index);
        if (cached) {
            cached.restoreInitialEvents();
        }
    }

    getInitialTileEvents(
        x: number,
        y: number,
        currentTileNum: number
    ): ReadonlyMap<number, string> | null {
        if (!this.inMap(x, y)) return null;
        const index = this.indexer.index(x, y);
        const entry = this.initialTileEvents.get(index);
        if (!entry || entry.tileNum !== currentTileNum) return null;
        return entry.events;
    }

    //#endregion

    //#region 静态图层操作

    inMap(x: number, y: number): boolean {
        return x >= 0 && y >= 0 && x < this.width && y < this.height;
    }

    @shouldReplay('Setting map layer block should be replayed.')
    setBlock(block: number, x: number, y: number): void {
        if (!this.inMap(x, y)) return;
        const index = this.indexer.index(x, y);
        if (block === this.mapArray[index]) return;
        this.mapArray[index] = block;
        this.staticTileCache.get(index)?.restoreDefaultEvents();
        if (block === 0) {
            this.blockAlpha.delete(index);
        }
        this.layerDirty = true;
        this.forEachHook(hook => {
            hook.onUpdateBlock?.(block, x, y);
        });
        if (block !== 0) {
            this.empty = false;
        }
    }

    setVisible(visible: boolean): void {
        if (this.visible === visible) return;
        this.visible = visible;
        this.layerDirty = true;
        this.forEachHook(hook => {
            hook.onUpdateVisible?.(visible);
        });
    }

    setBlockAlpha(x: number, y: number, alpha: number): void {
        if (!this.inMap(x, y)) return;
        const clamped = clamp(alpha, 0, 1);
        const index = this.indexer.index(x, y);
        const prev = this.blockAlpha.get(index) ?? 1;
        if (prev === clamped) return;
        if (clamped >= 1) {
            this.blockAlpha.delete(index);
        } else {
            this.blockAlpha.set(index, clamped);
        }
        this.layerDirty = true;
        this.forEachHook(hook => {
            hook.onUpdateBlockAlpha?.(x, y, clamped);
        });
    }

    getBlockAlpha(x: number, y: number): number {
        if (!this.inMap(x, y)) return 1;
        const index = this.indexer.index(x, y);
        return this.blockAlpha.get(index) ?? 1;
    }

    iterateBlockAlphas(): Iterable<[number, number]> {
        return this.blockAlpha.entries();
    }

    getBlock(x: number, y: number): number {
        if (!this.inMap(x, y)) {
            return -1;
        }
        return this.mapArray[y * this.width + x];
    }

    @shouldReplay('Removing map layer block should be replayed.')
    removeBlock(x: number, y: number): number {
        if (!this.inMap(x, y)) {
            return -1;
        }
        const before = this.getBlock(x, y);
        this.setBlock(0, x, y);
        return before;
    }

    getTile(x: number, y: number): IStaticTile | null {
        if (!this.inMap(x, y)) return null;
        const index = this.map.indexer.index(x, y);
        let staticTile = this.staticTileCache.get(index);
        if (!staticTile) {
            staticTile = new StaticTile(x, y, this);
            this.staticTileCache.set(index, staticTile);
        }
        return staticTile;
    }

    getLocationData(x: number, y: number): ILayerLocation | null {
        if (!this.inMap(x, y)) return null;
        const staticTile = this.getTile(x, y);
        const num = staticTile?.num() ?? 0;
        const dynamics = this.getDynamicTilesAt(x, y);
        return {
            locator: { x, y },
            tile: num,
            dynamics,
            static: staticTile
        };
    }

    @shouldReplay('Setting map layer data should be replayed.')
    putMapData(array: Uint32Array, x: number, y: number, width: number): void {
        if (array.length % width !== 0) {
            dataBaseLogger.warn(1);
        }
        this.layerDirty = true;
        const h = Math.ceil(array.length / width);
        if (width === this.width && h === this.height) {
            this.mapArray.set(array);
            this.staticTileCache.clear();
            this.forEachHook(hook => {
                hook.onUpdateArea?.(x, y, width, h);
            });
            return;
        }
        const w = this.width;
        const r = x + width;
        const b = y + h;
        if (x < 0 || y < 0 || r > w || b > this.height) {
            dataBaseLogger.warn(2);
        }
        const nl = Math.max(x, 0);
        const nt = Math.max(y, 0);
        const nr = Math.min(r, w);
        const nb = Math.min(b, this.height);
        const nw = nr - nl;
        const nh = nb - nt;
        let empty = true;
        for (let ny = 0; ny < nh; ny++) {
            const start = ny * nw;
            const offset = (ny + nt) * w + nl;
            const sub = array.subarray(start, start + nw);
            if (empty && sub.some(v => v !== 0)) {
                empty = false;
            }
            this.mapArray.set(sub, offset);
            for (let nx = 0; nx < nw; nx++) {
                this.staticTileCache.get(offset + nx)?.restoreDefaultEvents();
            }
        }
        this.forEachHook(hook => {
            hook.onUpdateArea?.(x, y, width, h);
        });
        this.empty &&= empty;
    }

    getMapData(): Uint32Array;
    getMapData(
        x: number,
        y: number,
        width: number,
        height: number
    ): Uint32Array;
    getMapData(
        x?: number,
        y?: number,
        width?: number,
        height?: number
    ): Uint32Array {
        if (isNil(x)) {
            return new Uint32Array(this.mapArray);
        }
        if (isNil(y) || isNil(width) || isNil(height)) {
            dataBaseLogger.warn(3);
            return new Uint32Array();
        }
        const w = this.width;
        const h = this.height;
        const r = x + width;
        const b = y + height;
        if (x < 0 || y < 0 || r > w || b > h) {
            dataBaseLogger.warn(4);
        }
        const nl = Math.max(x, 0);
        const nt = Math.max(y, 0);
        const nr = Math.min(r, w);
        const nb = Math.min(b, this.height);
        const nw = nr - nl;
        const res = new Uint32Array(width * height);
        const arr = this.mapArray;
        for (let ny = nt; ny < nb; ny++) {
            const lineStart = ny * w + nl;
            const dy = ny - y;
            res.set(arr.subarray(lineStart, lineStart + nw), dy * width);
        }
        return res;
    }

    @shouldReplay('Setting map layer reference should be replayed.')
    setMapRef(array: Uint32Array): void {
        if (array.length !== this.width * this.height) {
            dataBaseLogger.warn(
                16,
                array.length.toString(),
                (this.width * this.height).toString()
            );
            return;
        }
        this.mapData.expired = true;
        this.mapArray = array;
        this.staticTileCache.clear();
        this.mapData = {
            expired: false,
            array: this.mapArray
        };
        this.empty = !array.some(v => v !== 0);
        this.forEachHook(hook => {
            hook.onUpdateArea?.(0, 0, this.width, this.height);
        });
    }

    getMapRef(): IMapLayerData {
        return this.mapData;
    }

    @shouldReplay('Setting map layer block direction should be replayed.')
    setStaticDirection(x: number, y: number, direction: FaceDirection): number {
        const tile = this.getTile(x, y);
        if (!tile) return -1;
        return tile.setFaceDirection(direction);
    }

    *iterateBlocks(): Iterable<ILayerLocation> {
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const num = this.getBlock(x, y);
                if (num !== 0) {
                    yield this.getLocationData(x, y)!;
                }
            }
        }
    }

    //#endregion

    //#region 动态图层操作

    /**
     * 将动态图块登记到索引表中
     * @param tile 动态图块
     */
    private addDynamic(tile: IDynamicTile): void {
        const { x, y } = tile;
        const xMap = this.tilePosMap.getOrInsertComputed(y, () => new Map());
        const set = xMap.getOrInsertComputed(x, () => new Set());
        set.add(tile);
        // 需要使用不同引用的 locator，避免与 tile 本身的 locator 同引用导致缓存位置失效
        // 缓存位置的目的是能在动态图块位置更新时还持有旧位置，能够执行内部存储的移动
        this.cachedDynamics.set(tile, { x, y });
    }

    /**
     * 将动态图块从指定缓存坐标的索引表中移除，注意动态图块本身的位置与其所在的索引表可能不同，
     * 在动态图块位置更新时，指定位置可以用来移除旧位置的动态图块
     * @param tile 动态图块
     * @param x 横坐标
     * @param y 纵坐标
     */
    private removeDynamic(tile: IDynamicTile, x: number, y: number): void {
        this.cachedDynamics.delete(tile);
        this.tilePosMap.get(y)?.get(x)?.delete(tile);
    }

    @shouldReplay('Creating dynamic tile should be replayed.')
    createDynamic(num: number, x: number, y: number): IDynamicTile {
        const tile = new DynamicTile(num, x, y, this);
        this.addDynamic(tile);
        this.forEachHook(hook => hook.onCreateDynamic?.(tile));
        return tile;
    }

    @shouldReplay('Transfering static tile to dynamic should be replayed.')
    transferToDynamic(
        x: number,
        y: number,
        keepEvent: boolean = true
    ): IDynamicTile | null {
        if (!this.inMap(x, y)) {
            dataBaseLogger.warn(20, x.toString(), y.toString());
            return null;
        }
        const num = this.getBlock(x, y);
        if (num === 0) {
            dataBaseLogger.warn(19, x.toString(), y.toString());
        }
        const staticTile = this.getTile(x, y);
        const keptEvents =
            staticTile && keepEvent
                ? new Map(staticTile.tileEvent().get())
                : null;
        this.setBlock(0, x, y);
        const tile = this.createDynamic(num, x, y);
        if (keptEvents) {
            const ev = tile.tileEvent();
            ev.clear();
            for (const [priority, id] of keptEvents) {
                ev.set(priority, id);
            }
        }
        staticTile?.tileEvent().clear();
        return tile;
    }

    /**
     * 真正执行动态到静态的转换
     * @param tile 动态图块实例
     * @param keepEvent 是否保持图块事件至静态图层
     */
    private toStatic(
        tile: IDynamicTile,
        keepEvent: boolean = true
    ): IStaticTile | null {
        this.setBlock(tile.num(), tile.x, tile.y);
        const staticTile = this.getTile(tile.x, tile.y);
        if (!staticTile) return null;
        if (keepEvent) {
            staticTile.syncTileEvent(tile);
        } else {
            // 不保留事件时，将复用的静态图块重置为默认事件
            staticTile.restoreDefaultEvents();
        }
        this.removeDynamic(tile, tile.x, tile.y);
        this.forEachHook(hook => hook.onDeleteDynamic?.(tile));
        return staticTile;
    }

    @shouldReplay('Transfering dynamic tile to static should be replayed.')
    transferToStatic(
        tile: IDynamicTile,
        keepEvent: boolean = true
    ): IStaticTile | null {
        const { x, y } = tile;
        if (!this.inMap(x, y)) {
            dataBaseLogger.warn(20, x.toString(), y.toString());
            return null;
        }
        if (this.getBlock(x, y) !== 0) {
            dataBaseLogger.warn(21, x.toString(), y.toString());
        }
        return this.toStatic(tile, keepEvent);
    }

    @shouldReplay('Transfering dynamic tile to static should be replayed.')
    transferToStaticIfSafe(
        tile: IDynamicTile,
        keepEvent: boolean = true
    ): IStaticTile | null {
        if (!this.inMap(tile.x, tile.y)) {
            dataBaseLogger.warn(20, tile.x.toString(), tile.y.toString());
            return null;
        }
        if (this.getBlock(tile.x, tile.y) !== 0) return null;
        return this.toStatic(tile, keepEvent);
    }

    @shouldReplay('Deleting dynamic tile should be replayed.')
    async deleteDynamic(tile: IDynamicTile): Promise<void> {
        this.removeDynamic(tile, tile.x, tile.y);
        const hooks = this.forEachHook(hook => hook.onDeleteDynamic?.(tile));
        await Promise.all(hooks);
    }

    getDynamicTilesAt(x: number, y: number): Iterable<IDynamicTile> {
        return this.tilePosMap.get(y)?.get(x) ?? new Set();
    }

    iterateDynamicTiles(): Iterable<IDynamicTile> {
        return this.cachedDynamics.keys();
    }

    @shouldReplay('Updating dynamic tile position should be replayed.')
    updateDynamicTile(tile: IDynamicTile): void {
        const oldPos = this.cachedDynamics.get(tile);
        if (oldPos) {
            this.removeDynamic(tile, oldPos.x, oldPos.y);
            oldPos.x = tile.x;
            oldPos.y = tile.y;
            this.addDynamic(tile);
        } else {
            this.addDynamic(tile);
            this.cachedDynamics.set(tile, { x: tile.x, y: tile.y });
        }
        this.forEachHook(hook => hook.onUpdateDynamicPosition?.(tile));
    }

    @shouldReplay('Moving block should be replayed.')
    async moveBlock(
        x: number,
        y: number,
        direction: FaceDirection,
        count: number = 1,
        time: number = 500,
        keepEvent: boolean = true
    ): Promise<void> {
        const dynamic = this.transferToDynamic(x, y, keepEvent);
        if (!dynamic) return;
        dynamic.mover.speed(time).step(direction, count);
        await dynamic.mover.start()?.onEnd;
        this.transferToStatic(dynamic, keepEvent);
    }

    //#endregion

    //#region 开关门

    @shouldReplay('Opening door should be replayed.')
    async openDoor(x: number, y: number): Promise<void> {
        const index = this.indexer.index(x, y);
        const num = this.mapArray[index];
        if (num === 0) return;
        await Promise.all(
            this.forEachHook(hook => {
                return hook.onOpenDoor?.(x, y);
            })
        );
        this.setBlock(0, x, y);
    }

    @shouldReplay('Closing door should be replayed.')
    async closeDoor(num: number, x: number, y: number): Promise<void> {
        const index = this.indexer.index(x, y);
        const nowNum = this.mapArray[index];
        if (nowNum !== 0) {
            dataBaseLogger.error(1, x.toString(), y.toString());
            return;
        }
        await Promise.all(
            this.forEachHook(hook => {
                return hook.onCloseDoor?.(num, x, y);
            })
        );
        this.setBlock(num, x, y);
    }

    //#endregion

    //#region 图层操作

    @shouldReplay('Setting z-index of map layer should be replayed.')
    setZIndex(zIndex: number): void {
        this.zIndex = zIndex;
    }

    @shouldReplay('Setting role face binder of map layer should be replayed.')
    setFaceBinder(binder: IRoleFaceBinder | null): void {
        if (!binder) return;
        this.faceBinder = binder;
    }

    dirty(): boolean {
        if (this.layerDirty) return true;
        for (const eventView of this.pointEvents.values()) {
            if (eventView.dirty()) return true;
        }
        return false;
    }

    markDirty(dirty: boolean): void {
        this.layerDirty = dirty;
    }

    /**
     * 判断当前图层的地图矩阵是否与参考基准完全一致
     */
    private isEqualToRef(): boolean {
        const ref = this.refArray;
        if (!ref) return false;
        if (this.refWidth !== this.width || this.refHeight !== this.height) {
            return false;
        }
        if (this.mapArray.length !== ref.length) return false;
        return !this.mapArray.some((v, i) => ref[i] !== v);
    }

    compareWith(data: Uint32Array): void {
        if (this.refArray) return;
        this.refArray = data;
        this.refWidth = this.width;
        this.refHeight = this.height;
        this.layerDirty = !this.isEqualToRef();
    }

    replaceReference(
        data: Uint32Array,
        width: number = this.width,
        height: number = this.height
    ): void {
        this.refArray = data;
        this.refWidth = width;
        this.refHeight = height;
        this.layerDirty = !this.isEqualToRef();
    }

    /**
     * 裁剪超出新图层范围的点事件，并按新宽度重建索引
     * @param oldWidth 变更前的图层宽度，用于解码旧索引
     */
    private cropPointEvents(oldWidth: number): void {
        const oldIndex = new MapLocIndexer();
        oldIndex.setWidth(oldWidth);
        for (const [index, eventView] of [...this.pointEvents]) {
            const { x, y } = oldIndex.locator(index);
            this.pointEvents.delete(index);
            if (this.inMap(x, y)) {
                const index = this.indexer.index(x, y);
                this.pointEvents.set(index, eventView);
            }
        }
    }

    @shouldReplay('Resizing map layer should be replayed.')
    resize(width: number, height: number): void {
        if (this.width === width && this.height === height) {
            return;
        }

        // 图层数组
        this.layerDirty = true;
        this.mapData.expired = true;
        const before = this.mapArray;
        const beforeWidth = this.width;
        const beforeHeight = this.height;
        const beforeArea = beforeWidth * beforeHeight;
        this.width = width;
        this.height = height;
        const area = width * height;
        const newArray = new Uint32Array(area);
        this.mapArray = newArray;
        if (beforeArea > area) {
            for (let ny = 0; ny < height; ny++) {
                const begin = ny * beforeWidth;
                newArray.set(before.subarray(begin, begin + width), ny * width);
            }
        } else {
            for (let ny = 0; ny < beforeHeight; ny++) {
                const begin = ny * beforeWidth;
                const end = begin + beforeWidth;
                newArray.set(before.subarray(begin, end), ny * width);
            }
        }
        this.mapData = {
            expired: false,
            array: this.mapArray
        };

        // 其他杂项清理
        this.cropPointEvents(beforeWidth);
        this.staticTileCache.clear();
        this.forEachHook(hook => {
            hook.onResize?.(width, height);
        });
    }

    @shouldReplay('Resizing map layer should be replayed.')
    resize2(width: number, height: number): void {
        this.layerDirty = true;
        if (this.width === width && this.height === height) {
            this.empty = true;
            this.mapArray.fill(0);
            this.pointEvents.clear();
            this.staticTileCache.clear();
            return;
        }

        // 图层数组
        this.mapData.expired = true;
        this.width = width;
        this.height = height;
        this.mapArray = new Uint32Array(width * height);
        this.mapData = {
            expired: false,
            array: this.mapArray
        };
        this.empty = true;

        // 其他杂项清理
        this.pointEvents.clear();
        this.staticTileCache.clear();
        this.forEachHook(hook => {
            hook.onResize?.(width, height);
        });
    }

    //#endregion

    //#region 存读档

    /**
     * 保存静态图块实例
     * @param compression 压缩级别
     */
    private saveStaticTiles(
        compression: SaveCompression
    ): Map<number, IStaticBlockSave> {
        const blocks = new Map<number, IStaticBlockSave>();
        for (const location of this.iterateBlocks()) {
            const tile = location.static;
            if (!tile || !tile.shouldSave()) continue;
            const index = this.map.indexer.locatorToIndex(location.locator);
            blocks.set(index, tile.saveState(compression));
        }
        return blocks;
    }

    /**
     * 保存动态图块实例
     * @param compression 压缩级别
     */
    private saveDynamicTiles(
        compression: SaveCompression
    ): Map<number, IDynamicBlockSave[]> {
        const blocks = new Map<number, IDynamicBlockSave[]>();
        for (const tile of this.iterateDynamicTiles()) {
            const index = this.map.indexer.locatorToIndex(tile.locator);
            const list = blocks.getOrInsert(index, []);
            list.push(tile.saveState(compression));
        }
        return blocks;
    }

    /**
     * 与参考行比较，返回与参考基准不同的行
     * @param refArray 参考基准数组
     */
    private diffRows(refArray: Uint32Array): Map<number, Uint32Array> {
        const rows = new Map<number, Uint32Array>();
        for (let row = 0; row < this.height; row++) {
            const start = row * this.width;
            const end = start + this.width;
            const slice = this.mapArray.subarray(start, end);
            const refSlice = refArray.subarray(start, end);
            const same = refSlice.every((v, i) => slice[i] === v);
            if (!same) {
                rows.set(row, new Uint32Array(slice));
            }
        }
        return rows;
    }

    /**
     * 以无压缩方式序列化当前图层
     */
    private saveNoCompression(): IMapLayerSave {
        return {
            width: this.width,
            height: this.height,
            fullMap: new Uint32Array(this.mapArray),
            staticBlocks: this.saveStaticTiles(SaveCompression.NoCompression),
            dynamicBlocks: this.saveDynamicTiles(SaveCompression.NoCompression),
            pointEvents: this.savePointEvents()
        };
    }

    /**
     * 以低压缩方式序列化当前图层
     */
    private saveLowCompression(): IMapLayerSave {
        const statics = this.saveStaticTiles(SaveCompression.LowCompression);
        const dynamics = this.saveDynamicTiles(SaveCompression.LowCompression);
        if (this.layerDirty && (!this.refArray || !this.isEqualToRef())) {
            return {
                width: this.width,
                height: this.height,
                fullMap: new Uint32Array(this.mapArray),
                staticBlocks: statics,
                dynamicBlocks: dynamics,
                pointEvents: this.savePointEvents()
            };
        } else {
            return {
                width: this.width,
                height: this.height,
                staticBlocks: statics,
                dynamicBlocks: dynamics,
                pointEvents: this.savePointEvents()
            };
        }
    }

    /**
     * 以高压缩方式序列化当前图层
     */
    private saveHighCompression(): IMapLayerSave {
        const statics = this.saveStaticTiles(SaveCompression.HighCompression);
        const dynamics = this.saveDynamicTiles(SaveCompression.HighCompression);
        if (this.layerDirty) {
            const sameRefSize =
                this.refArray !== null &&
                this.refWidth === this.width &&
                this.refHeight === this.height;
            if (sameRefSize) {
                return {
                    width: this.width,
                    height: this.height,
                    rows: this.diffRows(this.refArray!),
                    staticBlocks: statics,
                    dynamicBlocks: dynamics,
                    pointEvents: this.savePointEvents()
                };
            } else {
                return {
                    width: this.width,
                    height: this.height,
                    fullMap: new Uint32Array(this.mapArray),
                    staticBlocks: statics,
                    dynamicBlocks: dynamics,
                    pointEvents: this.savePointEvents()
                };
            }
        } else {
            return {
                width: this.width,
                height: this.height,
                staticBlocks: statics,
                dynamicBlocks: dynamics,
                pointEvents: this.savePointEvents()
            };
        }
    }

    saveState(compression: SaveCompression): IMapLayerSave {
        let base: IMapLayerSave;
        if (compression === SaveCompression.HighCompression) {
            base = this.saveHighCompression();
        } else if (compression === SaveCompression.LowCompression) {
            base = this.saveLowCompression();
        } else {
            base = this.saveNoCompression();
        }
        if (this.blockAlpha.size === 0 && this.visible) {
            return base;
        }
        return {
            ...base,
            blockAlphas:
                this.blockAlpha.size > 0 ? new Map(this.blockAlpha) : void 0,
            visible: this.visible ? void 0 : false
        };
    }

    /**
     * 读取静态图块实例存档数据
     * @param save 静态图块实例存档
     * @param compression 压缩级别
     */
    private loadStaticTiles(
        save: ReadonlyMap<number, IStaticBlockSave>,
        compression: SaveCompression
    ): void {
        for (const [index, tileSave] of save) {
            const { x, y } = this.map.indexer.locator(index);
            const location = this.getLocationData(x, y);
            if (!location?.static) continue;
            location.static.loadState(tileSave, compression);
        }
    }

    /**
     * 读取动态图块实例存档数据
     * @param save 动态图块实例存档
     * @param compression 压缩级别
     */
    private loadDynamics(
        save: ReadonlyMap<number, IDynamicBlockSave[]>,
        compression: SaveCompression
    ): void {
        for (const [index, dynamics] of save) {
            const { x, y } = this.map.indexer.locator(index);
            for (const block of dynamics) {
                const tile = this.createDynamic(block.num, x, y);
                tile.loadState(block, compression);
            }
        }
    }

    /**
     * 清空本图层全部既有动态图块，使读档后的动态块与存档点一致
     * 逐块复用删除语义，会触发 `onDeleteDynamic` 钩子，但读档为同步流程，不等待钩子完成
     */
    private clearDynamics(): void {
        const tiles = [...this.iterateDynamicTiles()];
        for (const tile of tiles) {
            this.removeDynamic(tile, tile.x, tile.y);
            this.forEachHook(hook => hook.onDeleteDynamic?.(tile));
        }
    }

    /**
     * 收集需要保存的点事件并复制其内部 Map
     */
    private savePointEvents(): Map<number, ReadonlyMap<number, string>> {
        const pointEvents = new Map<number, ReadonlyMap<number, string>>();
        for (const [index, eventView] of this.pointEvents) {
            if (!eventView.dirty()) continue;
            pointEvents.set(index, new Map(eventView.get()));
        }
        return pointEvents;
    }

    /**
     * 在图层基准上叠加点事件存档
     * @param save 点事件存档，可省略
     */
    private loadPointEvents(
        save?: ReadonlyMap<number, ReadonlyMap<number, string>>
    ): void {
        this.resetPointEvents();
        if (!save) return;
        for (const [index, events] of save) {
            const { x, y } = this.indexer.locator(index);
            const eventView = this.event(x, y);
            if (!eventView) continue;
            eventView.clear();
            for (const [priority, id] of events) {
                eventView.set(priority, id);
            }
        }
    }

    /**
     * 读档前按存档尺寸或参考基准尺寸对齐图层与坐标索引宽度
     * @param save 图层存档
     */
    private syncSizeForLoad(save: IMapLayerSave): void {
        let targetWidth = save.width;
        let targetHeight = save.height;
        const restoringFromRef =
            !save.fullMap &&
            this.refArray !== null &&
            this.refWidth > 0 &&
            this.refHeight > 0;
        if (restoringFromRef) {
            targetWidth = this.refWidth;
            targetHeight = this.refHeight;
        }
        if (targetWidth <= 0 || targetHeight <= 0) return;
        if (this.width !== targetWidth || this.height !== targetHeight) {
            this.resize2(targetWidth, targetHeight);
        }
        const indexer = this.map.indexer as Partial<ILocationIndexer>;
        if (typeof indexer.setWidth === 'function') {
            indexer.setWidth(this.width);
        }
    }

    /**
     * 以无压缩方式读取当前图层
     * @param save 图层存档
     */
    private loadNoCompression(save: IMapLayerSave): void {
        if (save.fullMap) {
            this.setMapRef(new Uint32Array(save.fullMap));
        } else if (this.refArray) {
            this.setMapRef(new Uint32Array(this.refArray));
        }
        if (save.staticBlocks) {
            this.loadStaticTiles(
                save.staticBlocks,
                SaveCompression.NoCompression
            );
        }
        if (save.dynamicBlocks) {
            this.loadDynamics(
                save.dynamicBlocks,
                SaveCompression.NoCompression
            );
        }
        this.layerDirty = !this.isEqualToRef();
    }

    /**
     * 以低压缩方式读取当前图层
     * @param save 图层存档
     */
    private loadLowCompression(save: IMapLayerSave): void {
        if (save.fullMap) {
            this.setMapRef(new Uint32Array(save.fullMap));
            this.layerDirty = true;
        } else if (this.refArray) {
            this.setMapRef(new Uint32Array(this.refArray));
            this.layerDirty = false;
        } else {
            dataBaseLogger.warn(17, this.zIndex.toString());
        }

        if (save.staticBlocks) {
            this.loadStaticTiles(
                save.staticBlocks,
                SaveCompression.LowCompression
            );
        }
        if (save.dynamicBlocks) {
            this.loadDynamics(
                save.dynamicBlocks,
                SaveCompression.LowCompression
            );
        }
    }

    /**
     * 以高压缩方式读取当前图层
     * @param save 图层存档
     */
    private loadHighCompression(save: IMapLayerSave): void {
        if (save.fullMap) {
            this.setMapRef(new Uint32Array(save.fullMap));
            this.layerDirty = !this.isEqualToRef();
        } else if (save.rows && save.rows.size > 0) {
            if (
                this.refArray &&
                this.refArray.length === this.width * this.height
            ) {
                const buf = new Uint32Array(this.refArray);
                for (const [rowIdx, rowData] of save.rows) {
                    buf.set(rowData, rowIdx * this.width);
                }
                this.setMapRef(buf);
                this.layerDirty = true;
            } else {
                dataBaseLogger.warn(17, this.zIndex.toString());
            }
        } else if (this.refArray) {
            this.setMapRef(new Uint32Array(this.refArray));
            this.layerDirty = false;
        } else {
            dataBaseLogger.warn(17, this.zIndex.toString());
        }

        if (save.staticBlocks) {
            this.loadStaticTiles(
                save.staticBlocks,
                SaveCompression.HighCompression
            );
        }
        if (save.dynamicBlocks) {
            this.loadDynamics(
                save.dynamicBlocks,
                SaveCompression.HighCompression
            );
        }
    }

    /**
     * 根据存档恢复静态图块不透明度映射，并向渲染层同步变化
     * @param save 图块不透明度稀疏存档
     */
    private loadBlockAlphas(save?: ReadonlyMap<number, number>): void {
        const previous = new Map(this.blockAlpha);
        this.blockAlpha.clear();
        if (save) {
            for (const [index, alpha] of save) {
                const clamped = clamp(alpha, 0, 1);
                if (clamped >= 1) continue;
                this.blockAlpha.set(index, clamped);
                const { x, y } = this.indexer.locator(index);
                this.forEachHook(hook => {
                    hook.onUpdateBlockAlpha?.(x, y, clamped);
                });
            }
        }
        for (const index of previous.keys()) {
            if (this.blockAlpha.has(index)) continue;
            const { x, y } = this.indexer.locator(index);
            this.forEachHook(hook => {
                hook.onUpdateBlockAlpha?.(x, y, 1);
            });
        }
    }

    loadState(save: IMapLayerSave, compression: SaveCompression): void {
        this.clearDynamics();
        this.syncSizeForLoad(save);
        if (compression === SaveCompression.HighCompression) {
            this.loadHighCompression(save);
        } else if (compression === SaveCompression.LowCompression) {
            this.loadLowCompression(save);
        } else {
            this.loadNoCompression(save);
        }
        this.loadPointEvents(save.pointEvents);
        this.setVisible(save.visible ?? true);
        this.loadBlockAlphas(save.blockAlphas);
    }

    //#endregion
}

class MapLayerHookController
    extends HookController<IMapLayerHooks>
    implements IMapLayerHookController
{
    hookable: MapLayer;

    constructor(
        readonly layer: MapLayer,
        hook: Partial<IMapLayerHooks>
    ) {
        super(layer, hook);
        this.hookable = layer;
    }

    getMapData(): Readonly<IMapLayerData> {
        return this.layer.getMapRef();
    }
}
