import { IRenderItemBaseHooks } from '@motajs/render';
import { BaseProps, ContainerProps, TagDefine } from '@motajs/render-vue';
import { LayoutCallback } from './controller';
import { IGridOptions, ILayoutChildProps, IStackOptions } from './types';

export interface RowProps extends ContainerProps, IStackOptions {
    /** 每次布局写回完成后的回调 */
    onLayout?: LayoutCallback;
}

export interface ColumnProps extends ContainerProps, IStackOptions {
    /** 每次布局写回完成后的回调 */
    onLayout?: LayoutCallback;
}

export interface GridProps extends ContainerProps, IGridOptions {
    /** 每次布局写回完成后的回调 */
    onLayout?: LayoutCallback;
}

declare module '@motajs/render-vue' {
    interface BaseProps extends ILayoutChildProps {}
}

declare module 'vue/jsx-runtime' {
    namespace JSX {
        export interface IntrinsicElements {
            row: TagDefine<RowProps, IRenderItemBaseHooks>;
            column: TagDefine<ColumnProps, IRenderItemBaseHooks>;
            grid: TagDefine<GridProps, IRenderItemBaseHooks>;
        }
    }
}

export type { BaseProps };
