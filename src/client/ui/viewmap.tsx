import {
    ElementLocator,
    IActionEvent,
    IActionEventBase,
    IWheelEvent,
    MotaOffscreenCanvas2D,
    Font
} from '@motajs/render';
import { BaseProps } from '@motajs/render-vue';
import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import {
    computed,
    defineComponent,
    onMounted,
    onUnmounted,
    ref,
    shallowRef,
    watch
} from 'vue';
import {
    IClientBase,
    IGameUIPropsBase,
    IMapTextManager,
    ListSelector,
    MapText,
    MapTextManager,
    Tip,
    TipExpose,
    useKey
} from '@user/client-base';
import { clamp, mean } from 'lodash-es';
import { calculateStatisticsOne, StatisticsDataOneFloor } from './statistics';
import {
    BOTTOM_TOOLBAR_HEIGHT,
    ENABLE_RIGHT_STATUS_BAR,
    getViewportFullLoc,
    HALF_MAP_HEIGHT,
    HALF_MAP_WIDTH,
    HALF_STATUS_WIDTH,
    MAIN_HEIGHT,
    MAP_HEIGHT,
    MAP_WIDTH,
    RIGHT_STATUS_POS,
    STATUS_BAR_HEIGHT,
    STATUS_BAR_WIDTH,
    TOP_STATUS_BAR_HEIGHT,
    viewport
} from '@/client';
import {
    formatNumber,
    SETTING_DISPLAY_CRITICAL,
    SETTING_DISPLAY_ENEMY_DAMAGE,
    SETTING_DISPLAY_EXTRA_DAMAGE,
    SETTING_DISPLAY_ITEM_DETAIL
} from '@/client/misc';
import {
    ExtraDamageDisplayMode,
    hasBookOrExempt,
    renderFloorDamageToTextManager
} from '@/client/hook/damage';
import { createFloorEnemyContext } from '@/data/enemy';
import {
    checkCanFlyFrom,
    checkCanFlyTo,
    flyToFloor,
    getFlyableFloors,
    getViewableFloors
} from '@/data/hero';
import { IEnemyAttr, IHeroAttr } from '@user/data-common';
import { IEnemyContext } from '@user/data-system';
import { BookUI } from './book';

/** 顶部与底部渐变操作栏高度 */
const BAR_HEIGHT = 64;
/** 左侧楼层列表纵坐标 */
const LEFT_LIST_Y = 140;
/** 左侧楼层列表高度（上下各预留 140px 放置标题、上下移按钮与退出） */
const LEFT_LIST_HEIGHT = STATUS_BAR_HEIGHT - 280;
/** 左侧楼层列表定位 */
const LEFT_LIST_LOC: ElementLocator = [
    8,
    LEFT_LIST_Y,
    STATUS_BAR_WIDTH - 24,
    LEFT_LIST_HEIGHT
];
/** 右侧信息栏分割线纵坐标 */
const RIGHT_DIVIDER_Y = 292;
/** 右侧信息栏底部按钮区域高度 */
const RIGHT_REST_HEIGHT = STATUS_BAR_HEIGHT - RIGHT_DIVIDER_Y;
/** 右侧信息栏按钮纵向间距 */
const RIGHT_COL = RIGHT_REST_HEIGHT / 4;
/** 右侧怪物手册按钮位置 */
const RIGHT_LOC_1: ElementLocator = [
    HALF_STATUS_WIDTH,
    RIGHT_COL * 1 + RIGHT_DIVIDER_Y
];
/** 右侧传送按钮位置 */
const RIGHT_LOC_2: ElementLocator = [
    HALF_STATUS_WIDTH,
    RIGHT_COL * 2 + RIGHT_DIVIDER_Y
];
/** 右侧重置视角按钮位置 */
const RIGHT_LOC_3: ElementLocator = [
    HALF_STATUS_WIDTH,
    RIGHT_COL * 3 + RIGHT_DIVIDER_Y
];
/** 右侧提示字体 */
const rightFont = new Font(Font.defaultFamily, 15);
/** 竖屏顶部标题字体 */
const portraitTitleFont = new Font(Font.defaultFamily, 15, void 0, 700);
/** 竖屏操作按钮字体 */
const portraitActionFont = new Font(Font.defaultFamily, 14);
/** 竖屏楼层统计摘要字体 */
const portraitStatsFont = new Font(Font.defaultFamily, 11);

export interface ViewMapProps extends IGameUIPropsBase, BaseProps {
    loc: ElementLocator;
    floorId?: string;
    /** 界面模式：`view` 浏览地图，`fly` 常规/平面楼层传送 */
    mode?: 'view' | 'fly';
}

const viewMapProps = {
    props: ['loc', 'floorId', 'mode', 'controller', 'instance', 'state']
} satisfies SetupComponentOptions<ViewMapProps>;

