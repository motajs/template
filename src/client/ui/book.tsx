import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    computed,
    defineComponent,
    markRaw,
    ref,
    shallowRef,
    watch
} from 'vue';
import { ITileLocator } from '@motajs/common';
import { Font } from '@motajs/render';
import { Scroll, ScrollExpose, useKey } from '@user/client-base';
import { IEnemyView, IReadonlyEnemyContext } from '@user/data-system';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { BookDetailUI, IBookEnemyVariant } from './bookDetail';
import { viewport } from '@/client';
import { IGameUIPropsBase } from '@user/client-base';
import { DefaultProps } from '@motajs/render-vue';
import { EnemyOne } from './enemyOne';

export interface BookProps extends IGameUIPropsBase, DefaultProps {
    /** 指定怪物手册使用的怪物上下文，如果不指定，那么会使用 `state.enemyContext` 作为上下文 */
    context?: IReadonlyEnemyContext<IEnemyAttr, IHeroAttr>;
}

/** 怪物手册组件的 props 声明 */
const bookProps = {
    props: ['controller', 'instance', 'state', 'context']
} satisfies SetupComponentOptions<BookProps>;

/** 列表中每一行的高度 */
const ROW_HEIGHT = 80;
/** 底部退出栏预留高度 */
const FOOTER_HEIGHT = 36;

/** 怪物名称字体 */
const nameFont = Font.defaults({ size: 15, weight: 700 });
/** 当前层没有怪物时显示的文字字体 */
const noEnemyFont = Font.defaults({ size: 48 });

interface IBookEnemyEntry {
    /** 怪物图块数字 */
    readonly code: number;
    /** 该图块在本层按计算后属性分组的全部变体，按威胁度升序排列 */
    readonly variants: readonly IBookEnemyVariant[];
    /** 列表行展示的代表性视图 */
    readonly view: IEnemyView<IEnemyAttr>;
}

interface IMutableBookEnemyVariant {
    /** 该属性变体对应的代表性怪物视图 */
    readonly view: IEnemyView<IEnemyAttr>;
    /** 聚合过程中收集到的同变体地图坐标列表 */
    readonly locators: ITileLocator[];
    /** 是否受光环或支援等机制影响 */
    readonly isBuffed: boolean;
}

/**
 * 构建怪物计算后属性的稳定分组键，区分光环、支援或特殊属性变化
 */
function getVariantSignature(view: IEnemyView<IEnemyAttr>): string {
    const comp = view.getComputedEnemy();
    const specialCodes = [...comp.iterateSpecials()]
        .map(sp => sp.code)
        .sort((a, b) => a - b)
        .join(',');
    return `${comp.getAttribute('hp')}:${comp.getAttribute('atk')}:${comp.getAttribute('def')}:${comp.getAttribute('guard').size}:${specialCodes}`;
}

/**
 * 判断怪物计算后属性是否与基础模板存在差异（受光环/支援/特殊光环影响）
 */
function isVariantBuffed(view: IEnemyView<IEnemyAttr>): boolean {
    const base = view.getBaseEnemy();
    const comp = view.getComputedEnemy();
    if (comp.getAttribute('hp') !== base.getAttribute('hp')) return true;
    if (comp.getAttribute('atk') !== base.getAttribute('atk')) return true;
    if (comp.getAttribute('def') !== base.getAttribute('def')) return true;
    if (comp.getAttribute('guard').size > 0) return true;
    const baseSpecials = [...base.iterateSpecials()].map(sp => sp.code);
    const compSpecials = [...comp.iterateSpecials()].map(sp => sp.code);
    return baseSpecials.length !== compSpecials.length;
}

