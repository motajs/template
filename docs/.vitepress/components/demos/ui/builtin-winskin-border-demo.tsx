import { defineComponent } from 'vue';
import { Winskin } from '../../../../../packages-user/client-base/src/components/winskin';
import { demoMaterials } from './text-demo-materials';

// 窗口皮肤：同一素材换两个 borderSize
export default defineComponent(() => {
    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text loc={[40, 24]} text="边框宽度对照" fillStyle="#cfe0ff" />

            <container loc={[40, 64, 180, 200]}>
                <Winskin
                    loc={[0, 0, 180, 200]}
                    winskin="winskin.png"
                    borderSize={16}
                    materials={demoMaterials}
                />
                <text loc={[24, 24]} text="borderSize 16" fillStyle="#e8f0ff" />
            </container>

            <container loc={[260, 64, 180, 200]}>
                <Winskin
                    loc={[0, 0, 180, 200]}
                    winskin="winskin.png"
                    borderSize={32}
                    materials={demoMaterials}
                />
                <text loc={[24, 24]} text="borderSize 32" fillStyle="#e8f0ff" />
            </container>
        </container>
    );
});
