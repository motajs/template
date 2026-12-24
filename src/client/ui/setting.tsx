import { GameUI, SetupComponentOptions } from '@motajs/system';
import { defineComponent, markRaw, ref } from 'vue';
import { ElementLocator, Font } from '@motajs/render';
import {
    IGameUIPropsBase,
    ISettingItem,
    ISettingSystem,
    ListPage,
    Scroll,
    TextContent,
    TextContentTyper,
    useKey
} from '@user/client-base';
import { FULL_LOC, MAIN_HEIGHT, MAIN_WIDTH } from '@/client/uiConstant';
import { DefaultProps } from '@motajs/render-vue';

/** 界面左侧的内边距 */
const LEFT_PAD = 12;
/** 页面顶部的内边距 */
const TOP_PAD = 16;
/** 左侧分组列表的宽度 */
const GROUP_WIDTH = 128;
/** 左侧分组列表占整个界面的宽度比例，交给 ListPage 决定列表区宽度 */
const GROUP_BASIS = GROUP_WIDTH / MAIN_WIDTH;
/** ListPage 内容区的宽度，即界面总宽减去左栏所占的比例 */
const CONTENT_WIDTH = MAIN_WIDTH * (1 - GROUP_BASIS);
/** 左侧每一行分组的高度 */
const GROUP_ROW_HEIGHT = 28;
/** 右栏滚动区的宽度 */
const SCROLL_WIDTH = CONTENT_WIDTH - LEFT_PAD * 2;
/** 右栏滚动区的高度 */
const SCROLL_HEIGHT = MAIN_HEIGHT - TOP_PAD * 2;
/** 单个设置行的高度，需容纳三行描述及双排滑条控件 */
const ROW_HEIGHT = 80;
/** 设置行之间的纵向间隔 */
const ROW_GAP = 8;
/** 设置行的宽度，右侧为 Scroll 滚动条留出空间 */
const ROW_WIDTH = SCROLL_WIDTH - 14;
/** 设置行右侧控件区的宽度 */
const CONTROL_WIDTH = 172;
/** 设置行右侧控件区的高度 */
const CONTROL_HEIGHT = 54;
/** 设置行内文本的起始横坐标 */
const ROW_TEXT_LEFT = 8;
/** 设置行内文本的宽度，右侧留出控件区与间距 */
const ROW_TEXT_WIDTH = ROW_WIDTH - ROW_TEXT_LEFT - CONTROL_WIDTH - 16;
/** 设置行内标题的纵坐标 */
const TITLE_TOP = 6;
/** 设置行内描述文本的纵坐标 */
const DESCRIPTION_TOP = 26;
/** 设置行内控件区的纵坐标 */
const CONTROL_TOP = 14;
/** 右栏内容区的定位 */
const CONTENT_SCROLL_LOC: ElementLocator = [
    LEFT_PAD,
    TOP_PAD,
    SCROLL_WIDTH,
    SCROLL_HEIGHT
];
/** 关闭按钮的定位，放在界面左下角，文本由 ListPage 内置渲染 */
const CLOSE_LOC: ElementLocator = [LEFT_PAD, MAIN_HEIGHT - TOP_PAD - 20];
/** 设置行右侧固定控件区的定位 */
const CONTROL_AREA_LOC: ElementLocator = [
    ROW_WIDTH - CONTROL_WIDTH - 4,
    CONTROL_TOP,
    CONTROL_WIDTH,
    CONTROL_HEIGHT
];
/** 控件自身使用的内部定位，确保子控件宽度与控件区完全对齐 */
const CONTROL_INNER_LOC: ElementLocator = [0, 0, CONTROL_WIDTH, CONTROL_HEIGHT];
/** 左侧分组列表与关闭按钮使用的字体 */
const GROUP_FONT = Font.defaults({ size: 13 });
/** 设置行标题使用的字体 */
const TITLE_FONT = Font.defaults({ size: 14, weight: 700 });
/** 设置行描述使用的字体 */
const DESC_FONT = Font.defaults({ size: 12 });

export interface SettingPageProps extends IGameUIPropsBase, DefaultProps {
    // 当前界面显示的设置系统
    readonly system: ISettingSystem;
}

/** 设置界面组件的 props 声明 */
const settingPageProps = {
    props: ['controller', 'instance', 'state', 'system']
} satisfies SetupComponentOptions<SettingPageProps>;

