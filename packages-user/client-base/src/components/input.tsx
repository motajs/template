import { DefaultProps, lwh, transitionedColor } from '@motajs/render-vue';
import {
    computed,
    defineComponent,
    markRaw,
    onUnmounted,
    ref,
    watch
} from 'vue';
import { TextContent, TextContentProps } from './textbox';
import {
    Container,
    ElementLocator,
    MotaRenderer,
    Transform,
    Font,
    RectRCircleParams,
    IActionEvent,
    IRenderItem,
    IRenderTreeRoot
} from '@motajs/render';
import { linear } from '@motajs/animate';
import { SetupComponentOptions } from '@motajs/system';
import { TextContentTyper } from './textboxTyper';

export interface InputProps extends DefaultProps, Partial<TextContentProps> {
    /** 输入框的提示内容 */
    placeholder?: string;
    /** 输入框的值 */
    value?: string;
    /** 是否是多行输入，多行输入时，允许换行 */
    multiline?: boolean;
    /** 边框颜色 */
    border?: string;
    /** 边框圆角 */
    circle?: RectRCircleParams;
    /** 边框宽度 */
    borderWidth?: number;
    /** 内边距 */
    pad?: number;
    /** 文字的显示字体 */
    font?: Font;
    /** 文字的填充样式 */
    fillStyle?: string;
}

export type InputEmits = {
    /**
     * 当输入框的值被确认时触发，例如失焦时
     * @param value 输入框的值
     */
    change: (value: string) => void;

    /**
     * 当输入框的值发生改变时触发，例如输入了一个字符，或者删除了一个字母
     * @param value 输入框的值
     */
    input: (value: string) => void;

    'update:value': (value: string) => void;

    /** 单行输入框中按下回车提交时触发 */
    submit: (value: string) => void;

    /** 单行输入框中按下 Escape 取消时触发 */
    escape: (value: string) => void;
};

const inputProps = {
    props: [
        'loc',
        'x',
        'y',
        'width',
        'height',
        'placeholder',
        'value',
        'multiline',
        'border',
        'circle',
        'borderWidth',
        'pad',
        'font',
        'fillStyle'
    ],
    emits: ['change', 'input', 'update:value', 'submit', 'escape']
} satisfies SetupComponentOptions<InputProps, InputEmits, keyof InputEmits>;

/**
 * 输入组件，点击后允许编辑。参数参考 {@link InputProps}，事件参考 {@link InputEmits}。
 * 完全继承 TextContent 组件的参数，用于控制输入内容的显示方式。用法示例：
 * ```tsx
 * const inputValue = ref('');
 * <Input
 *   placeholder="提示词"
 *   // 双向数据绑定，当输入内容改变时，inputValue 会同时改变
 *   v-model:value={inputValue.value}
 *   // 设置为多行模式
 *   multiline
 *   // 边框颜色
 *   border="#eee"
 *   // 圆角参数，与 g-rectr 参数一致
 *   circle={[4]}
 *   // 边框宽度
 *   borderWidth={3}
 *   // 内边距
 *   pad={8}
 * />
 * ```
 */
