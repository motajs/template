import { computed, defineComponent, ref, shallowRef } from 'vue';
import { Font } from '@motajs/render';
import { FlexContainer, ILayoutComputeResult, repeat } from '@motajs/layout';
import { Scroll } from '@user/client-base';

type DemoTab = 'status' | 'grid' | 'scroll' | 'dialog';

const TITLE_FONT = Font.defaults({ size: 16, weight: 700 });
const LABEL_FONT = Font.defaults({ size: 13 });
const SMALL_FONT = Font.defaults({ size: 12 });
const BADGE_FONT = Font.defaults({ size: 11, weight: 700 });

const TABS: readonly { readonly id: DemoTab; readonly label: string }[] = [
    { id: 'status', label: '1. 状态栏原型' },
    { id: 'grid', label: '2. 背包/跨格 Grid' },
    { id: 'scroll', label: '3. 200项虚拟滚动' },
    { id: 'dialog', label: '4. 折行卡片/弹窗' }
];

const ALL_SCROLL_ITEMS = Array.from({ length: 200 }, (_, i) => ({
    id: i + 1,
    name: `测试怪物 #${String(i + 1).padStart(3, '0')}`,
    hp: 120 + i * 35,
    atk: 18 + (i % 40) * 4,
    def: 8 + (i % 25) * 3,
    color: i % 3 === 0 ? '#ff9f89' : i % 3 === 1 ? '#9ad5ff' : '#b7f5a3'
}));

/** 可复用的圆角按钮，完全通过 <flex> 自动居中文本，无需手算文字坐标 */
const DemoButton = defineComponent<{
    label: string;
    active?: boolean;
    accent?: string;
    onPress: () => void;
}>(
    props => {
        const hovered = ref(false);
        const bg = computed(() => {
            if (props.active) return props.accent ?? '#2f6feb';
            return hovered.value ? '#30394d' : '#222836';
        });
        const border = computed(() =>
            props.active ? '#79b8ff' : hovered.value ? '#556585' : '#394257'
        );

        return () => (
            <flex
                direction="row"
                justify="center"
                align="center"
                padding={[6, 12]}
                cursor="pointer"
                onEnter={() => {
                    hovered.value = true;
                }}
                onLeave={() => {
                    hovered.value = false;
                }}
                onClick={props.onPress}
            >
                <g-rectr
                    fill
                    stroke
                    fillStyle={bg.value}
                    strokeStyle={border.value}
                    lineWidth={1}
                    circle={[6]}
                    layout={{ absolute: true, inset: 0 }}
                    noevent
                />
                <text
                    text={props.label}
                    font={LABEL_FONT}
                    fillStyle={props.active ? '#ffffff' : '#d6deeb'}
                    noevent
                />
            </flex>
        );
    },
    { props: ['label', 'active', 'accent', 'onPress'] }
);

