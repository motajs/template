import { computed, defineComponent, ref } from 'vue';
import { Font } from '@motajs/render';
import {
    ILayoutComputeResult,
    layoutCol,
    layoutGrid,
    layoutRow,
    layoutWrap,
    measureTextBox
} from '@motajs/layout';
import { Scroll } from '@user/client-base';

type DemoTab = 'status' | 'grid' | 'scroll' | 'compare';

const TITLE_FONT = Font.defaults({ size: 16, weight: 700 });
const LABEL_FONT = Font.defaults({ size: 13 });
const SMALL_FONT = Font.defaults({ size: 12 });
const BADGE_FONT = Font.defaults({ size: 11, weight: 700 });

const TABS: readonly { readonly id: DemoTab; readonly label: string }[] = [
    { id: 'status', label: '1. 状态栏 (标签)' },
    { id: 'grid', label: '2. 背包 Grid' },
    { id: 'scroll', label: '3. 200项滚动' },
    { id: 'compare', label: '4. 纯函数 vs 标签' }
];

const ALL_SCROLL_ITEMS = Array.from({ length: 200 }, (_, i) => ({
    id: i + 1,
    name: `测试怪物 #${String(i + 1).padStart(3, '0')}`,
    hp: 120 + i * 35,
    atk: 18 + (i % 40) * 4,
    def: 8 + (i % 25) * 3,
    color: i % 3 === 0 ? '#ff9f89' : i % 3 === 1 ? '#9ad5ff' : '#b7f5a3'
}));

/** 极简按钮：容器自带 bg/border/radius + center，彻底省掉手写背景矩形 */
const DemoButton = defineComponent<{
    label: string;
    active?: boolean;
    onPress: () => void;
}>(
    props => {
        const hovered = ref(false);
        const bg = computed(() => {
            if (props.active) return '#2f6feb';
            return hovered.value ? '#30394d' : '#222836';
        });
        const border = computed(() =>
            props.active ? '#79b8ff' : hovered.value ? '#556585' : '#394257'
        );

        return () => (
            <row
                center
                padding={[6, 12]}
                bg={bg.value}
                border={border.value}
                radius={6}
                cursor="pointer"
                onEnter={() => void (hovered.value = true)}
                onLeave={() => void (hovered.value = false)}
                onClick={props.onPress}
            >
                <text
                    text={props.label}
                    font={LABEL_FONT}
                    fillStyle={props.active ? '#ffffff' : '#d6deeb'}
                    noevent
                />
            </row>
        );
    },
    { props: ['label', 'active', 'onPress'] }
);

/** Demo 1：状态栏原型（<column> + <row> + <grid> + collapse 折叠） */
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
        <column gap={12} padding={16} align="center" grow>
            <row gap={8} center>
                <DemoButton
                    label={
                        compact.value ? '切回宽版 (460px)' : '切到窄栏 (220px)'
                    }
                    active={compact.value}
                    onPress={() => void (compact.value = !compact.value)}
                />
                <DemoButton
                    label={
                        showMana.value ? '折叠魔力条 (collapse)' : '展开魔力条'
                    }
                    active={!showMana.value}
                    onPress={() => void (showMana.value = !showMana.value)}
                />
                <DemoButton
                    label="HP +250 / ATK +15"
                    onPress={() => {
                        hp.value += 250;
                        atk.value += 15;
                        def.value += 10;
                    }}
                />
            </row>

            <column
                gap={8}
                padding={[12, 14]}
                width={panelWidth.value}
                bg="#181e2b"
                border="#4b5a78"
                borderWidth={2}
                radius={8}
                grow
            >
                <row justify="between" align="center">
                    <text
                        text="主塔 18 层"
                        font={TITLE_FONT}
                        fillStyle="#ffffff"
                    />
                    <text text="困难" font={LABEL_FONT} fillStyle="#ff7b72" />
                </row>

                <g-rect fill fillStyle="#303b52" height={1} />

                <row
                    justify="between"
                    align="center"
                    padding={[6, 10]}
                    bg="#1f2a44"
                    radius={4}
                    collapse={!showMana.value}
                >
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
                </row>

                <grid cols={gridCols.value} gap={[6, 10]} grow>
                    {stats.value.map(stat => (
                        <row
                            key={stat.name}
                            gap={8}
                            align="center"
                            padding={[4, 8]}
                            bg="#202738"
                            radius={4}
                        >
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
                            <row justify="end" grow>
                                <text
                                    text={stat.value}
                                    font={LABEL_FONT}
                                    fillStyle={stat.color}
                                />
                            </row>
                        </row>
                    ))}
                </grid>

                <g-rect fill fillStyle="#303b52" height={1} />

                <row justify="around" align="center" padding={[4, 0]}>
                    <text text="黄 05" font={LABEL_FONT} fillStyle="#ffcc66" />
                    <text text="蓝 02" font={LABEL_FONT} fillStyle="#79c0ff" />
                    <text text="红 01" font={LABEL_FONT} fillStyle="#ff7b72" />
                    <text text="绿 00" font={LABEL_FONT} fillStyle="#7ee787" />
                </row>
            </column>
        </column>
    );
});

