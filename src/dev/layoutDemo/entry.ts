import { MotaRenderer } from '@motajs/render';
import { createRendererFor } from '@motajs/render-vue';
import { registerLayoutElements } from '@motajs/layout';
import { LayoutDemoApp } from './LayoutDemoApp';

const CANVAS_WIDTH = 720;
const CANVAS_HEIGHT = 540;

const renderer = new MotaRenderer({
    canvas: '#layout-demo-canvas',
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT
});

registerLayoutElements(renderer);

const fitCanvas = () => {
    const scale = Math.min(
        (window.innerWidth - 24) / CANVAS_WIDTH,
        (window.innerHeight - 24) / CANVAS_HEIGHT,
        1.5
    );
    renderer.setScale(Math.max(0.5, scale));
};

fitCanvas();
window.addEventListener('resize', fitCanvas);

const app = createRendererFor(renderer).createApp(LayoutDemoApp, {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT
});
app.mount(renderer);
