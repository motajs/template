import { defineComponent, ref } from 'vue';
import {
    Tip,
    TipExpose
} from '../../../../../packages-user/client-base/src/components/tip';
import { demoMaterials } from './text-demo-materials';

// 提示外观：加大内边距与圆角
export default defineComponent(() => {
    const tip = ref<TipExpose>();
    const show = () => tip.value?.drawTip('圆角与内边距更大');

    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text
                loc={[40, 40]}
                text="点击按钮显示改过圆角的提示"
                fillStyle="#cfe0ff"
            />

            <container loc={[40, 80, 120, 32]} onClick={show}>
                <g-rectr
                    loc={[0, 0, 120, 32]}
                    circle={[4]}
                    fillStyle="#2f6fed"
                />
                <text
                    loc={[60, 16]}
                    anc={[0.5, 0.5]}
                    text="显示提示"
                    fillStyle="#ffffff"
                />
            </container>

            <Tip
                ref={tip}
                loc={[40, 160, 400, 40]}
                pad={[16, 8]}
                corner={18}
                materials={demoMaterials}
            />
        </container>
    );
});
