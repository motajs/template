import { defineComponent } from 'vue';
import { Icon } from '../../../../../packages-user/client-base/src/components/icon';
import { demoMaterials } from './text-demo-materials';

// 素材图标：数字与别名各显示一个图块
export default defineComponent(() => {
    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text loc={[40, 24]} text="按数字与别名取图" fillStyle="#cfe0ff" />

            <Icon loc={[84, 88, 72, 72]} icon={1} materials={demoMaterials} />
            <text loc={[84, 172]} text="icon={1}" fillStyle="#8b98a8" />

            <Icon
                loc={[276, 88, 72, 72]}
                icon="demo_star"
                materials={demoMaterials}
            />
            <text
                loc={[276, 172]}
                text='icon="demo_star"'
                fillStyle="#8b98a8"
            />
        </container>
    );
});