/** Demo 2：背包与跨格 Grid（cols={4} + colSpan/rowSpan） */
const InventoryGridDemo = defineComponent(() => {
    const itemCount = ref(8);
    const selected = ref(1);
    const cols = ref(4);

    const items = computed(() =>
        Array.from({ length: itemCount.value }, (_, i) => ({
            id: i + 1,
            title:
                i === 0
                    ? '主武器 (colSpan=2)'
                    : i === 2
                      ? '套装 (rowSpan=2)'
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
        <column gap={10} padding={16} grow>
            <row justify="between" align="center">
                <row gap={8}>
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
                        onPress={() =>
                            void (cols.value = cols.value === 4 ? 3 : 4)
                        }
                    />
                </row>
                <text
                    text={`已选: #${selected.value} / 总计 ${itemCount.value} 项`}
                    font={SMALL_FONT}
                    fillStyle="#9fb0cc"
                />
            </row>

            <grid
                cols={cols.value}
                rowHeight={68}
                gap={8}
                padding={10}
                bg="#151b26"
                border="#303b52"
                radius={8}
                clip
                grow
            >
                {items.value.map(item => {
                    const isSelected = selected.value === item.id;
                    return (
                        <column
                            key={item.id}
                            center
                            gap={4}
                            padding={8}
                            bg={isSelected ? '#243a5e' : '#202838'}
                            border={isSelected ? '#58a6ff' : '#3a4660'}
                            borderWidth={isSelected ? 2 : 1}
                            radius={6}
                            colSpan={item.colSpan}
                            rowSpan={item.rowSpan}
                            cursor="pointer"
                            onClick={() => void (selected.value = item.id)}
                        >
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
                        </column>
                    );
                })}
            </grid>
        </column>
    );
});

/** Demo 3：200 项虚拟滚动（<Scroll col / grid>） */
const VirtualScrollDemo = defineComponent(() => {
    const mode = ref<'col' | 'grid'>('col');

    const colOpt = computed(() =>
        mode.value === 'col'
            ? { gap: 6, padding: [8, 18, 8, 12] as const }
            : undefined
    );
    const gridOpt = computed(() =>
        mode.value === 'grid'
            ? {
                  cols: 2,
                  rowHeight: 52,
                  gap: 6,
                  padding: [8, 18, 8, 12] as const
              }
            : undefined
    );

    return () => (
        <column gap={10} padding={16} grow>
            <row justify="between" align="center">
                <row gap={8}>
                    <DemoButton
                        label="竖排列表 (200 项)"
                        active={mode.value === 'col'}
                        onPress={() => void (mode.value = 'col')}
                    />
                    <DemoButton
                        label="双列网格 (200 项)"
                        active={mode.value === 'grid'}
                        onPress={() => void (mode.value = 'grid')}
                    />
                </row>
                <text
                    text="滚轮 / 拖拽均可滚动，零帧间重排"
                    font={SMALL_FONT}
                    fillStyle="#9fb0cc"
                />
            </row>

            <column padding={2} bg="#141923" border="#334059" radius={8} grow>
                <Scroll col={colOpt.value} grid={gridOpt.value} grow>
                    {ALL_SCROLL_ITEMS.map(item => (
                        <row
                            key={item.id}
                            justify="between"
                            align="center"
                            padding={[6, 12]}
                            height={mode.value === 'col' ? 42 : undefined}
                            bg="#1d2433"
                            border="#313c54"
                            radius={6}
                        >
                            <row gap={8} align="center">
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
                            </row>
                            <text
                                text={`HP ${item.hp}  ATK ${item.atk}  DEF ${item.def}`}
                                font={SMALL_FONT}
                                fillStyle="#8b9bb4"
                                noevent
                            />
                        </row>
                    ))}
                </Scroll>
            </column>
        </column>
    );
});

/** Demo 4：同屏对照——左侧用纯函数 (layoutCol/layoutWrap/layoutGrid)，右侧用标签 (<column>/<row wrap>/<grid>) */
const DualModeCompareDemo = defineComponent(() => {
    const tags = ref([
        '先攻',
        '魔攻',
        '坚固',
        '2连击',
        '破甲 30%',
        '吸血 20%',
        '领域光环',
        '反击'
    ]);

    const panelW = 328;
    const panelH = 380;

    // 左侧完全用纯函数计算全部 loc（零布局容器嵌套）
    const pureLayout = computed(() => {
        const tagSpecs = tags.value.map(tag => ({
            width: measureTextBox(tag, SMALL_FONT).width + 20,
            height: 24
        }));
        const wrapped = layoutWrap(panelW - 24, tagSpecs, {
            rowHeight: 24,
            gap: [6, 8]
        });
        const frame = layoutCol(
            [0, 0, panelW, panelH],
            {
                title: 24,
                divider: 1,
                tags: wrapped.height,
                stats: '1fr',
                footer: 28
            },
            { gap: 10, padding: 12 }
        );
        const tagLocs = wrapped.locs.map(([x, y, w, h]) => [
            (frame.slots.tags[0] ?? 0) + (x ?? 0),
            (frame.slots.tags[1] ?? 0) + (y ?? 0),
            w,
            h
        ]);
        const statGrid = layoutGrid(frame.slots.stats, {
            cols: 2,
            rows: 2,
            gap: 8
        });
        const footerRow = layoutRow(
            frame.slots.footer,
            { left: '1fr', right: 84 },
            { gap: 8 }
        );
        return { frame, tagLocs, statGrid, footerRow };
    });

    const miniStats = [
        { k: '攻击', v: '320', c: '#ffa657' },
        { k: '防御', v: '180', c: '#79c0ff' },
        { k: '金币', v: '65', c: '#ffd966' },
        { k: '经验', v: '42', c: '#7ee787' }
    ];

    return () => {
        const p = pureLayout.value;
        return (
            <column gap={10} padding={16} grow>
                <row justify="between" align="center">
                    <text
                        text="左：纯函数算 loc（平铺零嵌套）    右：声明式标签（零 loc）"
                        font={SMALL_FONT}
                        fillStyle="#9fb0cc"
                    />
                    <row gap={8}>
                        <DemoButton
                            label="+ 追加标签"
                            onPress={() => {
                                tags.value = [
                                    ...tags.value,
                                    `词条 ${tags.value.length + 1}`
                                ];
                            }}
                        />
                        <DemoButton
                            label="重置"
                            onPress={() => {
                                tags.value = tags.value.slice(0, 6);
                            }}
                        />
                    </row>
                </row>

                <row gap={16} justify="center" align="start" grow>
                    {/* 左侧：纯函数布局（原生 container + loc） */}
                    <container width={panelW} height={panelH} nocache>
                        <g-rectr
                            loc={[0, 0, panelW, panelH]}
                            circle={[8]}
                            fill
                            stroke
                            fillStyle="#181e2b"
                            strokeStyle="#4b5a78"
                            lineWidth={1.5}
                            noevent
                        />
                        <text
                            text="纯函数 layoutCol + layoutWrap + layoutGrid"
                            loc={[
                                p.frame.slots.title[0],
                                (p.frame.slots.title[1] ?? 0) + 12
                            ]}
                            anc={[0, 0.5]}
                            font={LABEL_FONT}
                            fillStyle="#79c0ff"
                        />
                        <g-rect
                            loc={p.frame.slots.divider}
                            fill
                            fillStyle="#303b52"
                        />
                        {tags.value.map((tag, idx) => {
                            const loc = p.tagLocs[idx];
                            const cx = (loc[0] ?? 0) + (loc[2] ?? 0) / 2;
                            const cy = (loc[1] ?? 0) + (loc[3] ?? 0) / 2;
                            return [
                                <g-rectr
                                    loc={
                                        loc as [number, number, number, number]
                                    }
                                    circle={[10]}
                                    fill
                                    stroke
                                    fillStyle="#243047"
                                    strokeStyle="#48608c"
                                    lineWidth={1}
                                />,
                                <text
                                    text={tag}
                                    loc={[cx, cy]}
                                    anc={[0.5, 0.5]}
                                    font={SMALL_FONT}
                                    fillStyle="#c9d7ee"
                                />
                            ];
                        })}
                        {miniStats.map((st, idx) => {
                            const loc = p.statGrid.locs[idx];
                            const cx = (loc[0] ?? 0) + (loc[2] ?? 0) / 2;
                            const cy = (loc[1] ?? 0) + (loc[3] ?? 0) / 2;
                            return [
                                <g-rectr
                                    loc={loc}
                                    circle={[6]}
                                    fill
                                    fillStyle="#202738"
                                />,
                                <text
                                    text={`${st.k} ${st.v}`}
                                    loc={[cx, cy]}
                                    anc={[0.5, 0.5]}
                                    font={LABEL_FONT}
                                    fillStyle={st.c}
                                />
                            ];
                        })}
                        <text
                            text="纯计算，无嵌套容器"
                            loc={[
                                p.footerRow.slots.left[0],
                                (p.footerRow.slots.left[1] ?? 0) + 14
                            ]}
                            anc={[0, 0.5]}
                            font={SMALL_FONT}
                            fillStyle="#8b9bb4"
                        />
                        <g-rectr
                            loc={p.footerRow.slots.right}
                            circle={[6]}
                            fill
                            fillStyle="#2f6feb"
                        />
                        <text
                            text="确认"
                            loc={[
                                (p.footerRow.slots.right[0] ?? 0) +
                                    (p.footerRow.slots.right[2] ?? 0) / 2,
                                (p.footerRow.slots.right[1] ?? 0) + 14
                            ]}
                            anc={[0.5, 0.5]}
                            font={SMALL_FONT}
                            fillStyle="#ffffff"
                        />
                    </container>

                    {/* 右侧：极简声明式标签（<column> + <row wrap> + <grid>） */}
                    <column
                        width={panelW}
                        height={panelH}
                        gap={10}
                        padding={12}
                        bg="#181e2b"
                        border="#58a6ff"
                        borderWidth={1.5}
                        radius={8}
                    >
                        <row align="center" height={24}>
                            <text
                                text="声明式 <column> + <row wrap> + <grid>"
                                font={LABEL_FONT}
                                fillStyle="#7ee787"
                            />
                        </row>
                        <g-rect fill fillStyle="#303b52" height={1} />
                        <row wrap gap={[6, 8]} align="center">
                            {tags.value.map((tag, idx) => (
                                <row
                                    key={`${tag}-${idx}`}
                                    center
                                    height={24}
                                    padding={[0, 10]}
                                    bg="#243047"
                                    border="#48608c"
                                    radius={10}
                                >
                                    <text
                                        text={tag}
                                        font={SMALL_FONT}
                                        fillStyle="#c9d7ee"
                                    />
                                </row>
                            ))}
                        </row>
                        <grid cols={2} rows={2} gap={8} grow>
                            {miniStats.map(st => (
                                <row key={st.k} center bg="#202738" radius={6}>
                                    <text
                                        text={`${st.k} ${st.v}`}
                                        font={LABEL_FONT}
                                        fillStyle={st.c}
                                    />
                                </row>
                            ))}
                        </grid>
                        <row justify="between" align="center" height={28}>
                            <text
                                text="零手算 loc，自带盒样式"
                                font={SMALL_FONT}
                                fillStyle="#8b9bb4"
                            />
                            <row
                                center
                                width={84}
                                height={28}
                                bg="#2f6feb"
                                radius={6}
                            >
                                <text
                                    text="确认"
                                    font={SMALL_FONT}
                                    fillStyle="#ffffff"
                                />
                            </row>
                        </row>
                    </column>
                </row>
            </column>
        );
    };
});

export const LayoutDemoApp = defineComponent<{
    width: number;
    height: number;
}>(
    props => {
        const activeTab = ref<DemoTab>('status');
        const layoutCount = ref(0);
        const lastSizeText = ref('');

        const onRootLayout = (res: Readonly<ILayoutComputeResult>) => {
            layoutCount.value++;
            lastSizeText.value = `${Math.round(res.contentWidth)}x${Math.round(res.contentHeight)}`;
        };

        return () => (
            <column
                loc={[0, 0, props.width, props.height]}
                bg="#111622"
                onLayout={onRootLayout}
            >
                <row
                    justify="between"
                    align="center"
                    padding={[10, 14]}
                    gap={8}
                    bg="#182030"
                >
                    <row gap={6}>
                        {TABS.map(tab => (
                            <DemoButton
                                key={tab.id}
                                label={tab.label}
                                active={activeTab.value === tab.id}
                                onPress={() => void (activeTab.value = tab.id)}
                            />
                        ))}
                    </row>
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
                </row>

                <g-rect fill fillStyle="#29354d" height={1} />

                {activeTab.value === 'status' && <StatusBarDemo />}
                {activeTab.value === 'grid' && <InventoryGridDemo />}
                {activeTab.value === 'scroll' && <VirtualScrollDemo />}
                {activeTab.value === 'compare' && <DualModeCompareDemo />}
            </column>
        );
    },
    { props: ['width', 'height'] }
);
