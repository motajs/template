import {
    CanvasStyle,
    CustomRenderItem,
    ElementLocator,
    ElementSize,
    Font,
    MotaOffscreenCanvas2D,
    resolveCanvasStyle
} from '@motajs/render';
import {
    computed,
    defineComponent,
    inject,
    markRaw,
    onMounted,
    onUnmounted,
    ref,
    shallowRef,
    watch
} from 'vue';
import { isNil } from 'lodash-es';
import {
    TextContentTyper,
    TyperRenderable,
    TextContentType,
    ITextContentTyperHooks
} from './textboxTyper';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    DefaultProps,
    useBoxSize,
    useRendererRoot,
    xywh
} from '@motajs/render-vue';
import { Icon } from './icon';
import { ITextureManager } from '../material';
import { Background } from './background';

// todo: TextContent 应该改成渲染元素？

//#region TextContent

export interface TextContentProps extends DefaultProps {
    /** 显示的文字 */
    text?: string;
    /** 是否填充 */
    fill?: boolean;
    /** 是否描边 */
    stroke?: boolean;
    /** 是否自适应高度，即组件内部计算 height 的值，而非指定，可与滚动条结合 */
    autoHeight?: boolean;
    /** 打字机对象，如果需要自定义配置，那么需要传入，如果不需要自定义配置，不传入也可以 */
    typer?: TextContentTyper;
    /** 素材管理器，用于显示图标，默认使用主对象上的贴图管理器 */
    materials?: ITextureManager;
}

export type TextContentEmits = {
    /**
     * 当打字机结束时触发
     */
    typeEnd: () => void;

    /**
     * 当打字机开始打字时触发
     */
    typeStart: () => void;

    /**
     * 当文字发生变动，组件内部重新计算文字高度时触发
     * @param height 更新后的高度
     */
    updateHeight: (height: number) => void;
};

export interface TextContentExpose {
    /**
     * 重新开始打字
     */
    retype(): void;

    /**
     * 立刻显示所有文字
     */
    showAll(): void;

    /**
     * 获取这段 TextContent 的总高度
     */
    getHeight(): number;
}

const textContentOptions = {
    props: [
        'text',
        'fill',
        'stroke',
        'loc',
        'size',
        'x',
        'y',
        'width',
        'height',
        'autoHeight',
        'materials',
        'typer'
    ],
    emits: ['typeEnd', 'typeStart', 'updateHeight']
} satisfies SetupComponentOptions<
    TextContentProps,
    TextContentEmits,
    keyof TextContentEmits
>;

export const TextContent = defineComponent<
    TextContentProps,
    TextContentEmits,
    keyof TextContentEmits
