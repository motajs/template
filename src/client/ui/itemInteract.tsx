import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import { DefaultProps } from '@motajs/render-vue';
import { Font } from '@motajs/render';
import { defineComponent, onBeforeMount, onUnmounted } from 'vue';
import { IClientBase, IGameUIPropsBase, useKey } from '@user/client-base';
import { IClientCore } from '@user/client-modules';
import { ICoreState } from '@user/data-state';
import { canUseCenterFly, waitLastItemUseEvent } from '@/data/hero';
import {
    CELL_HEIGHT,
    CELL_WIDTH,
    FULL_LOC,
    STATUS_BAR_WIDTH
} from '../uiConstant';
import { MAIN_CLIENT_PLUGIN_ID } from '../constant';
import { IMainClientPlugin } from '../initialize';

/** 快捷键 4 智能依次尝试使用的安全/面向类道具顺序（地震、上下楼、跳跃靴等强破坏或位移道具仍需通过道具栏主动触发） */
const SMART_ITEM_LIST: readonly string[] = [
    'icePickaxe',
    'freezeBadge',
    'lifeWand',
    'poisonWine',
    'weakWine',
    'curseWine',
    'superWine'
];

const tipFont = Font.defaults({ size: 14, weight: 700 });
const btnFont = Font.defaults({ size: 13 });

interface ICenterFlyPreviewProps extends IGameUIPropsBase, DefaultProps {
    /** 对称落点格横坐标 */
    targetX: number;
    /** 对称落点格纵坐标 */
    targetY: number;
    /** 落点是否合法可落脚 */
    canFly: boolean;
    /** 用户确认或取消后的回调 */
    onFinish?: (confirmed: boolean) => void;
}

const centerFlyPreviewProps = {
    props: [
        'controller',
        'instance',
        'state',
        'targetX',
        'targetY',
        'canFly',
        'onFinish'
    ]
} satisfies SetupComponentOptions<ICenterFlyPreviewProps>;

/** 中心对称飞行器落点高亮预览与确认浮层 */
const CenterFlyPreview = defineComponent<ICenterFlyPreviewProps>(props => {
    let settled = false;

    const finish = (confirmed: boolean) => {
        if (settled) return;
        settled = true;
        props.controller.close(props.instance);
        props.onFinish?.(confirmed);
    };

    const confirm = () => {
        if (!props.canFly) {
            props.state.soundPlayer.play('error.opus');
            props.state.emitTip('对称目标位置不可落脚！');
            finish(false);
            return;
        }
        finish(true);
    };

    const cancel = () => {
        finish(false);
    };

    onBeforeMount(() => {
        props.controller.hideBackground();
    });

    onUnmounted(() => {
        props.controller.showBackground();
    });

    const key = useKey(props.state.hotkey.system)!;
    key.implement('@common/confirm', confirm)
        .implement('@game/use-center-fly', confirm)
        .implement('@common/exit', cancel);

    return () => {
        const hideStatus = props.state.flags.getFieldValueDefaults(
            'hideStatusBar',
            false
        );
        const core = props.state as Partial<IClientCore>;
        const viewport = core.getClientPlugin?.<IMainClientPlugin>(
            MAIN_CLIENT_PLUGIN_ID
        )?.plugin.viewportController;
        const offsetX = viewport ? viewport.offsetX : 0;
        const offsetY = viewport ? viewport.offsetY : 0;
        const baseX = hideStatus ? 0 : STATUS_BAR_WIDTH;
        const boxX = baseX + props.targetX * CELL_WIDTH - offsetX;
        const boxY = props.targetY * CELL_HEIGHT - offsetY;
        const strokeColor = props.canFly ? '#44ff88' : '#ff5555';
        const fillColor = props.canFly
            ? 'rgba(68, 255, 136, 0.28)'
            : 'rgba(255, 85, 85, 0.28)';
        const panelY = boxY > 140 ? 20 : 320;
        const panelX = baseX + 208;
        const hint = props.canFly
            ? `确认飞往对称点 (${props.targetX}, ${props.targetY})？`
            : `对称点 (${props.targetX}, ${props.targetY}) 不可落脚`;

        return (
            <container loc={FULL_LOC} zIndex={80} nocache>
                <g-rect
                    loc={[boxX, boxY, CELL_WIDTH, CELL_HEIGHT]}
                    fill
                    stroke
                    fillStyle={fillColor}
                    strokeStyle={strokeColor}
                    lineWidth={2}
                    cursor="pointer"
                    onClick={confirm}
                />
                <g-rectr
                    loc={[panelX, panelY, 280, 74]}
                    anc={[0.5, 0]}
                    circle={[8]}
                    fill
                    stroke
                    fillStyle="rgba(24, 28, 38, 0.92)"
                    strokeStyle={strokeColor}
                    lineWidth={1.5}
                />
                <text
                    text={hint}
                    loc={[panelX, panelY + 22]}
                    anc={[0.5, 0.5]}
                    font={tipFont}
                    fillStyle="#ffffff"
                    noevent
                />
                <text
                    text={props.canFly ? '[Enter] 确认飞行' : '[Esc] 关闭'}
                    loc={[panelX - 64, panelY + 52]}
                    anc={[0.5, 0.5]}
                    font={btnFont}
                    fillStyle={props.canFly ? '#66ff99' : '#cccccc'}
                    cursor="pointer"
                    onClick={confirm}
                />
                <text
                    text="[Esc] 取消"
                    hidden={!props.canFly}
                    loc={[panelX + 64, panelY + 52]}
                    anc={[0.5, 0.5]}
                    font={btnFont}
                    fillStyle="#ffaaaa"
                    cursor="pointer"
                    onClick={cancel}
                />
            </container>
        );
    };
}, centerFlyPreviewProps);

