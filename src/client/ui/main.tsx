import { defineComponent, ref } from 'vue';
import { IGameUIPropsBase, MapText, Tip } from '@user/client-base';
import { GameUI, SetupComponentOptions } from '@motajs/system';
import {
    ENABLE_RIGHT_STATUS_BAR,
    MAIN_HEIGHT,
    MAIN_WIDTH,
    MAP_HEIGHT,
    MAP_WIDTH,
    RIGHT_STATUS_POS,
    STATUS_BAR_HEIGHT,
    STATUS_BAR_WIDTH
} from '@/client';
import { LeftStatusBar, RightStatusBar } from './statusBar';
import { DefaultProps } from '@motajs/render-vue';

interface MainSceneProps extends IGameUIPropsBase, DefaultProps {}

const mainSceneProps = {
    props: ['controller', 'instance', 'state']
} satisfies SetupComponentOptions<MainSceneProps>;

const MainScene = defineComponent<MainSceneProps>(props => {
    /** 主地图渲染器 */
    const mainMapRenderer = props.state.mainMapRenderer;
    /** 游戏状态对象 */
    const state = props.state;

    const hideStatus = ref(
        props.state.flags.getFieldValueDefaults('hideStatusBar', false)
    );

    return () => (
        <container
            id="main-scene"
            width={MAIN_WIDTH}
            height={MAIN_HEIGHT}
            noanti
            nocache
        >
            <LeftStatusBar
                loc={[0, 0, STATUS_BAR_WIDTH, STATUS_BAR_HEIGHT]}
                hidden={hideStatus.value}
                state={props.state}
            ></LeftStatusBar>
            <g-line
                line={[STATUS_BAR_WIDTH, 0, STATUS_BAR_WIDTH, MAIN_HEIGHT]}
                lineWidth={1}
            />
            <container
                id="map-draw"
                loc={[STATUS_BAR_WIDTH, 0, MAP_WIDTH, MAP_HEIGHT]}
                zIndex={10}
                noanti
            >
                <map-render
                    renderer={mainMapRenderer}
                    loc={[0, 0, MAP_WIDTH, MAP_HEIGHT]}
                    zIndex={0}
                >
                    <MapText />
                </map-render>
                <container loc={[0, 0, MAIN_WIDTH, MAP_HEIGHT]} zIndex={10}>
                    {state.mainTextboxManager.ui.render()}
                </container>
                {/* <FloorChange id="floor-change" zIndex={50}></FloorChange> */}
                <Tip
                    id="main-tip"
                    zIndex={20}
                    loc={[8, 8, 200, 32]}
                    pad={[12, 6]}
                    corner={16}
                />
            </container>
            <g-line
                line={[RIGHT_STATUS_POS, 0, RIGHT_STATUS_POS, MAP_HEIGHT]}
                lineWidth={1}
            />
            <RightStatusBar
                loc={[RIGHT_STATUS_POS, 0, STATUS_BAR_WIDTH, STATUS_BAR_HEIGHT]}
                hidden={hideStatus.value && ENABLE_RIGHT_STATUS_BAR}
                state={props.state}
            ></RightStatusBar>
            <container
                loc={[0, 0, MAIN_WIDTH, MAIN_HEIGHT]}
                hidden={!props.state.mainUIController.active.value}
                zIndex={200}
            >
                {props.state.mainUIController.render()}
            </container>
            <g-rect
                loc={[0, 0, MAIN_WIDTH, MAIN_HEIGHT]}
                hidden={hideStatus.value}
                zIndex={100}
                stroke
                noevent
            ></g-rect>
            <g-line
                line={[STATUS_BAR_WIDTH, 0, RIGHT_STATUS_POS, 0]}
                hidden={!hideStatus.value}
                zIndex={100}
            />
            <g-line
                line={[
                    STATUS_BAR_WIDTH,
                    MAP_HEIGHT,
                    RIGHT_STATUS_POS,
                    MAP_HEIGHT
                ]}
                hidden={!hideStatus.value}
                zIndex={100}
            />
        </container>
    );
}, mainSceneProps);

export const MainSceneUI = new GameUI('main-scene', MainScene);
