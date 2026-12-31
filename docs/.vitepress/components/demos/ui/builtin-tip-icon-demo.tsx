import { defineComponent, ref } from 'vue';
import {
    Tip,
    TipExpose
} from '../../../../../packages-user/client-base/src/components/tip';
import { demoMaterials } from './text-demo-materials';

// 带图标的提示：drawTip 的第二个参数传图块别名
export default defineComponent(() => {
    const tip = ref<TipExpose>();
    const show = () => tip.value?.drawTip('获得星星', 'demo_star');

    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text
                loc={[40, 40]}
                text="点击按钮显示带图标的提示"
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

            <Tip ref={tip} loc={[40, 160, 400, 40]} materials={demoMaterials} />
        </container>
    );
});