/** 怪物手册列表组件 */
export const Book = defineComponent<BookProps>(props => {
    /** 当前地图的怪物上下文 */
    const ctx = shallowRef(props.context ?? props.state.enemyContext);
    /** 当前选中的怪物行 */
    const selected = ref(-1);
    /** 列表滚动容器引用 */
    const scrollRef = ref<ScrollExpose>();

    watch(
        () => props.context,
        value => {
            ctx.value = value ?? props.state.enemyContext;
        }
    );

    // 手册列表按怪物图块 ID 合并成一条，同种怪受光环/支援产生的不同属性变体收纳进详情页切换
    const enemies = computed<IBookEnemyEntry[]>(() => {
        const damageSystem = ctx.value.getDamageSystem();
        const getDamage = (view: IEnemyView<IEnemyAttr>) =>
            damageSystem?.getDamageInfo(view)?.damage ?? Infinity;
        const compareViews = (
            a: IEnemyView<IEnemyAttr>,
            b: IEnemyView<IEnemyAttr>
        ): number => {
            const da = getDamage(a);
            const db = getDamage(b);
            if (da !== db) {
                if (!Number.isFinite(da)) return 1;
                if (!Number.isFinite(db)) return -1;
                return da - db;
            }
            const compA = a.getComputedEnemy();
            const compB = b.getComputedEnemy();
            const hpDiff = compA.getAttribute('hp') - compB.getAttribute('hp');
            if (hpDiff !== 0) return hpDiff;
            const atkDiff =
                compA.getAttribute('atk') - compB.getAttribute('atk');
            if (atkDiff !== 0) return atkDiff;
            const defDiff =
                compA.getAttribute('def') - compB.getAttribute('def');
            if (defDiff !== 0) return defDiff;
            return a.getBaseEnemy().code - b.getBaseEnemy().code;
        };

        const speciesMap = new Map<
            number,
            Map<string, IMutableBookEnemyVariant>
        >();
        for (const [loc, view] of ctx.value.iterateEnemy()) {
            const code = view.getBaseEnemy().code;
            let variantMap = speciesMap.get(code);
            if (!variantMap) {
                variantMap = new Map();
                speciesMap.set(code, variantMap);
            }
            const sig = getVariantSignature(view);
            const existing = variantMap.get(sig);
            if (existing) {
                existing.locators.push({ x: loc.x, y: loc.y });
            } else {
                variantMap.set(sig, {
                    view,
                    locators: [{ x: loc.x, y: loc.y }],
                    isBuffed: isVariantBuffed(view)
                });
            }
        }

        const entries: IBookEnemyEntry[] = [];
        for (const [code, variantMap] of speciesMap) {
            const variants = [...variantMap.values()].sort((a, b) => {
                if (a.isBuffed !== b.isBuffed) {
                    return a.isBuffed ? 1 : -1;
                }
                return compareViews(a.view, b.view);
            });
            entries.push({
                code,
                variants,
                view: variants[0].view
            });
        }
        return entries.sort((a, b) => compareViews(a.view, b.view));
    });

    const showDetail = (entry: IBookEnemyEntry) => {
        props.controller.open(BookDetailUI, {
            view: entry.view,
            variants: entry.variants,
            context: ctx.value
        });
    };

    /** 关闭当前怪物手册界面 */
    const exit = () => props.controller.close(props.instance);

    const listWidth = computed(() => viewport.width.value);
    const listHeight = computed(() => viewport.height.value - FOOTER_HEIGHT);

    /** 确保键盘选中的怪物行处于滚动可视区域内 */
    const ensureSelectedVisible = () => {
        const index = selected.value;
        const scroll = scrollRef.value;
        if (index < 0 || !scroll) return;
        const itemTop = index * ROW_HEIGHT;
        const itemBottom = itemTop + ROW_HEIGHT;
        const viewTop = scroll.getScrollPos();
        const viewBottom = viewTop + listHeight.value;
        if (itemTop < viewTop) {
            scroll.scrollTo(itemTop, 120);
        } else if (itemBottom > viewBottom) {
            scroll.scrollTo(itemBottom - listHeight.value, 120);
        }
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/confirm', () => {
        const entry = enemies.value[selected.value];
        if (entry) showDetail(entry);
    })
        .implement('@common/exit', exit)
        .implement('@ui/book', exit)
        .implement('@ui/book-up', () => {
            if (selected.value > 0) {
                selected.value--;
                ensureSelectedVisible();
            }
        })
        .implement('@ui/book-down', () => {
            if (selected.value < enemies.value.length - 1) {
                selected.value++;
                ensureSelectedVisible();
            }
        })
        .implement('@ui/book-page-up', () => {
            const next = selected.value - 5;
            selected.value = Math.max(next, 0);
            ensureSelectedVisible();
        })
        .implement('@ui/book-page-down', () => {
            const next = selected.value + 5;
            selected.value = Math.min(next, enemies.value.length - 1);
            ensureSelectedVisible();
        });

    return () => {
        const w = listWidth.value;
        const h = viewport.height.value;
        const listH = listHeight.value;
        return (
            <container loc={viewport.fullLoc.value} nocache>
                <text
                    text="本层无怪物"
                    hidden={enemies.value.length !== 0}
                    loc={[w / 2, h / 2]}
                    anc={[0.5, 0.5]}
                    font={noEnemyFont}
                />
                <Scroll ref={scrollRef} loc={[0, 0, w, listH]}>
                    {enemies.value.map((entry, i) => {
                        const badge =
                            entry.variants.length > 1
                                ? `${entry.variants.length}种状态`
                                : undefined;
                        return (
                            <EnemyOne
                                loc={[0, i * ROW_HEIGHT, w, ROW_HEIGHT]}
                                context={markRaw(ctx.value)}
                                view={markRaw(entry.view)}
                                badge={badge}
                                selected={selected.value === i}
                                materials={props.state.materials}
                                onClick={() => showDetail(entry)}
                                onEnter={() => void (selected.value = i)}
                            />
                        );
                    })}
                </Scroll>
                <text
                    text="退出"
                    loc={[w - 16, h - 16]}
                    anc={[1, 1]}
                    font={nameFont}
                    cursor="pointer"
                    fillStyle="#ffffff"
                    onClick={exit}
                />
            </container>
        );
    };
}, bookProps);

/** 怪物手册列表的 UI 控制器 */
export const BookUI = new GameUI('book', Book);
