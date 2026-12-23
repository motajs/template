import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import { ElementLocator, Font } from '@motajs/render';
import { DefaultProps } from '@motajs/render-vue';
import { defineComponent, markRaw } from 'vue';
import {
    IGameUIPropsBase,
    ListPage,
    Scroll,
    TextContent,
    TextContentTyper,
    useKey
} from '@user/client-base';
import {
    IHeroAttr,
    IItemRawData,
    ItemCategory,
    TileType
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { isDoorTile } from '@/data/hero';
import { getMapAttachedData } from '@/data/map';
import {
    CENTER_LOC,
    FULL_LOC,
    MAIN_HEIGHT,
    MAIN_WIDTH,
    POP_BOX_WIDTH
} from '@/client';
import { waitbox } from './waitBox';

/** 左侧分组栏宽度 */
const GROUP_WIDTH = 140;
/** 左侧分组栏占整个界面的宽度比例 */
const GROUP_BASIS = GROUP_WIDTH / MAIN_WIDTH;
/** 左侧分组行高 */
const GROUP_LINE_HEIGHT = 24;
/** 右侧内容区宽度 */
const CONTENT_WIDTH = MAIN_WIDTH - GROUP_WIDTH - 24;
/** 右侧内容区高度 */
const CONTENT_HEIGHT = MAIN_HEIGHT - 16;
/** 右侧内容文本定位 */
const CONTENT_LOC: ElementLocator = [8, 8, CONTENT_WIDTH, CONTENT_HEIGHT];
/** 文本行间距 */
const CONTENT_LINE_HEIGHT = 9;
/** 关闭按钮定位 */
const CLOSE_LOC: ElementLocator = [10, MAIN_HEIGHT - 10];

export interface StatisticsDataOneFloor {
    enemyCount: number;
    potionCount: number;
    gemCount: number;
    potionValue: number;
    atkValue: number;
    defValue: number;
    mdefValue: number;
    atkGemCount: number;
    defGemCount: number;
    mdefGemCount: number;
    yellowKeyCount: number;
    blueKeyCount: number;
    redKeyCount: number;
    greenKeyCount: number;
    doorCount: number;
    equipCount: number;
}

export interface StatisticsDataPotionGem {
    atkGemCount: number;
    defGemCount: number;
    mdefGemCount: number;
    potionCount: number;
}

export interface StatisticsEnemySummary {
    readonly code: number;
    readonly name: string;
    count: number;
    totalMoney: number;
    totalExp: number;
}

export interface StatisticsData {
    total: StatisticsDataOneFloor;
    floors: Map<string, StatisticsDataOneFloor>;
    floorTitles: Map<string, string>;
    enemies: StatisticsEnemySummary[];
    potionGem: StatisticsDataPotionGem;
    steps: number;
    battles: number;
}

interface IItemAttrDelta {
    readonly hp: number;
    readonly atk: number;
    readonly def: number;
    readonly mdef: number;
}

export interface StatisticsProps extends IGameUIPropsBase, DefaultProps {
    data: StatisticsData;
}

const statisticsProps = {
    props: ['data', 'controller', 'instance', 'state']
} satisfies SetupComponentOptions<StatisticsProps>;

export const Statistics = defineComponent<StatisticsProps>(props => {
    const list: [string, string][] = [
        ['total', '总览'],
        ['floor', '楼层'],
        ['enemy', '怪物'],
        ['potion', '血瓶宝石']
    ];

    const close = () => {
        props.controller.close(props.instance);
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', close);

    return () => (
        <ListPage
            list={list}
            selected="total"
            loc={FULL_LOC}
            basis={GROUP_BASIS}
            close
            onClose={close}
            lineHeight={GROUP_LINE_HEIGHT}
            closeLoc={CLOSE_LOC}
        >
            {{
                total: () => <TotalStatistics data={props.data} />,
                floor: () => <FloorStatistics data={props.data} />,
                enemy: () => <EnemyStatistics data={props.data} />,
                potion: () => <PotionStatistics data={props.data} />
            }}
        </ListPage>
    );
}, statisticsProps);

interface StatisticsPanelProps extends DefaultProps {
    data: StatisticsData;
}

const statisticsPanelProps = {
    props: ['data']
} satisfies SetupComponentOptions<StatisticsPanelProps>;

const TotalStatistics = defineComponent<StatisticsPanelProps>(props => {
    const typer = markRaw(
        new TextContentTyper({ lineHeight: CONTENT_LINE_HEIGHT })
    );

    return () => {
        const total = props.data.total;

        const text1 = `全塔地图中，共有怪物${total.enemyCount}个。`;
        const text2 = `共有宝石${total.gemCount}个，共加攻击力${total.atkValue}点、防御力${total.defValue}点，魔防${total.mdefValue}点。`;
        const text3 = `共有血瓶${total.potionCount}个，共加生命值${total.potionValue}点。`;
        const text4 = `\n共有黄钥匙${total.yellowKeyCount}把、蓝钥匙${total.blueKeyCount}把、红钥匙${total.redKeyCount}把、绿钥匙${total.greenKeyCount}把；共有门${total.doorCount}扇，装备${total.equipCount}件。`;
        const text5 = `\n当前已行走${props.data.steps}步，累计战斗${props.data.battles}次。`;

        return (
            <TextContent
                text={`${text1}${text2}${text3}${text4}${text5}`}
                width={CONTENT_WIDTH}
                loc={CONTENT_LOC}
                typer={typer}
            ></TextContent>
        );
    };
}, statisticsPanelProps);

const rowFont = Font.defaults({ size: 13 });
const ROW_HEIGHT = 24;

const FloorStatistics = defineComponent<StatisticsPanelProps>(props => {
    return () => {
        const rows = [...props.data.floors.entries()];
        return (
            <Scroll loc={CONTENT_LOC}>
                {rows.map(([floorId, one], i) => {
                    const title =
                        props.data.floorTitles.get(floorId) ?? floorId;
                    const y = i * ROW_HEIGHT + ROW_HEIGHT / 2;
                    const summary = `${title}：怪 ${one.enemyCount} | 瓶 ${one.potionCount}(+${one.potionValue}) | 宝 ${one.gemCount}(+${one.atkValue}/${one.defValue}/${one.mdefValue}) | 钥 ${one.yellowKeyCount}/${one.blueKeyCount}/${one.redKeyCount} | 门 ${one.doorCount}`;
                    return (
                        <text
                            text={summary}
                            loc={[4, y]}
                            anc={[0, 0.5]}
                            font={rowFont}
                            fillStyle="#eeeeee"
                        />
                    );
                })}
            </Scroll>
        );
    };
}, statisticsPanelProps);

const EnemyStatistics = defineComponent<StatisticsPanelProps>(props => {
    return () => {
        const rows = props.data.enemies;
        return (
            <Scroll loc={CONTENT_LOC}>
                {rows.map((entry, i) => {
                    const y = i * ROW_HEIGHT + ROW_HEIGHT / 2;
                    const summary = `${entry.name} x${entry.count}（总金币 ${entry.totalMoney} / 总经验 ${entry.totalExp}）`;
                    return (
                        <text
                            text={summary}
                            loc={[4, y]}
                            anc={[0, 0.5]}
                            font={rowFont}
                            fillStyle="#eeeeee"
                        />
                    );
                })}
            </Scroll>
        );
    };
}, statisticsPanelProps);

const PotionStatistics = defineComponent<StatisticsPanelProps>(props => {
    const typer = markRaw(
        new TextContentTyper({ lineHeight: CONTENT_LINE_HEIGHT })
    );

    return () => {
        const gemPotion = props.data.potionGem;

        const text1 = `全塔地图中，共有红宝石${gemPotion.atkGemCount}个，共有蓝宝石${gemPotion.defGemCount}个，共有绿宝石${gemPotion.mdefGemCount}个。`;
        const text2 = `共有血瓶${gemPotion.potionCount}个。`;

        return (
            <TextContent
                text={`${text1}${text2}`}
                width={CONTENT_WIDTH}
                loc={CONTENT_LOC}
                typer={typer}
            ></TextContent>
        );
    };
}, statisticsPanelProps);

//#region 统计计算

function createEmptyFloorStatistics(): StatisticsDataOneFloor {
    return {
        enemyCount: 0,
        potionCount: 0,
        gemCount: 0,
        potionValue: 0,
        atkValue: 0,
        defValue: 0,
        mdefValue: 0,
        atkGemCount: 0,
        defGemCount: 0,
        mdefGemCount: 0,
        yellowKeyCount: 0,
        blueKeyCount: 0,
        redKeyCount: 0,
        greenKeyCount: 0,
        doorCount: 0,
        equipCount: 0
    };
}

/**
 * 在隔离属性对象上模拟执行道具的 `attrEffect`，计算对 `hp / atk / def / mdef` 的增量
 */
function measureItemAttrDelta(
    state: ICoreState,
    item: IItemRawData<IHeroAttr>,
    ratio: number
): IItemAttrDelta | null {
    const effect = item.effect;
    if (!effect || !effect.attrEffect) return null;

    const isolated = state.hero.getIsolatedAttribute();
    const baseHp = isolated.getFinalAttribute('hp');
    const baseAtk = isolated.getFinalAttribute('atk');
    const baseDef = isolated.getFinalAttribute('def');
    const baseMdef = isolated.getFinalAttribute('mdef');

    effect.attrEffect(isolated, ratio, item);

    return {
        hp: isolated.getFinalAttribute('hp') - baseHp,
        atk: isolated.getFinalAttribute('atk') - baseAtk,
        def: isolated.getFinalAttribute('def') - baseDef,
        mdef: isolated.getFinalAttribute('mdef') - baseMdef
    };
}

/**
 * 将单个图块的统计结果累加到当前楼层统计中
 */
function accumulateTileStatistics(
    state: ICoreState,
    tileNum: number,
    ratio: number,
    statistics: StatisticsDataOneFloor,
    deltaCache: Map<number, IItemAttrDelta | null>
): void {
    if (tileNum === 0) return;
    const type = state.tileStore.getType(tileNum);
    if (type === TileType.Enemy) {
        statistics.enemyCount++;
        return;
    }
    if (isDoorTile(state, tileNum)) {
        statistics.doorCount++;
        return;
    }
    if (type !== TileType.Item) return;

    const tileId = state.tileStore.numberToId(tileNum);
    if (tileId === 'yellowKey') statistics.yellowKeyCount++;
    else if (tileId === 'blueKey') statistics.blueKeyCount++;
    else if (tileId === 'redKey') statistics.redKeyCount++;
    else if (tileId === 'greenKey') statistics.greenKeyCount++;

    const item = state.itemStore.getData(tileNum);
    if (!item) return;
    if (item.category === ItemCategory.Equipment) {
        statistics.equipCount++;
        return;
    }
    if (item.category !== ItemCategory.Pick) return;

    let delta = deltaCache.get(tileNum);
    if (delta === void 0) {
        delta = measureItemAttrDelta(state, item, ratio);
        deltaCache.set(tileNum, delta);
    }
    if (!delta) return;

    if (delta.hp > 0) {
        statistics.potionCount++;
        statistics.potionValue += delta.hp;
    }
    if (delta.atk > 0 || delta.def > 0 || delta.mdef > 0) {
        statistics.gemCount++;
    }
    if (delta.atk > 0) {
        statistics.atkValue += delta.atk;
        statistics.atkGemCount++;
    }
    if (delta.def > 0) {
        statistics.defValue += delta.def;
        statistics.defGemCount++;
    }
    if (delta.mdef > 0) {
        statistics.mdefValue += delta.mdef;
        statistics.mdefGemCount++;
    }
}

/**
 * 计算单层地图的怪物、血瓶与宝石统计信息
 * @param state 数据端主对象
 * @param floorId 楼层 id
 */
export function calculateStatisticsOne(
    state: ICoreState,
    floorId: string
): StatisticsDataOneFloor {
    const statistics = createEmptyFloorStatistics();
    const map = state.maps.getMap(floorId);
    if (!map || !map.eventLayer) return statistics;

    const ratio = map.ratio;
    const deltaCache = new Map<number, IItemAttrDelta | null>();

    for (const block of map.eventLayer.iterateBlocks()) {
        accumulateTileStatistics(
            state,
            block.tile,
            ratio,
            statistics,
            deltaCache
        );
        for (const dynamic of block.dynamics) {
            accumulateTileStatistics(
                state,
                dynamic.num(),
                ratio,
                statistics,
                deltaCache
            );
        }
    }

    return statistics;
}

/**
 * 计算全塔所有楼层的统计信息
 * @param state 数据端主对象
 */
export function calculateStatistics(state: ICoreState): StatisticsData {
    const floors = new Map<string, StatisticsDataOneFloor>();
    const floorTitles = new Map<string, string>();
    const enemyMap = new Map<number, StatisticsEnemySummary>();
    const total = createEmptyFloorStatistics();
    const potionGem: StatisticsDataPotionGem = {
        atkGemCount: 0,
        defGemCount: 0,
        mdefGemCount: 0,
        potionCount: 0
    };

    const recordEnemyTile = (tileNum: number) => {
        if (
            tileNum <= 0 ||
            state.tileStore.getType(tileNum) !== TileType.Enemy
        ) {
            return;
        }
        const prefab = state.enemyManager.getPrefab(tileNum);
        const name = prefab ? prefab.getAttribute('name') : `#${tileNum}`;
        const money = prefab ? prefab.getAttribute('money') : 0;
        const exp = prefab ? prefab.getAttribute('exp') : 0;
        const existing = enemyMap.get(tileNum);
        if (existing) {
            existing.count++;
            existing.totalMoney += money;
            existing.totalExp += exp;
        } else {
            enemyMap.set(tileNum, {
                code: tileNum,
                name,
                count: 1,
                totalMoney: money,
                totalExp: exp
            });
        }
    };

    for (const [floorId, map] of state.maps.iterateAllMaps()) {
        const attached = getMapAttachedData(map);
        if (attached?.cannotViewMap) continue;
        floorTitles.set(floorId, map.title);
        const one = calculateStatisticsOne(state, floorId);
        floors.set(floorId, one);

        if (map.eventLayer) {
            for (const block of map.eventLayer.iterateBlocks()) {
                recordEnemyTile(block.tile);
                for (const dynamic of block.dynamics) {
                    recordEnemyTile(dynamic.num());
                }
            }
        }

        total.enemyCount += one.enemyCount;
        total.potionCount += one.potionCount;
        total.gemCount += one.gemCount;
        total.potionValue += one.potionValue;
        total.atkValue += one.atkValue;
        total.defValue += one.defValue;
        total.mdefValue += one.mdefValue;
        total.atkGemCount += one.atkGemCount;
        total.defGemCount += one.defGemCount;
        total.mdefGemCount += one.mdefGemCount;
        total.yellowKeyCount += one.yellowKeyCount;
        total.blueKeyCount += one.blueKeyCount;
        total.redKeyCount += one.redKeyCount;
        total.greenKeyCount += one.greenKeyCount;
        total.doorCount += one.doorCount;
        total.equipCount += one.equipCount;

        potionGem.atkGemCount += one.atkGemCount;
        potionGem.defGemCount += one.defGemCount;
        potionGem.mdefGemCount += one.mdefGemCount;
        potionGem.potionCount += one.potionCount;
    }

    const enemies = [...enemyMap.values()].sort((a, b) => b.count - a.count);
    const steps = state.flags.getFieldValueDefaults<number>('steps', 0);
    const battles = state.flags.getFieldValueDefaults<number>('battles', 0);

    return {
        total,
        floors,
        floorTitles,
        enemies,
        potionGem,
        steps,
        battles
    };
}

//#endregion

/**
 * 打开数据统计界面
 * @param controller 要在哪个 UI 控制器上打开
 * @param state 数据端主对象
 */
export async function openStatistics(
    controller: IUIController<IGameUIPropsBase>,
    state: ICoreState
): Promise<void> {
    const cal = Promise.resolve().then<StatisticsData>(() =>
        calculateStatistics(state)
    );
    const data = await waitbox(controller, CENTER_LOC, POP_BOX_WIDTH, cal, {
        text: '正在统计...'
    });
    controller.open(StatisticsUI, { data });
}

export const StatisticsUI = new GameUI('statistics', Statistics);
