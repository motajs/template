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
import { MAIN_HEIGHT, MAIN_WIDTH } from '@/client/uiConstant';
import { viewport } from '@/client/viewport';
import { DefaultProps } from '@motajs/render-vue';

/** 界面左侧的内边距 */
const LEFT_PAD = 12;
/** 页面顶部的内边距 */
const TOP_PAD = 16;
/** 左侧分组列表的宽度 */
const GROUP_WIDTH = 128;
/** 左侧分组列表占整个界面的宽度比例，交给 ListPage 决定列表区宽度 */
const GROUP_BASIS = GROUP_WIDTH / MAIN_WIDTH;
/** 左侧每一行分组的高度 */
const GROUP_ROW_HEIGHT = 28;
/** 单个设置行的高度，需容纳三行描述及双排滑条控件 */
const ROW_HEIGHT = 80;
/** 设置行之间的纵向间隔 */
const ROW_GAP = 8;
/** 设置行右侧控件区的宽度 */
const CONTROL_WIDTH = 172;
/** 设置行右侧控件区的高度 */
const CONTROL_HEIGHT = 54;
/** 设置行内文本的起始横坐标 */
const ROW_TEXT_LEFT = 8;
/** 设置行内标题的纵坐标 */
const TITLE_TOP = 6;
/** 设置行内描述文本的纵坐标 */
const DESCRIPTION_TOP = 26;
/** 设置行内控件区的纵坐标 */
const CONTROL_TOP = 14;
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

    // 按当前横竖屏计算内容区尺寸，竖屏时 ListPage 切换为顶部横向滚动标签栏
    const topBarHeight = 48;
    const getLayoutMetrics = () => {
        const portrait = viewport.isPortrait.value;
        const contentW = portrait
            ? viewport.width.value
            : MAIN_WIDTH - GROUP_WIDTH;
        const contentH = portrait
            ? viewport.height.value - topBarHeight
            : MAIN_HEIGHT;
        const scrollW = contentW - LEFT_PAD * 2;
        const scrollH = contentH - TOP_PAD * 2;
        const rowW = scrollW - 14;
        const controlW = portrait ? 156 : CONTROL_WIDTH;
        const textW = Math.max(120, rowW - ROW_TEXT_LEFT - controlW - 12);
        return {
            portrait,
            scrollLoc: [LEFT_PAD, TOP_PAD, scrollW, scrollH] as ElementLocator,
            rowW,
            controlW,
            textW,
            controlAreaLoc: [
                rowW - controlW - 4,
                CONTROL_TOP,
                controlW,
                CONTROL_HEIGHT
            ] as ElementLocator,
            controlInnerLoc: [0, 0, controlW, CONTROL_HEIGHT] as ElementLocator
        };
    };

    // 渲染单个设置行，包含名称、描述、控件与底部分隔线
    const renderRow = (item: ISettingItem, index: number) => {
        const metrics = getLayoutMetrics();
        const rowTop = index * (ROW_HEIGHT + ROW_GAP);
        const rowLoc: ElementLocator = [0, rowTop, metrics.rowW, ROW_HEIGHT];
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
                    width={metrics.textW}
                    typer={typer}
                    autoHeight
                    noevent
                />
                {/* 行内右侧的固定控件区，显式传入内部尺寸以防子控件溢界 */}
                <container loc={metrics.controlAreaLoc} nocache>
                    <control.component
                        {...control.props}
                        loc={
                            metrics.portrait
                                ? metrics.controlInnerLoc
                                : CONTROL_INNER_LOC
                        }
                        setting={item}
                        controller={props.controller}
                    />
                </container>
                <g-line
                    line={[
                        ROW_TEXT_LEFT,
                        ROW_HEIGHT - 1,
                        metrics.rowW - 4,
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
        const metrics = getLayoutMetrics();
        return (
            <Scroll key={key} loc={metrics.scrollLoc} padEnd={16}>
                {group.items.map(renderRow)}
            </Scroll>
        );
    };

    // 渲染整个页面，空系统时只渲染一个空滚动区占位
    const renderPage = () => {
        const metrics = getLayoutMetrics();
        if (groupItems.length === 0) {
            return <Scroll loc={metrics.scrollLoc} />;
        }
        return (
            <ListPage
                loc={viewport.fullLoc.value}
                basis={GROUP_BASIS}
                topBar={metrics.portrait}
                topBarHeight={topBarHeight}
                list={groupItems}
                selected={selectedGroup.value}
                lineHeight={GROUP_ROW_HEIGHT}
                font={GROUP_FONT}
                close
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
