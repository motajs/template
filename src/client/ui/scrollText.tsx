import { ElementLocator } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import { IGameUIPropsBase, ScrollText, useKey } from '@user/client-base';
import { computed, defineComponent } from 'vue';
import { viewport } from '../viewport';

export interface IScrollTextModalProps extends IGameUIPropsBase, DefaultProps {
    /** 滚动文本内容 */
    text: string;
    /** 滚动速度（像素/秒） */
    speed: number;
    /** 滚动文本显示区域定位 */
    boxLoc?: ElementLocator;
    /** 文字滚入前留白像素 */
    pad?: number;
    /** 滚动结束或用户跳过时触发 */
    onFinish?: () => void;
}

const scrollTextModalProps = {
    props: [
        'controller',
        'instance',
        'state',
        'text',
        'speed',
        'boxLoc',
        'pad',
        'onFinish'
    ]
} satisfies SetupComponentOptions<IScrollTextModalProps>;

/** 默认滚动区域水平边距 */
const DEFAULT_MARGIN_X = 32;
/** 默认滚动区域竖直边距 */
const DEFAULT_MARGIN_Y = 24;

export const ScrollTextModal = defineComponent<IScrollTextModalProps>(props => {
    const loc = computed<ElementLocator>(() => {
        if (props.boxLoc) return props.boxLoc;
        return [
            DEFAULT_MARGIN_X,
            DEFAULT_MARGIN_Y,
            viewport.width.value - DEFAULT_MARGIN_X * 2,
            viewport.height.value - DEFAULT_MARGIN_Y * 2
        ];
    });
    const width = computed(
        () => loc.value[2] ?? viewport.width.value - DEFAULT_MARGIN_X * 2
    );

    const finish = () => {
        props.controller.close(props.instance);
        props.onFinish?.();
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/confirm', finish).implement('@common/exit', finish);

    return () => (
        <container loc={viewport.fullLoc.value} onClick={finish} nocache>
            <ScrollText
                loc={loc.value}
                width={width.value}
                text={props.text}
                speed={props.speed}
                pad={props.pad}
                onScrollEnd={finish}
            />
        </container>
    );
}, scrollTextModalProps);

export const ScrollTextModalUI = new GameUI(
    'scroll-text-modal',
    ScrollTextModal
);

/**
 * 弹出模态滚动文本界面，滚动结束或用户确认/点击跳过后关闭并兑现
 * @param controller UI 控制器
 * @param text 滚动文本内容
 * @param speed 滚动速度（像素/秒），默认 50
 * @param pad 可选滚入前留白像素
 */
export function showScrollText(
    controller: IUIController<IGameUIPropsBase>,
    text: string,
    speed: number = 50,
    pad?: number
): Promise<void> {
    return new Promise<void>(resolve => {
        controller.open(ScrollTextModalUI, {
            text,
            speed,
            pad,
            onFinish: resolve
        });
    });
}