/** Demo 1：状态栏原型（横竖屏自适应 + display:none 显隐 + 嵌套 Flex/Grid） */
const StatusBarDemo = defineComponent(() => {
    const compact = ref(false);
    const showMana = ref(true);
    const hp = ref(1280);
    const atk = ref(145);
    const def = ref(112);

    const panelWidth = computed(() => (compact.value ? 220 : 460));
    const gridCols = computed(() => (compact.value ? 1 : 2));

    const stats = computed(() => [
        {
            name: '生命',
            value: `${hp.value}`,
            color: '#7ee787',
            dot: '#3fb950'
        },
        {
            name: '攻击',
            value: `${atk.value}`,
            color: '#ffa657',
            dot: '#f0883e'
        },
        {
            name: '防御',
            value: `${def.value}`,
            color: '#79c0ff',
            dot: '#58a6ff'
        },
        { name: '护盾', value: '64', color: '#d2a8ff', dot: '#a371f7' },
        { name: '金币', value: '820', color: '#ffd966', dot: '#d29922' },
        { name: '经验', value: '340', color: '#a5d6ff', dot: '#388bfd' }
    ]);

    return () => (
        <flex
            direction="column"
            gap={12}
            padding={16}
            align="center"
            layout={{ grow: 1 }}
        >
            <flex direction="row" gap={8} justify="center" align="center">
                <DemoButton
                    label={
                        compact.value ? '切回宽版 (460px)' : '切到窄栏 (220px)'
                    }
                    active={compact.value}
                    onPress={() => {
                        compact.value = !compact.value;
                    }}
                />
                <DemoButton
                    label={
                        showMana.value
                            ? '隐藏魔力条 (display:none)'
                            : '显示魔力条'
                    }
                    active={!showMana.value}
                    onPress={() => {
                        showMana.value = !showMana.value;
                    }}
                />
                <DemoButton
                    label="HP +250 / ATK +15"
                    onPress={() => {
                        hp.value += 250;
                        atk.value += 15;
                        def.value += 10;
                    }}
                />
            </flex>

            {/* 状态栏主体：零手算坐标 */}
            <flex
                direction="column"
                gap={8}
                padding={[12, 14]}
                width={panelWidth.value}
                layout={{ grow: 1 }}
            >
                <g-rectr
                    fill
                    stroke
                    fillStyle="#181e2b"
                    strokeStyle="#4b5a78"
                    lineWidth={2}
                    circle={[8]}
                    layout={{ absolute: true, inset: 0 }}
                    noevent
                />

                {/* 顶栏：楼层名与难度左右两端对齐 */}
                <flex direction="row" justify="between" align="center">
                    <text
                        text="主塔 18 层"
                        font={TITLE_FONT}
                        fillStyle="#ffffff"
                    />
                    <text text="困难" font={LABEL_FONT} fillStyle="#ff7b72" />
                </flex>

                <g-rect fill fillStyle="#303b52" layout={{ height: 1 }} />

                {/* 可通过 display:'none' 折叠的魔力栏，隐藏时下方网格自动上移补位 */}
                <flex
                    direction="row"
                    justify="between"
                    align="center"
                    padding={[6, 10]}
                    layout={{
                        display: showMana.value ? 'flex-item' : 'none'
                    }}
                >
                    <g-rectr
                        fill
                        fillStyle="#1f2a44"
                        circle={[4]}
                        layout={{ absolute: true, inset: 0 }}
                        noevent
                    />
                    <text
                        text="魔力 MP"
                        font={SMALL_FONT}
                        fillStyle="#79c0ff"
                    />
                    <text
                        text="180 / 240"
                        font={SMALL_FONT}
                        fillStyle="#a5d6ff"
                    />
                </flex>

                {/* 属性网格：窄栏 1 列、宽栏 2 列，自动撑满剩余垂直空间 */}
                <grid
                    columns={repeat(gridCols.value, '1fr')}
                    gap={[6, 10]}
                    layout={{ grow: 1 }}
                >
                    {stats.value.map(stat => (
                        <flex
                            key={stat.name}
                            direction="row"
                            gap={8}
                            align="center"
                            padding={[4, 8]}
                        >
                            <g-rectr
                                fill
                                fillStyle="#202738"
                                circle={[4]}
                                layout={{ absolute: true, inset: 0 }}
                                noevent
                            />
                            <g-circle
                                radius={5}
                                fill
                                fillStyle={stat.dot}
                                noevent
                            />
                            <text
                                text={stat.name}
                                font={SMALL_FONT}
                                fillStyle="#9fb0cc"
                            />
                            <flex
                                direction="row"
                                justify="end"
                                layout={{ grow: 1 }}
                            >
                                <text
                                    text={stat.value}
                                    font={LABEL_FONT}
                                    fillStyle={stat.color}
                                />
                            </flex>
                        </flex>
                    ))}
                </grid>

                <g-rect fill fillStyle="#303b52" layout={{ height: 1 }} />

                {/* 底部钥匙栏：均匀分布 */}
                <flex
                    direction="row"
                    justify="around"
                    align="center"
                    padding={[4, 0]}
                >
                    <text text="黄 05" font={LABEL_FONT} fillStyle="#ffcc66" />
                    <text text="蓝 02" font={LABEL_FONT} fillStyle="#79c0ff" />
                    <text text="红 01" font={LABEL_FONT} fillStyle="#ff7b72" />
                    <text text="绿 00" font={LABEL_FONT} fillStyle="#7ee787" />
                </flex>
            </flex>
        </flex>
    );
});