/** 通用设置界面，左栏切换分组，右栏平铺当前分组的设置行 */
export const SettingPage = defineComponent<SettingPageProps>(props => {
    // 分组列表的显示项，第一项为分组 id，第二项为分组名称
    const groupItems: [string, string][] = Array.from(
        props.system.iterateGroups()
    ).map(([id, group]) => [id, group.name]);
    // 当前选中的分组 id，默认取第一个分组
    const selectedGroup = ref<string>(
        groupItems.length > 0 ? groupItems[0][0] : ''
    );

    // 切换当前选中的分组
    const selectGroup = (id: string): void => {
        selectedGroup.value = id;
    };

    // 关闭界面，关闭文本由 ListPage 内置渲染
    const exit = (): void => {
        props.controller.close(props.instance);
    };

    // 复用每个设置项对应的描述排版器，避免每次重渲染重复创建
    const descTyperMap = new WeakMap<ISettingItem, TextContentTyper>();
    const getDescTyper = (item: ISettingItem): TextContentTyper => {
        let typer = descTyperMap.get(item);
        if (!typer) {
            typer = markRaw(
                new TextContentTyper({
                    font: DESC_FONT,
                    fillStyle: '#cccccc'
                })
            );
            descTyperMap.set(item, typer);
        }
        return typer;
    };

    // 渲染单个设置行，包含名称、描述、控件与底部分隔线
    const renderRow = (item: ISettingItem, index: number) => {
        const rowTop = index * (ROW_HEIGHT + ROW_GAP);
        const rowLoc: ElementLocator = [0, rowTop, ROW_WIDTH, ROW_HEIGHT];
        const nameLoc: ElementLocator = [ROW_TEXT_LEFT, TITLE_TOP];
        const descriptionLoc: ElementLocator = [ROW_TEXT_LEFT, DESCRIPTION_TOP];
        const control = item.getSettingComponent({
            setting: item,
            controller: props.controller
        });
        const typer = getDescTyper(item);
        return (
            <container key={item.id} loc={rowLoc} nocache>
                <text
                    text={item.name}
                    loc={nameLoc}
                    font={TITLE_FONT}
                    fillStyle="#ffffff"
                    noevent
                />
                <TextContent
                    text={item.description}
                    loc={descriptionLoc}
                    width={ROW_TEXT_WIDTH}
                    typer={typer}
                    autoHeight
                    noevent
                />
                {/* 行内右侧的固定控件区，显式传入内部尺寸以防子控件溢界 */}
                <container loc={CONTROL_AREA_LOC} nocache>
                    <control.component
                        {...control.props}
                        loc={CONTROL_INNER_LOC}
                        setting={item}
                        controller={props.controller}
                    />
                </container>
                <g-line
                    line={[
                        ROW_TEXT_LEFT,
                        ROW_HEIGHT - 1,
                        ROW_WIDTH - 4,
                        ROW_HEIGHT - 1
                    ]}
                    strokeStyle="rgba(255, 255, 255, 0.14)"
                    lineWidth={1}
                    noevent
                />
            </container>
        );
    };

    // 渲染指定分组的设置行，作为 ListPage 默认插槽的内容
    const renderGroup = (key: string) => {
        const group = props.system.getGroup(key);
        if (!group) return [];
        return (
            <Scroll key={key} loc={CONTENT_SCROLL_LOC} padEnd={16}>
                {group.items.map(renderRow)}
            </Scroll>
        );
    };

    // 渲染整个页面，空系统时只渲染一个空滚动区占位
    const renderPage = () => {
        if (groupItems.length === 0) {
            return <Scroll loc={CONTENT_SCROLL_LOC} />;
        }
        return (
            <ListPage
                loc={FULL_LOC}
                basis={GROUP_BASIS}
                list={groupItems}
                selected={selectedGroup.value}
                lineHeight={GROUP_ROW_HEIGHT}
                font={GROUP_FONT}
                close
                closeLoc={CLOSE_LOC}
                onUpdate={selectGroup}
                onClose={exit}
            >
                {{ default: renderGroup }}
            </ListPage>
        );
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', exit);

    return () => renderPage();
}, settingPageProps);

/** @see {@link SettingPage} */
export const SettingPageUI = new GameUI('setting-page', SettingPage);
