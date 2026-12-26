import { SetupComponentOptions } from '@motajs/system';
import {
    computed,
    defineComponent,
    markRaw,
    onUnmounted,
    ref,
    watch
} from 'vue';
import { Font } from '@motajs/render';
import { ITileLocator } from '@motajs/common';
import {
    adjustGrid2,
    Icon,
    ITextureManager,
    TextAlign,
    TextContent,
    TextContentTyper
} from '@user/client-base';
import {
    IDamageSystem,
    IEnemyView,
    IReadonlyEnemyContext
} from '@user/data-system';
import { IReadonlyEnemy } from '@user/data-base';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { isNil } from 'lodash-es';
import { DefaultProps } from '@motajs/render-vue';
import { IClientCore } from '@user/client-modules';
import {
    DEFAULT_DAMAGE_COLOR_CONFIG,
    formatNumber,
    getDamageColor,
    SETTING_DEF_DAMAGE_BY_RATIO
} from '@/client/misc';

/** 怪物主信息组件的 props */
export interface IEnemyOneProps extends DefaultProps {
    /** 怪物所属的上下文对象 */
    context: IReadonlyEnemyContext<IEnemyAttr, IHeroAttr>;
    /** 要展示的怪物对象，与 `view` 同时传入时以 `view` 为准 */
    enemy?: IReadonlyEnemy<IEnemyAttr>;
    /** 要展示的怪物视图，与 `enemy` 同时传入时以 `view` 为准 */
    view?: IEnemyView<IEnemyAttr>;
    /** 怪物在地图上的位置 */
    locator?: ITileLocator;
    /** 是展示基础属性（false）还是展示计算后属性（true），默认为计算后属性 */
    computed?: boolean;
    /** 当前行是否处于选中态 */
    selected?: boolean;
    /** 图标下方显示的状态角标（如多变体提示） */
    badge?: string;
    /** 素材管理器 */
    materials?: ITextureManager;
}

/** 怪物主信息组件的 props 声明 */
const enemyOneProps = {
    props: [
        'context',
        'enemy',
        'view',
        'locator',
        'computed',
        'selected',
        'badge',
        'loc',
        'width',
        'height',
        'materials'
    ]
} satisfies SetupComponentOptions<IEnemyOneProps>;

/** 怪物图标尺寸 */
const ICON_SIZE = 44;
/** 怪物图标中心点横坐标 */
const ICON_CENTER_X = 34;
/** 怪物名称与特殊属性区域的起始横坐标 */
const INFO_LEFT = 66;
/** 怪物名称相对行中线的纵向偏移 */
const NAME_OFFSET_Y = -13;
/** 怪物特殊属性相对行中线的纵向偏移 */
const SPECIAL_OFFSET_Y = 13;
/** 怪物特殊属性摘要的最大宽度 */
const ENEMY_SPECIAL_MAX_WIDTH = 112;
/** 怪物特殊属性摘要的高度 */
const ENEMY_SPECIAL_HEIGHT = 22;

/** 属性网格的横向偏移 */
const GRID_LEFT = 188;
/** 属性网格右侧预留边距（避开滚动条） */
const GRID_PAD_RIGHT = 20;
/** 属性网格上下内边距 */
const GRID_PAD_Y = 8;
/** 网格信息区，数值与标签名中间的偏移量 */
const GRID_VALUE_OFFSET = 36;

/** 怪物名称字体 */
const nameFont = Font.defaults({ size: 15, weight: 700 });
/** 紧凑宽度怪物名称字体 */
const compactNameFont = Font.defaults({ size: 13, weight: 700 });
/** 特殊属性摘要字体 */
const specialFont = Font.defaults({ size: 12 });
/** 紧凑宽度特殊属性摘要字体 */
const compactSpecialFont = Font.defaults({ size: 11 });
/** 属性数值字体 */
const statFont = Font.defaults({ size: 13 });
/** 紧凑宽度属性数值字体 */
const compactStatFont = Font.defaults({ size: 11 });
/** 图标下方角标字体 */
const badgeFont = Font.defaults({ size: 10 });