/** Demo 2：背包与跨格 Grid（repeat + colSpan + rowSpan + 动态增删自动放置） */
const InventoryGridDemo = defineComponent(() => {
    const itemCount = ref(8);
    const selected = ref(1);
    const cols = ref(4);

    const items = computed(() =>
        Array.from({ length: itemCount.value }, (_, i) => ({
            id: i + 1,
            title:
                i === 0
                    ? '主武器（colSpan: 2）'
                    : i === 2
                      ? '套装加成（rowSpan: 2）'
                      : `装备 #${i + 1}`,
            sub:
                i === 0
                    ? 'ATK +120'
                    : i === 2
                      ? '暴击 +15%'
                      : `DEF +${(i + 1) * 8}`,
            colSpan: i === 0 ? 2 : 1,
            rowSpan: i === 2 ? 2 : 1
        }))
    );

    return () => (
        <flex direction="column" gap={10} padding={16} layout={{ grow: 1 }}>
            <flex direction="row" gap={8} justify="between" align="center">
                <flex direction="row" gap={8}>
                    <DemoButton
                        label="+ 添加格子"
                        onPress={() => {
                            if (itemCount.value < 16) itemCount.value++;
                        }}
                    />
                    <DemoButton
                        label="- 减少格子"
                        onPress={() => {
                            if (itemCount.value > 4) itemCount.value--;
                        }}
                    />
                    <DemoButton
                        label={`切换列数 (${cols.value}列)`}
                        onPress={() => {
                            cols.value = cols.value === 4 ? 3 : 4;
                        }}
                    />
                </flex>
                <text
                    text={`已选: #${selected.value} / 总计 ${itemCount.value} 项`}
                    font={SMALL_FONT}
                    fillStyle="#9fb0cc"
                />
            </flex>

            <grid
                columns={repeat(cols.value, '1fr')}
                autoRows={68}
                gap={8}
                padding={10}
                clip
                layout={{ grow: 1 }}
            >
                <g-rectr
                    fill
                    stroke
                    fillStyle="#151b26"
                    strokeStyle="#303b52"
                    lineWidth={1}
                    circle={[8]}
                    layout={{ absolute: true, inset: 0 }}
                    noevent
                />
                {items.value.map(item => {
                    const isSelected = selected.value === item.id;
                    return (
                        <flex
                            key={item.id}
                            direction="column"
                            justify="center"
                            align="center"
                            gap={4}
                            padding={8}
                            cursor="pointer"
                            layout={{
                                colSpan: item.colSpan,
                                rowSpan: item.rowSpan
                            }}
                            onClick={() => {
                                selected.value = item.id;
                            }}
                        >
                            <g-rectr
                                fill
                                stroke
                                fillStyle={isSelected ? '#243a5e' : '#202838'}
                                strokeStyle={isSelected ? '#58a6ff' : '#3a4660'}
                                lineWidth={isSelected ? 2 : 1}
                                circle={[6]}
                                layout={{ absolute: true, inset: 0 }}
                                noevent
                            />
                            <text
                                text={item.title}
                                font={LABEL_FONT}
                                fillStyle={isSelected ? '#ffffff' : '#d6deeb'}
                                noevent
                            />
                            <text
                                text={item.sub}
                                font={BADGE_FONT}
                                fillStyle="#7ee787"
                                noevent
                            />
                        </flex>
                    );
                })}
            </grid>
        </flex>
    );
});

