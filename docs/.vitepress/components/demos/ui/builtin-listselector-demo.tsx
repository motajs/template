import { defineComponent, ref, watch } from 'vue';
import { ListSelector } from '../../../../../packages-user/client-base/src/components/listSelector';

const ITEMS: [string, string][] = [
    ['basic', '基础设置'],
    ['sound', '声音'],
    ['key', '按键'],
    ['about', '关于']
];

// 四项选择器：初始选中第二项，点击后记录 update 参数
export default defineComponent(() => {
    const now = ref(ITEMS[1][0]);
    const lastNow = ref(now.value);
    const lastUpdate = ref('等待选择');

    watch(now, value => {
        lastNow.value = value;
    });

    const onUpdate = (id: string, index: number) => {
        lastUpdate.value = `update: ${id} / ${index}`;
    };

    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text loc={[40, 24]} text="当前选中 id" fillStyle="#cfe0ff" />
            <text loc={[40, 52]} text={now.value} fillStyle="#f2b84b" />

            <text
                loc={[40, 92]}
                text={`update:now: ${lastNow.value}`}
                fillStyle="#8b98a8"
            />

            <text loc={[40, 128]} text="最近一次 update" fillStyle="#cfe0ff" />
            <text loc={[40, 156]} text={lastUpdate.value} fillStyle="#8b98a8" />

            <ListSelector
                loc={[300, 20, 140, 260]}
                list={ITEMS}
                v-model:now={now.value}
                onUpdate={onUpdate}
            />
        </container>
    );
});
