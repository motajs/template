import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    computed,
    defineComponent,
    markRaw,
    ref,
    shallowRef,
    watch
} from 'vue';
import { Font } from '@motajs/render';
import { ITileLocator } from '@motajs/common';
import {
    IGameUIPropsBase,
    Scroll,
    ScrollExpose,
    TextContent,
    TextContentTyper,
    useKey
} from '@user/client-base';
import {
    IEnemyCritical,
    IEnemyView,
    EnemyView,
    IDamageSystem,
    IReadonlyEnemyContext
} from '@user/data-system';
import { IReadonlyEnemy } from '@user/data-base';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { viewport } from '@/client';
import { formatNumber } from '@/client/misc';
import { ISpecial9Value } from '@/data/enemy';
import { DefaultProps } from '@motajs/render-vue';
import { EnemyOne } from './enemyOne';

/** 详情当前展示的属性模式 */
const enum DetailMode {
    /** 基础属性，即不考虑光环等加成的原始状态 */
    Base,
    /** 计算后属性，即含光环等加成的状态 */
    Computed
}

export interface IBookEnemyVariant {
    /** 该属性变体对应的代表性怪物视图 */
    readonly view: IEnemyView<IEnemyAttr>;
    /** 同属该属性变体的全部地图坐标 */
    readonly locators: readonly ITileLocator[];
    /** 是否因光环或支援等机制偏离基础模板属性 */
    readonly isBuffed: boolean;
}

export interface BookDetailProps extends IGameUIPropsBase, DefaultProps {
    /** 怪物上下文 */
    context: IReadonlyEnemyContext<IEnemyAttr, IHeroAttr>;
    /** 要展示的怪物对象，与 `view` 同时传入时以 `view` 为准 */
    enemy?: IReadonlyEnemy<IEnemyAttr>;
    /** 要展示的怪物视图，与 `enemy` 同时传入时以 `view` 为准 */
    view?: IEnemyView<IEnemyAttr>;
    /** 同种怪在本层的全部属性变体列表，存在多项时在详情页顶部提供切换栏 */
    variants?: readonly IBookEnemyVariant[];
    /** 怪物的定位符，当传入怪物视图时此项无效，仅当传入怪物对象时生效 */
    locator?: ITileLocator;
}

/** 怪物详情组件的 props 声明 */
const bookDetailProps = {
    props: [
        'controller',
        'instance',
        'state',
        'enemy',
        'view',
        'variants',
        'locator',
        'context',
        'loc',
        'width',
        'height'
    ]
} satisfies SetupComponentOptions<BookDetailProps>;

/** 属性数值字体 */
const statFont = Font.defaults({ size: 15 });
/** 特殊属性字体 */
const specialFont = Font.defaults({ size: 14 });
/** 没有特殊属性时的字体 */
const noSpecialFont = Font.defaults({ size: 24 });
/** 临界表字体 */
const criticalFont = Font.defaults({ size: 12 });

/** 内容区域左右内边距（横屏） */
const CONTENT_PAD_X = 24;
/** 竖屏内容区域左右内边距 */
const PORTRAIT_CONTENT_PAD_X = 12;
/** 顶部摘要属性的高度 */
const SUMMARY_HEIGHT = 80;
/** 多变体切换栏高度 */
const VARIANT_BAR_HEIGHT = 26;
/** 变体切换标签左侧标题宽度 */
const VARIANT_LABEL_WIDTH = 64;
/** 单个变体切换标签宽度 */
const VARIANT_PILL_WIDTH = 98;
/** 单个变体切换标签高度 */
const VARIANT_PILL_HEIGHT = 20;
/** 相邻变体切换标签间距 */
const VARIANT_PILL_GAP = 8;
/** 摘要下方附加信息条高度（回合/坐标/吸血安全血线/模仿提示） */
const META_BAR_HEIGHT = 22;

