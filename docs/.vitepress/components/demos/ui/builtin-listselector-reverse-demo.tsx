import { defineComponent, ref } from 'vue';
import { ListSelector } from '../../../../../packages-user/client-base/src/components/listSelector';

const FLOORS: [string, string][] = [
    ['floor-1', '一层'],
    ['floor-2', '二层'],
    ['floor-3', '三层'],
    ['floor-4', '四层']
];

// 反向顺序：同一份楼层列表放正向与反向两个实例
export default defineComponent(() => {
    const forward = ref(FLOORS[1][0]);
    const reversed = ref(FLOORS[1][0]);
    const forwardEvent = ref('等待选择');
    const reversedEvent = ref('等待选择');

    const onForward = (id: string, index: number) => {
        forwardEvent.value = `update: ${id} / ${index}`;
    };

    const onReversed = (id: string, index: number) => {
        reversedEvent.value = `update: ${id} / ${index}`;
    };

    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <text loc={[40, 24]} text="正向" fillStyle="#cfe0ff" />
            <text
                loc={[40, 52]}
                text={`当前 id：${forward.value}`}
                fillStyle="#f2b84b"
            />
            <text
                loc={[40, 76]}
                text={forwardEvent.value}
                fillStyle="#8b98a8"
            />
            <ListSelector
                loc={[40, 100, 150, 200]}
                list={FLOORS}
                v-model:now={forward.value}
                onUpdate={onForward}
            />

            <text loc={[280, 24]} text="reverse" fillStyle="#cfe0ff" />
            <text
                loc={[280, 52]}
                text={`当前 id：${reversed.value}`}
                fillStyle="#f2b84b"
            />
            <text
                loc={[280, 76]}
                text={reversedEvent.value}
                fillStyle="#8b98a8"
            />
            <ListSelector
                loc={[280, 100, 150, 200]}
                list={FLOORS}
                reverse
                v-model:now={reversed.value}
                onUpdate={onReversed}
            />
        </container>
    );
});
