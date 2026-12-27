import { DefaultProps, transitioned } from '@motajs/render-vue';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import { computed, defineComponent, onMounted, ref } from 'vue';
import { MAIN_HEIGHT, MAIN_WIDTH, viewport } from '@/client';
import { ElementLocator, Font, MotaOffscreenCanvas2D } from '@motajs/render';
import { cosh, CurveMode, linear } from '@motajs/animate';
import { clamp } from 'lodash-es';
import { sleep } from '@motajs/common';
import { GameTitleUI } from './title';
import { IGameUIPropsBase } from '@user/client-base';

/** 加载界面的任务进度条半径 */
export const LOAD_TASK_RADIUS = Math.min(MAIN_WIDTH, MAIN_HEIGHT) / 6;
/** 加载界面的字节进度条纵轴位置 */
export const LOAD_BYTE_HEIGHT = MAIN_HEIGHT / 2 + MAIN_HEIGHT / 4;
/** 加载界面任务进度条的纵轴位置 */
export const LOAD_TASK_CENTER_HEIGHT = MAIN_HEIGHT / 2 - MAIN_HEIGHT / 8;
/** 加载界面字节进度条的长度 */
export const LOAD_BYTE_LENGTH = MAIN_WIDTH - MAIN_WIDTH / 12;
/** 加载界面任务进度条的粗细 */
export const LOAD_TASK_LINE_WIDTH = 6;
/** 加载界面字节进度条的粗细 */
export const LOAD_BYTE_LINE_WIDTH = 6;
/** 已加载部分进度条的颜色 */
export const LOAD_LOADED_COLOR = '#57ff78';
/** 未加载部分进度条的颜色 */
export const LOAD_UNLOADED_COLOR = '#ccc';
/** 加载界面的文字颜色 */
export const LOAD_FONT_COLOR = '#fff';

export interface ILoadProps extends IGameUIPropsBase, DefaultProps {}

const loadSceneProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<ILoadProps>;

export const LoadScene = defineComponent<ILoadProps>(props => {
    const loader = props.state.loader;
    const taskFont = new Font('Verdana', 24);
    const byteFont = new Font('Verdana', 12);

    /** 当前加载进度（归一化比例 [0, 1] 与实时计数） */
    const taskProgress = transitioned(0, 200, cosh(2, CurveMode.EaseOut))!;
    const byteProgress = transitioned(0, 200, cosh(2, CurveMode.EaseOut))!;
    const loadedTasks = ref(0);
    const addedTasks = ref(0);
    const loadedBytes = ref(0);
    const totalBytes = ref(0);
    const alpha = transitioned(1, 400, linear())!;

    // 两个进度条的位置（响应式随横竖屏视口自适应）
    const taskRadius = computed(
        () => Math.min(viewport.width.value, viewport.height.value) / 6
    );
    const byteLength = computed(
        () => viewport.width.value - viewport.width.value / 12
    );
    const taskLoc = computed<ElementLocator>(() => {
        const size = taskRadius.value * 2 + LOAD_TASK_LINE_WIDTH * 2;
        return [
            viewport.halfWidth.value,
            viewport.halfHeight.value - viewport.height.value / 8,
            size,
            size
        ];
    });
    const byteLoc = computed<ElementLocator>(() => [
        viewport.halfWidth.value,
        viewport.halfHeight.value + viewport.height.value / 4,
        byteLength.value + LOAD_BYTE_LINE_WIDTH,
        LOAD_BYTE_LINE_WIDTH * 2 + byteFont.size
    ]);

    const syncProgress = () => {
        loadedTasks.value = loader.manager.getLoadedTasks();
        addedTasks.value = loader.manager.getAddedTasks();
        loadedBytes.value = loader.manager.getLoadedByte();
        totalBytes.value = loader.manager.getTotalByte();
        taskProgress.set(loader.manager.getTaskRatio());
        byteProgress.set(loader.manager.getByteRatio());
    };

    const loadEnd = async () => {
        syncProgress();
        taskProgress.set(1, 150);
        byteProgress.set(1, 150);
        alpha.set(0);
        await sleep(400);
        props.controller.closeAll();
        props.controller.open(GameTitleUI, {});
    };

    const startLoad = async () => {
        for await (const _ of props.state.load()) {
            syncProgress();
        }
        await loadEnd();
    };

    onMounted(() => {
        void startLoad();
    });

    /** 渲染加载任务进度 */
    const renderTaskList = (canvas: MotaOffscreenCanvas2D) => {
        const ctx = canvas.ctx;
        ctx.lineCap = 'round';
        ctx.lineWidth = LOAD_TASK_LINE_WIDTH;
        ctx.font = taskFont.string();
        const loaded = loadedTasks.value;
        const total = addedTasks.value;
        // 这里使用渐变参数，因为要有动画效果
        const progress = clamp(taskProgress.value, 0, 1);
        const tLoc = taskLoc.value;
        const radius = taskRadius.value;
        const cx = tLoc[2]! / 2;
        const cy = tLoc[3]! / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = LOAD_UNLOADED_COLOR;
        ctx.stroke();
        ctx.beginPath();
        const end = progress * Math.PI * 2 - Math.PI / 2;
        ctx.arc(cx, cy, radius, -Math.PI / 2, end);
        ctx.strokeStyle = LOAD_LOADED_COLOR;
        ctx.stroke();
        ctx.fillStyle = LOAD_FONT_COLOR;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${loaded} / ${total}`, cx, cy + 3);
    };

    /** 渲染加载字节进度 */
    const renderByteList = (canvas: MotaOffscreenCanvas2D) => {
        const ctx = canvas.ctx;
        ctx.lineCap = 'round';
        ctx.lineWidth = LOAD_BYTE_LINE_WIDTH;
        ctx.font = byteFont.string();
        const total = totalBytes.value;
        const loaded = loadedBytes.value;
        // 这里使用渐变参数，因为要有动画效果
        const progress = clamp(byteProgress.value, 0, 1);
        const bLoc = byteLoc.value;
        const bLen = byteLength.value;
        const sx = LOAD_BYTE_LINE_WIDTH;
        const sy = byteFont.size + LOAD_BYTE_LINE_WIDTH;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + bLen, sy);
        ctx.strokeStyle = LOAD_UNLOADED_COLOR;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + progress * bLen, sy);
        ctx.strokeStyle = LOAD_LOADED_COLOR;
        ctx.stroke();
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = LOAD_FONT_COLOR;
        const loadedMB = (loaded / 2 ** 20).toFixed(2);
        const totalMB = (total / 2 ** 20).toFixed(2);
        const percent = clamp(progress * 100, 0, 100);
        ctx.fillText(
            `${loadedMB}MB / ${totalMB}MB | ${percent.toFixed(2)}%`,
            bLoc[2]! - LOAD_BYTE_LINE_WIDTH,
            bLoc[3]! - LOAD_BYTE_LINE_WIDTH * 2
        );
    };

    return () => (
        <container loc={viewport.fullLoc.value} alpha={alpha.ref.value}>
            <custom
                loc={taskLoc.value}
                anc={[0.5, 0.5]}
                render={renderTaskList}
                bindings={[
                    taskProgress.ref.value,
                    loadedTasks.value,
                    addedTasks.value
                ]}
                nocache
            />
            <custom
                loc={byteLoc.value}
                anc={[0.5, 0.5]}
                render={renderByteList}
                bindings={[
                    byteProgress.ref.value,
                    loadedBytes.value,
                    totalBytes.value
                ]}
                nocache
            />
        </container>
    );
}, loadSceneProps);

export const LoadSceneUI = new GameUI('load-scene', LoadScene);
