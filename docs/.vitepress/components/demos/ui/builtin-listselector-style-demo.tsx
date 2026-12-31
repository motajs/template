import { defineComponent, ref } from 'vue';
import { ListSelector } from '../../../../../packages-user/client-base/src/components/listSelector';

const ITEMS: [string, string][] = [
    ['basic', '基础设置'],
    ['sound', '声音'],
    ['key', '按键'],
    ['about', '关于']
];

// 外观对照：默认、较高行高、右对齐三个实例并排
export default defineComponent(() => {
    const nowDefault = ref(ITEMS[1][0]);
    const nowInterval = ref(ITEMS[1][0]);
    const nowRight = ref(ITEMS[1][0]);

    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text loc={[40, 24]} text="行高与对齐" fillStyle="#cfe0ff" />

            <text loc={[40, 64]} text="默认" fillStyle="#8b98a8" />
            <ListSelector
                loc={[40, 88, 120, 200]}
                list={ITEMS}
                v-model:now={nowDefault.value}
            />

            <text loc={[200, 64]} text="interval 36" fillStyle="#8b98a8" />
            <ListSelector
                loc={[200, 88, 120, 200]}
                list={ITEMS}
                interval={36}
                v-model:now={nowInterval.value}
            />

            <text loc={[360, 64]} text="alignRight" fillStyle="#8b98a8" />
            <ListSelector
                loc={[360, 88, 120, 200]}
                list={ITEMS}
                alignRight
                v-model:now={nowRight.value}
            />
        </container>
    );
});