/** Demo 3：200 项虚拟滚动（Scroll 直接挂载 flex / grid 控制器，保持子项平铺与虚拟裁剪） */
const VirtualScrollDemo = defineComponent(() => {
    const mode = ref<'flex' | 'grid'>('flex');

    const flexOpt = computed(() =>
        mode.value === 'flex'
            ? {
                  direction: 'column' as const,
                  gap: 6,
                  padding: [8, 18, 8, 12] as const
              }
            : undefined
    );
    const gridOpt = computed(() =>
        mode.value === 'grid'
            ? {
                  columns: repeat(2, '1fr'),
                  autoRows: 52,
                  gap: 6,
                  padding: [8, 18, 8, 12] as const
              }
            : undefined
    );

    return () => (
        <flex direction="column" gap={10} padding={16} layout={{ grow: 1 }}>
            <flex direction="row" justify="between" align="center">
                <flex direction="row" gap={8}>
                    <DemoButton
                        label="Flex 纵向列表 (200 项)"
                        active={mode.value === 'flex'}
                        onPress={() => {
                            mode.value = 'flex';
                        }}
                    />
                    <DemoButton
                        label="Grid 双列卡片 (200 项)"
                        active={mode.value === 'grid'}
                        onPress={() => {
                            mode.value = 'grid';
                        }}
                    />
                </flex>
                <text
                    text="滚轮 / 拖拽均可滚动，离屏项自动 hide 裁剪"
                    font={SMALL_FONT}
                    fillStyle="#9fb0cc"
                />
            </flex>

            <flex padding={2} layout={{ grow: 1 }}>
                <g-rectr
                    fill
                    stroke
                    fillStyle="#141923"
                    strokeStyle="#334059"
                    lineWidth={1}
                    circle={[8]}
                    layout={{ absolute: true, inset: 0 }}
                    noevent
                />
                <Scroll
                    flex={flexOpt.value}
                    grid={gridOpt.value}
                    layout={{ grow: 1 }}
                >
                    {ALL_SCROLL_ITEMS.map(item => (
                        <flex
                            key={item.id}
                            direction="row"
                            justify="between"
                            align="center"
                            padding={[6, 12]}
                            layout={{
                                height: mode.value === 'flex' ? 42 : undefined
                            }}
                        >
                            <g-rectr
                                fill
                                stroke
                                fillStyle="#1d2433"
                                strokeStyle="#313c54"
                                lineWidth={1}
                                circle={[6]}
                                layout={{ absolute: true, inset: 0 }}
                                noevent
                            />
                            <flex direction="row" gap={8} align="center">
                                <g-circle
                                    radius={6}
                                    fill
                                    fillStyle={item.color}
                                    noevent
                                />
                                <text
                                    text={item.name}
                                    font={LABEL_FONT}
                                    fillStyle="#e6edf3"
                                    noevent
                                />
                            </flex>
                            <text
                                text={`HP ${item.hp}  ATK ${item.atk}  DEF ${item.def}`}
                                font={SMALL_FONT}
                                fillStyle="#8b9bb4"
                                noevent
                            />
                        </flex>
                    ))}
                </Scroll>
            </flex>
        </flex>
    );
});

/** Demo 4：折行标签流 + 弹性 min/max 夹紧 + 弹窗按钮栏 */
const DialogWrapDemo = defineComponent(() => {
    const tags = ref([
        '先攻',
        '魔攻',
        '坚固',
        '2连击',
        '破甲 30%',
        '吸血 20%',
        '领域光环',
        '反击',
        '净化',
        '衰弱'
    ]);
    const dialogWidth = ref(480);

    return () => (
        <flex
            direction="column"
            gap={12}
            padding={16}
            align="center"
            justify="center"
            layout={{ grow: 1 }}
        >
            <flex direction="row" gap={8}>
                <DemoButton
                    label="宽弹窗 (480px)"
                    active={dialogWidth.value === 480}
                    onPress={() => {
                        dialogWidth.value = 480;
                    }}
                />
                <DemoButton
                    label="窄弹窗 (300px)"
                    active={dialogWidth.value === 300}
                    onPress={() => {
                        dialogWidth.value = 300;
                    }}
                />
                <DemoButton
                    label="+ 追加特技标签"
                    onPress={() => {
                        tags.value = [
                            ...tags.value,
                            `词条 ${tags.value.length + 1}`
                        ];
                    }}
                />
            </flex>

            {/* 弹窗本体：高度 auto，自动随折行标签数撑开 */}
            <flex
                direction="column"
                gap={12}
                padding={16}
                width={dialogWidth.value}
            >
                <g-rectr
                    fill
                    stroke
                    fillStyle="#1a2130"
                    strokeStyle="#58a6ff"
                    lineWidth={2}
                    circle={[10]}
                    layout={{ absolute: true, inset: 0 }}
                    noevent
                />
                <flex direction="row" justify="between" align="center">
                    <text
                        text="怪物特技详情（自动换行 & 自适应高）"
                        font={TITLE_FONT}
                        fillStyle="#ffffff"
                    />
                    <g-circle radius={6} fill fillStyle="#ff7b72" />
                </flex>

                <g-rect fill fillStyle="#303b52" layout={{ height: 1 }} />

                {/* Flex wrap 流式标签 */}
                <flex direction="row" wrap="wrap" gap={[6, 8]} align="start">
                    {tags.value.map((tag, idx) => (
                        <flex
                            key={`${tag}-${idx}`}
                            direction="row"
                            justify="center"
                            align="center"
                            padding={[4, 10]}
                        >
                            <g-rectr
                                fill
                                stroke
                                fillStyle="#243047"
                                strokeStyle="#48608c"
                                lineWidth={1}
                                circle={[10]}
                                layout={{ absolute: true, inset: 0 }}
                                noevent
                            />
                            <text
                                text={tag}
                                font={SMALL_FONT}
                                fillStyle="#c9d7ee"
                            />
                        </flex>
                    ))}
                </flex>

                {/* minWidth / maxWidth 约束的双栏信息条 */}
                <flex direction="row" gap={8}>
                    <flex
                        direction="row"
                        justify="center"
                        align="center"
                        padding={6}
                        layout={{ grow: 1, maxWidth: 140 }}
                    >
                        <g-rectr
                            fill
                            fillStyle="#242b3c"
                            circle={[4]}
                            layout={{ absolute: true, inset: 0 }}
                            noevent
                        />
                        <text
                            text="maxWidth: 140"
                            font={SMALL_FONT}
                            fillStyle="#ffd966"
                        />
                    </flex>
                    <flex
                        direction="row"
                        justify="center"
                        align="center"
                        padding={6}
                        layout={{ grow: 2 }}
                    >
                        <g-rectr
                            fill
                            fillStyle="#242b3c"
                            circle={[4]}
                            layout={{ absolute: true, inset: 0 }}
                            noevent
                        />
                        <text
                            text="grow: 2 吃掉剩余宽度"
                            font={SMALL_FONT}
                            fillStyle="#7ee787"
                        />
                    </flex>
                </flex>

                <flex direction="row" justify="end" gap={8}>
                    <DemoButton
                        label="重置标签"
                        onPress={() => {
                            tags.value = tags.value.slice(0, 6);
                        }}
                    />
                    <DemoButton
                        label="确认"
                        active
                        onPress={() => {
                            dialogWidth.value =
                                dialogWidth.value === 480 ? 300 : 480;
                        }}
                    />
                </flex>
            </flex>
        </flex>
    );
});