export const CenterFlyPreviewUI = new GameUI(
    'center-fly-preview',
    CenterFlyPreview
);

/**
 * 打开中心对称飞行器落点预览并等待确认，确认后执行道具使用
 */
export async function openCenterFlyPreview(
    controller: IUIController<IGameUIPropsBase>,
    state: IClientBase
): Promise<boolean> {
    if (state.hero.items.itemCount('centerFly') <= 0) {
        state.soundPlayer.play('error.opus');
        state.emitTip('你没有中心对称飞行器！');
        return false;
    }
    const loc = state.hero.location;
    const map = loc.map;
    if (!map) return false;
    const targetX = map.width - 1 - loc.x;
    const targetY = map.height - 1 - loc.y;
    const canFly = canUseCenterFly(state);

    const confirmed = await new Promise<boolean>(resolve => {
        controller.open(CenterFlyPreviewUI, {
            targetX,
            targetY,
            canFly,
            onFinish: resolve
        });
    });
    if (!confirmed) return false;
    return state.hero.items.useItem('centerFly');
}

/**
 * 统一的客户端交互式道具使用入口（为对称飞提供落点预览，使用后等待可能触发的 `useEvent` 完成）
 */
export async function useItemInteractive(
    controller: IUIController<IGameUIPropsBase>,
    state: IClientBase,
    itemToken: number | string
): Promise<boolean> {
    const itemId = state.tileStore.id(itemToken) ?? String(itemToken);
    if (state.hero.items.itemCount(itemToken) <= 0) {
        return false;
    }
    if (itemId === 'centerFly') {
        return openCenterFlyPreview(controller, state);
    }
    const raw = state.itemStore.getData(itemToken);
    if (!raw) return false;
    const canUse = raw.effect?.canUse?.(raw, state) ?? true;
    if (!canUse) {
        state.soundPlayer.play('error.opus');
        const msg =
            itemId === 'skill1'
                ? '魔力不足，无法开启二倍斩！'
                : '当前无法使用该道具！';
        state.emitTip(msg, raw.num);
        return false;
    }
    const used = state.hero.items.useItem(itemToken);
    if (used) {
        await waitLastItemUseEvent(state as ICoreState);
    }
    return used;
}

/**
 * 快捷键 4 智能使用道具：按旧样板优先级寻找首个持有且当前可用的道具并触发使用
 */
export async function useSmartItemInteractive(
    controller: IUIController<IGameUIPropsBase>,
    state: IClientBase
): Promise<boolean> {
    for (const itemId of SMART_ITEM_LIST) {
        if (state.hero.items.itemCount(itemId) <= 0) continue;
        const raw = state.itemStore.getData(itemId);
        if (!raw) continue;
        const canUse = raw.effect?.canUse?.(raw, state) ?? true;
        if (!canUse) continue;
        return useItemInteractive(controller, state, itemId);
    }
    return false;
}