/** 底部按钮区预留高度 */
const FOOTER_HEIGHT = 40;
/** 临界表数量（横屏） */
const CRITICAL_COUNT = 8;
/** 竖屏临界表数量 */
const PORTRAIT_CRITICAL_COUNT = 6;
/** 临界表高度 */
const CRITICAL_HEIGHT = 56;
/** 临界表左侧表头宽度 */
const CRITICAL_LABEL_WIDTH = 40;
/** 临界表的网格间距 */
const CRITICAL_INTERVAL = 4;
/** 临界表数值缩写位数 */
const CRITICAL_FORMAT_DIGIT = 4;
/** 未破防临界伤害显示颜色 */
const CRITICAL_BREAK_COLOR = '#ff8866';
/** 相邻两行特殊属性之间的纵向间隔 */
const SPECIAL_GAP = 8;

/**
 * 为属性变体生成切换标签文案
 */
function formatVariantLabel(variant: IBookEnemyVariant): string {
    const comp = variant.view.getComputedEnemy();
    let prefix = '常规';
    if (variant.isBuffed) {
        prefix = comp.getAttribute('guard').size > 0 ? '支援' : '光环';
    }
    if (variant.locators.length === 1) {
        const loc = variant.locators[0];
        return `${prefix}(${loc.x},${loc.y})`;
    }
    return `${prefix} x${variant.locators.length}`;
}

