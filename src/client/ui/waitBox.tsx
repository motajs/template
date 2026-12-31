import { ElementAnchor, ElementLocator } from '@motajs/render';
import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import { computed, defineComponent, ref, SetupContext } from 'vue';
import {
    Background,
    BackgroundProps
} from '../../../packages-user/client-base/src/components/background';
import {
    TextContent,
    TextContentProps,
    IGameUIPropsBase
} from '@user/client-base';
import { xywh } from '@motajs/render-vue';
import { clientLogger } from '../logger';

export interface WaitBoxProps<T>
    extends Partial<BackgroundProps>, Partial<TextContentProps> {
    /** 需要等待的 `Promise` */
    promise?: Promise<T>;
    /** 显示在等待框上的文本 */
    text?: string;
    /** 内边距 */
    pad?: number;
    /** 锚点，默认居中 `[0.5, 0.5]` */
    anc?: ElementAnchor;
}

export type WaitBoxEmits<T> = {
    resolve: (data: T) => void;
    reject: (reason: unknown) => void;
};

export interface WaitBoxExpose<T> {
    /**
     * 手动将此组件兑现，注意调用时如果传入的 Promise 还没有兑现，
     * 当 Promise 兑现后将不会再次触发 resolve 事件，即 resolve 事件只会被触发一次
     * @param data 兑现值
     */
    resolve(data: T): void;
}

const waitBoxProps = {
    props: [
        'promise',
        'text',
        'pad',
        'winskin',
        'color',
        'border',
        'loc',
        'anc',
        'x',
        'y',
        'width',
        'height'
    ],
    emits: ['resolve', 'reject']
} satisfies SetupComponentOptions<
    WaitBoxProps<unknown>,
    WaitBoxEmits<unknown>,
    keyof WaitBoxEmits<unknown>
>;

/**
 * 等待框，可以等待某个异步操作 (Promise)，操作完毕后触发兑现事件，单次调用参考 {@link waitbox}。
 * 参数参考 {@link WaitBoxProps}，事件参考 {@link WaitBoxEmits}，函数接口参考 {@link WaitBoxExpose}。用例如下：
 * ```tsx
 * // 创建一个等待 1000ms 的 Promise，兑现值是等待完毕时的当前时间刻
 * const promise = new Promise(res => window.setTimeout(() => res(Date.now()), 1000));
 *
 * <WaitBox
 *   // 传入要等待的 Promise
 *   promise={promise}
 *   // 等待框的位置，高度由内部计算得来，不需要手动指定，即使手动指定也无效
 *   loc={[240, 240, 240, 0]}
 *   // 完全继承 Background 的参数，因此可以直接指定背景样式
 *   winskin="winskin2.png"
 *   // 完全继承 TextContent 的参数，因此可以直接指定字体
 *   font={new Font('Verdana', 28)}
 *   // 当传入的 Promise 兑现时触发此事件，注意此事件只可能触发一次，触发后便不会再次触发
 *   onResolve={(time) => console.log(time)}
 * />
 * ```
 */
export const WaitBox = defineComponent<
    WaitBoxProps<unknown>,
    WaitBoxEmits<unknown>,
    keyof WaitBoxEmits<unknown>
>(
    <T,>(
        props: WaitBoxProps<T>,
        { emit, expose, attrs }: SetupContext<WaitBoxEmits<T>>
    ) => {
        const contentHeight = ref(64);

        const [x, y, width] = xywh(props);

        const text = computed(() => props.text ?? '请等待 ...');
        const pad = computed(() => props.pad ?? 24);
        const boxWidth = computed(() => (width.value > 0 ? width.value : 240));
        const anchor = computed<ElementAnchor>(() => props.anc ?? [0.5, 0.5]);
        const containerLoc = computed<ElementLocator>(() => {
            return [x.value, y.value, boxWidth.value, contentHeight.value];
        });
        const backLoc = computed<ElementLocator>(() => {
            return [0, 0, boxWidth.value, contentHeight.value];
        });
        const contentLoc = computed<ElementLocator>(() => {
            return [
                boxWidth.value / 2,
                pad.value,
                Math.max(0, boxWidth.value - pad.value * 2),
                0
            ];
        });

        let settled: boolean = false;

        props.promise?.then(
            value => {
                resolve(value);
            },
            reason => {
                clientLogger.warn(1, reason);
                if (settled) return;
                settled = true;
                emit('reject', reason);
            }
        );

        const resolve = (data: T) => {
            if (settled) return;
            settled = true;
            emit('resolve', data);
        };

        const onContentHeight = (height: number) => {
            contentHeight.value = height + pad.value * 2;
        };

        expose<WaitBoxExpose<T>>({ resolve });

        return () => (
            <container loc={containerLoc.value} anc={anchor.value}>
                <Background
                    loc={backLoc.value}
                    zIndex={0}
                    winskin={props.winskin}
                    color={props.color ?? '#333'}
                    border={props.border ?? '#aaa'}
                />
                <TextContent
                    {...attrs}
                    autoHeight
                    text={text.value}
                    loc={contentLoc.value}
                    anc={[0.5, 0]}
                    zIndex={5}
                    onUpdateHeight={onContentHeight}
                />
            </container>
        );
    },
    waitBoxProps
);

/**
 * 打开一个等待框，等待传入的 Promise 兑现后，关闭等待框，并将兑现值返回。
 * 示例，等待 1000ms：
 * ```ts
 * // 创建一个等待 1000ms 的 Promise，兑现值是等待完毕时的当前时间刻
 * const promise = new Promise(res => window.setTimeout(() => res(Date.now()), 1000));
 * const value = await waitbox(
 *   // 在哪个 UI 控制器上打开，对于一般 UI 组件来说，直接填写 props.controller 即可
 *   props.controller,
 *   // 确认框的位置，宽度由下一个参数指定，高度参数由组件内部计算得出，指定无效
 *   [240, 240, void 0, void 0, 0.5, 0.5],
 *   // 确认框的宽度
 *   240,
 *   // 要等待的 Promise
 *   promise,
 *   // 额外的 props，例如填写等待文本，此项可选，参考 WaitBoxProps
 *   { text: '请等待 1000ms' }
 * );
 * console.log(value); // 输出时间刻
 * ```
 * @param controller UI 控制器
 * @param loc 等待框的位置
 * @param width 等待框的宽度
 * @param promise 要等待的 Promise
 * @param props 额外的 props，参考 {@link WaitBoxProps}
 */
export function waitbox<T>(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    width: number,
    promise: Promise<T>,
    props?: Partial<WaitBoxProps<T>>
): Promise<T> {
    return new Promise<T>((res, rej) => {
        const instance = controller.open(WaitBoxUI, {
            ...(props ?? {}),
            loc,
            width,
            promise,
            onResolve: (data: unknown) => {
                controller.close(instance);
                res(data as T);
            },
            onReject: (reason: unknown) => {
                controller.close(instance);
                rej(reason);
            }
        });
    });
}

export const WaitBoxUI = new GameUI('wait-box', WaitBox);
