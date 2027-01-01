import { DefaultProps, useBoxSize } from '@motajs/render-vue';
import { SetupComponentOptions } from '@motajs/system';
import { computed, defineComponent, inject, markRaw, shallowRef } from 'vue';
import { IMaterialFramedData, ITextureManager } from '../material';
import { isNil } from 'lodash-es';
import {
    Container,
    ElementLocator,
    ITexture,
    TextureColumnAnimater
} from '@motajs/render';

export interface IIconProps extends DefaultProps {
    /** 当前显示的图标 */
    icon?: number | string;
    /** 贴图管理器，默认会使用主对象上的贴图管理器 */
    materials?: ITextureManager;
    /** 是否播放图块动画 */
    animate?: boolean;
    /** 展示图块指定帧数的动画，传入时会忽略 `animate` 的动画 */
    frame?: number;
}

const iconProps = {
    props: [
        'icon',
        'materials',
        'animate',
        'frame',
        'loc',
        'size',
        'x',
        'y',
        'width',
        'height',
        'anti',
        'noanti'
    ]
} satisfies SetupComponentOptions<IIconProps>;

export const Icon = defineComponent<IIconProps>(props => {
    const animater = markRaw(new TextureColumnAnimater());
    const defaultMaterials = inject<ITextureManager | null>(
        '@default/materials',
        null
    );
    const outer = shallowRef<Container>();
    const {
        width: boxWidth,
        height: boxHeight,
        explicitLoc: loc
    } = useBoxSize(outer, props);

    /** 贴图管理器 */
    const materials = computed(() => props.materials ?? defaultMaterials);
    /** 图块的渲染数据 */
    const data = computed<IMaterialFramedData | null>(() => {
        if (!materials.value) return null;
        const icon = props.icon ?? 0;
        if (typeof icon === 'number') {
            return materials.value.getTile(icon);
        } else {
            return materials.value.getTileByAlias(icon);
        }
    });
    /** 图块的完整贴图 */
    const texture = computed<ITexture | null>(
        () => data.value?.texture ?? null
    );
    /** 是否播放图块动画 */
    const animate = computed<boolean>(() => {
        const frames = data.value?.frames ?? 1;
        return isNil(props.frame) && !!props.animate && frames > 1;
    });
    /** 单帧贴图的原始尺寸 */
    const frameSize = computed<readonly [number, number]>(() => {
        if (!data.value) return [0, 0];
        const tex = data.value.texture;
        const frameWidth =
            data.value.offset > 0 ? data.value.offset : tex.width;
        return [frameWidth, tex.height];
    });
    /** 按原图宽高比在目标盒内等比居中缩放后的内部定位 */
    const innerLoc = computed<ElementLocator>(() => {
        const [fw, fh] = frameSize.value;
        const bw = boxWidth.value;
        const bh = boxHeight.value;
        if (fw <= 0 || fh <= 0 || bw <= 0 || bh <= 0) {
            return [0, 0, bw, bh];
        }
        const scale = Math.min(bw / fw, bh / fh);
        const drawW = fw * scale;
        const drawH = fh * scale;
        return [bw / 2, bh / 2, drawW, drawH];
    });
    /** 内部图片的抗锯齿开关（图标默认为像素风，未显式开启 anti 时默认关闭抗锯齿） */
    const antiAliasing = computed<boolean>(() => {
        if (props.noanti !== undefined) return !props.noanti;
        if (props.anti !== undefined) return props.anti;
        return false;
    });
    /** 当不播放图块动画时，静态使用的贴图 */
    const staticImage = computed<ITexture | null>(() => {
        if (animate.value || !data.value) return null;
        const rawFrame = props.frame ?? data.value.defaultFrame;
        const frame = rawFrame < 0 ? 0 : rawFrame;
        const tex = data.value.texture;
        const [frameWidth] = frameSize.value;
        const x = frameWidth * frame;
        return tex.clip({ x, y: 0, w: frameWidth, h: tex.height });
    });

    return () => (
        <container ref={outer} loc={loc.value} nocache>
            {animate.value ? (
                <animated
                    texture={texture.value}
                    animater={animater}
                    param={data.value?.frames}
                    interval={400}
                    cycled
                    loc={innerLoc.value}
                    anc={[0.5, 0.5]}
                    anti={antiAliasing.value}
                    noevent
                ></animated>
            ) : (
                <image
                    image={staticImage.value}
                    loc={innerLoc.value}
                    anc={[0.5, 0.5]}
                    anti={antiAliasing.value}
                    noevent
                ></image>
            )}
        </container>
    );
}, iconProps);