>((props, { emit, expose }) => {
    const defaultMaterials = inject<ITextureManager | null>(
        '@default/materials',
        null
    );
    /** 使用的贴图管理器 */
    const materials = computed(() => props.materials ?? defaultMaterials);

    const outer = shallowRef<CustomRenderItem>();
    const { width, height, explicitLoc } = useBoxSize(outer, props);
    /** 计算出的文本内容高度 */
    const calculatedHeight = ref(height.value);
    /** 正文高度 */
    const contentHeight = computed(() =>
        props.autoHeight ? calculatedHeight.value : height.value
    );
    const explicitPos = computed<ElementLocator | undefined>(() => {
        const px = props.loc?.[0] ?? props.x;
        const py = props.loc?.[1] ?? props.y;
        if (px === undefined && py === undefined) return undefined;
        return [px, py];
    });
    const autoSize = computed<ElementSize>(() => {
        const ew =
            props.loc?.[2] ??
            (typeof props.size === 'number'
                ? props.size
                : Array.isArray(props.size)
                  ? props.size[0]
                  : undefined) ??
            props.width;
        return [ew, calculatedHeight.value];
    });

    const root = useRendererRoot();
    const typer = computed(() =>
        markRaw(
            props.typer ?? new TextContentTyper({ materials: materials.value })
        )
    );
    const renderable = shallowRef<TyperRenderable[]>([]);
    const binding = ref(0);
    let needUpdate = false;

    const hook: ITextContentTyperHooks = {
        onTypeStart() {
            emit('typeStart');
        },
        onTypeEnd() {
            emit('typeEnd');
        }
    };

    /** 从头开始重新打字 */
    const retype = () => {
        if (needUpdate || props.hidden) return;
        needUpdate = true;
        renderable.value = [];

        if (materials.value) {
            typer.value.setConfig({
                width: width.value,
                materials: materials.value
            });
        } else {
            typer.value.setConfig({ width: width.value });
        }
        typer.value.setText(props.text ?? '');
        typer.value.type();
        needUpdate = false;
        updateLoc();
    };

    /** 立刻显示所有文字 */
    const showAll = () => {
        typer.value.typeAll();
    };

    /** 获取当前的文本高度 */
    const getHeight = () => {
        return typer.value.getHeight();
    };

    /** 更新定位 */
    const updateLoc = () => {
        const nextHeight = getHeight();
        calculatedHeight.value = nextHeight;
        emit('updateHeight', nextHeight);
    };

    watch([width, () => props.text], retype);

    watch(
        root,
        (value, old) => {
            old?.excitation.remove(typer.value);
            value?.excitation.add(typer.value);
            retype();
        },
        { immediate: true }
    );

    expose<TextContentExpose>({ retype, showAll, getHeight });

    const renderContent = (canvas: MotaOffscreenCanvas2D) => {
        const ctx = canvas.ctx;
        ctx.textBaseline = 'top';
        ctx.lineWidth = typer.value.config.strokeWidth;
        ctx.lineJoin = 'round';
        for (const data of renderable.value) {
            if (data.cut) break;
            switch (data.type) {
                case TextContentType.Text: {
                    if (data.text.length === 0) continue;
                    ctx.fillStyle = resolveCanvasStyle(
                        ctx,
                        data.fillStyle,
                        width.value,
                        contentHeight.value
                    );
                    ctx.strokeStyle = resolveCanvasStyle(
                        ctx,
                        data.strokeStyle,
                        width.value,
                        contentHeight.value
                    );
                    ctx.font = data.font;

                    const text = data.text.slice(0, data.pointer);

                    if (props.stroke) {
                        ctx.strokeText(text, data.x, data.y);
                    }
                    if (props.fill ?? true) {
                        ctx.fillText(text, data.x, data.y);
                    }
                    break;
                }
                case TextContentType.Icon: {
                    const { renderable: r, x: dx, y: dy, width, height } = data;
                    const frameWidth =
                        r.offset > 0 ? r.offset : r.texture.width;
                    const frame = r.defaultFrame < 0 ? 0 : r.defaultFrame;
                    const frameRenderable = r.texture.render();
                    const sx = frameRenderable.rect.x + frameWidth * frame;
                    const sy = frameRenderable.rect.y;
                    const sh = frameRenderable.rect.h;
                    ctx.drawImage(
                        frameRenderable.source,
                        sx,
                        sy,
                        frameWidth,
                        sh,
                        dx,
                        dy,
                        width,
                        height
                    );
                    break;
                }
            }
        }
    };

    const renderFunc = (data: TyperRenderable[]) => {
        renderable.value = data;
        binding.value++;
    };

    watch(
        typer,
        (value, old) => {
            if (old) {
                root.value?.excitation.remove(old);
                old.removeHook(hook);
                old.setRender(() => {});
            }
            root.value?.excitation.add(value);
            value.addHook(hook);
            value.setRender(renderFunc);
            retype();
        },
        { immediate: true }
    );

    onMounted(retype);
    onUnmounted(() => {
        root.value?.excitation.remove(typer.value);
        typer.value.removeHook(hook);
    });

    return () => (
        <custom
            ref={outer}
            loc={props.autoHeight ? explicitPos.value : explicitLoc.value}
            size={props.autoHeight ? autoSize.value : undefined}
            render={renderContent}
            bindings={[renderable.value, binding.value]}
        ></custom>
    );
}, textContentOptions);

//#endregion

//#region Textbox

export interface TextboxProps
    extends Omit<TextContentProps, 'autoHeight'>, DefaultProps {
    /** 背景颜色 */
    backColor?: CanvasStyle;
    /** 描边使用的颜色 */
    strokeColor?: CanvasStyle;
    /** 背景 winskin */
    winskin?: string;
    /** 边框与文字间的距离，默认为8 */
    padding?: number;
    /** 标题 */
    title?: string;
    /** 标题字体 */
    titleFont?: Font;
    /** 标题填充样式 */
    titleFill?: CanvasStyle;
    /** 标题描边样式 */
    titleStroke?: CanvasStyle;
    /** 标题文字与边框间的距离，默认为4 */
    titlePadding?: number;
    /** 图标 */
    icon?: string | number;
}

export interface TextboxExpose {
    /**
     * 重新开始打字
     */
    retype(): void;

    /**
     * 立刻显示所有文字
     */
    showAll(): void;
}

type TextboxEmits = TextContentEmits;

const textboxOptions = {
    props: [
        'text',
        'fill',
        'stroke',
        'strokeColor',
        'backColor',
        'winskin',
        'padding',
        'title',
        'titleFont',
        'titleFill',
        'titleStroke',
        'titlePadding',
        'materials',
        'typer',
        'icon',
        'loc',
        'anc',
        'x',
        'y',
        'width',
        'height'
    ],
    emits: textContentOptions.emits
} satisfies SetupComponentOptions<TextboxProps, {}, string>;

export const Textbox = defineComponent<
    TextboxProps,
    TextboxEmits,
    keyof TextboxEmits
