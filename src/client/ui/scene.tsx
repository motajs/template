import { IClientCore } from '@user/client-modules';
import { defineComponent } from 'vue';
import { UIComponent } from '@motajs/system';
import { viewport } from '../viewport';

export function createRendererScene(state: IClientCore): UIComponent {
    return defineComponent(() => {
        return () => (
            <container
                width={viewport.width.value}
                height={viewport.height.value}
            >
                {state.sceneController.render()}
            </container>
        );
    });
}
