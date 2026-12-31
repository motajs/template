import { ElementLocator } from '@motajs/render';
import { AnimationBlendMode, RenderAnimater } from '@motajs/render-anim';
import { DefaultProps } from '@motajs/render-vue';
import { SetupComponentOptions } from '@motajs/system';
import { defineComponent } from 'vue';
import { AnimationTarget, IAnimationManager } from './types';

export interface IAnimationLayerProps extends DefaultProps {
    /** 动画管理器实例 */
    manager: IAnimationManager;
    /** 当前层承载的目标类型：true 表示地图与勇士层，false 表示非地图屏幕层 */
    onMap: boolean;
    /** 容器区域定位 */
    loc: ElementLocator;
    /** 容器层级 */
    zIndex?: number;
}

const animationLayerProps = {
    props: ['manager', 'onMap', 'loc', 'zIndex']
} satisfies SetupComponentOptions<IAnimationLayerProps>;

/** 复用的无状态动画合成器实例 */
const sharedAnimater = new RenderAnimater();

/**
 * 动画渲染层组件：按 `onMap` 分流渲染 `<animated>` 节点，接入统一包围盒原点、混合模式、帧音效与结束回调
 */
export const AnimationLayer = defineComponent<IAnimationLayerProps>(props => {
    return () => (
        <container loc={props.loc} zIndex={props.zIndex} noevent nocache>
            {props.manager.instances.value.map(inst => {
                const isMapAttached = inst.target !== AnimationTarget.Screen;
                if (isMapAttached !== props.onMap) return null;
                const { data } = inst;
                const ancX = data.width > 0 ? data.originX / data.width : 0.5;
                const ancY = data.height > 0 ? data.originY / data.height : 0.5;
                const rad = (inst.angle * Math.PI) / 180;
                const composite: GlobalCompositeOperation =
                    data.blend === AnimationBlendMode.Add
                        ? 'lighter'
                        : 'source-over';
                return (
                    <animated
                        key={inst.id}
                        texture={data.texture}
                        animater={sharedAnimater}
                        param={data}
                        cycled={inst.keep}
                        interval={inst.interval}
                        loc={[inst.x, inst.y, data.width, data.height]}
                        anc={[ancX, ancY]}
                        scale={[inst.ratio, inst.ratio]}
                        rotate={rad}
                        composite={composite}
                        zIndex={inst.zIndex}
                        noevent
                        onFrame={frame =>
                            props.manager.onInstanceFrame(inst.id, frame)
                        }
                        onAnimationEnd={() =>
                            props.manager.onInstanceEnd(inst.id)
                        }
                    />
                );
            })}
        </container>
    );
}, animationLayerProps);
