import { WebLoadStarter } from '@motajs/loader';
import { ElementAnchor, ElementLocator, Font } from '@motajs/render';
import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import {
    Background,
    IGameUIPropsBase,
    Progress,
    Scroll,
    ScrollExpose,
    useKey
} from '@user/client-base';
import { IReplayArraySnapshot } from '@user/data-common';
import {
    computed,
    defineComponent,
    nextTick,
    onMounted,
    onUnmounted,
    ref
} from 'vue';
import {
    IVerifyReplayResult,
    IVerifyReplayTipEntry,
    verifyReplay
} from '@/data/replay';
import { viewport } from '../viewport';

/** 验证弹窗宽度 */
const PANEL_WIDTH = 380;
/** 折叠日志时的弹窗高度 */
const PANEL_HEIGHT_COMPACT = 210;
/** 展开 Tip 日志时的弹窗高度 */
const PANEL_HEIGHT_EXPANDED = 370;
/** Tip 日志列表最多保留条数 */
const MAX_STORED_LOGS = 2000;
/** 日志区外框与内部滚动区尺寸 */
const LOG_BOX_WIDTH = PANEL_WIDTH - 48;
const LOG_BOX_HEIGHT = 166;
const LOG_SCROLL_PAD = 6;
const LOG_LINE_HEIGHT = 19;
const LOG_SCROLL_LOC: ElementLocator = [
    LOG_SCROLL_PAD,
    LOG_SCROLL_PAD,
    LOG_BOX_WIDTH - LOG_SCROLL_PAD * 2,
    LOG_BOX_HEIGHT - LOG_SCROLL_PAD * 2
];

const TITLE_FONT = Font.defaults({ size: 18, weight: 700 });
const BODY_FONT = Font.defaults({ size: 13 });
const LOG_FONT = Font.defaults({ size: 12 });
const BTN_FONT = Font.defaults({ size: 14 });
const PANEL_ANC: ElementAnchor = [0.5, 0.5];

export interface IReplayVerifyProps extends IGameUIPropsBase {
    /** 待验证的录像二进制快照 */
    readonly route: IReplayArraySnapshot;
    /** 弹窗标题 */
    readonly title?: string;
    /** 可选难度标识（未传时自动读取录像快照中的 `hard` 字段） */
    readonly hard?: string;
}

const replayVerifyProps = {
    props: ['controller', 'instance', 'state', 'route', 'title', 'hard']
} satisfies SetupComponentOptions<IReplayVerifyProps>;