/** 怪物详细信息组件 */
export const BookDetail = defineComponent<BookDetailProps>(props => {
    /** 当前展示的属性模式 */
    const mode = ref(DetailMode.Computed);
    /** 当前选中的变体下标 */
    const variantIndex = ref(0);
    /** 变体横向滚动区引用 */
    const variantScrollRef = ref<ScrollExpose>();
    /** 复用每条特殊属性的排版器，避免重渲染时反复创建 */
    const specialTyperMap = new Map<number, TextContentTyper>();
    const getSpecialTyper = (code: number): TextContentTyper => {
        let typer = specialTyperMap.get(code);
        if (!typer) {
            typer = markRaw(
                new TextContentTyper({
                    font: specialFont,
                    fillStyle: '#ddd',
                    interval: 0
                })
            );
            specialTyperMap.set(code, typer);
        }
        return typer;
    };

    /** 同种怪的全部属性变体列表 */
    const variantList = computed<readonly IBookEnemyVariant[]>(
        () => props.variants ?? []
    );
    /** 是否存在多个属性变体需要展示切换栏 */
    const hasMultipleVariants = computed(() => variantList.value.length > 1);
    /** 当前选中的变体 */
    const activeVariant = computed<IBookEnemyVariant | undefined>(
        () => variantList.value[variantIndex.value]
    );
    /** 当前实际展示的怪物视图 */
    const activeView = computed<IEnemyView<IEnemyAttr> | undefined>(
        () => activeVariant.value?.view ?? props.view
    );

    watch(
        () => props.variants,
        list => {
            if (!list || list.length === 0) {
                variantIndex.value = 0;
                return;
            }
            const idx = props.view
                ? list.findIndex(item => item.view === props.view)
                : 0;
            variantIndex.value = idx >= 0 ? idx : 0;
        },
        { immediate: true }
    );

    const contentPadX = computed(() =>
        viewport.isPortrait.value ? PORTRAIT_CONTENT_PAD_X : CONTENT_PAD_X
    );
    const totalW = computed(() => viewport.width.value);
    const specialWidth = computed(() => totalW.value - contentPadX.value * 2);
    const criticalCount = computed(() =>
        viewport.isPortrait.value ? PORTRAIT_CRITICAL_COUNT : CRITICAL_COUNT
    );
    const variantScrollWidth = computed(
        () => totalW.value - contentPadX.value * 2 - VARIANT_LABEL_WIDTH
    );

    /** 临界表 */
    const criticals = shallowRef<IEnemyCritical[]>([]);

    /** 获取基础属性，视图取基础怪物，否则取入参本身 */
    const getBase = (): IReadonlyEnemy<IEnemyAttr> | undefined => {
        if (activeView.value) {
            return activeView.value.getBaseEnemy();
        } else {
            return props.enemy;
        }
    };

    /** 获取计算后属性，视图走计算接口，否则取入参本身 */
    const getComputed = (): IReadonlyEnemy<IEnemyAttr> | undefined => {
        if (activeView.value) {
            return activeView.value.getComputedEnemy();
        } else {
            return props.enemy;
        }
    };

    /** 当前模式对应的怪物数据 */
    const current = computed(() =>
        mode.value === DetailMode.Base ? getBase() : getComputed()
    );

    /** 特殊属性列表 */
    const specials = computed(() => {
        if (current.value) {
            return [...current.value.iterateSpecials()];
        } else {
            return [];
        }
    });

    /** 左下角切换按钮的显示文本 */
    const toggleText = computed(() =>
        mode.value === DetailMode.Base ? '切换至计算后属性' : '切换至基础属性'
    );

    /** 当前怪物的战斗详情摘要（回合数、坐标、吸血安全血线、模仿防御提示与附加描述） */
    const metaSummary = computed(() => {
        const target = current.value;
        if (!target) return '';
        const ctx = props.context ?? props.state.enemyContext;
        const damageSystem = ctx.getDamageSystem();
        const parts: string[] = [];

        const view = activeView.value;
        const info =
            view && mode.value === DetailMode.Computed
                ? damageSystem?.getDamageInfo(view)
                : damageSystem?.getDamageInfoByComputed(target);
        if (info && Number.isFinite(info.damage)) {
            parts.push(`回合: ${info.turn}`);
        }

        const variantLocs = activeVariant.value?.locators;
        if (variantLocs && variantLocs.length > 0) {
            const coordText = variantLocs
                .slice(0, 4)
                .map(loc => `(${loc.x},${loc.y})`)
                .join(' ');
            const suffix =
                variantLocs.length > 4 ? ` 等${variantLocs.length}处` : '';
            parts.push(`坐标: ${coordText}${suffix}`);
        } else {
            const loc =
                props.locator ??
                (view ? ctx.getEnemyLocatorByView(view) : null);
            if (loc) {
                parts.push(`坐标: (${loc.x}, ${loc.y})`);
            }
        }

        const vampire = target.getSpecial<ISpecial9Value>(9);
        if (vampire && info && Number.isFinite(info.damage)) {
            const ratio = vampire.value.vampire / 100;
            const heroHp = ctx.state.hero
                .getAttribute()
                .getFinalAttribute('hp');
            const nonVampDmg =
                info.damage - Math.floor(ratio * Math.max(0, heroHp));
            if (ratio < 1) {
                const minHp = Math.max(
                    1,
                    Math.floor(Math.max(0, nonVampDmg) / (1 - ratio)) + 1
                );
                parts.push(`吸血安全血线: ${formatNumber(minHp)}`);
            }
        }

        if (target.hasSpecial(8)) {
            parts.push('模仿: 防御临界有效');
        }

        const desc = (target.getAttribute as (k: string) => unknown)(
            'description'
        );
        if (typeof desc === 'string' && desc.length > 0) {
            parts.push(desc);
        }

        return parts.join('  |  ');
    });

    /** 获取临界生成器（模仿怪按防御维度计算临界） */
    const getCriticalGenerator = (
        damage: IDamageSystem<IEnemyAttr, IHeroAttr>,
        target: IReadonlyEnemy<IEnemyAttr>
    ) => {
        const attrKey = target.hasSpecial(8) ? 'def' : 'atk';
        const view = activeView.value;
        if (mode.value === DetailMode.Base) {
            const locator = props.locator ?? null;
            return damage.calculateEnemyCritical(target, attrKey, locator);
        } else if (view) {
            return damage.calculateViewCritical(view, attrKey);
        } else {
            return damage.calculateEnemyCritical(target, attrKey, null);
        }
    };

    /**
     * 计算当前状态下的临界信息
     * @param value 当前要展示的怪物数据
     */
    const getCriticals = (value?: IReadonlyEnemy<IEnemyAttr>) => {
        const target = value ?? current.value;
        if (!target) {
            criticals.value = [];
            return;
        }
        const damage = (
            props.context ?? props.state.enemyContext
        ).getDamageSystem();
        if (!damage) {
            criticals.value = [];
            return;
        }
        const gen = getCriticalGenerator(damage, target);
        if (!gen) {
            criticals.value = [];
            return;
        }
        const list: IEnemyCritical[] = [];
        const maxCount = criticalCount.value;
        for (let i = 0; i < maxCount; i++) {
            const next = gen.next();
            if (next.done) break;
            else list.push(next.value);
        }
        criticals.value = list;
    };

    // 当前怪物、模式或横竖屏临界列数变化后重算临界表，current 为空时置空
    watch([current, criticalCount], ([value]) => getCriticals(value), {
        immediate: true
    });

    /** 将临界表数值按精简位数格式化为展示字符串 */
    const formatCritical = (value: number) =>
        formatNumber(value, CRITICAL_FORMAT_DIGIT);

    /** 当前是否处于未破防状态 */
    const isUnbreakable = computed(
        () =>
            criticals.value.length > 0 &&
            !isFinite(criticals.value[0].baseInfo.damage)
    );

    /** 在基础属性与计算后属性之间切换 */
    const toggleMode = () => {
        if (!activeView.value && !(props.enemy instanceof EnemyView)) return;
        if (mode.value === DetailMode.Base) {
            mode.value = DetailMode.Computed;
        } else {
            mode.value = DetailMode.Base;
        }
    };

    /** 切换选中的属性变体，并在变体较多时自动横向滚入视野 */
    const selectVariant = (index: number) => {
        if (index < 0 || index >= variantList.value.length) return;
        variantIndex.value = index;
        const scroll = variantScrollRef.value;
        if (!scroll) return;
        const step = VARIANT_PILL_WIDTH + VARIANT_PILL_GAP;
        const itemLeft = index * step;
        const itemRight = itemLeft + VARIANT_PILL_WIDTH;
        const viewLeft = scroll.getScrollPos();
        const viewRight = viewLeft + variantScrollWidth.value;
        if (itemLeft < viewLeft) {
            scroll.scrollTo(itemLeft, 120);
        } else if (itemRight > viewRight) {
            scroll.scrollTo(itemRight - variantScrollWidth.value, 120);
        }
    };

    /** 关闭当前怪物详情界面 */
    const close = () => props.controller.close(props.instance);

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', close)
        .implement('@common/confirm', close)
        .implement('@ui/book-page-up', () => {
            if (!hasMultipleVariants.value) return;
            const prev =
                (variantIndex.value - 1 + variantList.value.length) %
                variantList.value.length;
            selectVariant(prev);
        })
        .implement('@ui/book-page-down', () => {
            if (!hasMultipleVariants.value) return;
            const next = (variantIndex.value + 1) % variantList.value.length;
            selectVariant(next);
        });

    /** 渲染多变体横向切换栏 */
    const renderVariantBar = (padX: number) => (
        <row
            height={VARIANT_BAR_HEIGHT}
            padding={[0, padX]}
            gap={6}
            align="center"
            collapse={!hasMultipleVariants.value}
        >
            <row width={VARIANT_LABEL_WIDTH - 6} align="center" noevent>
                <text
                    text="个体状态:"
                    font={criticalFont}
                    fillStyle="#aaaaaa"
                    noevent
                />
            </row>
            <Scroll
                ref={variantScrollRef}
                hor
                noscroll
                row={{ gap: VARIANT_PILL_GAP, align: 'center' }}
                height={VARIANT_PILL_HEIGHT + 2}
                grow
            >
                {variantList.value.map((variant, index) => {
                    const active = index === variantIndex.value;
                    return (
                        <row
                            key={index}
                            center
                            size={[VARIANT_PILL_WIDTH, VARIANT_PILL_HEIGHT]}
                            bg={
                                active
                                    ? 'rgba(255, 215, 0, 0.22)'
                                    : 'rgba(255, 255, 255, 0.06)'
                            }
                            border={
                                active ? 'gold' : 'rgba(255, 255, 255, 0.28)'
                            }
                            radius={4}
                            cursor="pointer"
                            onClick={() => selectVariant(index)}
                        >
                            <text
                                text={formatVariantLabel(variant)}
                                font={criticalFont}
                                fillStyle={active ? 'gold' : '#dddddd'}
                                noevent
                            />
                        </row>
                    );
                })}
            </Scroll>
        </row>
    );

    /** 渲染临界表区 */
    const renderCriticalTable = (padX: number) => {
        const list = criticals.value;
        return (
            <row height={CRITICAL_HEIGHT} padding={[0, padX]} align="stretch">
                <column width={CRITICAL_LABEL_WIDTH} justify="around" noevent>
                    <text
                        text={current.value?.hasSpecial(8) ? '加防' : '加攻'}
                        font={criticalFont}
                    />
                    <text
                        text={isUnbreakable.value ? '破伤' : '减伤'}
                        font={criticalFont}
                        fillStyle={
                            isUnbreakable.value
                                ? CRITICAL_BREAK_COLOR
                                : '#ffffff'
                        }
                    />
                </column>
                {list.length > 0 && (
                    <grid
                        cols={list.length}
                        gap={CRITICAL_INTERVAL}
                        grow
                        noevent
                    >
                        {list.map((c, index) => {
                            const unbreakable = !isFinite(c.baseInfo.damage);
                            const text1 = formatCritical(c.nextDiff);
                            let text2 = formatCritical(-c.damageDiff);
                            let color2 = '#ffffff';
                            if (unbreakable) {
                                text2 = isFinite(c.info.damage)
                                    ? formatCritical(c.info.damage)
                                    : '无法战斗';
                                color2 = CRITICAL_BREAK_COLOR;
                            }
                            return (
                                <column key={index} justify="around" noevent>
                                    <text text={text1} font={criticalFont} />
                                    <text
                                        text={text2}
                                        font={criticalFont}
                                        fillStyle={color2}
                                    />
                                </column>
                            );
                        })}
                    </grid>
                )}
            </row>
        );
    };

    return () => {
        const padX = contentPadX.value;
        const spW = specialWidth.value;
        return (
            <column loc={viewport.fullLoc.value}>
                <EnemyOne
                    height={SUMMARY_HEIGHT}
                    context={props.context}
                    enemy={props.enemy}
                    view={
                        activeView.value ? markRaw(activeView.value) : undefined
                    }
                    locator={props.locator}
                    computed={mode.value === DetailMode.Computed}
                    selected={false}
                    materials={props.state.materials}
                />
                {renderVariantBar(padX)}
                <row
                    height={META_BAR_HEIGHT}
                    padding={[0, padX]}
                    align="center"
                    collapse={!metaSummary.value}
                    noevent
                >
                    <text
                        text={metaSummary.value}
                        font={criticalFont}
                        fillStyle="#b8d4ff"
                        noevent
                    />
                </row>
                <g-rect
                    fill
                    fillStyle="#999"
                    height={1}
                    margin={[6, padX]}
                    noevent
                />
                <column grow>
                    <row
                        center
                        hidden={specials.value.length > 0}
                        inset={0}
                        noevent
                    >
                        <text
                            text="无特殊属性"
                            font={noSpecialFont}
                            fillStyle="#888"
                            noevent
                        />
                    </row>
                    <Scroll col={{ gap: SPECIAL_GAP, padding: [4, padX] }} grow>
                        {specials.value.map(special => {
                            const text = `[c=${special.getNameColor()}]${special.getSpecialName()}[/c]: ${special.getDescription()}`;
                            return (
                                <TextContent
                                    key={special.code}
                                    text={text}
                                    width={spW}
                                    typer={getSpecialTyper(special.code)}
                                    autoHeight
                                />
                            );
                        })}
                    </Scroll>
                </column>
                {renderCriticalTable(padX)}
                {/* 左下切换按钮 / 右下返回按钮 */}
                <row
                    justify="between"
                    align="center"
                    height={FOOTER_HEIGHT}
                    padding={[0, padX]}
                >
                    <text
                        text={toggleText.value}
                        font={statFont}
                        cursor="pointer"
                        fillStyle="gold"
                        onClick={toggleMode}
                    />
                    <text
                        text="返回上一级"
                        font={statFont}
                        cursor="pointer"
                        fillStyle="#ffffff"
                        onClick={close}
                    />
                </row>
            </column>
        );
    };
}, bookDetailProps);

/** 怪物详细信息的 UI 控制器 */
export const BookDetailUI = new GameUI('book-detail', BookDetail);
