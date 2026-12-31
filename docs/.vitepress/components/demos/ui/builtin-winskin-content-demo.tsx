import { defineComponent, ref } from 'vue';
import { Winskin } from '../../../../../packages-user/client-base/src/components/winskin';
import { demoMaterials } from './text-demo-materials';

// 窗口皮肤与内容：内容作为兄弟元素叠在皮肤上
export default defineComponent(() => {
    const count = ref(0);
    const add = () => (count.value += 1);

    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <container loc={[40, 40, 400, 240]}>
                <Winskin
                    loc={[0, 0, 400, 240]}
                    winskin="winskin.png"
                    borderSize={24}
                    materials={demoMaterials}
                />
                <text loc={[32, 28]} text="窗口标题" fillStyle="#e8f0ff" />
                <text
                    loc={[32, 64]}
                    text={`点击次数：${count.value}`}
                    fillStyle="#cfe0ff"
                />
                <container loc={[32, 112, 120, 32]} onClick={add}>
                    <g-rectr
                        loc={[0, 0, 120, 32]}
                        circle={[4]}
                        fillStyle="#2f6fed"
                    />
                    <text
                        loc={[60, 16]}
                        anc={[0.5, 0.5]}
                        text="点我"
                        fillStyle="#ffffff"
                    />
                </container>
            </container>
        </container>
    );
});
