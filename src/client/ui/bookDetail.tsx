import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    computed,
    defineComponent,
    markRaw,
    ref,
    shallowRef,
    watch
} from 'vue';
import { ElementLocator, Font } from '@motajs/render';
import { cumsum, ITileLocator } from '@motajs/common';
import {
    adjustGrid2,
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
import { IReadonlyEnemy, ISpecial } from '@user/data-base';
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
/** 顶部摘要属性与特殊属性区的间隔 */
const SUMMARY_INTERVAL = 14;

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
/** 描述文本首次测量前使用的回退高度 */
const SPECIAL_MIN_HEIGHT = 20;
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

interface ISpecialRow {
    /** 该行对应的特殊属性 */
    readonly special: ISpecial<unknown>;
    /** 描述文本的纵坐标 */
    readonly textTop: number;
    /** 描述文本的高度 */
    readonly textHeight: number;
}

/** 怪物详细信息组件 */
export const BookDetail = defineComponent<BookDetailProps>(props => {
    /** 当前展示的属性模式 */
    const mode = ref(DetailMode.Computed);
    /** 当前选中的变体下标 */
    const variantIndex = ref(0);
    /** 变体横向滚动区引用 */
    const variantScrollRef = ref<ScrollExpose>();
    // 按特殊属性 code 记录实测描述高度，供后续行计算纵坐标
    const textHeights = ref<Record<number, number>>({});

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
    const totalH = computed(() => viewport.height.value);
    const specialWidth = computed(() => totalW.value - contentPadX.value * 2);
    const criticalWidth = computed(() => totalW.value - contentPadX.value * 2);
    const criticalTop = computed(
        () => totalH.value - FOOTER_HEIGHT - CRITICAL_HEIGHT
    );
    const criticalCount = computed(() =>
        viewport.isPortrait.value ? PORTRAIT_CRITICAL_COUNT : CRITICAL_COUNT
    );
    const variantScrollWidth = computed(
        () => totalW.value - contentPadX.value * 2 - VARIANT_LABEL_WIDTH
    );
    const variantScrollLoc = computed<ElementLocator>(() => [
        contentPadX.value + VARIANT_LABEL_WIDTH,
        SUMMARY_HEIGHT + 3,
        variantScrollWidth.value,
        VARIANT_PILL_HEIGHT + 2
    ]);
    const mainInfoLoc = computed<ElementLocator>(() => [
        0,
        0,
        totalW.value,
        SUMMARY_HEIGHT
    ]);
    const criticalLoc = computed<ElementLocator>(() => [
        contentPadX.value,
        criticalTop.value,
        criticalWidth.value,
        CRITICAL_HEIGHT
    ]);

    const variantOffset = computed(() =>
        hasMultipleVariants.value ? VARIANT_BAR_HEIGHT : 0
    );
    const metaBarTop = computed(() => SUMMARY_HEIGHT + variantOffset.value);
    const dividerY = computed(
        () => metaBarTop.value + META_BAR_HEIGHT + SUMMARY_INTERVAL / 2
    );
    const specialTop = computed(
        () => metaBarTop.value + META_BAR_HEIGHT + SUMMARY_INTERVAL
    );
    const specialHeight = computed(() => criticalTop.value - specialTop.value);
    const specialScrollLoc = computed<ElementLocator>(() => [
        contentPadX.value,
        specialTop.value,
        specialWidth.value,
        specialHeight.value
    ]);

    /** 临界表 */
    const criticals = shallowRef<IEnemyCritical[]>([]);

    /** 临界表数值列网格布局 */
    const grid = computed(() => {
        const count = criticals.value.length;
        if (count === 0) return null;
        return adjustGrid2(
            criticalWidth.value - CRITICAL_LABEL_WIDTH,
            CRITICAL_HEIGHT,
            count,
            1,
            CRITICAL_INTERVAL
        );
    });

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

    /**
     * 更新特殊属性的文本高度
     * @param code 特殊属性码
     * @param height 这个特殊属性的文本高度
     */
    const updateTextHeight = (code: number, height: number): void => {
        if (textHeights.value[code] === height) return;
        textHeights.value[code] = height;
    };

    // 只保留仍存在的条目；整体清空会让没有重新上报高度的条目退回最小高度、长描述重新重叠
    watch(specials, () => {
        const next: Record<number, number> = {};
        for (const special of specials.value) {
            const height = textHeights.value[special.code];
            if (height) next[special.code] = height;
        }
        textHeights.value = next;
    });

    // 一次遍历累加出每行位置；行高只在循环内使用，不写入接口
    const specialRows = computed<ISpecialRow[]>(() => {
        const hs = specials.value.map(special => {
            const measured = textHeights.value[special.code];
            return (measured ?? SPECIAL_MIN_HEIGHT) + SPECIAL_GAP;
        });
        const ends = cumsum(hs);
        return specials.value.map((special, i) => ({
            special,
            textTop: ends[i] - hs[i],
            textHeight: hs[i] - SPECIAL_GAP
        }));
    });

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

    return () => {
        const padX = contentPadX.value;
        const w = totalW.value;
        const h = totalH.value;
        const spW = specialWidth.value;
        return (
            <container loc={viewport.fullLoc.value}>
                <EnemyOne
                    loc={mainInfoLoc.value}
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
                {hasMultipleVariants.value && (
                    <container
                        loc={[0, 0, w, SUMMARY_HEIGHT + VARIANT_BAR_HEIGHT]}
                        nocache
                    >
                        <text
                            text="个体状态:"
                            loc={[
                                padX,
                                SUMMARY_HEIGHT + VARIANT_BAR_HEIGHT / 2
                            ]}
                            anc={[0, 0.5]}
                            font={criticalFont}
                            fillStyle="#aaaaaa"
                            noevent
                        />
                        <Scroll
                            ref={variantScrollRef}
                            hor
                            noscroll
                            loc={variantScrollLoc.value}
                        >
                            {variantList.value.map((variant, index) => {
                                const active = index === variantIndex.value;
                                const pillX =
                                    index *
                                    (VARIANT_PILL_WIDTH + VARIANT_PILL_GAP);
                                const label = formatVariantLabel(variant);
                                return (
                                    <container
                                        key={index}
                                        loc={[
                                            pillX,
                                            0,
                                            VARIANT_PILL_WIDTH,
                                            VARIANT_PILL_HEIGHT
                                        ]}
                                        cursor="pointer"
                                        onClick={() => selectVariant(index)}
                                        nocache
                                    >
                                        <g-rectr
                                            loc={[
                                                0,
                                                0,
                                                VARIANT_PILL_WIDTH,
                                                VARIANT_PILL_HEIGHT
                                            ]}
                                            circle={[4]}
                                            fill
                                            stroke
                                            fillStyle={
                                                active
                                                    ? 'rgba(255, 215, 0, 0.22)'
                                                    : 'rgba(255, 255, 255, 0.06)'
                                            }
                                            strokeStyle={
                                                active
                                                    ? 'gold'
                                                    : 'rgba(255, 255, 255, 0.28)'
                                            }
                                            lineWidth={1}
                                            noevent
                                        />
                                        <text
                                            text={label}
                                            loc={[
                                                VARIANT_PILL_WIDTH / 2,
                                                VARIANT_PILL_HEIGHT / 2
                                            ]}
                                            anc={[0.5, 0.5]}
                                            font={criticalFont}
                                            fillStyle={
                                                active ? 'gold' : '#dddddd'
                                            }
                                            noevent
                                        />
                                    </container>
                                );
                            })}
                        </Scroll>
                    </container>
                )}
                <text
                    text={metaSummary.value}
                    hidden={!metaSummary.value}
                    loc={[padX, metaBarTop.value + META_BAR_HEIGHT / 2]}
                    anc={[0, 0.5]}
                    font={criticalFont}
                    fillStyle="#b8d4ff"
                    noevent
                />
                <g-line
                    line={[padX, dividerY.value, w - padX, dividerY.value]}
                    lineDash={[1, 1]}
                    lineWidth={1}
                    strokeStyle="#999"
                />
                <Scroll loc={specialScrollLoc.value}>
                    {specialRows.value.map(row => {
                        const textLoc: ElementLocator = [0, row.textTop];
                        const text = `[c=${row.special.getNameColor()}]${row.special.getSpecialName()}[/c]: ${row.special.getDescription()}`;
                        const typer = markRaw(
                            new TextContentTyper({
                                font: specialFont,
                                fillStyle: '#ddd',
                                interval: 0
                            })
                        );
                        return [
                            <TextContent
                                text={text}
                                width={spW}
                                loc={textLoc}
                                typer={typer}
                                autoHeight
                                onUpdateHeight={(height: number) =>
                                    updateTextHeight(row.special.code, height)
                                }
                            />
                        ];
                    })}
                </Scroll>
                <text
                    text="无特殊属性"
                    hidden={specials.value.length > 0}
                    loc={[
                        padX + spW / 2,
                        specialTop.value + specialHeight.value / 2
                    ]}
                    anc={[0.5, 0.5]}
                    font={noSpecialFont}
                    fillStyle="#888"
                />
                <container loc={criticalLoc.value}>
                    <text
                        text={current.value?.hasSpecial(8) ? '加防' : '加攻'}
                        loc={[
                            0,
                            CRITICAL_HEIGHT * 0.25 + criticalFont.size / 2
                        ]}
                        anc={[0, 1]}
                        font={criticalFont}
                    />
                    <text
                        text={isUnbreakable.value ? '破伤' : '减伤'}
                        loc={[
                            0,
                            CRITICAL_HEIGHT * 0.75 + criticalFont.size / 2
                        ]}
                        anc={[0, 1]}
                        font={criticalFont}
                        fillStyle={
                            isUnbreakable.value
                                ? CRITICAL_BREAK_COLOR
                                : '#ffffff'
                        }
                    />
                    {grid.value?.locs.map((loc, index) => {
                        const top = loc[1]!;
                        const rowH = loc[3]!;
                        const x = CRITICAL_LABEL_WIDTH + loc[0]!;
                        const row1Bottom =
                            top + rowH * 0.25 + criticalFont.size / 2;
                        const row2Bottom =
                            top + rowH * 0.75 + criticalFont.size / 2;
                        const c = criticals.value[index];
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
                        return [
                            <text
                                text={text1}
                                loc={[x, row1Bottom]}
                                anc={[0, 1]}
                                font={criticalFont}
                            />,
                            <text
                                text={text2}
                                loc={[x, row2Bottom]}
                                anc={[0, 1]}
                                font={criticalFont}
                                fillStyle={color2}
                            />
                        ];
                    })}
                </container>
                {/* 左下切换按钮 / 右下返回按钮 */}
                <text
                    text={toggleText.value}
                    loc={[padX, h - 18]}
                    anc={[0, 1]}
                    font={statFont}
                    cursor="pointer"
                    fillStyle="gold"
                    onClick={toggleMode}
                />
                <text
                    text="返回上一级"
                    loc={[w - padX, h - 18]}
                    anc={[1, 1]}
                    font={statFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={close}
                />
            </container>
        );
    };
}, bookDetailProps);

/** 怪物详细信息的 UI 控制器 */
export const BookDetailUI = new GameUI('book-detail', BookDetail);