export const LayoutDemoApp = defineComponent<{
    width: number;
    height: number;
}>(
    props => {
        const activeTab = ref<DemoTab>('status');
        const rootFlex = shallowRef<FlexContainer>();
        const layoutCount = ref(0);
        const lastSizeText = ref('');

        const onRootLayout = (res: Readonly<ILayoutComputeResult>) => {
            layoutCount.value++;
            lastSizeText.value = `${Math.round(res.contentWidth)}x${Math.round(res.contentHeight)}`;
        };

        return () => (
            <flex
                ref={rootFlex}
                loc={[0, 0, props.width, props.height]}
                direction="column"
                gap={0}
                onLayout={onRootLayout}
            >
                <g-rect
                    fill
                    fillStyle="#111622"
                    layout={{ absolute: true, inset: 0 }}
                    noevent
                />

                {/* 顶栏导航 */}
                <flex
                    direction="row"
                    justify="between"
                    align="center"
                    padding={[10, 14]}
                    gap={8}
                >
                    <g-rect
                        fill
                        fillStyle="#182030"
                        layout={{ absolute: true, inset: 0 }}
                        noevent
                    />
                    <flex direction="row" gap={6}>
                        {TABS.map(tab => (
                            <DemoButton
                                key={tab.id}
                                label={tab.label}
                                active={activeTab.value === tab.id}
                                onPress={() => {
                                    activeTab.value = tab.id;
                                }}
                            />
                        ))}
                    </flex>
                    <container width={132} height={18} nocache>
                        <text
                            loc={[132, 9]}
                            anchorX={1}
                            anchorY={0.5}
                            text={`重排#${layoutCount.value} ${lastSizeText.value}`}
                            font={BADGE_FONT}
                            fillStyle="#7ee787"
                        />
                    </container>
                </flex>

                <g-rect fill fillStyle="#29354d" layout={{ height: 1 }} />

                {/* 演示内容区 */}
                {activeTab.value === 'status' && <StatusBarDemo />}
                {activeTab.value === 'grid' && <InventoryGridDemo />}
                {activeTab.value === 'scroll' && <VirtualScrollDemo />}
                {activeTab.value === 'dialog' && <DialogWrapDemo />}
            </flex>
        );
    },
    { props: ['width', 'height'] }
);
