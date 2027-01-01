import { IRenderItemBaseHooks } from '@motajs/render';
import { ContainerProps, TagDefine } from '@motajs/render-vue';
import { LayoutCallback } from './controller';
import { IFlexOptions, IGridOptions, ILayoutItemStyle } from './types';

export interface FlexContainerProps extends ContainerProps, IFlexOptions {
    /** 是否按容器宽高做轻量 `ctx.clip()` 裁剪，默认 `false` */
    clip?: boolean;
    /** 布局计算并写回完成后的回调 */
    onLayout?: LayoutCallback;
}

export interface GridContainerProps extends ContainerProps, IGridOptions {
    /** 是否按容器宽高做轻量 `ctx.clip()` 裁剪，默认 `false` */
    clip?: boolean;
    /** 布局计算并写回完成后的回调 */
    onLayout?: LayoutCallback;
}

declare module '@motajs/render-vue' {
    interface BaseProps {
        /** 侧载的子元素布局样式（由 `@motajs/layout` 解释） */
        layout?: ILayoutItemStyle;
    }
}

declare module 'vue/jsx-runtime' {
    namespace JSX {
        export interface IntrinsicElements {
            flex: TagDefine<FlexContainerProps, IRenderItemBaseHooks>;
            grid: TagDefine<GridContainerProps, IRenderItemBaseHooks>;
        }
    }
}
