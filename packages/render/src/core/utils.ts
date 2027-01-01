import { MotaOffscreenCanvas2D } from './canvas2d';
import { Transform } from './transform';

let glSupported: boolean | null = null;
let gl2Supported: boolean | null = null;

function ensureSupport() {
    if (glSupported !== null && gl2Supported !== null) return;
    if (typeof document === 'undefined') {
        glSupported = false;
        gl2Supported = false;
        return;
    }
    const canvas = document.createElement('canvas');
    const canvas2 = document.createElement('canvas');
    glSupported = !!canvas.getContext('webgl');
    gl2Supported = !!canvas2.getContext('webgl2');
}

export function isWebGLSupported() {
    ensureSupport();
    return glSupported!;
}

export function isWebGL2Supported() {
    ensureSupport();
    return gl2Supported!;
}

export function transformCanvas(
    canvas: MotaOffscreenCanvas2D,
    transform: Transform
) {
    const { ctx } = canvas;
    const mat = transform.mat;
    const [a, b, , c, d, , e, f] = mat;
    ctx.transform(a, b, c, d, e, f);
}
