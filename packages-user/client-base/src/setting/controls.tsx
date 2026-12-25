import {
    computed,
    defineComponent,
    onMounted,
    onUnmounted,
    ref,
    watch
} from 'vue';
import { ElementLocator, Font } from '@motajs/render';
import {
    IGameUI,
    SetupComponentOptions,
    UIComponent,
    UIRawProps
} from '@motajs/system';
import { ISettingComponentProps, ISettingItemHooks } from './types';
import { Input } from '../components';
import { Slider } from '../components/slider';
import { clamp } from 'lodash-es';
import { IGameUIPropsBase } from '../types';

/** 内边距，控制组件内容与容器边缘的距离 */
const PADDING = 4;
/** 组件常规内容的高度 */
const HEIGHT = 24;
/** 滑条组件右侧距离容器边缘的距离 */
const SLIDER_RIGHT = 32;
/** 控件内文字使用的字体 */
const defaultFont = Font.defaults({ size: 13 });
/** 提示文字使用的字体 */
const hintFont = Font.defaults({ size: 11 });
/** 范围调节按钮的高度 */
const RANGE_BUTTON_HEIGHT = 22;
/** 范围调节按钮之间的横向间隔 */
const RANGE_BUTTON_GAP = 8;

//#region 数值设置

export interface INumberSettingProps extends ISettingComponentProps<number> {
    /** 最小数值 */
    readonly min: number;
    /** 最大数值 */
    readonly max: number;
}

const numberSettingProps = {
    props: ['setting', 'controller', 'width', 'loc', 'min', 'max']
} satisfies SetupComponentOptions<INumberSettingProps>;

export const NumberSettingComponent = defineComponent<INumberSettingProps>(
    props => {
        const current = ref(props.setting.getValue().toString());
        /** 当前的提示文字 */
        const hint = ref('');

        const width = computed(() => props.loc?.[2] ?? props.width ?? 200);
        const height = computed(() => props.loc?.[3] ?? HEIGHT);
        const top = computed(() =>
            Math.max(0, Math.floor((height.value - HEIGHT) / 2))
        );

        watch(current, value => {
            const trimmed = value.trim();
            if (trimmed === '') {
                hint.value = `范围 ${props.min}~${props.max}`;
                return;
            }
            const num = Number(trimmed);
            if (isNaN(num) || !isFinite(num)) {
                hint.value = '请输入合法数字！';
                return;
            }
            if (num < props.min || num > props.max) {
                hint.value = `范围 ${props.min}~${props.max}`;
                return;
            }
            hint.value = '';
            if (num !== props.setting.getValue()) {
                props.setting.setValue(num);
            }
        });

        const hook: ISettingItemHooks<number> = {
            onUpdateValue(value) {
                current.value = value.toString();
            }
        };

        onMounted(() => {
            props.setting.addHook(hook);
        });

        onUnmounted(() => {
            props.setting.removeHook(hook);
        });

        return () => (
            <container loc={props.loc} width={props.width} nocache>
                <Input
                    loc={[0, top.value, width.value, HEIGHT]}
                    v-model:value={current.value}
                    font={defaultFont}
                    placeholder="请输入数值"
                />
                <text
                    loc={[2, top.value + HEIGHT + 2]}
                    text={hint.value}
                    font={hintFont}
                    fillStyle="#eb8252"
                />
            </container>
        );
    },
    numberSettingProps
);

//#endregion

//#region 布尔值设置

export interface IBooleanSettingProps extends ISettingComponentProps<boolean> {}

const booleanSettingProps = {
    props: ['setting', 'controller', 'width', 'loc']
} satisfies SetupComponentOptions<IBooleanSettingProps>;

export const BooleanSettingComponent = defineComponent<IBooleanSettingProps>(
    props => {
        const current = ref(props.setting.getValue());

        const width = computed(() => props.loc?.[2] ?? props.width ?? 200);
        const height = computed(() => props.loc?.[3] ?? HEIGHT);
        const top = computed(() =>
            Math.max(0, Math.floor((height.value - HEIGHT) / 2))
        );

        const currentText = computed(() =>
            current.value ? '当前开启' : '当前关闭'
        );

        const buttonText = computed(() => (current.value ? '关闭' : '开启'));

        const toggle = (): void => {
            current.value = !current.value;
            if (current.value !== props.setting.getValue()) {
                props.setting.setValue(current.value);
            }
        };

        const hook: ISettingItemHooks<boolean> = {
            onUpdateValue(value) {
                current.value = value;
            }
        };

        onMounted(() => {
            props.setting.addHook(hook);
        });

        onUnmounted(() => {
            props.setting.removeHook(hook);
        });

        return () => (
            <container loc={props.loc} width={props.width} nocache>
                <g-rectr
                    loc={[width.value / 2, top.value, width.value / 2, HEIGHT]}
                    circle={[4]}
                    fillStyle="#17a4cb"
                    cursor="pointer"
                    onClick={toggle}
                    zIndex={0}
                />
                <text
                    text={buttonText.value}
                    loc={[(width.value * 3) / 4, top.value + HEIGHT / 2]}
                    anc={[0.5, 0.5]}
                    fillStyle="#fff"
                    strokeStyle="#000"
                    font={defaultFont}
                    noevent
                    zIndex={1}
                />
                <text
                    text={currentText.value}
                    loc={[PADDING, top.value + HEIGHT / 2]}
                    anc={[0, 0.5]}
                    fillStyle="#fff"
                    strokeStyle="#000"
                    font={defaultFont}
                />
            </container>
        );
    },
    booleanSettingProps
);

//#endregion

//#region 范围值设置