export const ViewMap = defineComponent<ViewMapProps>(props => {
    const renderer = props.state.expandMapRenderer;
    const isFlyMode = props.mode === 'fly';

    const viewableFloor = shallowRef<[string, string][]>(
        isFlyMode
            ? getFlyableFloors(props.state)
            : getViewableFloors(props.state)
    );

    const tip = ref<TipExpose>();
    const statistics = shallowRef<StatisticsDataOneFloor>();
    const previewContext = shallowRef<IEnemyContext<
        IEnemyAttr,
        IHeroAttr
    > | null>(null);
    const previewTextManager = shallowRef<IMapTextManager>(
        new MapTextManager(renderer)
    );
    const showDamage = ref(true);

    const initialFloor =
        props.floorId ??
        props.state.hero.location.floorId ??
        viewableFloor.value[0]?.[0] ??
        '';
    const now = ref<string>(initialFloor);

    const floorId = computed(() => now.value);
    const currentFloorTitle = computed(() => {
        const hit = viewableFloor.value.find(([id]) => id === now.value);
        if (hit) return hit[1];
        const map = props.state.maps.getMap(now.value);
        return map ? map.title : now.value;
    });

    const toggleShowDamage = () => {
        showDamage.value = !showDamage.value;
        refreshPreviewText();
        tip.value?.drawTip(
            showDamage.value ? '已开启浏览显伤 [V]' : '已关闭浏览显伤 [V]'
        );
    };

    //#region 按键实现

    const key = useKey(props.state.hotkey.system)!;
    if (isFlyMode) {
        key.implement('@ui/fly-next', () => changeFloor(1));
        key.implement('@ui/fly-prev', () => changeFloor(-1));
        key.implement('@ui/fly-next-10', () => changeFloor(10));
        key.implement('@ui/fly-prev-10', () => changeFloor(-10));
        key.implement('@common/confirm', () => void fly());
        // 楼传界面再次按 G 关闭楼传，不触发传送
        key.implement('@ui/fly', () => close());
    } else {
        key.implement('@ui/view-map-next', () => changeFloor(1));
        key.implement('@ui/view-map-prev', () => changeFloor(-1));
        key.implement('@ui/view-map-next-10', () => changeFloor(10));
        key.implement('@ui/view-map-prev-10', () => changeFloor(-10));
        key.implement('@ui/view-map-fly', () => void fly());
        key.implement('@common/confirm', () => close());
    }
    key.implement('@ui/view-map-book', () => openBook());
    key.implement('@ui/view-map-reset', () => resetCamera());
    key.implement('@ui/view-map-damage', toggleShowDamage);
    key.implement('@common/exit', () => props.controller.close(props.instance));

    //#region 功能函数

    const close = () => {
        props.controller.close(props.instance);
    };

    const format = (num?: number) => {
        return formatNumber(num ?? 0, 6);
    };

    const currentIndex = computed(() =>
        viewableFloor.value.findIndex(([id]) => id === now.value)
    );
    const isAtBottom = computed(
        () => viewableFloor.value.length <= 1 || currentIndex.value <= 0
    );
    const isAtTop = computed(
        () =>
            viewableFloor.value.length <= 1 ||
            currentIndex.value >= viewableFloor.value.length - 1
    );

    const BOUNDARY_SOUND_COOLDOWN = 150;
    let lastBoundarySoundTime = 0;

    const notifyFloorBoundary = (isUpper: boolean) => {
        const nowTime = Date.now();
        if (nowTime - lastBoundarySoundTime >= BOUNDARY_SOUND_COOLDOWN) {
            lastBoundarySoundTime = nowTime;
            props.state.soundPlayer.play('error.opus');
        }
        const label = isFlyMode ? '可传送' : '可浏览';
        tip.value?.drawTip(
            isUpper ? `已是最高${label}楼层` : `已是最低${label}楼层`
        );
    };

    const changeFloor = (delta: number) => {
        if (delta === 0) return;
        const list = viewableFloor.value;
        if (list.length === 0) {
            notifyFloorBoundary(delta > 0);
            return;
        }
        const idx = currentIndex.value;
        const base = idx === -1 ? 0 : idx;
        const target = clamp(base + delta, 0, list.length - 1);
        if (target === base) {
            notifyFloorBoundary(delta > 0);
            return;
        }
        now.value = list[target][0];
    };

    const openBook = () => {
        if (!hasBookOrExempt(props.state)) {
            props.state.soundPlayer.play('error.opus');
            tip.value?.drawTip('你没有怪物手册！');
            return;
        }
        props.controller.open(BookUI, {
            context: previewContext.value ?? props.state.enemyContext
        });
    };

    const fly = async () => {
        const id = now.value;
        if (!id) return;
        const fromCheck = checkCanFlyFrom(props.state);
        if (!fromCheck.ok) {
            props.state.soundPlayer.play('error.opus');
            tip.value?.drawTip(fromCheck.reason ?? '当前无法传送！');
            return;
        }
        const toCheck = checkCanFlyTo(props.state, id);
        if (!toCheck.ok) {
            props.state.soundPlayer.play('error.opus');
            const map = props.state.maps.getMap(id);
            const fallback = `无法飞往${map ? map.title : id}`;
            tip.value?.drawTip(toCheck.reason ?? fallback);
            return;
        }
        // 先关闭楼传界面再执行切层，确保目标楼层的 firstArrive/eachArrive 弹窗或选项直接展示在游戏画面上
        props.state.soundPlayer.play('centerFly.opus');
        props.controller.close(props.instance);
        await flyToFloor(props.state, id);
    };

    const resetCamera = () => {
        renderer.transform.reset();
    };

    //#region 渐变渲染

    const topAlpha = ref(0.7);
    const bottomAlpha = ref(0.7);

    let topGradient: CanvasGradient | null = null;
    let bottomGradient: CanvasGradient | null = null;

    const getTopGradient = (ctx: CanvasRenderingContext2D) => {
        if (topGradient) return topGradient;
        topGradient = ctx.createLinearGradient(0, 0, 0, 64);
        topGradient.addColorStop(0, 'rgba(0,0,0,1)');
        topGradient.addColorStop(0.75, 'rgba(0,0,0,0.5)');
        topGradient.addColorStop(1, 'rgba(0,0,0,0)');
        return topGradient;
    };

    const getBottomGradient = (ctx: CanvasRenderingContext2D) => {
        if (bottomGradient) return bottomGradient;
        bottomGradient = ctx.createLinearGradient(0, 64, 0, 0);
        bottomGradient.addColorStop(0, 'rgba(0,0,0,1)');
        bottomGradient.addColorStop(0.75, 'rgba(0,0,0,0.5)');
        bottomGradient.addColorStop(1, 'rgba(0,0,0,0)');
        return bottomGradient;
    };

    const renderTop = (canvas: MotaOffscreenCanvas2D) => {
        const ctx = canvas.ctx;
        ctx.fillStyle = getTopGradient(ctx);
        ctx.fillRect(0, 0, MAP_WIDTH, 64);
    };

    const renderBottom = (canvas: MotaOffscreenCanvas2D) => {
        const ctx = canvas.ctx;
        ctx.fillStyle = getBottomGradient(ctx);
        ctx.fillRect(0, 0, MAP_WIDTH, BAR_HEIGHT);
    };

    const enterTop = () => (topAlpha.value = 0.9);
    const enterBottom = () => (bottomAlpha.value = 0.9);
    const leaveTop = () => (topAlpha.value = 0.7);
    const leaveBottom = () => (bottomAlpha.value = 0.7);

    //#region 地图渲染

    /**
     * 刷新当前预览楼层的全量显伤（含伤害+后缀、临界、地图伤害与宝石血瓶属性），并响应 [V] 显伤开关
     */
    const refreshPreviewText = () => {
        const manager = new MapTextManager(renderer);
        const map = props.state.maps.getMap(now.value);
        const ctx = previewContext.value;
        if (showDamage.value && map && ctx) {
            const settings = props.state.mainSettings;
            renderFloorDamageToTextManager({
                state: props.state,
                map,
                context: ctx,
                renderer,
                textManager: manager,
                showEnemyDamage:
                    settings
                        .getSetting(SETTING_DISPLAY_ENEMY_DAMAGE)
                        ?.getValue() !== false,
                showCritical:
                    settings
                        .getSetting(SETTING_DISPLAY_CRITICAL)
                        ?.getValue() !== false,
                showExtraDamage:
                    (settings
                        .getSetting(SETTING_DISPLAY_EXTRA_DAMAGE)
                        ?.getValue() as ExtraDamageDisplayMode | undefined) ??
                    ExtraDamageDisplayMode.WithTypeLabel,
                showItemDetail:
                    settings
                        .getSetting(SETTING_DISPLAY_ITEM_DETAIL)
                        ?.getValue() !== false
            });
        }
        previewTextManager.value = manager;
    };

    const renderLayer = (id: string) => {
        const map = props.state.maps.getMap(id);
        renderer.setGameMap(map);
        renderer.transform.reset();
        statistics.value = calculateStatisticsOne(props.state, id);

        if (!map) {
            previewContext.value = null;
            refreshPreviewText();
            return;
        }
        if (id === props.state.hero.location.floorId) {
            previewContext.value = props.state.enemyContext;
        } else {
            previewContext.value = createFloorEnemyContext(props.state, id);
        }
        refreshPreviewText();
    };

    const MIN_CAMERA_SCALE = 0.25;
    const MAX_CAMERA_SCALE = 4;

    const moveCamera = (dx: number, dy: number) => {
        const { renderWidth, renderHeight } = renderer;
        if (renderWidth <= 0 || renderHeight <= 0) return;
        // renderer.transform 使用 WebGL2 NDC（[-1, 1]，Y 轴向上），需先将像素增量换算为 NDC 增量
        const ndcDx = (2 * dx) / renderWidth;
        const ndcDy = (-2 * dy) / renderHeight;
        renderer.transform.translate(
            ndcDx / renderer.transform.scaleX,
            ndcDy / renderer.transform.scaleY
        );
    };

    const scaleCamera = (scale: number, x: number, y: number) => {
        const { renderWidth, renderHeight } = renderer;
        if (renderWidth <= 0 || renderHeight <= 0) return;
        const currScale = renderer.transform.scaleX;
        const nextScale = clamp(
            currScale * scale,
            MIN_CAMERA_SCALE,
            MAX_CAMERA_SCALE
        );
        const factor = nextScale / currScale;
        if (Math.abs(factor - 1) < 1e-4) return;
        const ndcX = (2 * x) / renderWidth - 1;
        const ndcY = 1 - (2 * y) / renderHeight;
        const [cx, cy] = renderer.transform.untransformed(ndcX, ndcY);
        renderer.transform.translate(cx, cy);
        renderer.transform.scale(factor);
        renderer.transform.translate(-cx, -cy);
    };

    //#region 事件监听

    const clickTop = (ev: IActionEvent) => {
        const col = MAP_WIDTH / 3;
        if (ev.offsetX < col) {
            toggleShowDamage();
        } else if (ev.offsetX < col * 2) {
            changeFloor(1);
        } else {
            resetCamera();
        }
    };

    const clickBottom = (ev: IActionEvent) => {
        const col = MAP_WIDTH / 3;
        if (ev.offsetX < col) {
            openBook();
        } else if (ev.offsetX < col * 2) {
            changeFloor(-1);
        } else {
            fly();
        }
    };

    //#region 地图交互

    let mouseDown = false;
    let moved = false;
    let scaled = false;
    let lastMoveX = 0;
    let lastMoveY = 0;
    let lastDis = 0;
    let movement = 0;

    const touches = new Map<number, IActionEvent>();

    const downMap = (ev: IActionEvent) => {
        moved = false;
        lastMoveX = ev.offsetX;
        lastMoveY = ev.offsetY;
        movement = 0;

        if (ev.touch) {
            touches.set(ev.identifier, ev);
            if (touches.size >= 2) {
                const [touch1, touch2] = touches.values();
                lastDis = Math.hypot(
                    touch1.offsetX - touch2.offsetX,
                    touch1.offsetY - touch2.offsetY
                );
            }
        } else {
            mouseDown = true;
        }
    };

    const upMap = (ev: IActionEvent) => {
        if (ev.touch) {
            touches.delete(ev.identifier);
        } else {
            mouseDown = false;
        }
        if (touches.size === 0) {
            scaled = false;
        }
    };

    const move = (ev: IActionEvent) => {
        if (moved) {
            const dx = ev.offsetX - lastMoveX;
            const dy = ev.offsetY - lastMoveY;
            movement += Math.hypot(dx, dy);
            moveCamera(dx, dy);
        }
        moved = true;
        lastMoveX = ev.offsetX;
        lastMoveY = ev.offsetY;
    };

    const moveMap = (ev: IActionEvent) => {
        if (ev.touch) {
            if (touches.size === 0) return;
            touches.set(ev.identifier, ev);
            if (touches.size === 1) {
                // 移动
                if (scaled) return;
                move(ev);
            } else {
                // 双指缩放
                const [touch1, touch2] = touches.values();
                const cx = mean([touch1.offsetX, touch2.offsetX]);
                const cy = mean([touch1.offsetY, touch2.offsetY]);
                const dis = Math.hypot(
                    touch1.offsetX - touch2.offsetX,
                    touch1.offsetY - touch2.offsetY
                );
                if (!scaled) {
                    scaled = true;
                    lastDis = dis;
                    return;
                }
                const scale = dis / lastDis;
                lastDis = dis;
                if (!isFinite(scale) || scale === 0) return;
                scaleCamera(scale, cx, cy);
            }
        } else {
            if (mouseDown) {
                move(ev);
            }
        }
    };

    const leaveMap = (ev: IActionEventBase) => {
        if (ev.touch) {
            touches.delete(ev.identifier);
        } else {
            mouseDown = false;
        }
    };

    const wheelMap = (ev: IWheelEvent) => {
        if (ev.altKey) {
            const scale = ev.wheelY < 0 ? 1.1 : 0.9;
            scaleCamera(scale, ev.offsetX, ev.offsetY);
        } else if (ev.ctrlKey) {
            changeFloor(-Math.sign(ev.wheelY) * 10);
        } else {
            changeFloor(-Math.sign(ev.wheelY));
        }
    };

    const clickMap = (ev: IActionEvent) => {
        if (movement > 5) return;
        const trigger = () => {
            if (isFlyMode) {
                void fly();
            } else {
                close();
            }
        };
        if (ev.touch) {
            if (touches.size === 0) {
                trigger();
            }
        } else {
            trigger();
        }
    };

    onMounted(() => {
        renderLayer(floorId.value);
    });

    onUnmounted(() => {
        renderer.setGameMap(null);
        renderer.transform.reset();
    });

    watch(floorId, value => {
        renderLayer(value);
    });

    //#region 组件树

    const renderPortrait = () => {
        const fullLoc = viewport.fullLoc.value;
        const stat = statistics.value;
        return (
            <container loc={fullLoc} nocache>
                <g-rect fillStyle="black" fill loc={fullLoc} />
                <g-rect stroke zIndex={100} loc={fullLoc} noevent />
                <container
                    loc={[0, 0, MAP_WIDTH, TOP_STATUS_BAR_HEIGHT]}
                    nocache
                >
                    <text
                        text={currentFloorTitle.value}
                        font={portraitTitleFont}
                        loc={[12, 24]}
                        anc={[0, 0.5]}
                    />
                    <text
                        text={showDamage.value ? '隐藏显伤' : '显示显伤'}
                        font={portraitActionFont}
                        fillStyle="#aaddff"
                        loc={[296, 24]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={toggleShowDamage}
                    />
                    <text
                        text="重置视角"
                        font={portraitActionFont}
                        fillStyle="#ffdd88"
                        loc={[404, 24]}
                        anc={[1, 0.5]}
                        cursor="pointer"
                        onClick={resetCamera}
                    />
                    <g-line
                        line={[8, 48, MAP_WIDTH - 8, 48]}
                        strokeStyle="rgba(255, 255, 255, 0.22)"
                        lineWidth={1}
                    />
                    <g-rectr
                        loc={[8, 57, 52, 34]}
                        circle={[6]}
                        fill
                        stroke
                        fillStyle={
                            isAtBottom.value
                                ? 'rgba(255, 255, 255, 0.03)'
                                : 'rgba(255, 255, 255, 0.08)'
                        }
                        strokeStyle={
                            isAtBottom.value
                                ? 'rgba(255, 255, 255, 0.12)'
                                : 'rgba(255, 255, 255, 0.28)'
                        }
                        lineWidth={1}
                        cursor="pointer"
                        onClick={() => changeFloor(-10)}
                    />
                    <text
                        text="<<10"
                        font={portraitActionFont}
                        fillStyle={isAtBottom.value ? '#666666' : '#ffffff'}
                        loc={[34, 74]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                    <g-rectr
                        loc={[68, 57, 52, 34]}
                        circle={[6]}
                        fill
                        stroke
                        fillStyle={
                            isAtBottom.value
                                ? 'rgba(255, 255, 255, 0.03)'
                                : 'rgba(255, 255, 255, 0.08)'
                        }
                        strokeStyle={
                            isAtBottom.value
                                ? 'rgba(255, 255, 255, 0.12)'
                                : 'rgba(255, 255, 255, 0.28)'
                        }
                        lineWidth={1}
                        cursor="pointer"
                        onClick={() => changeFloor(-1)}
                    />
                    <text
                        text="<1"
                        font={portraitActionFont}
                        fillStyle={isAtBottom.value ? '#666666' : '#ffffff'}
                        loc={[94, 74]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                    <g-rectr
                        loc={[128, 57, 52, 34]}
                        circle={[6]}
                        fill
                        stroke
                        fillStyle={
                            isAtTop.value
                                ? 'rgba(255, 255, 255, 0.03)'
                                : 'rgba(255, 255, 255, 0.08)'
                        }
                        strokeStyle={
                            isAtTop.value
                                ? 'rgba(255, 255, 255, 0.12)'
                                : 'rgba(255, 255, 255, 0.28)'
                        }
                        lineWidth={1}
                        cursor="pointer"
                        onClick={() => changeFloor(1)}
                    />
                    <text
                        text="1>"
                        font={portraitActionFont}
                        fillStyle={isAtTop.value ? '#666666' : '#ffffff'}
                        loc={[154, 74]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                    <g-rectr
                        loc={[188, 57, 52, 34]}
                        circle={[6]}
                        fill
                        stroke
                        fillStyle={
                            isAtTop.value
                                ? 'rgba(255, 255, 255, 0.03)'
                                : 'rgba(255, 255, 255, 0.08)'
                        }
                        strokeStyle={
                            isAtTop.value
                                ? 'rgba(255, 255, 255, 0.12)'
                                : 'rgba(255, 255, 255, 0.28)'
                        }
                        lineWidth={1}
                        cursor="pointer"
                        onClick={() => changeFloor(10)}
                    />
                    <text
                        text="10>>"
                        font={portraitActionFont}
                        fillStyle={isAtTop.value ? '#666666' : '#ffffff'}
                        loc={[214, 74]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                    <g-line
                        line={[252, 60, 252, 88]}
                        strokeStyle="rgba(255, 255, 255, 0.22)"
                        lineWidth={1}
                    />
                    <text
                        text="- 缩小"
                        font={portraitActionFont}
                        loc={[298, 74]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={() =>
                            scaleCamera(0.85, HALF_MAP_WIDTH, HALF_MAP_HEIGHT)
                        }
                    />
                    <text
                        text="+ 放大"
                        font={portraitActionFont}
                        loc={[372, 74]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={() =>
                            scaleCamera(1.18, HALF_MAP_WIDTH, HALF_MAP_HEIGHT)
                        }
                    />
                    <g-line
                        line={[8, 100, MAP_WIDTH - 8, 100]}
                        strokeStyle="rgba(255, 255, 255, 0.18)"
                        lineWidth={1}
                    />
                    <text
                        text={`怪物：${stat?.enemyCount ?? 0}`}
                        font={portraitStatsFont}
                        fillStyle="#dddddd"
                        loc={[16, 122]}
                        anc={[0, 0.5]}
                        noevent
                    />
                    <text
                        text={`血瓶：${stat?.potionCount ?? 0} (+${format(stat?.potionValue)})`}
                        font={portraitStatsFont}
                        fillStyle="#dddddd"
                        loc={[140, 122]}
                        anc={[0, 0.5]}
                        noevent
                    />
                    <text
                        text={`宝石：${stat?.gemCount ?? 0}`}
                        font={portraitStatsFont}
                        fillStyle="#dddddd"
                        loc={[312, 122]}
                        anc={[0, 0.5]}
                        noevent
                    />
                    <text
                        text={`攻击：+${format(stat?.atkValue)}`}
                        font={portraitStatsFont}
                        fillStyle="#ffbbbb"
                        loc={[16, 154]}
                        anc={[0, 0.5]}
                        noevent
                    />
                    <text
                        text={`防御：+${format(stat?.defValue)}`}
                        font={portraitStatsFont}
                        fillStyle="#bbddff"
                        loc={[148, 154]}
                        anc={[0, 0.5]}
                        noevent
                    />
                    <text
                        text={`护盾：+${format(stat?.mdefValue)}`}
                        font={portraitStatsFont}
                        fillStyle="#bbffbb"
                        loc={[286, 154]}
                        anc={[0, 0.5]}
                        noevent
                    />
                    <g-line
                        line={[
                            0,
                            TOP_STATUS_BAR_HEIGHT,
                            MAP_WIDTH,
                            TOP_STATUS_BAR_HEIGHT
                        ]}
                        lineWidth={1}
                    />
                </container>
                <map-render
                    renderer={renderer}
                    loc={[0, TOP_STATUS_BAR_HEIGHT, MAP_WIDTH, MAP_HEIGHT]}
                    onDown={downMap}
                    onMove={moveMap}
                    onUp={upMap}
                    onLeave={leaveMap}
                    onWheel={wheelMap}
                    onClick={clickMap}
                >
                    <MapText
                        loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                        manager={previewTextManager.value}
                        renderer={renderer}
                    />
                </map-render>
                <Tip
                    ref={tip}
                    zIndex={40}
                    loc={[8, TOP_STATUS_BAR_HEIGHT + 8, 220, 32]}
                    pad={[12, 6]}
                    corner={16}
                />
                <container
                    loc={[
                        0,
                        TOP_STATUS_BAR_HEIGHT + MAP_HEIGHT,
                        MAP_WIDTH,
                        BOTTOM_TOOLBAR_HEIGHT
                    ]}
                    nocache
                >
                    <g-line line={[0, 0, MAP_WIDTH, 0]} lineWidth={1} />
                    <text
                        text="单指拖动地图  |  双指缩放地图  |  点击按钮切换楼层"
                        font={portraitStatsFont}
                        fillStyle="#aaaaaa"
                        loc={[HALF_MAP_WIDTH, 26]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                    <g-rectr
                        loc={[16, 54, 118, 46]}
                        circle={[8]}
                        fill
                        stroke
                        fillStyle="rgba(255, 255, 255, 0.08)"
                        strokeStyle="rgba(255, 255, 255, 0.25)"
                        lineWidth={1}
                        cursor="pointer"
                        onClick={openBook}
                    />
                    <text
                        text="怪物手册"
                        font={portraitActionFont}
                        loc={[75, 77]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                    <g-rectr
                        loc={[149, 54, 118, 46]}
                        circle={[8]}
                        fill
                        stroke
                        fillStyle="rgba(255, 215, 0, 0.14)"
                        strokeStyle="gold"
                        lineWidth={1}
                        cursor="pointer"
                        onClick={fly}
                    />
                    <text
                        text="传送至此"
                        font={portraitActionFont}
                        fillStyle="#ffdd88"
                        loc={[208, 77]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                    <g-rectr
                        loc={[282, 54, 118, 46]}
                        circle={[8]}
                        fill
                        stroke
                        fillStyle="rgba(255, 120, 120, 0.12)"
                        strokeStyle="rgba(255, 160, 160, 0.45)"
                        lineWidth={1}
                        cursor="pointer"
                        onClick={close}
                    />
                    <text
                        text="退出"
                        font={portraitActionFont}
                        fillStyle="#ffcccc"
                        loc={[341, 77]}
                        anc={[0.5, 0.5]}
                        noevent
                    />
                </container>
            </container>
        );
    };

    const renderLandscape = () => {
        const fullLoc = viewport.fullLoc.value;
        return (
            <container loc={fullLoc} nocache>
                <g-rect fillStyle="black" fill loc={fullLoc} />
                <g-rect stroke zIndex={100} loc={fullLoc} noevent />
                <g-line
                    line={[STATUS_BAR_WIDTH, 0, STATUS_BAR_WIDTH, MAIN_HEIGHT]}
                    lineWidth={1}
                />
                <g-line
                    line={[RIGHT_STATUS_POS, 0, RIGHT_STATUS_POS, MAIN_HEIGHT]}
                    lineWidth={1}
                />
                <container
                    loc={[0, 0, STATUS_BAR_WIDTH, STATUS_BAR_HEIGHT]}
                    nocache
                >
                    <text
                        text={currentFloorTitle.value}
                        loc={[HALF_STATUS_WIDTH, 24]}
                        anc={[0.5, 0.5]}
                    />
                    <g-line
                        line={[48, 40, STATUS_BAR_WIDTH - 48, 40]}
                        lineWidth={1}
                    />
                    <text
                        text="「 上移十层 」"
                        fillStyle={isAtTop.value ? '#666666' : '#ffffff'}
                        loc={[HALF_STATUS_WIDTH, 70]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={() => changeFloor(10)}
                    />
                    <text
                        text="「 上移一层 」"
                        fillStyle={isAtTop.value ? '#666666' : '#ffffff'}
                        loc={[HALF_STATUS_WIDTH, 110]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={() => changeFloor(1)}
                    />
                    <ListSelector
                        loc={LEFT_LIST_LOC}
                        list={viewableFloor.value}
                        v-model:now={now.value}
                        alignRight
                        reverse
                    />
                    <text
                        text="「 下移一层 」"
                        fillStyle={isAtBottom.value ? '#666666' : '#ffffff'}
                        loc={[HALF_STATUS_WIDTH, STATUS_BAR_HEIGHT - 110]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={() => changeFloor(-1)}
                    />
                    <text
                        text="「 下移十层 」"
                        fillStyle={isAtBottom.value ? '#666666' : '#ffffff'}
                        loc={[HALF_STATUS_WIDTH, STATUS_BAR_HEIGHT - 70]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={() => changeFloor(-10)}
                    />
                    <g-line
                        line={[
                            48,
                            STATUS_BAR_HEIGHT - 40,
                            STATUS_BAR_WIDTH - 48,
                            STATUS_BAR_HEIGHT - 40
                        ]}
                        lineWidth={1}
                    />
                    <text
                        text="退出"
                        loc={[HALF_STATUS_WIDTH, STATUS_BAR_HEIGHT - 24]}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={close}
                    />
                </container>
                <map-render
                    renderer={renderer}
                    loc={[STATUS_BAR_WIDTH, 0, MAP_WIDTH, MAP_HEIGHT]}
                    onDown={downMap}
                    onMove={moveMap}
                    onUp={upMap}
                    onLeave={leaveMap}
                    onWheel={wheelMap}
                    onClick={clickMap}
                >
                    <MapText
                        loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                        manager={previewTextManager.value}
                        renderer={renderer}
                    />
                </map-render>
                <Tip
                    ref={tip}
                    zIndex={40}
                    loc={[STATUS_BAR_WIDTH + 8, BAR_HEIGHT + 4, 200, 32]}
                    pad={[12, 6]}
                    corner={16}
                />
                <custom
                    loc={[STATUS_BAR_WIDTH, 0, MAP_WIDTH, 64]}
                    render={renderTop}
                    alpha={topAlpha.value}
                    zIndex={10}
                    cursor="pointer"
                    onEnter={enterTop}
                    onLeave={leaveTop}
                    onClick={clickTop}
                />
                <custom
                    loc={[STATUS_BAR_WIDTH, MAP_HEIGHT - 64, MAP_WIDTH, 64]}
                    render={renderBottom}
                    alpha={bottomAlpha.value}
                    zIndex={10}
                    cursor="pointer"
                    onEnter={enterBottom}
                    onLeave={leaveBottom}
                    onClick={clickBottom}
                />
                <text
                    text={
                        showDamage.value ? '「 隐藏显伤 」' : '「 显示显伤 」'
                    }
                    loc={[32 + STATUS_BAR_WIDTH, 24]}
                    anc={[0, 0.5]}
                    zIndex={20}
                    noevent
                />
                <text
                    text="上移地图"
                    fillStyle={isAtTop.value ? '#777777' : '#ffffff'}
                    loc={[HALF_MAP_WIDTH + STATUS_BAR_WIDTH, 24]}
                    anc={[0.5, 0.5]}
                    zIndex={20}
                    noevent
                />
                <text
                    text="下移地图"
                    fillStyle={isAtBottom.value ? '#777777' : '#ffffff'}
                    loc={[HALF_MAP_WIDTH + STATUS_BAR_WIDTH, MAP_HEIGHT - 24]}
                    anc={[0.5, 0.5]}
                    zIndex={20}
                    noevent
                />
                <text
                    text="「 怪物手册 」"
                    loc={[32 + STATUS_BAR_WIDTH, MAP_HEIGHT - 24]}
                    anc={[0, 0.5]}
                    zIndex={20}
                    noevent
                />
                <text
                    text="「 传送至此 」"
                    loc={[RIGHT_STATUS_POS - 32, MAP_HEIGHT - 24]}
                    anc={[1, 0.5]}
                    zIndex={20}
                    noevent
                />
                <text
                    text="「 重置视角 」"
                    loc={[RIGHT_STATUS_POS - 32, 24]}
                    anc={[1, 0.5]}
                    zIndex={20}
                    noevent
                />
                <container
                    loc={[
                        RIGHT_STATUS_POS,
                        0,
                        STATUS_BAR_WIDTH,
                        STATUS_BAR_HEIGHT
                    ]}
                    hidden={!ENABLE_RIGHT_STATUS_BAR}
                >
                    <text
                        text="鼠标 / 单指拖动地图"
                        font={rightFont}
                        loc={[90, 24]}
                        anc={[0.5, 0.5]}
                        fillStyle="yellow"
                    />
                    <text
                        text="Alt+滚轮 / 双指缩放地图"
                        font={rightFont}
                        loc={[90, 48]}
                        anc={[0.5, 0.5]}
                        fillStyle="yellow"
                    />
                    <text
                        text="Ctrl+滚轮 / 滚轮切换地图"
                        font={rightFont}
                        loc={[90, 72]}
                        anc={[0.5, 0.5]}
                        fillStyle="yellow"
                    />
                    <g-line line={[12, 96, 168, 96]} lineWidth={1} />
                    <text
                        text={`怪物数量：${statistics.value?.enemyCount}`}
                        loc={[20, 120]}
                        anc={[0, 0.5]}
                    />
                    <text
                        text={`血瓶数量：${statistics.value?.potionCount}`}
                        loc={[20, 144]}
                        anc={[0, 0.5]}
                    />
                    <text
                        text={`宝石数量：${statistics.value?.gemCount}`}
                        loc={[20, 168]}
                        anc={[0, 0.5]}
                    />
                    <text
                        text={`血瓶数值：${format(statistics.value?.potionValue)}`}
                        loc={[20, 192]}
                        anc={[0, 0.5]}
                    />
                    <text
                        text={`攻击数值：${format(statistics.value?.atkValue)}`}
                        loc={[20, 216]}
                        anc={[0, 0.5]}
                    />
                    <text
                        text={`防御数值：${format(statistics.value?.defValue)}`}
                        loc={[20, 240]}
                        anc={[0, 0.5]}
                    />
                    <text
                        text={`智慧数值：${format(statistics.value?.mdefValue)}`}
                        loc={[20, 264]}
                        anc={[0, 0.5]}
                    />
                    <g-line line={[12, 292, 168, 292]} lineWidth={1} />
                    <text
                        text="「 怪物手册 」"
                        loc={RIGHT_LOC_1}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={openBook}
                    />
                    <text
                        text="「 传送至此 」"
                        loc={RIGHT_LOC_2}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={fly}
                    />
                    <text
                        text="「 重置视角 」"
                        loc={RIGHT_LOC_3}
                        anc={[0.5, 0.5]}
                        cursor="pointer"
                        onClick={resetCamera}
                    />
                </container>
            </container>
        );
    };

    return () =>
        viewport.isPortrait.value ? renderPortrait() : renderLandscape();
}, viewMapProps);

export const ViewMapUI = new GameUI('view-map', ViewMap);

export function openViewMap(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator = getViewportFullLoc(),
    props?: Partial<ViewMapProps>
) {
    controller.open(ViewMapUI, {
        ...props,
        loc
    });
}

/**
 * 打开楼层传送界面（复用 ViewMap 预览与平面楼传平移），入口前先校验起飞条件
 */
export function openFlyUI(
    controller: IUIController<IGameUIPropsBase>,
    state: IClientBase,
    loc: ElementLocator = getViewportFullLoc()
): boolean {
    const check = checkCanFlyFrom(state, true);
    if (!check.ok) {
        state.soundPlayer.play('error.opus');
        state.emitTip(check.reason ?? '当前无法使用楼层传送器！');
        return false;
    }
    const floors = getFlyableFloors(state);
    if (floors.length === 0) {
        state.soundPlayer.play('error.opus');
        state.emitTip('没有可传送的楼层！');
        return false;
    }
    state.soundPlayer.play('open_ui.opus');
    controller.open(ViewMapUI, {
        loc,
        mode: 'fly'
    });
    return true;
}