export const Input = defineComponent<InputProps, InputEmits, keyof InputEmits>(
    (props, { attrs, emit }) => {
        let ele: HTMLInputElement | HTMLTextAreaElement | null = null;

        const value = ref(props.value ?? '');
        const root = ref<Container>();

        const [loc, width, height] = lwh(props);
        const showText = computed(() => value.value || props.placeholder || '');
        const padding = computed(() => props.pad ?? 4);
        const textLoc = computed<ElementLocator>(() => [
            padding.value,
            padding.value,
            width.value - padding.value * 2,
            height.value - padding.value * 2
        ]);
        const rectLoc = computed<ElementLocator>(() => {
            const b = props.borderWidth ?? 1;
            return [b, b, width.value - b * 2, height.value - b * 2];
        });
        const font = computed(() => props.font ?? Font.defaults());
        const fillStyle = computed(() => props.fillStyle ?? 'white');

        const typer = markRaw(
            new TextContentTyper({
                font: font.value,
                fillStyle: fillStyle.value
            })
        );
        watch(font, value => {
            typer.setConfig({ font: value });
        });
        watch(fillStyle, value => {
            typer.setConfig({ fillStyle: value });
        });

        const borderColor = transitionedColor(
            props.border ?? '#ddd',
            200,
            linear()
        )!;

        let removing = false;
        let pointerSelecting = false;
        const onWindowMouseUp = () => {
            pointerSelecting = false;
            window.removeEventListener('mouseup', onWindowMouseUp, true);
        };
        const detachInput = () => {
            pointerSelecting = false;
            window.removeEventListener('mouseup', onWindowMouseUp, true);
            if (!ele || removing || !ele.isConnected) return;
            removing = true;
            ele.remove();
            removing = false;
        };

        const listenInput = () => {
            if (!ele) return;
            ele.addEventListener('mousedown', ev => {
                if ((ev as MouseEvent).button !== 0) return;
                pointerSelecting = true;
                window.addEventListener('mouseup', onWindowMouseUp, true);
            });
            ele.addEventListener('input', () => {
                if (ele) {
                    updateInput(ele.value);
                }
            });
            ele.addEventListener('change', () => {
                if (ele) {
                    updateValue(ele.value);
                }
            });
            ele.addEventListener('blur', () => {
                if (removing) return;
                // 在输入框内按住左键拖拽选区越过边界时，部分环境会触发伪失焦，保持聚焦避免选区中断
                if (
                    pointerSelecting &&
                    document.hasFocus() &&
                    ele?.isConnected
                ) {
                    ele.focus();
                    return;
                }
                if (ele) {
                    updateInput(ele.value);
                }
                detachInput();
            });
            ele.addEventListener('keydown', ev => {
                ev.stopPropagation();
                const keyEvent = ev as KeyboardEvent;
                if (props.multiline || keyEvent.isComposing) return;
                if (keyEvent.key === 'Enter') {
                    keyEvent.preventDefault();
                    const current = ele ? ele.value : value.value;
                    updateInput(current);
                    ele?.blur();
                    emit('submit', current);
                    return;
                }
                if (keyEvent.key === 'Escape') {
                    keyEvent.preventDefault();
                    const current = ele ? ele.value : value.value;
                    ele?.blur();
                    emit('escape', current);
                }
            });
            ele.addEventListener('keyup', ev => {
                ev.stopPropagation();
            });
            ele.addEventListener(
                'wheel',
                () => {
                    ele?.blur();
                },
                { passive: true }
            );
        };

        const createInput = (mul: boolean) => {
            detachInput();
            if (mul) {
                ele = document.createElement('textarea');
            } else {
                ele = document.createElement('input');
            }
            // See src/styles.less
            ele.classList.add('motajs-input-element');
            listenInput();
        };

        const updateValue = (newValue: string) => {
            value.value = newValue;
            emit('update:value', newValue);
            emit('change', newValue);
        };

        const updateInput = (newValue: string) => {
            value.value = newValue;
            emit('update:value', newValue);
            emit('input', newValue);
        };

        const click = (ev: IActionEvent) => {
            if (!ele) createInput(props.multiline ?? false);
            if (!ele) return;
            // 计算当前绝对位置

            const chain: IRenderItem[] = [];
            let now: IRenderItem | null = root.value ?? null;
            let renderer: IRenderTreeRoot | null = null;
            if (!now) return;
            while (now) {
                chain.unshift(now);
                if (now?.isRoot) {
                    renderer = now as MotaRenderer;
                }
                now = now.parent;
            }

            const canvas = renderer?.getCanvas();
            if (!canvas || !renderer) return;

            const w = width.value;
            const h = height.value;

            const border = props.borderWidth ?? 1;
            const radius = props.circle?.[0] ?? 0;

            // 使用点击事件的画布绝对坐标与元素局部坐标联合确定定位，自动兼容 Scroll 等自定义偏移容器
            const box = canvas.getBoundingClientRect();
            const scaleX =
                renderer.width > 0
                    ? box.width / renderer.width
                    : renderer.getScale();
            const scaleY =
                renderer.height > 0
                    ? box.height / renderer.height
                    : renderer.getScale();
            let trans = new Transform();
            trans.scale(scaleX, scaleY);
            for (const item of chain) {
                trans = trans.multiply(item.transform);
            }
            const [a, b, , c, d] = trans.mat;
            const clickViewX = box.left + ev.absoluteX * scaleX;
            const clickViewY = box.top + ev.absoluteY * scaleY;
            const localDx = -ev.offsetX;
            const localDy = -ev.offsetY;
            const e = clickViewX + a * localDx + c * localDy;
            const f = clickViewY + b * localDx + d * localDy;
            const str = `matrix(${a},${b},${c},${d},${e},${f})`;

            ele.style.position = 'fixed';
            ele.style.left = '0';
            ele.style.top = '0';
            ele.style.margin = '0';
            ele.style.padding = `0 ${padding.value}px`;
            ele.style.border = `${border}px solid #0ff`;
            ele.style.borderRadius = `${radius}px`;
            ele.style.outline = 'none';
            ele.style.boxSizing = 'border-box';
            ele.style.transformOrigin = '0 0';
            ele.style.transform = str;
            ele.style.width = `${w}px`;
            ele.style.height = `${h}px`;
            ele.style.font = font.value.string();
            ele.style.color = fillStyle.value;
            ele.style.backgroundColor = '#111';
            ele.style.zIndex = '1000';
            ele.value = value.value;
            if (!ele.isConnected) {
                document.body.appendChild(ele);
            }
            ele.focus();
        };

        const enter = () => {
            borderColor.set('#0ff');
        };

        const leave = () => {
            borderColor.set(props.border ?? '#ddd');
        };

        watch(
            () => props.value,
            newValue => {
                value.value = newValue ?? '';
            }
        );

        watch(
            () => props.multiline,
            value => {
                createInput(value ?? false);
            },
            {
                immediate: true
            }
        );

        onUnmounted(() => {
            detachInput();
        });

        return () => (
            <container
                loc={loc.value}
                ref={root}
                cursor="text"
                onClick={click}
                onEnter={enter}
                onLeave={leave}
            >
                <g-rectr
                    loc={rectLoc.value}
                    circle={props.circle}
                    lineWidth={props.borderWidth ?? 1}
                    fill
                    stroke
                    fillStyle="#111"
                    strokeStyle={borderColor.ref.value}
                    zIndex={0}
                />
                <TextContent
                    {...attrs}
                    noevent
                    loc={textLoc.value}
                    width={width.value - padding.value * 2}
                    text={showText.value}
                    typer={typer}
                    alpha={value.value.length === 0 ? 0.6 : 1}
                    zIndex={10}
                />
            </container>
        );
    },
    inputProps
);

export async function routedInput() {
    // todo
}

export async function routedInputNumber() {
    // todo
}
