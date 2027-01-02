import { Hookable, HookController, IHookController } from '@motajs/common';
import { MotaOffscreenCanvas2D, resolveCanvasStyle } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { defineComponent, onMounted, onUnmounted, ref, watch } from 'vue';
import { SetupComponentOptions } from '@motajs/system';
import { isNil } from 'lodash-es';
import {
    IChunkData,
    IMapRenderer,
    IMapTextArea,
    IMapTextManager,
    IMapTextManagerHooks,
    IMapTextRenderable,
    IMapVertexBlock
} from './types';
import { clientBaseLogger } from '../logger';

export class MapTextManager
    extends Hookable<IMapTextManagerHooks>
    implements IMapTextManager
{
    /** 图块索引 -> 文字区域（独立于顶点分块存储，避免切层延迟 rebuild 重建分块时丢失数据） */
    private readonly areaMap: Map<number, MapTextArea> = new Map();

    constructor(private readonly renderer: IMapRenderer) {
        super();
    }

    protected createController(
        hook: Partial<IMapTextManagerHooks>
    ): IHookController<IMapTextManagerHooks> {
        return new HookController(this, hook);
    }

    /**
     * 触发更新通知
     */
    private update() {
        this.forEachHook(hook => hook.onUpdate?.());
    }

    requireBlockArea(x: number, y: number): Readonly<IMapTextArea> | null {
        const { mapWidth, mapHeight } = this.renderer;
        if (x < 0 || y < 0 || x >= mapWidth || y >= mapHeight) {
            clientBaseLogger.error(12);
            return null;
        }
        const index = y * mapWidth + x;
        return this.areaMap.getOrInsertComputed(index, () => {
            // 新增的时候，TextArea 本身是没有任何内容的，所以不需要触发更新
            return new MapTextArea(index, x, y, () => this.update());
        });
    }

    getBlockByLoc(x: number, y: number): Readonly<IMapTextArea> | null {
        const { mapWidth, mapHeight } = this.renderer;
        if (x < 0 || y < 0 || x >= mapWidth || y >= mapHeight) return null;
        return this.getBlockByIndex(y * mapWidth + x);
    }

    getBlockByIndex(index: number): Readonly<IMapTextArea> | null {
        return this.areaMap.get(index) ?? null;
    }

    *iterateBlockData(
        block: IChunkData<IMapVertexBlock>
    ): Iterable<IMapTextArea> {
        if (this.areaMap.size === 0) return;
        const mapWidth = this.renderer.mapWidth;
        const startX = block.elX;
        const startY = block.elY;
        const endX = startX + block.width;
        const endY = startY + block.height;
        for (let y = startY; y < endY; y++) {
            const row = y * mapWidth;
            for (let x = startX; x < endX; x++) {
                const area = this.areaMap.get(row + x);
                if (area) yield area;
            }
        }
    }

    deleteBlockArea(x: number, y: number): void {
        const { mapWidth, mapHeight } = this.renderer;
        if (x < 0 || y < 0 || x >= mapWidth || y >= mapHeight) return;
        const index = y * mapWidth + x;
        const deleted = this.areaMap.delete(index);
        if (deleted) {
            this.update();
        }
    }

    clear(): void {
        if (this.areaMap.size === 0) return;
        for (const area of this.areaMap.values()) {
            area.clear();
        }
        this.areaMap.clear();
        this.update();
    }

    destroy(): void {
        this.clear();
    }
}

class MapTextArea implements IMapTextArea {
    /** 标记管理器需要更新的回调 */
    private readonly markDirty: () => void;
    /** 本区域所有可渲染对象的集合，用于绘制阶段 */
    private readonly renderableSet: Set<IMapTextRenderable> = new Set();
    /** 可渲染对象索引到可渲染对象的映射 */
    private readonly renderableMap: Map<number, IMapTextRenderable> = new Map();
    /** 可渲染对象到其索引的映射 */
    private readonly reverseMap: Map<IMapTextRenderable, number> = new Map();
    /** 下一个可用的可渲染对象索引 */
    private nextRenderableIndex: number = 1;

    constructor(
        readonly index: number,
        readonly mapX: number,
        readonly mapY: number,
        markDirty: () => void
    ) {
        this.markDirty = markDirty;
    }

    /**
     * 获取本区域的所有可渲染对象，用于绘制阶段
     */
    getRenderables(): Iterable<IMapTextRenderable> {
        return this.renderableSet;
    }

