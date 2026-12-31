import { defineComponent, ref } from 'vue';
import { Icon } from '../../../../../packages-user/client-base/src/components/icon';
import { demoMaterials } from './text-demo-materials';

// 同一个多帧图块：左边循环播放动画，右边固定到指定帧
export default defineComponent(() => {
    const playing = ref(true);

    const toggle = () => {
        playing.value = !playing.value;
    };

    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text loc={[40, 24]} text="动画与固定帧" fillStyle="#cfe0ff" />

            <Icon
                loc={[84, 88, 72, 72]}
                icon={3}
                animate={playing.value}
                materials={demoMaterials}
            />
            <text
                loc={[84, 172]}
                text={playing.value ? 'animate' : '已暂停'}
                fillStyle="#8b98a8"
            />

            <Icon
                loc={[276, 88, 72, 72]}
                icon={3}
                frame={1}
                materials={demoMaterials}
            />
            <text loc={[276, 172]} text="frame={1}" fillStyle="#8b98a8" />

            <container loc={[40, 240, 120, 32]} onClick={toggle}>
                <g-rectr
                    loc={[0, 0, 120, 32]}
                    circle={[4]}
                    fillStyle="#33465f"
                />
                <text
                    loc={[60, 16]}
                    anc={[0.5, 0.5]}
                    text={playing.value ? '暂停动画' : '播放动画'}
                    fillStyle="#e8f0ff"
                />
            </container>
        </container>
    );
});
