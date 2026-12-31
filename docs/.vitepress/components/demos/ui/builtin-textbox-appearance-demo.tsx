import { defineComponent, markRaw } from 'vue';
import { Textbox } from '../../../../../packages-user/client-base/src/components/textbox';
import { TextContentTyper } from '../../../../../packages-user/client-base/src/components/textboxTyper';
import { demoMaterials } from './text-demo-materials';

const TYPER = markRaw(
    new TextContentTyper({
        interval: 36,
        lineHeight: 6,
        fillStyle: '#e8f0ff',
        materials: demoMaterials
    })
);

const TEXT =
    '这是对话框里的正文，会按宽度折行。\n' +
    '标题、背景、边框和图标都由 Textbox 的外观参数控制。';

// 外观预览：标题、背景、边框颜色、图标与内边距
export default defineComponent(() => {
    return () => (
        <container loc={[0, 0, 480, 320]}>
            <g-rect loc={[0, 0, 480, 320]} fillStyle="#141a22" />

            <Textbox
                loc={[32, 40, 416, 200]}
                text={TEXT}
                title="剧情"
                titleFill="#f2b84b"
                backColor="#101820"
                strokeColor="#f2b84b"
                icon={1}
                padding={16}
                materials={demoMaterials}
                typer={TYPER}
            />
        </container>
    );
});