    addTextRenderable(renderable: IMapTextRenderable): number {
        const idx = this.nextRenderableIndex++;
        this.renderableSet.add(renderable);
        this.renderableMap.set(idx, renderable);
        this.reverseMap.set(renderable, idx);
        this.markDirty();
        return idx;
    }

    removeTextRenderable(renderable: IMapTextRenderable): void {
        const idx = this.reverseMap.get(renderable);
        if (!isNil(idx)) {
            this.renderableSet.delete(renderable);
            this.renderableMap.delete(idx);
            this.reverseMap.delete(renderable);
            this.markDirty();
        }
    }

    removeTextRenderableByIndex(index: number): void {
        const obj = this.renderableMap.get(index);
        if (obj) {
            this.renderableMap.delete(index);
            this.renderableSet.delete(obj);
            this.reverseMap.delete(obj);
            this.markDirty();
        }
    }

    clear(): void {
        if (this.renderableSet.size > 0) {
            this.renderableSet.clear();
            this.renderableMap.clear();
            this.reverseMap.clear();
            this.markDirty();
        }
    }
}

export interface IMapTextProps extends DefaultProps {
    /** 文字管理器，提供文字数据 */
    manager?: IMapTextManager;
    /** 地图渲染器，提供尺寸与可见区域 */
    renderer?: IMapRenderer;
}

const mapTextProps = {
    props: ['loc', 'manager', 'renderer']
} satisfies SetupComponentOptions<IMapTextProps>;

/**
 * 地图文字组件，按照地图坐标系绘制文字管理器中的所有文字。
 * 参数为文字管理器与地图渲染器，前者提供文字数据，后者提供尺寸与可见区域。
 */
export const MapText = defineComponent<IMapTextProps>(props => {
    const counter = ref(0);

    const hook: IMapTextManagerHooks = {
        onUpdate() {
            counter.value++;
        }
    };

    const render = (canvas: MotaOffscreenCanvas2D) => {
        const { manager, renderer } = props;
        if (!manager || !renderer) return;
        const ctx = canvas.ctx;
        const blockList = renderer.viewport.getRenderArea().blockList;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        for (const chunk of blockList) {
            const areas = manager.iterateBlockData(chunk);
            for (const area of areas) {
                const baseX = area.mapX * renderer.cellWidth;
                const baseY = area.mapY * renderer.cellHeight;
                const renderables = area.getRenderables();
                for (const renderable of renderables) {
                    const x = baseX + (renderable.px ?? 0);
                    const y = baseY + (renderable.py ?? 0);
                    ctx.font = renderable.font.string();
                    ctx.textAlign = renderable.textAlign ?? 'left';
                    ctx.textBaseline = renderable.textBaseline ?? 'top';
                    if (renderable.stroke) {
                        ctx.strokeStyle = resolveCanvasStyle(
                            ctx,
                            renderable.strokeStyle,
                            renderer.cellWidth,
                            renderer.cellHeight,
                            'black'
                        );
                        ctx.strokeText(renderable.text, x, y);
                    }
                    if (renderable.fill) {
                        ctx.fillStyle = resolveCanvasStyle(
                            ctx,
                            renderable.fillStyle,
                            renderer.cellWidth,
                            renderer.cellHeight,
                            'white'
                        );
                        ctx.fillText(renderable.text, x, y);
                    }
                }
            }
        }
    };

    onMounted(() => {
        props.manager?.addHook(hook);
        counter.value++;
    });

    onUnmounted(() => {
        props.manager?.removeHook(hook);
    });

    watch(
        () => props.manager,
        (value, old) => {
            old?.removeHook(hook);
            value?.addHook(hook);
        }
    );

    return () => {
        const renderer = props.renderer;
        const locW = props.loc?.[2] ?? 0;
        const locH = props.loc?.[3] ?? 0;
        // 仅当地图像素尺寸超过视口（大地图卷动）时关闭缓存，单屏地图启用缓存避免 60FPS 重绘显伤文字
        const needNoCache =
            !renderer ||
            locW <= 0 ||
            locH <= 0 ||
            renderer.mapWidth * renderer.cellWidth > locW ||
            renderer.mapHeight * renderer.cellHeight > locH;
        return (
            <custom
                cache={!needNoCache}
                noevent
                loc={props.loc}
                render={render}
                bindings={[counter.value]}
            />
        );
    };
}, mapTextProps);