>((props, { expose, emit }) => {
    const defaultMaterials = inject<ITextureManager | null>(
        '@default/materials',
        null
    );
    /** 使用的贴图管理器 */
    const materials = computed(() => props.materials ?? defaultMaterials);

    /** 是否包含标题 */
    const hasTitle = computed(() => !isNil(props.title));
    /** 标题内边距 */
    const titlePadding = computed(() => props.titlePadding ?? 4);
    /** 正文的内边距 */
    const padding = computed(() => props.padding ?? 8);
    /** 标题字体 */
    const titleFont = computed(
        () => props.titleFont ?? Font.defaults({ size: 24 })
    );

    const [x, y, width, height] = xywh(props);

    const content = ref<TextContentExpose>();

    /** 标题宽度 */
    const tw = ref(titlePadding.value * 2);
    /** 标题高度 */
    const th = ref(titlePadding.value * 2);
    /** 正文排版计算出的实际高度 */
    const measuredContentHeight = ref(0);
    /** 对话框实际高度（按正文高度自动增高，避免换行后削底） */
    const boxHeight = computed(() =>
        Math.max(
            height.value,
            contentY.value + padding.value * 2 + measuredContentHeight.value
        )
    );
    /** 对话框容器定位 */
    const loc = computed<ElementLocator>(() => [
        x.value,
        y.value,
        width.value,
        boxHeight.value
    ]);
    /** 背景内容的高度 */
    const backHeight = computed(() => boxHeight.value - contentY.value);
    /** 正文的高度 */
    const contentHeight = computed(
        () => boxHeight.value - padding.value * 2 - contentY.value
    );
    /** 图标信息 */
    const iconData = computed(() => {
        const icon = props.icon;
        const material = materials.value;
        if (isNil(icon) || !material) return null;
        const data = material.tile(icon);
        return data;
    });
    /** 图标定位 */
    const iconLoc = computed<ElementLocator>(() => {
        const y = contentY.value;
        const pad = padding.value;
        const data = iconData.value;
        if (!data) return [];
        const width = data.offset > 0 ? data.offset : data.texture.width;
        const height = data.texture.height;
        return [pad, pad + y, width, height];
    });
    /** 正文的横坐标 */
    const contentX = computed(() => {
        const iconWidth = iconLoc.value[2];
        if (iconData.value && !isNil(iconWidth)) {
            return padding.value + iconWidth + 8;
        } else {
            return padding.value;
        }
    });
    /** 正文的宽度 */
    const contentWidth = computed(() => {
        const iconWidth = iconLoc.value[2];
        if (iconData.value && !isNil(iconWidth)) {
            return width.value! - padding.value * 2 - iconWidth - 8;
        } else {
            return width.value! - padding.value * 2;
        }
    });
    /** 正文的纵坐标 */
    const contentY = computed(() => (!isNil(props.title) ? th.value : 0));

    /** 更新标题尺寸 */
    const onUpdateTitleSize = (width: number, height: number) => {
        tw.value = width + titlePadding.value * 2;
        th.value = height + titlePadding.value * 2;
    };

    const onUpdateContentHeight = (nextHeight: number) => {
        measuredContentHeight.value = nextHeight;
        emit('updateHeight', nextHeight);
    };

    const onTypeStart = () => {
        emit('typeStart');
    };

    const onTypeEnd = () => {
        emit('typeEnd');
    };

    expose<TextboxExpose>({
        retype() {
            content.value?.retype();
        },
        showAll() {
            content.value?.showAll();
        }
    });

    return () => (
        <container loc={loc.value} anc={props.anc} nocache>
            <container
                hidden={!hasTitle.value}
                zIndex={10}
                loc={[0, 0, tw.value, th.value]}
                nocache
            >
                <Background
                    winskin={props.winskin}
                    color={props.backColor}
                    border={props.strokeColor}
                    circle={[0]}
                    materials={materials.value ?? void 0}
                    loc={[0, 0, tw.value, th.value]}
                />
                <text
                    text={props.title}
                    loc={[titlePadding.value, titlePadding.value]}
                    fillStyle={props.titleFill}
                    strokeStyle={props.titleStroke}
                    font={titleFont.value}
                    strokeWidth={2}
                    onUpdateSize={onUpdateTitleSize}
                ></text>
            </container>

            <Background
                winskin={props.winskin}
                color={props.backColor}
                border={props.strokeColor}
                circle={[0]}
                materials={materials.value ?? void 0}
                loc={[0, contentY.value, width.value, backHeight.value]}
            />

            <g-rect
                hidden={!iconData.value}
                loc={iconLoc.value}
                strokeStyle="gold"
                fillStyle="#222"
                lineWidth={2}
                fill
                stroke
            />
            <Icon
                hidden={!iconData.value}
                icon={props.icon}
                loc={iconLoc.value}
                materials={materials.value ?? void 0}
                noanti
                animate
            />

            <TextContent
                ref={content}
                text={props.text}
                fill={props.fill}
                stroke={props.stroke}
                typer={props.typer}
                materials={materials.value ?? void 0}
                loc={[
                    contentX.value,
                    contentY.value + padding.value,
                    contentWidth.value,
                    contentHeight.value
                ]}
                onUpdateHeight={onUpdateContentHeight}
                onTypeEnd={onTypeEnd}
                onTypeStart={onTypeStart}
            ></TextContent>
        </container>
    );
}, textboxOptions);

export const TextboxUI = new GameUI('textbox', Textbox);

//#endregion
