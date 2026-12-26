import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    computed,
    ComputedRef,
    defineComponent,
    markRaw,
    onMounted,
    onUnmounted,
    ref,
    shallowRef
} from 'vue';
import { IClientBaseExtended, TextContent } from '@user/client-base';
import { IClientConfig } from '@user/client-modules';
import { CanvasStyle, Font, ITexture } from '@motajs/render';
import { MixedToolbar, TOOLBAR_HEIGHT } from './toolbar';
import { openViewMap } from './viewmap';
import { getLevelName, getNextLevelUpNeed } from '@/data/hero';
import {
    HALF_STATUS_WIDTH,
    MAIN_HEIGHT,
    STATUS_BAR_HEIGHT,
    STATUS_BAR_WIDTH
} from '../uiConstant';
import {
    getViewportFullLoc,
    PORTRAIT_MAIN_WIDTH,
    TOP_STATUS_BAR_HEIGHT
} from '../viewport';
import { DefaultProps } from '@motajs/render-vue';
import {
    IFlagCommonFieldHooks,
    IFlagSystemHooks,
    IGameMap,
    IHeroAttributeHooks,
    IHeroItemsHooks,
    IHeroLocationHooks
} from '@user/data-base';
import {
    IHeroAttr,
    IReplaySandbox,
    IReplaySystemHooks
} from '@user/data-common';
import { formatNumber } from '../misc';
import { isNil } from 'lodash-es';

/** 属性文字的横坐标 */
const TEXT_X = 54;
/** 图标的横坐标 */
const STATUS_PAD = 8;
/** 楼层名称的纵坐标 */
const TITLE_Y = 18;
/** 楼层名称的高度 */
const TITLE_HEIGHT = 36;
/** 状态属性的开始纵坐标 */
const STATUS_Y = TITLE_HEIGHT + STATUS_PAD;
/** 工具栏的纵坐标 */
const TOOLBAR_Y = MAIN_HEIGHT - TOOLBAR_HEIGHT;
/** 状态区域的高度 */
const STATUS_HEIGHT =
    STATUS_BAR_HEIGHT - TOOLBAR_HEIGHT - TITLE_HEIGHT - STATUS_PAD * 2;

interface StatusInfo {
    /** 图标 */
    readonly icon: ITexture | null;
    /** 属性值，经过格式化 */
    readonly value: ComputedRef<string>;
    /** 字体 */
    readonly font: Font;
    /** 文字颜色 */
    readonly color: CanvasStyle;
}

interface KeyLikeItem {
    /** 属性值，经过格式化 */
    readonly value: ComputedRef<string>;
    /** 字体 */
    readonly font: Font;
    /** 文字颜色 */
    readonly color: CanvasStyle;
}

interface KeyLikeInfo {
    /** 这一行包含的内容 */
    readonly items: KeyLikeItem[];
}

interface StatusBarProps extends IClientBaseExtended, DefaultProps {
    /** 是否以移动端竖屏顶部横排单栏样式渲染（不含工具栏） */
    portrait?: boolean;
}

const statusBarProps = {
    props: ['state', 'portrait']
} satisfies SetupComponentOptions<StatusBarProps>;

