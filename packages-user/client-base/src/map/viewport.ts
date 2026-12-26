import { ITransformUpdatable, Transform } from '@motajs/render';
import {
    IChunkData,
    IMapRenderArea,
    IMapRenderData,
    IMapRenderer,
    IMapVertexBlock,
    IMapVertexGenerator,
    IMapViewportController
} from './types';
import { clamp } from 'lodash-es';

export class MapViewport
    implements IMapViewportController, ITransformUpdatable<Transform>
{
    transform: Transform;
    /** 顶点生成器 */
    readonly vertex: IMapVertexGenerator;

    /** 当前的渲染区域缓存 */
    private cache: IMapRenderData | null = null;

    constructor(readonly renderer: IMapRenderer) {
        this.vertex = renderer.vertex;
        // 构造时即绑定渲染器自身的变换矩阵，确保平移/缩放同步刷新可见分块缓存
        this.transform = renderer.transform;
        this.transform.bind(this);
    }

    updateTransform(): void {
        this.cache = null;
    }

    private pushBlock(
        list: IMapRenderArea[],
        start: IChunkData<IMapVertexBlock>,
        end: IChunkData<IMapVertexBlock>
    ) {
        const startIndex = start.data.startIndex;
        const endIndex = end.data.endIndex;
        list.push({
            startIndex,
            endIndex,
            count: endIndex - startIndex
        });
    }

    private checkDynamic(
        list: IMapRenderArea[],
        dynamicStart: number,
        dynamicCount: number
    ) {
        const last = list[list.length - 1];
        if (!last || last.endIndex < dynamicStart) {
            list.push({
                startIndex: dynamicStart,
                endIndex: dynamicStart + dynamicCount,
                count: dynamicCount
            });
        } else {
            last.endIndex = dynamicStart + dynamicCount;
            last.count += dynamicCount;
        }
    }

    getRenderArea(): IMapRenderData {
        if (this.cache) return this.cache;
        const { cellWidth, cellHeight, renderWidth, renderHeight } =
            this.renderer;
        const {
            chunkWidth: blockWidth,
            chunkHeight: blockHeight,
            width,
            height
        } = this.vertex.block;
        const renderArea: IMapRenderArea[] = [];
        const updateArea: IMapRenderArea[] = [];
        const blockList: IChunkData<IMapVertexBlock>[] = [];

        if (
            width > 0 &&
            height > 0 &&
            renderWidth > 0 &&
            renderHeight > 0 &&
            cellWidth > 0 &&
            cellHeight > 0
        ) {
            // 将屏幕四角 NDC 反变换回地图局部 NDC，再按 WebGL2 Y 轴向上约定换算为格坐标
            const [x0, y0] = this.transform.untransformed(-1, 1);
            const [x1, y1] = this.transform.untransformed(1, 1);
            const [x2, y2] = this.transform.untransformed(-1, -1);
            const [x3, y3] = this.transform.untransformed(1, -1);
            const minNdcX = Math.min(x0, x1, x2, x3);
            const maxNdcX = Math.max(x0, x1, x2, x3);
            const minNdcY = Math.min(y0, y1, y2, y3);
            const maxNdcY = Math.max(y0, y1, y2, y3);

            const tilesX = renderWidth / cellWidth;
            const tilesY = renderHeight / cellHeight;
            const cl = (minNdcX + 1) * 0.5 * tilesX;
            const cr = (maxNdcX + 1) * 0.5 * tilesX;
            const ct = (1 - maxNdcY) * 0.5 * tilesY;
            const cb = (1 - minNdcY) * 0.5 * tilesY;

            const rawLeft = Math.floor(cl / blockWidth);
            const rawRight = Math.floor((cr - 1e-6) / blockWidth);
            const rawTop = Math.floor(ct / blockHeight);
            const rawBottom = Math.floor((cb - 1e-6) / blockHeight);

            if (
                rawRight >= 0 &&
                rawLeft < width &&
                rawBottom >= 0 &&
                rawTop < height
            ) {
                const blockLeft = clamp(rawLeft, 0, width - 1);
                const blockRight = clamp(rawRight, 0, width - 1);
                const blockTop = clamp(rawTop, 0, height - 1);
                const blockBottom = clamp(rawBottom, 0, height - 1);

                // 内层横向外层纵向的话，索引在换行之前都是连续的，方便整合
                for (let ny = blockTop; ny <= blockBottom; ny++) {
                    for (let nx = blockLeft; nx <= blockRight; nx++) {
                        const block = this.vertex.block.getChunkByLoc(nx, ny)!;
                        blockList.push(block);
                    }
                }
            }
        }

        if (blockList.length > 0) {
            if (blockList.length === 1) {
                const block = blockList[0];
                if (block.data.renderDirty) {
                    this.pushBlock(updateArea, block, block);
                }
                this.pushBlock(renderArea, block, block);
            } else {
                // 更新区域
                let updateStart: IChunkData<IMapVertexBlock> = blockList[0];
                let updateEnd: IChunkData<IMapVertexBlock> = blockList[0];
                let renderStart: IChunkData<IMapVertexBlock> = blockList[0];
                let renderEnd: IChunkData<IMapVertexBlock> = blockList[0];
                for (let i = 1; i < blockList.length; i++) {
                    const block = blockList[i];
                    const { renderDirty } = block.data;
                    // 连续则合并
                    // 渲染区域
                    if (block.index === renderEnd.index + 1) {
                        renderEnd = block;
                    } else {
                        this.pushBlock(renderArea, renderStart, renderEnd);
                        renderStart = block;
                        renderEnd = block;
                    }
                    // 缓冲区更新区域
                    if (renderDirty && block.index === updateEnd.index + 1) {
                        updateEnd = block;
                    } else {
                        this.pushBlock(updateArea, updateStart, updateEnd);
                        updateStart = block;
                        updateEnd = block;
                    }
                }
                this.pushBlock(updateArea, updateStart, updateEnd);
                this.pushBlock(renderArea, renderStart, renderEnd);
            }
        }

        const dynamicStart = this.vertex.dynamicStart;
        const dynamicCount = this.vertex.dynamicCount;
        this.checkDynamic(renderArea, dynamicStart, dynamicCount);
        if (this.vertex.dynamicRenderDirty) {
            this.checkDynamic(updateArea, dynamicStart, dynamicCount);
        }

        const res: IMapRenderData = {
            render: renderArea,
            dirty: updateArea,
            blockList: blockList
        };

        this.cache = res;
        return res;
    }

    bindTransform(transform: Transform): void {
        this.transform.unbind(this);
        this.transform = transform;
        this.transform.bind(this);
        this.cache = null;
    }
}
