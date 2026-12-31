import { ElementLocator, ITexture } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { SetupComponentOptions } from '@motajs/system';
import { ITextureManager } from '@user/client-base';
import { defineComponent } from 'vue';
import { IImageOverlayController, IImageOverlayItem } from '../effect';

export interface IImageOverlayLayerProps extends DefaultProps {
    /** 图片覆盖层控制器 */
    controller: IImageOverlayController;
    /** 贴图资源管理器 */
    materials: ITextureManager;
    /** 是否仅渲染挂载于地图层（随摄像机移动）的图片 */
    onMap: boolean;
    /** 容器区域定位 */
    loc: ElementLocator;
    /** 容器层级 */
    zIndex?: number;
}

const imageOverlayLayerProps = {
    props: ['controller', 'materials', 'onMap', 'loc', 'zIndex']
} satisfies SetupComponentOptions<IImageOverlayLayerProps>;

/**
 * 解析图片覆盖层条目对应的贴图（支持源图裁剪）
 */
function resolveItemTexture(
    materials: ITextureManager,
    item: IImageOverlayItem
): ITexture | null {
    const tex = materials.getImageByAlias(item.image);
    if (!tex) return null;
    if (item.crop) {
        return tex.clip(item.crop);
    }
    return tex;
}

/**
 * 图片 / 立绘覆盖层渲染组件：按 `onMap` 过滤渲染对应层级的图片条目
 */
export const ImageOverlayLayer = defineComponent<IImageOverlayLayerProps>(
    props => {
        return () => (
            <container loc={props.loc} zIndex={props.zIndex} noevent nocache>
                {props.controller.items.value.map(item => {
                    if (item.onMap !== props.onMap) return null;
                    if (item.alpha <= 0) return null;
                    const tex = resolveItemTexture(props.materials, item);
                    if (!tex) return null;
                    const width = item.width > 0 ? item.width : tex.width;
                    const height = item.height > 0 ? item.height : tex.height;
                    const rad = (item.angle * Math.PI) / 180;
                    const sx = item.flipX ? -item.scaleX : item.scaleX;
                    const sy = item.flipY ? -item.scaleY : item.scaleY;
                    return (
                        <image
                            key={String(item.code)}
                            image={tex}
                            loc={[item.x, item.y, width, height]}
                            anc={[item.anchorX, item.anchorY]}
                            scale={[sx, sy]}
                            rotate={rad}
                            alpha={item.alpha}
                            zIndex={item.zIndex}
                            noevent
                        />
                    );
                })}
            </container>
        );
    },
    imageOverlayLayerProps
);