export const LeftStatusBar = defineComponent<StatusBarProps>(p => {
    //#region 参数定义

    const materials = p.state.materials;
    const hero = p.state.hero.attribute;
    const item = p.state.hero.items;

    // 状态栏图标
    const hpIcon = materials.getImageByAlias('icon-hp.png');
    const atkIcon = materials.getImageByAlias('icon-atk.png');
    const defIcon = materials.getImageByAlias('icon-def.png');
    const mdefIcon = materials.getImageByAlias('icon-mdef.png');
    const moneyIcon = materials.getImageByAlias('icon-money.png');
    const expIcon = materials.getImageByAlias('icon-exp.png');
    const manaIcon = materials.getImageByAlias('icon-mana.png');
    const lvIcon = materials.getImageByAlias('icon-lv.png');

    // 当前的状态值
    const heroName = ref(hero.getFinalAttribute('name'));
    const hp = ref(hero.getFinalAttribute('hp'));
    const hpmax = ref(hero.getFinalAttribute('hpmax'));
    const mana = ref(hero.getFinalAttribute('mana'));
    const manamax = ref(hero.getFinalAttribute('manamax'));
    const atk = ref(hero.getFinalAttribute('atk'));
    const def = ref(hero.getFinalAttribute('def'));
    const mdef = ref(hero.getFinalAttribute('mdef'));
    const money = ref(hero.getFinalAttribute('money'));
    const exp = ref(hero.getFinalAttribute('exp'));
    const lv = ref(hero.getFinalAttribute('level'));
    const point = ref(p.state.flags.getFieldValueDefaults<number>('point', 0));
    const skillId = ref(
        p.state.flags.getFieldValueDefaults<number>('skill', 0)
    );
    const skillName = ref(
        p.state.flags.getFieldValueDefaults<string>('skillName', '')
    );
    const hardTitle = ref(
        p.state.flags.getFieldValueDefaults<string>('hardTitle', '') ||
            p.state.flags.getFieldValueDefaults<string>('hard', '')
    );
    const hardColor = ref(
        p.state.flags.getFieldValueDefaults<string>('hardColor', '#ffffff')
    );
    const hideToolbox = ref(
        p.state.flags.getFieldValueDefaults<boolean>('hideToolbox', false)
    );

    // 钥匙与道具
    const yellowKey = ref(item.itemCount('yellowKey'));
    const blueKey = ref(item.itemCount('blueKey'));
    const redKey = ref(item.itemCount('redKey'));
    const greenKey = ref(item.itemCount('greenKey'));
    const pickaxe = ref(item.itemCount('pickaxe'));
    const bomb = ref(item.itemCount('bomb'));
    const centerFly = ref(item.itemCount('centerFly'));

    // 异常状态
    const poison = ref(false);
    const weak = ref(false);
    const curse = ref(false);

    // 其他状态
    const currMap = shallowRef<IGameMap | null>(p.state.hero.location.map);
    const replaySandbox = shallowRef<IReplaySandbox | undefined>(
        p.state.replaySystem.sandbox ?? void 0
    );

    // 勇士状态更新使用下面这种形式的钩子写，需要显示新的属性直接在后面加 `case` 即可

    /** 勇士状态监听钩子 */
    const heroAttrHook: IHeroAttributeHooks<IHeroAttr> = {
        onUpdateAttribute(name, value) {
            switch (name) {
                case 'name':
                    heroName.value = String(value ?? '');
                    break;
                case 'hp':
                    hp.value = value as number;
                    break;
                case 'hpmax':
                    hpmax.value = value as number;
                    break;
                case 'mana':
                    mana.value = value as number;
                    break;
                case 'manamax':
                    manamax.value = value as number;
                    break;
                case 'atk':
                    atk.value = value as number;
                    break;
                case 'def':
                    def.value = value as number;
                    break;
                case 'mdef':
                    mdef.value = value as number;
                    break;
                case 'money':
                    money.value = value as number;
                    break;
                case 'exp':
                    exp.value = value as number;
                    break;
                case 'level':
                    lv.value = value as number;
                    break;
            }
        }
    };

    // 显示勇士道具使用下面的监听钩子进行实时更新，直接在后面加 `case` 即可

    /** 勇士道具监听钩子 */
    const heroItemsHook: IHeroItemsHooks = {
        onItemCountChange(item, currCount) {
            // 先转换成字符串 id 方便阅读
            const store = p.state.tileStore;
            const id = store.numberToId(item);
            if (isNil(id)) return;

            // 匹配道具 id，给对应的 ref 赋值
            switch (id) {
                case 'yellowKey':
                    yellowKey.value = currCount;
                    break;
                case 'blueKey':
                    blueKey.value = currCount;
                    break;
                case 'redKey':
                    redKey.value = currCount;
                    break;
                case 'greenKey':
                    greenKey.value = currCount;
                    break;
                case 'pickaxe':
                    pickaxe.value = currCount;
                    break;
                case 'bomb':
                    bomb.value = currCount;
                    break;
                case 'centerFly':
                    centerFly.value = currCount;
                    break;
            }
        }
    };

    // Flag 需要每个 Flag 写一个专门的监听钩子，如下面三个示例

    /** 中毒属性监听钩子 */
    const poisonHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            poison.value = Boolean(value);
        }
    };

    /** 衰弱属性监听钩子 */
    const weakHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            weak.value = Boolean(value);
        }
    };

    /** 诅咒属性监听钩子 */
    const curseHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            curse.value = Boolean(value);
        }
    };

    const pointHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            point.value = typeof value === 'number' ? value : 0;
        }
    };

    const skillHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            skillId.value = typeof value === 'number' ? value : 0;
        }
    };

    const skillNameHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            skillName.value = typeof value === 'string' ? value : '';
        }
    };

    const hardTitleHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            hardTitle.value = typeof value === 'string' ? value : '';
        }
    };

    const hardColorHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            hardColor.value =
                typeof value === 'string' && value ? value : '#ffffff';
        }
    };

    const hideToolboxHook: IFlagCommonFieldHooks<unknown> = {
        onSetValue(value) {
            hideToolbox.value = Boolean(value);
        }
    };

    /** Flag 系统本身的钩子，用来在创建对应的字段时自动添加钩子 */
    const flagHook: IFlagSystemHooks = {
        onInsertField(key, field) {
            switch (key) {
                case 'poison':
                    poison.value = Boolean(field.get());
                    field.addHook(poisonHook);
                    break;
                case 'weak':
                    weak.value = Boolean(field.get());
                    field.addHook(weakHook);
                    break;
                case 'curse':
                    curse.value = Boolean(field.get());
                    field.addHook(curseHook);
                    break;
                case 'point':
                    point.value = Number(field.get() ?? 0);
                    field.addHook(pointHook);
                    break;
                case 'skill':
                    skillId.value = Number(field.get() ?? 0);
                    field.addHook(skillHook);
                    break;
                case 'skillName':
                    skillName.value = String(field.get() ?? '');
                    field.addHook(skillNameHook);
                    break;
                case 'hardTitle':
                case 'hard':
                    if (
                        key === 'hardTitle' ||
                        !p.state.flags.getFieldValue('hardTitle')
                    ) {
                        hardTitle.value = String(field.get() ?? '');
                    }
                    field.addHook(hardTitleHook);
                    break;
                case 'hardColor':
                    hardColor.value = String(field.get() ?? '#ffffff');
                    field.addHook(hardColorHook);
                    break;
                case 'hideToolbox':
                    hideToolbox.value = Boolean(field.get());
                    field.addHook(hideToolboxHook);
                    break;
            }
        },
        onDeleteField(key) {
            switch (key) {
                case 'poison':
                    poison.value = false;
                    break;
                case 'weak':
                    weak.value = false;
                    break;
                case 'curse':
                    curse.value = false;
                    break;
                case 'point':
                    point.value = 0;
                    break;
                case 'skill':
                    skillId.value = 0;
                    break;
                case 'skillName':
                    skillName.value = '';
                    break;
                case 'hardTitle':
                case 'hard':
                    hardTitle.value = '';
                    break;
                case 'hardColor':
                    hardColor.value = '#ffffff';
                    break;
                case 'hideToolbox':
                    hideToolbox.value = false;
                    break;
            }
        },
        onClearFields() {
            poison.value = false;
            weak.value = false;
            curse.value = false;
            point.value = 0;
            skillId.value = 0;
            skillName.value = '';
            hardTitle.value = '';
            hardColor.value = '#ffffff';
            hideToolbox.value = false;
        }
    };

    /** 勇士位置监听钩子，用来更新当前楼层 */
    const locationHook: IHeroLocationHooks = {
        onSetFloor(map) {
            currMap.value = map;
        }
    };

    /** 录像系统钩子 */
    const replayHook: IReplaySystemHooks = {
        onCreateSandbox(sandbox) {
            replaySandbox.value = sandbox;
        },
        onReleaseSandbox() {
            replaySandbox.value = void 0;
        }
    };

    // 钩子要在 onMounted 里面挂载，在 onUnmounted 里面卸载，可以避免热重载导致钩子失效

    onMounted(() => {
        hero.addHook(heroAttrHook);
        p.state.hero.items.addHook(heroItemsHook);
        p.state.flags.addHook(flagHook);
        const poisonField = p.state.flags.getField('poison');
        if (poisonField) {
            poison.value = Boolean(poisonField.get());
            poisonField.addHook(poisonHook);
        }
        const weakField = p.state.flags.getField('weak');
        if (weakField) {
            weak.value = Boolean(weakField.get());
            weakField.addHook(weakHook);
        }
        const curseField = p.state.flags.getField('curse');
        if (curseField) {
            curse.value = Boolean(curseField.get());
            curseField.addHook(curseHook);
        }
        const pointField = p.state.flags.getField('point');
        if (pointField) {
            point.value = Number(pointField.get() ?? 0);
            pointField.addHook(pointHook);
        }
        const skillField = p.state.flags.getField('skill');
        if (skillField) {
            skillId.value = Number(skillField.get() ?? 0);
            skillField.addHook(skillHook);
        }
        const skillNameField = p.state.flags.getField('skillName');
        if (skillNameField) {
            skillName.value = String(skillNameField.get() ?? '');
            skillNameField.addHook(skillNameHook);
        }
        const hardTitleField = p.state.flags.getField('hardTitle');
        if (hardTitleField) {
            hardTitle.value = String(hardTitleField.get() ?? '');
            hardTitleField.addHook(hardTitleHook);
        }
        const hardColorField = p.state.flags.getField('hardColor');
        if (hardColorField) {
            hardColor.value = String(hardColorField.get() ?? '#ffffff');
            hardColorField.addHook(hardColorHook);
        }
        const hideToolboxField = p.state.flags.getField('hideToolbox');
        if (hideToolboxField) {
            hideToolbox.value = Boolean(hideToolboxField.get());
            hideToolboxField.addHook(hideToolboxHook);
        }
        p.state.hero.location.addHook(locationHook);
        p.state.replaySystem.addHook(replayHook);
    });

    onUnmounted(() => {
        hero.removeHook(heroAttrHook);
        p.state.hero.items.removeHook(heroItemsHook);
        p.state.flags.removeHook(flagHook);
        p.state.flags.getField('poison')?.removeHook(poisonHook);
        p.state.flags.getField('weak')?.removeHook(weakHook);
        p.state.flags.getField('curse')?.removeHook(curseHook);
        p.state.flags.getField('point')?.removeHook(pointHook);
        p.state.flags.getField('skill')?.removeHook(skillHook);
        p.state.flags.getField('skillName')?.removeHook(skillNameHook);
        p.state.flags.getField('hardTitle')?.removeHook(hardTitleHook);
        p.state.flags.getField('hardColor')?.removeHook(hardColorHook);
        p.state.flags.getField('hideToolbox')?.removeHook(hideToolboxHook);
        p.state.hero.location.removeHook(locationHook);
        p.state.replaySystem.removeHook(replayHook);
    });

    /** 常规字体 */
    const font1 = Font.defaults({ size: 18 });
    /** 加粗字体 */
    const font2 = Font.defaults({ size: 18, weight: 700 });
    /** 难度徽标小字体 */
    const hardFont = Font.defaults({ size: 12, weight: 700 });

    /** 楼层名 */
    const floorName = computed(() => currMap.value?.title ?? '');
    /** 是否显示楼层名（未配置列表时默认显示，否则由 `enableFloor` 控制） */
    const clientConfig = p.state.loader.getConfig<IClientConfig>('client');
    const list = clientConfig ? clientConfig.statusBarItems : [];
    const showFloor = list.length === 0 || list.includes('enableFloor');

    //#endregion

    //#region 属性显示

    /** 一般属性 */
    const statusInfo: StatusInfo[] = [];
    /** 钥匙属性 */
    const keyLike: KeyLikeInfo[] = [];

    // 根据全塔属性配置显示属性
    // 如果你想修改状态栏显示，不建议修改这里的内容，而建议直接新增标签
    // 这里的内容是为使用样板默认状态栏的人准备的，对于新增属性来说过于复杂，而且功能有限，对于新手来说也难以理解

    const key = (num: number) => {
        return num.toString().padStart(2, '0');
    };

    // 勇士名称
    if (list.includes('enableName')) {
        statusInfo.push({
            icon: lvIcon,
            value: computed(() => heroName.value),
            font: font1,
            color: '#fff'
        });
    }

    // 等级
    if (list.includes('enableLv')) {
        statusInfo.push({
            icon: lvIcon,
            value: computed(() => {
                const name = getLevelName(p.state, lv.value);
                return name === String(lv.value)
                    ? formatNumber(lv.value)
                    : name;
            }),
            font: font1,
            color: '#fff'
        });
    }

    // 生命值
    if (list.includes('enableHP')) {
        if (list.includes('enableHPMax')) {
            // 如果启用血限
            statusInfo.push({
                icon: hpIcon,
                value: computed(() => {
                    const hps = formatNumber(hp.value);
                    const hpmaxs = formatNumber(hpmax.value);
                    return `${hps} / ${hpmaxs}`;
                }),
                font: font1,
                color: '#fff'
            });
        } else {
            // 如果禁用血限
            statusInfo.push({
                icon: hpIcon,
                value: computed(() => formatNumber(hp.value)),
                font: font1,
                color: '#fff'
            });
        }
    }

    // 魔力
    if (list.includes('enableMana')) {
        statusInfo.push({
            icon: manaIcon,
            value: computed(() => {
                const manas = formatNumber(mana.value);
                if (manamax.value > 0) {
                    const manamaxs = formatNumber(manamax.value);
                    // 如果启用魔力上限
                    return `${manas} / ${manamaxs}`;
                } else {
                    // 如果禁用魔力上限
                    return manas;
                }
            }),
            font: font1,
            color: '#fff'
        });
    }

    // 攻击力
    if (list.includes('enableAtk')) {
        statusInfo.push({
            icon: atkIcon,
            value: computed(() => formatNumber(atk.value)),
            font: font1,
            color: '#fff'
        });
    }

    // 防御力
    if (list.includes('enableDef')) {
        statusInfo.push({
            icon: defIcon,
            value: computed(() => formatNumber(def.value)),
            font: font1,
            color: '#fff'
        });
    }

    // 魔防（护盾）
    if (list.includes('enableMdef')) {
        statusInfo.push({
            icon: mdefIcon,
            value: computed(() => formatNumber(mdef.value)),
            font: font1,
            color: '#fff'
        });
    }

    // 金币
    if (list.includes('enableMoney')) {
        statusInfo.push({
            icon: moneyIcon,
            value: computed(() => formatNumber(money.value)),
            font: font1,
            color: '#fff'
        });
    }

    // 经验值
    if (list.includes('enableExp')) {
        if (list.includes('enableLevelUp')) {
            // 升级模式
            statusInfo.push({
                icon: expIcon,
                value: computed(() => {
                    void lv.value;
                    void exp.value;
                    return formatNumber(getNextLevelUpNeed(p.state));
                }),
                font: font1,
                color: '#fff'
            });
        } else {
            // 非升级模式
            statusInfo.push({
                icon: expIcon,
                value: computed(() => formatNumber(exp.value)),
                font: font1,
                color: '#fff'
            });
        }
    }

    // 加点
    if (list.includes('enableAddPoint')) {
        statusInfo.push({
            icon: lvIcon,
            value: computed(() => `点 ${formatNumber(point.value)}`),
            font: font1,
            color: '#ffd966'
        });
    }

    // 主动技能
    if (list.includes('enableSkill')) {
        statusInfo.push({
            icon: manaIcon,
            value: computed(() => {
                if (skillName.value) return skillName.value;
                return skillId.value === 1 ? '二倍斩' : '无';
            }),
            font: font1,
            color: '#99ddff'
        });
    }

    // 钥匙
    if (list.includes('enableKeys')) {
        const keys: KeyLikeItem[] = [];
        keyLike.push({ items: keys });
        // 黄钥匙
        keys.push({
            value: computed(() => key(yellowKey.value)),
            font: font2,
            color: '#fca'
        });
        // 蓝钥匙
        keys.push({
            value: computed(() => key(blueKey.value)),
            font: font2,
            color: '#aad'
        });
        // 红钥匙
        keys.push({
            value: computed(() => key(redKey.value)),
            font: font2,
            color: '#f88'
        });
        // 绿钥匙
        if (list.includes('enableGreenKey')) {
            keys.push({
                value: computed(() => key(greenKey.value)),
                font: font2,
                color: '#8f8'
            });
        }
    }

    // 破炸飞
    if (list.includes('enablePZF')) {
        const items: KeyLikeItem[] = [];
        keyLike.push({ items });
        items.push({
            value: computed(() => `破 ${pickaxe.value}`),
            font: font1,
            color: '#bc6e27'
        });
        items.push({
            value: computed(() => `炸 ${bomb.value}`),
            font: font1,
            color: '#fa14b9'
        });
        items.push({
            value: computed(() => `飞 ${centerFly.value}`),
            font: font1,
            color: '#8db600'
        });
    }

    // 毒衰咒
    if (list.includes('enableDebuff')) {
        const debuffs: KeyLikeItem[] = [];
        keyLike.push({ items: debuffs });
        debuffs.push({
            value: computed(() => (poison.value ? '毒' : '')),
            font: font1,
            color: '#affca8'
        });
        debuffs.push({
            value: computed(() => (weak.value ? '衰' : '')),
            font: font1,
            color: '#feccd0'
        });
        debuffs.push({
            value: computed(() => (curse.value ? '咒' : '')),
            font: font1,
            color: '#c2f4e7'
        });
    }

    //#endregion

    //#region 布局控制

    /** 每一行的高度 */
    const rowHeight = computed(() => {
        const length = statusInfo.length + keyLike.length;
        return length > 0 ? STATUS_HEIGHT / length : STATUS_HEIGHT;
    });
    /** 钥匙、破炸飞、毒衰咒开始显示的纵坐标 */
    const keyStart = computed(() => {
        const statusHeight = statusInfo.length * rowHeight.value;
        return STATUS_Y + statusHeight;
    });

    //#endregion

    /** 竖屏状态栏字体 */
    const portraitTitleFont = Font.defaults({ size: 16, weight: 700 });
    const portraitFont = Font.defaults({ size: 15 });
    const portraitKeyFont = Font.defaults({ size: 17, weight: 700 });

    /**
     * 点击楼层名打开浏览地图
     */
    const viewMap = () => {
        openViewMap(p.state.mainUIController, getViewportFullLoc());
    };

    return () => {
        if (p.portrait) {
            const headerHeight = 34;
            const keyRows = keyLike.length;
            const keyStripHeight = keyRows > 0 ? Math.min(48, keyRows * 34) : 0;
            const gridTop = headerHeight + 2;
            const gridHeight = TOP_STATUS_BAR_HEIGHT - gridTop - keyStripHeight;
            const cols = statusInfo.length > 8 ? 3 : 2;
            const rows = Math.max(1, Math.ceil(statusInfo.length / cols));
            const cellW = PORTRAIT_MAIN_WIDTH / cols;
            const rowH = gridHeight / rows;
            const keyStripTop = TOP_STATUS_BAR_HEIGHT - keyStripHeight;
            const keyRowH = keyRows > 0 ? keyStripHeight / keyRows : 0;

            return (
                <container>
                    <text
                        id="floor-title"
                        text={floorName.value}
                        hidden={!showFloor}
                        loc={[12, headerHeight / 2]}
                        anc={[0, 0.5]}
                        font={portraitTitleFont}
                        cursor="pointer"
                        onClick={viewMap}
                    />
                    <text
                        id="hard-title"
                        text={hardTitle.value}
                        hidden={!hardTitle.value}
                        loc={[PORTRAIT_MAIN_WIDTH - 12, headerHeight / 2]}
                        anc={[1, 0.5]}
                        font={portraitFont}
                        fillStyle={hardColor.value}
                        noevent
                    />
                    <g-line
                        lineWidth={1}
                        strokeStyle="#666"
                        line={[
                            0,
                            headerHeight,
                            PORTRAIT_MAIN_WIDTH,
                            headerHeight
                        ]}
                    />
                    {statusInfo
                        .map((v, i) => {
                            const col = i % cols;
                            const row = Math.floor(i / cols);
                            const x = col * cellW;
                            const y = gridTop + row * rowH;
                            const cy = y + rowH / 2;
                            const iconSize = Math.min(22, rowH * 0.76);
                            return [
                                <image
                                    loc={[
                                        x + 12,
                                        cy - iconSize / 2,
                                        iconSize,
                                        iconSize
                                    ]}
                                    image={v.icon}
                                    noanti
                                />,
                                <text
                                    loc={[x + 12 + iconSize + 8, cy]}
                                    anc={[0, 0.5]}
                                    text={v.value.value}
                                    fillStyle={v.color}
                                    font={portraitFont}
                                />
                            ];
                        })
                        .flat()}
                    {keyRows > 0 && (
                        <g-line
                            lineWidth={1}
                            strokeStyle="#555"
                            line={[
                                12,
                                keyStripTop,
                                PORTRAIT_MAIN_WIDTH - 12,
                                keyStripTop
                            ]}
                        />
                    )}
                    {keyLike
                        .map(({ items }, rowIdx) => {
                            const cy = keyStripTop + (rowIdx + 0.5) * keyRowH;
                            const step =
                                PORTRAIT_MAIN_WIDTH / (items.length + 1);
                            return items.map((itemInfo, idx) => (
                                <text
                                    loc={[step * (idx + 1), cy]}
                                    anc={[0.5, 0.5]}
                                    text={itemInfo.value.value}
                                    font={portraitKeyFont}
                                    fillStyle={itemInfo.color}
                                    noevent
                                />
                            ));
                        })
                        .flat()}
                </container>
            );
        }
        return (
            <container>
                <text
                    id="floor-title"
                    text={floorName.value}
                    hidden={!showFloor}
                    loc={[HALF_STATUS_WIDTH, TITLE_Y]}
                    anc={[0.5, 0.5]}
                    font={font1}
                    cursor="pointer"
                    onClick={viewMap}
                ></text>
                <text
                    id="hard-title"
                    text={hardTitle.value}
                    hidden={!hardTitle.value}
                    loc={[STATUS_BAR_WIDTH - 6, TITLE_Y]}
                    anc={[1, 0.5]}
                    font={hardFont}
                    fillStyle={hardColor.value}
                    noevent
                />
                <g-line
                    lineWidth={1}
                    strokeStyle="#888"
                    line={[0, TITLE_HEIGHT, STATUS_BAR_WIDTH, TITLE_HEIGHT]}
                />
                {statusInfo
                    .map((v, i) => {
                        const h = rowHeight.value;
                        const y = STATUS_Y + i * h;
                        const cy = y + h / 2;
                        const iconSize = Math.min(32, h * 0.8);
                        const pad = (h - iconSize) / 2;
                        return [
                            <image
                                loc={[STATUS_PAD, y + pad, iconSize, iconSize]}
                                image={v.icon}
                                noanti // 取消抗锯齿
                            />,
                            <text
                                loc={[TEXT_X, cy]}
                                anc={[0, 0.5]}
                                text={v.value.value}
                                fillStyle={v.color}
                                font={v.font}
                            />
                        ];
                    })
                    .flat()}
                {keyLike
                    .map(({ items }, i) => {
                        const h = rowHeight.value;
                        const y = keyStart.value + i * h;
                        const cy = y + h / 2;
                        const rw = STATUS_BAR_WIDTH / (items.length + 1);
                        return items.map((v, i) => (
                            <text
                                loc={[rw * (i + 1), cy]}
                                anc={[0.5, 0.5]}
                                text={v.value.value}
                                font={v.font}
                                fillStyle={v.color}
                            />
                        ));
                    })
                    .flat()}
                <g-line
                    lineWidth={1}
                    strokeStyle="#888"
                    line={[0, TOOLBAR_Y, STATUS_BAR_WIDTH, TOOLBAR_Y]}
                    hidden={hideToolbox.value}
                />
                <MixedToolbar
                    loc={[0, TOOLBAR_Y, STATUS_BAR_WIDTH, TOOLBAR_HEIGHT]}
                    hidden={hideToolbox.value}
                    state={p.state}
                    sandbox={replaySandbox.value}
                    replaySystem={markRaw(p.state.replaySystem)}
                />
            </container>
        );
    };
}, statusBarProps);

/** 移动端竖屏顶部单状态栏（复用 LeftStatusBar 全部状态订阅与配置） */
export const TopStatusBar = defineComponent<StatusBarProps>(p => {
    return () => <LeftStatusBar portrait state={p.state} />;
}, statusBarProps);

export const RightStatusBar = defineComponent<StatusBarProps>(p => {
    void p;
    const text = `这里是右侧状态栏，如果左侧状态栏不够用可以在 [c=gold]statusBar.tsx[/c] 中编写内容，如果不需要此状态栏，可以在 [c=gold]src/client/uiConstant.ts[/c] 中关闭此状态栏。`;

    return () => (
        <container>
            <TextContent
                loc={[8, 8]}
                text={text}
                width={STATUS_BAR_WIDTH - 16}
                autoHeight
            />
        </container>
    );
}, statusBarProps);

export const leftStatusBarUI = new GameUI('left-status-bar', LeftStatusBar);
export const rightStatusBarUI = new GameUI('right-status-bar', RightStatusBar);