/** 怪物主信息组件，供怪物手册列表与详情页共用 */
export const EnemyOne = defineComponent<IEnemyOneProps>(props => {
    /** 当前是展示计算后属性还是基础属性 */
    const showComputed = ref(props.computed ?? true);
    /** 手册防御减伤是否按楼层倍率计算（false 为 1 防，true 为 ratio 防） */
    const defDamageByRatio = ref(false);

    const readDefRatioSetting = () => {
        const clientState = props.context.state as Partial<IClientCore>;
        return clientState.mainSettings?.getSetting(
            SETTING_DEF_DAMAGE_BY_RATIO
        );
    };

    const initialDefSetting = readDefRatioSetting();
    if (initialDefSetting) {
        defDamageByRatio.value = initialDefSetting.getValue() === true;
        const settingHook = initialDefSetting.addHook({
            onUpdateValue: value => {
                defDamageByRatio.value = value === true;
            }
        });
        onUnmounted(() => {
            settingHook.unload();
        });
    }

    /** 当前防御减伤步长：关闭偏好时固定为 1，开启时取目标楼层的 ratio */
    const defStep = computed(() => {
        if (!defDamageByRatio.value) return 1;
        const state = props.context.state;
        const floorId = props.context.floor;
        const map =
            floorId !== undefined
                ? state.maps.getMap(floorId)
                : state.hero.location.map;
        const ratio = map?.ratio ?? 1;
        return ratio > 0 ? ratio : 1;
    });

    /** 防御减伤列标签（1 防 或 <ratio>防） */
    const defStepLabel = computed(() => {
        const step = defStep.value;
        return step === 1 ? '1 防' : `${formatNumber(step, 3)}防`;
    });

    const width = computed(() => props.loc?.[2] ?? props.width ?? 300);
    const height = computed(() => props.loc?.[3] ?? props.height ?? 100);
    const isCompact = computed(() => width.value < 500);
    const gridLeft = computed(() => (isCompact.value ? 138 : GRID_LEFT));
    const gridPadRight = computed(() =>
        isCompact.value ? 12 : GRID_PAD_RIGHT
    );
    const gridValueOffset = computed(() =>
        isCompact.value ? 28 : GRID_VALUE_OFFSET
    );

    /** 网格布局 */
    const grid = computed(() =>
        adjustGrid2(
            width.value - gridLeft.value - gridPadRight.value,
            height.value - GRID_PAD_Y * 2,
            3,
            3,
            4
        )
    );

    /** 将数值按大数规则格式化为展示字符串 */
    const format = (value: number) => {
        return formatNumber(value);
    };

    watch(
        () => props.computed,
        value => {
            showComputed.value = value ?? true;
        }
    );

    /** 获取基础属性，视图取基础怪物，否则取入参本身 */
    const getBase = (): IReadonlyEnemy<IEnemyAttr> | undefined => {
        if (props.view) {
            return props.view.getBaseEnemy();
        } else {
            return props.enemy;
        }
    };

    /** 获取计算后属性，视图走计算接口，否则取入参本身 */
    const getComputed = (): IReadonlyEnemy<IEnemyAttr> | undefined => {
        if (props.view) {
            return props.view.getComputedEnemy();
        } else {
            return props.enemy;
        }
    };

    /** 特殊属性名称的打字机 */
    const typer = markRaw(
        new TextContentTyper({
            textAlign: TextAlign.Left,
            font: specialFont
        })
    );
    /** 紧凑宽度特殊属性名称的打字机 */
    const compactTyper = markRaw(
        new TextContentTyper({
            textAlign: TextAlign.Left,
            font: compactSpecialFont
        })
    );

    /** 当前的怪物属性 */
    const enemy = computed(() =>
        showComputed.value ? getComputed() : getBase()
    );

    const specials = computed((): string => {
        if (!enemy.value) return '无属性';
        const specials = [...enemy.value.iterateSpecials()].sort(
            (a, b) => a.code - b.code
        );
        const names = specials.map(v => [v.getSpecialName(), v.getNameColor()]);
        if (names.length === 0) return '无属性';
        else if (names.length === 1)
            return `[c=${names[0][1]}]${names[0][0]}[/c]`;
        else if (names.length === 2) {
            if (names[0][0].length + names[1][0].length > 12) {
                return `[c=${names[0][1]}]${names[0][0]}[/c]...`;
            } else {
                return `[c=${names[0][1]}]${names[0][0]}[/c] [c=${names[1][1]}]${names[1][0]}[/c]`;
            }
        } else {
            if (names[0][0].length + names[1][0].length > 12) {
                return `[c=${names[0][1]}]${names[0][0]}[/c]...`;
            } else {
                return `[c=${names[0][1]}]${names[0][0]}[/c] [c=${names[1][1]}]${names[1][0]}[/c]...`;
            }
        }
    });

    /**
     * 获取临界生成器
     * @param system 伤害计算系统
     */
    const getCritical = function* (
        system: IDamageSystem<IEnemyAttr, IHeroAttr>
    ) {
        const loc = props.locator ?? null;
        if (showComputed.value) {
            const view = props.view;
            const computed = getComputed();
            if (view) {
                yield* system.calculateViewCritical(view, 'atk');
            } else if (computed) {
                yield* system.calculateEnemyCritical(computed, 'atk', loc);
            } else {
                return;
            }
        } else {
            const base = getBase();
            if (base) {
                yield* system.calculateEnemyCritical(base, 'atk', loc);
            } else {
                return;
            }
        }
    };

    /** 获取怪物的伤害、临界等信息 */
    const damageData = computed(() => {
        const enemy = showComputed.value ? getComputed() : getBase();
        const system = props.context.getDamageSystem();
        if (!system || !enemy) {
            return {
                damage: '无法战斗',
                damageColor: DEFAULT_DAMAGE_COLOR_CONFIG.fatal,
                critical: '0',
                reduce: '0',
                reduceLabel: '减伤',
                reduceColor: 'lightpink',
                def1: '0'
            };
        }
        const state = props.context.state;
        const viewLocator = props.view
            ? props.context.getEnemyLocatorByView(props.view)
            : null;
        const locator = props.locator ?? viewLocator ?? { x: 0, y: 0 };
        const calcDamage = (
            targetSystem: Pick<
                IDamageSystem<IEnemyAttr, IHeroAttr>,
                'getDamageInfoByComputed' | 'getDamageInfoByHandler'
            >,
            targetHero: ReturnType<typeof state.hero.getAttribute>
        ) => {
            const byComputed = targetSystem.getDamageInfoByComputed(enemy);
            if (byComputed) return byComputed;
            return targetSystem.getDamageInfoByHandler({
                enemy,
                context: props.context,
                locator,
                hero: targetHero,
                state
            });
        };
        const critical = getCritical(system);
        const first = critical.next();
        const hero = state.hero.getAttribute();
        const heroHp = hero.getFinalAttribute('hp');
        const colorOf = (dmg: number) =>
            getDamageColor(dmg, heroHp, DEFAULT_DAMAGE_COLOR_CONFIG);
        const isolated = state.hero.getIsolatedAttribute();
        const step = defStep.value;
        isolated.add('def', step);
        const system2 = system.with(isolated);
        const def1 = calcDamage(system2, isolated);
        if (!first.done) {
            // 有临界，正常算；若当前伤害为无穷大说明尚未破防，展示破防临界
            const value = first.value;
            if (!isFinite(value.baseInfo.damage)) {
                const nextDamage = isFinite(value.info.damage)
                    ? format(value.info.damage)
                    : '0';
                return {
                    damage: '无法战斗',
                    damageColor: colorOf(Infinity),
                    critical: format(value.nextDiff),
                    reduce: nextDamage,
                    reduceLabel: '破伤',
                    reduceColor: '#ff8866',
                    def1: '0'
                };
            }
            const defDamage =
                def1 && isFinite(def1.damage)
                    ? def1.damage
                    : value.baseInfo.damage;
            return {
                damage: format(value.baseInfo.damage),
                damageColor: colorOf(value.baseInfo.damage),
                critical: format(value.nextDiff),
                reduce: format(-value.damageDiff),
                reduceLabel: '减伤',
                reduceColor: 'lightpink',
                def1: format(value.baseInfo.damage - defDamage)
            };
        } else {
            // 此时有两种情况，一种是没有下一个临界了，一种是还没破防
            const curr = calcDamage(system, hero);
            const def = enemy.getAttribute('def');
            if (hero.getFinalAttribute('atk') <= enemy.getAttribute('def')) {
                // 未破防
                isolated.add('def', -step);
                isolated.set('atk', def + 1);
                const dam2 = calcDamage(system2, isolated);
                if (!dam2 || !isFinite(dam2.damage)) {
                    // 还没破防，说明可能是特殊机制怪，那么就直接按 0 算
                    return {
                        damage: '无法战斗',
                        damageColor: colorOf(Infinity),
                        critical: '0',
                        reduce: '0',
                        reduceLabel: '减伤',
                        reduceColor: 'lightpink',
                        def1: '0'
                    };
                } else {
                    // 破防了，那么显示破防临界
                    const rawCurr = curr?.damage ?? Infinity;
                    return {
                        damage:
                            isNil(curr?.damage) || !isFinite(curr.damage)
                                ? '无法战斗'
                                : format(curr.damage),
                        damageColor: colorOf(rawCurr),
                        critical: format(
                            def + 1 - hero.getFinalAttribute('atk')
                        ),
                        reduce: format(dam2.damage),
                        reduceLabel: '破伤',
                        reduceColor: '#ff8866',
                        def1: '0'
                    };
                }
            } else {
                // 已破防，那么应该是没有临界了
                if (!curr || !isFinite(curr.damage)) {
                    // 先计算当前伤害，但是如果没有，那么可能是机制怪
                    return {
                        damage: '无法战斗',
                        damageColor: colorOf(Infinity),
                        critical: '0',
                        reduce: '0',
                        reduceLabel: '减伤',
                        reduceColor: 'lightpink',
                        def1: '0'
                    };
                } else {
                    const def = def1?.damage ?? curr.damage;
                    return {
                        damage: format(curr.damage),
                        damageColor: colorOf(curr.damage),
                        critical: '0',
                        reduce: '0',
                        reduceLabel: '减伤',
                        reduceColor: 'lightpink',
                        def1: format(curr.damage - def)
                    };
                }
            }
        }
    });

    return () => {
        const items = [
            {
                label: '生命',
                value: format(enemy.value?.getAttribute('hp') ?? 0),
                color: 'lightgreen'
            },
            {
                label: '攻击',
                value: format(enemy.value?.getAttribute('atk') ?? 0),
                color: 'lightcoral'
            },
            {
                label: '防御',
                value: format(enemy.value?.getAttribute('def') ?? 0),
                color: 'lightblue'
            },
            {
                label: '金币',
                value: format(enemy.value?.getAttribute('money') ?? 0),
                color: 'lightyellow'
            },
            {
                label: '经验',
                value: format(enemy.value?.getAttribute('exp') ?? 0),
                color: 'lawngreen'
            },
            {
                label: '伤害',
                value: damageData.value.damage,
                color: damageData.value.damageColor
            },
            {
                label: '临界',
                value: damageData.value.critical,
                color: 'lightsalmon'
            },
            {
                label: damageData.value.reduceLabel,
                value: damageData.value.reduce,
                color: damageData.value.reduceColor
            },
            {
                label: defStepLabel.value,
                value: damageData.value.def1,
                color: 'cyan'
            }
        ];
        const compact = isCompact.value;
        const iconSize = compact ? 36 : ICON_SIZE;
        const iconCenterX = compact ? 24 : ICON_CENTER_X;
        const infoLeft = compact ? 48 : INFO_LEFT;
        const specialMaxW = compact ? 86 : ENEMY_SPECIAL_MAX_WIDTH;
        const curGridLeft = gridLeft.value;
        const curGridPadRight = gridPadRight.value;
        const curGridValueOffset = gridValueOffset.value;
        const curNameFont = compact ? compactNameFont : nameFont;
        const curStatFont = compact ? compactStatFont : statFont;
        const curTyper = compact ? compactTyper : typer;
        return (
            <container
                loc={props.loc}
                width={props.width}
                height={props.height}
                nocache
            >
                <g-rectr
                    loc={[4, 2, width.value - 18, height.value - 4]}
                    circle={[8]}
                    hidden={!props.selected}
                    stroke
                    strokeStyle="gold"
                    lineWidth={1.5}
                    noevent
                />
                <g-line
                    line={[
                        12,
                        height.value - 1,
                        width.value - curGridPadRight,
                        height.value - 1
                    ]}
                    lineWidth={1}
                    strokeStyle="rgba(255, 255, 255, 0.16)"
                    noevent
                />
                <Icon
                    icon={enemy.value?.code ?? 0}
                    materials={props.materials}
                    loc={[iconCenterX, height.value / 2, iconSize, iconSize]}
                    anc={[0.5, 0.5]}
                    noanti
                    noevent
                />
                <text
                    text={props.badge ?? ''}
                    hidden={!props.badge}
                    loc={[iconCenterX, height.value - 9]}
                    anc={[0.5, 0.5]}
                    font={badgeFont}
                    fillStyle="#ffd166"
                    noevent
                />
                <text
                    text={enemy.value?.getAttribute('name') ?? '新怪物'}
                    loc={[infoLeft, height.value / 2 + NAME_OFFSET_Y]}
                    anc={[0, 0.5]}
                    font={curNameFont}
                    fillStyle="#ffffff"
                    noevent
                />
                {/* 因为不同属性名颜色不同，所以要用 TextContent 来支持解析 */}
                <TextContent
                    text={specials.value}
                    width={specialMaxW}
                    height={ENEMY_SPECIAL_HEIGHT}
                    typer={curTyper}
                    loc={[infoLeft, height.value / 2 + SPECIAL_OFFSET_Y]}
                    anc={[0, 0.5]}
                    noevent
                />
                <container
                    loc={[
                        curGridLeft,
                        GRID_PAD_Y,
                        width.value - curGridLeft - curGridPadRight,
                        height.value - GRID_PAD_Y * 2
                    ]}
                >
                    {grid.value.locs.map((loc, index) => {
                        const item = items[index];
                        const bottomY =
                            loc[1]! + (loc[3]! + curStatFont.size) / 2;
                        return [
                            <text
                                text={item.label}
                                loc={[loc[0], bottomY]}
                                anc={[0, 1]}
                                font={curStatFont}
                                fillStyle={item.color}
                            />,
                            <text
                                text={item.value}
                                loc={[loc[0]! + curGridValueOffset, bottomY]}
                                anc={[0, 1]}
                                font={curStatFont}
                                fillStyle={item.color}
                            />
                        ];
                    })}
                </container>
            </container>
        );
    };
}, enemyOneProps);