export interface IRangeSettingProps extends ISettingComponentProps<number> {
    /** 最小数值 */
    readonly min: number;
    /** 最大数值 */
    readonly max: number;
    /** 数值步长 */
    readonly step: number;
}

const rangeSettingProps = {
    props: ['setting', 'controller', 'width', 'loc', 'min', 'max', 'step']
} satisfies SetupComponentOptions<IRangeSettingProps>;

export const RangeSettingComponent = defineComponent<IRangeSettingProps>(
    props => {
        const current = ref(props.setting.getValue());

        const w = computed(() => props.loc?.[2] ?? props.width ?? 200);
        const h = computed(
            () => props.loc?.[3] ?? HEIGHT + PADDING + RANGE_BUTTON_HEIGHT
        );
        const rangeTotalHeight = HEIGHT + PADDING + RANGE_BUTTON_HEIGHT;
        const top = computed(() =>
            Math.max(0, Math.floor((h.value - rangeTotalHeight) / 2))
        );
        const buttonWidth = computed(() =>
            Math.floor((w.value - RANGE_BUTTON_GAP) / 2)
        );
        const buttonTop = computed(() => top.value + HEIGHT + PADDING);
        const buttonCenterY = computed(
            () => buttonTop.value + RANGE_BUTTON_HEIGHT / 2
        );

        watch(current, value => {
            if (value !== props.setting.getValue()) {
                props.setting.setValue(value);
            }
        });

        const decrease = () => {
            if (current.value > props.min) {
                current.value = Number(
                    clamp(
                        current.value - props.step,
                        props.min,
                        props.max
                    ).toFixed(6)
                );
            }
        };

        const increase = () => {
            if (current.value < props.max) {
                current.value = Number(
                    clamp(
                        current.value + props.step,
                        props.min,
                        props.max
                    ).toFixed(6)
                );
            }
        };

        const hook: ISettingItemHooks<number> = {
            onUpdateValue(value) {
                current.value = value;
            }
        };

        onMounted(() => {
            props.setting.addHook(hook);
        });

        onUnmounted(() => {
            props.setting.removeHook(hook);
        });

        return () => (
            <container loc={props.loc} width={props.width} nocache>
                <Slider
                    v-model:value={current.value}
                    loc={[0, top.value, w.value, HEIGHT]}
                    min={props.min}
                    max={props.max}
                    step={props.step}
                    valueWidth={SLIDER_RIGHT}
                    padding={PADDING}
                    font={defaultFont}
                    showValue
                />
                <g-rectr
                    loc={[
                        0,
                        buttonTop.value,
                        buttonWidth.value,
                        RANGE_BUTTON_HEIGHT
                    ]}
                    circle={[4]}
                    fillStyle="#17a4cb"
                    cursor="pointer"
                    onClick={decrease}
                    zIndex={0}
                />
                <text
                    loc={[buttonWidth.value / 2, buttonCenterY.value]}
                    anc={[0.5, 0.5]}
                    text="减少"
                    font={defaultFont}
                    fillStyle="#fff"
                    strokeStyle="#000"
                    noevent
                    zIndex={1}
                />
                <g-rectr
                    loc={[
                        buttonWidth.value + RANGE_BUTTON_GAP,
                        buttonTop.value,
                        buttonWidth.value,
                        RANGE_BUTTON_HEIGHT
                    ]}
                    circle={[4]}
                    fillStyle="#17a4cb"
                    cursor="pointer"
                    onClick={increase}
                    zIndex={0}
                />
                <text
                    loc={[
                        buttonWidth.value +
                            RANGE_BUTTON_GAP +
                            buttonWidth.value / 2,
                        buttonCenterY.value
                    ]}
                    anc={[0.5, 0.5]}
                    text="增加"
                    font={defaultFont}
                    fillStyle="#fff"
                    strokeStyle="#000"
                    noevent
                    zIndex={1}
                />
            </container>
        );
    },
    rangeSettingProps
);

//#endregion

//#region 子页面设置

export interface ISubPageSettingProps<
    T extends UIComponent
> extends ISettingComponentProps<void> {
    /** 子页面 UI 对象 */
    readonly page: IGameUI<T>;
    /** 传递给子页面的参数 */
    readonly vBind: UIRawProps<T, IGameUIPropsBase>;
}

const subPageSettingProps = {
    props: ['setting', 'controller', 'width', 'loc', 'page', 'vBind']
} satisfies SetupComponentOptions<ISubPageSettingProps<UIComponent>>;

export const SubPageSettingComponent = defineComponent<
    ISubPageSettingProps<UIComponent>
>(<T extends UIComponent>(props: ISubPageSettingProps<T>) => {
    const width = computed(() => props.loc?.[2] ?? props.width ?? 200);
    const height = computed(() => props.loc?.[3] ?? HEIGHT);
    const top = computed(() =>
        Math.max(0, Math.floor((height.value - HEIGHT) / 2))
    );
    const buttonLoc = computed(
        (): ElementLocator => [
            width.value / 2,
            top.value,
            width.value / 2,
            HEIGHT
        ]
    );

    // 打开闭包中携带的目标界面
    const openPage = () => {
        props.controller.open(props.page, props.vBind);
    };

    return () => (
        <container loc={props.loc} width={props.width} nocache>
            <g-rectr
                loc={buttonLoc.value}
                circle={[4]}
                fillStyle="#17a4cb"
                cursor="pointer"
                onClick={openPage}
            />
            <text
                text="编辑设置"
                loc={[(width.value * 3) / 4, top.value + HEIGHT / 2]}
                anc={[0.5, 0.5]}
                fillStyle="#fff"
                strokeStyle="#000"
                font={defaultFont}
                noevent
            />
        </container>
    );
}, subPageSettingProps);

//#endregion