export const ReplayVerify = defineComponent<IReplayVerifyProps>(props => {
    const running = ref(true);
    const showLogs = ref(false);
    const replayed = ref(0);
    const total = ref(props.route.length);
    const progress = ref(0);
    const result = ref<IVerifyReplayResult | null>(null);
    const recentLogs = ref<IVerifyReplayTipEntry[]>([]);
    const logScrollRef = ref<ScrollExpose>();

    let canceled = false;

    const scrollLogsToBottom = () => {
        void nextTick(() => {
            const scroller = logScrollRef.value;
            if (!scroller) return;
            const maxPos = scroller.getScrollLength();
            if (maxPos > 0) {
                scroller.scrollTo(maxPos);
            }
        });
    };

    const panelHeight = computed(() =>
        showLogs.value ? PANEL_HEIGHT_EXPANDED : PANEL_HEIGHT_COMPACT
    );
    const panelLoc = computed<ElementLocator>(() => [
        viewport.halfWidth.value,
        viewport.halfHeight.value,
        PANEL_WIDTH,
        panelHeight.value
    ]);
    const backLoc = computed<ElementLocator>(() => [
        0,
        0,
        PANEL_WIDTH,
        panelHeight.value
    ]);
    const progressText = computed(() => {
        const pct = (progress.value * 100).toFixed(1);
        return `${replayed.value} / ${total.value} (${pct}%)`;
    });
    const statusText = computed(() => {
        if (running.value) {
            return '正在独立无头校验录像...';
        }
        const res = result.value;
        if (!res) return '';
        const sec = (res.elapsedMs / 1000).toFixed(2);
        return `${res.reason}（耗时 ${sec}s）`;
    });
    const statusColor = computed(() => {
        if (running.value) return '#e0e0e0';
        return result.value?.ok ? '#66ff88' : '#ff6666';
    });
    const summaryText = computed(() => {
        const s = result.value?.summary;
        if (!s) return '';
        let flag = '';
        if (s.win) {
            flag = s.norank ? ' [通关(不计榜)]' : ' [通关]';
        } else if (s.lose) {
            flag = ' [阵亡]';
        }
        return `${s.floorTitle}(${s.x},${s.y}) HP:${s.hp} 攻:${s.atk} 防:${s.def} 金:${s.money}${flag}`;
    });

    const closePanel = () => {
        canceled = true;
        props.controller.close(props.instance);
    };

    const toggleLogs = () => {
        showLogs.value = !showLogs.value;
        if (showLogs.value) {
            scrollLogsToBottom();
        }
    };

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/exit', closePanel);
    key.implement('@common/confirm', () => {
        if (!running.value) {
            closePanel();
        }
    });

    onMounted(() => {
        verifyReplay(props.route, {
            loadStarter: new WebLoadStarter(),
            hard: props.hard,
            yieldIntervalMs: 16,
            isCanceled: () => canceled,
            onProgress: info => {
                replayed.value = info.replayed;
                total.value = info.total;
                progress.value = info.progress;
            },
            onTip: entry => {
                const scroller = logScrollRef.value;
                const wasNearBottom =
                    !scroller ||
                    scroller.getScrollLength() - scroller.getScrollPos() <=
                        LOG_LINE_HEIGHT * 2;
                const list = recentLogs.value;
                list.push(entry);
                if (list.length > MAX_STORED_LOGS) {
                    list.splice(0, list.length - MAX_STORED_LOGS);
                }
                if (showLogs.value && wasNearBottom) {
                    scrollLogsToBottom();
                }
            }
        }).then(res => {
            result.value = res;
            running.value = false;
        });
    });

    onUnmounted(() => {
        canceled = true;
    });

    return () => {
        const h = panelHeight.value;
        const logs = recentLogs.value;
        const btnY = h - 38;
        return (
            <container loc={panelLoc.value} anc={PANEL_ANC}>
                <Background
                    loc={backLoc.value}
                    color="rgba(20, 24, 32, 0.94)"
                    border="#8899aa"
                />
                <text
                    text={props.title ?? '录像验证'}
                    loc={[PANEL_WIDTH / 2, 22]}
                    anc={[0.5, 0.5]}
                    font={TITLE_FONT}
                    fillStyle="#ffffff"
                />
                <text
                    text={progressText.value}
                    loc={[PANEL_WIDTH - 24, 54]}
                    anc={[1, 0.5]}
                    font={BODY_FONT}
                    fillStyle="#cccccc"
                />
                <text
                    text="验证进度"
                    loc={[24, 54]}
                    anc={[0, 0.5]}
                    font={BODY_FONT}
                    fillStyle="#cccccc"
                />
                <Progress
                    loc={[24, 74, PANEL_WIDTH - 48, 8]}
                    anc={[0, 0.5]}
                    progress={progress.value}
                    lineWidth={8}
                    success={
                        result.value && !result.value.ok ? '#ff6666' : '#66ff88'
                    }
                />
                <text
                    text={statusText.value}
                    loc={[24, 102]}
                    anc={[0, 0.5]}
                    font={BODY_FONT}
                    fillStyle={statusColor.value}
                />
                {summaryText.value ? (
                    <text
                        text={summaryText.value}
                        loc={[24, 128]}
                        anc={[0, 0.5]}
                        font={LOG_FONT}
                        fillStyle="#aaddff"
                    />
                ) : null}
                {showLogs.value ? (
                    <container loc={[24, 150, LOG_BOX_WIDTH, LOG_BOX_HEIGHT]}>
                        <g-rectr
                            loc={[0, 0, LOG_BOX_WIDTH, LOG_BOX_HEIGHT]}
                            circle={[4]}
                            fill
                            stroke
                            fillStyle="rgba(0, 0, 0, 0.45)"
                            strokeStyle="#445566"
                        />
                        {logs.length === 0 ? (
                            <text
                                text="暂无 Tip 日志"
                                loc={[LOG_BOX_WIDTH / 2, LOG_BOX_HEIGHT / 2]}
                                anc={[0.5, 0.5]}
                                font={LOG_FONT}
                                fillStyle="#888888"
                            />
                        ) : (
                            <Scroll
                                ref={logScrollRef}
                                loc={LOG_SCROLL_LOC}
                                padEnd={8}
                            >
                                {logs.map((entry, idx) => (
                                    <text
                                        key={`${entry.step}-${idx}`}
                                        text={`[#${entry.step}] ${entry.text}`}
                                        loc={[2, 10 + idx * LOG_LINE_HEIGHT]}
                                        anc={[0, 0.5]}
                                        font={LOG_FONT}
                                        fillStyle="#dddddd"
                                    />
                                ))}
                            </Scroll>
                        )}
                    </container>
                ) : null}
                <g-rectr
                    loc={[24, btnY, 120, 26]}
                    circle={[4]}
                    fill
                    stroke
                    fillStyle="rgba(60, 80, 105, 0.8)"
                    strokeStyle="#88aacc"
                    onClick={toggleLogs}
                    cursor="pointer"
                />
                <text
                    text={
                        showLogs.value
                            ? '隐藏日志'
                            : `Tip 日志(${recentLogs.value.length})`
                    }
                    loc={[84, btnY + 13]}
                    anc={[0.5, 0.5]}
                    font={BTN_FONT}
                    fillStyle="#ffffff"
                    noevent
                />
                <g-rectr
                    loc={[PANEL_WIDTH - 124, btnY, 100, 26]}
                    circle={[4]}
                    fill
                    stroke
                    fillStyle="rgba(80, 60, 60, 0.85)"
                    strokeStyle="#cc8888"
                    onClick={closePanel}
                    cursor="pointer"
                />
                <text
                    text={running.value ? '取消验证' : '关闭'}
                    loc={[PANEL_WIDTH - 74, btnY + 13]}
                    anc={[0.5, 0.5]}
                    font={BTN_FONT}
                    fillStyle="#ffffff"
                    noevent
                />
            </container>
        );
    };
}, replayVerifyProps);

export const ReplayVerifyUI = new GameUI('replay-verify', ReplayVerify);

/**
 * 打开独立无头录像验证窗口
 * @param controller UI 控制器
 * @param route 待验证录像的二进制快照
 * @param title 可选标题
 */
export function openReplayVerify(
    controller: IUIController<IGameUIPropsBase>,
    route: IReplayArraySnapshot,
    title?: string,
    hard?: string
): void {
    controller.open(ReplayVerifyUI, { route, title, hard });
}
