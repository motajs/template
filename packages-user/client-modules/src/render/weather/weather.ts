import { compileProgramWith, ITexture } from '@motajs/render';
import { IContextData, ITextureManager } from '@user/client-base';
import { clamp } from 'lodash-es';
import fullscreenVs from './shader/fullscreen.vert?raw';
import { IWeather } from './types';

/** 全屏三角形带顶点坐标 */
const FULLSCREEN_QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

/**
 * 基于 `IMapRendererPostEffect` 的 WebGL2 全屏后处理天气基类：
 * 直接采样地图 FBO 纹理并单遍输出到目标 FBO，零 2D 画布上传开销。
 */
export abstract class WeatherPostEffect implements IWeather {
    enabled: boolean = true;
    level: number = 5;

    /** 累计流逝时间（秒） */
    protected timeSeconds: number = 0;
    /** 上一次激励时间戳（毫秒） */
    private lastTimestamp: number = -1;

    /** 着色器程序 */
    protected program: WebGLProgram | null = null;
    /** 顶点着色器 */
    private vertShader: WebGLShader | null = null;
    /** 片元着色器 */
    private fragShader: WebGLShader | null = null;
    /** 全屏四边形 VAO */
    private vao: WebGLVertexArrayObject | null = null;
    /** 全屏四边形 VBO */
    private vbo: WebGLBuffer | null = null;

    /** 基础 uniform 位置 */
    private uInput: WebGLUniformLocation | null = null;
    private uTime: WebGLUniformLocation | null = null;
    private uLevel: WebGLUniformLocation | null = null;
    private uResolution: WebGLUniformLocation | null = null;
    private uOverlay: WebGLUniformLocation | null = null;
    private uHasOverlay: WebGLUniformLocation | null = null;

    /** 可选叠加贴图对应的 WebGL 纹理 */
    private overlayTexture: WebGLTexture | null = null;
    /** 叠加贴图是否已成功上传 */
    private hasOverlayTexture: boolean = false;

    constructor(protected readonly materials: ITextureManager) {}

    /**
     * 子类提供 WebGL2 片元着色器源码（须声明 `#version 300 es`、`in vec2 v_uv;`、`out vec4 outColor;`）
     */
    protected abstract getFragmentShader(): string;

    /**
     * 可选：子类返回需要上传至 `u_overlay` 的贴图别名
     */
    protected getOverlayAlias(): string | null {
        return null;
    }

    /**
     * 可选：叠加贴图是否使用平铺环绕模式，默认 true
     */
    protected isOverlayRepeat(): boolean {
        return true;
    }

    /**
     * 可选：子类在着色器编译完成后初始化额外 uniform 或资源
     */
    protected onInit(
        _gl: WebGL2RenderingContext,
        _program: WebGLProgram
    ): void {}

    /**
     * 可选：子类在每帧绘制前写入额外 uniform
     */
    protected onBeforeRender(
        _gl: WebGL2RenderingContext,
        _data: IContextData
    ): void {}

    /**
     * 可选：子类在每帧 tick 时更新额外状态
     */
    protected onTick(_dtSeconds: number): void {}

    /**
     * 将可选贴图上传为 GPU `WebGLTexture`（仅在 init 时执行一次）
     */
    private uploadOverlayTexture(
        gl: WebGL2RenderingContext,
        tex: ITexture
    ): void {
        const renderable = tex.render();
        const glTex = gl.createTexture();
        if (!glTex) return;

        const wrap = this.isOverlayRepeat() ? gl.REPEAT : gl.CLAMP_TO_EDGE;
        gl.bindTexture(gl.TEXTURE_2D, glTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            renderable.source
        );
        gl.bindTexture(gl.TEXTURE_2D, null);

        this.overlayTexture = glTex;
        this.hasOverlayTexture = true;
    }

    enable(): void {
        this.enabled = true;
    }

    disable(): void {
        this.enabled = false;
    }

    setLevel(level: number): void {
        this.level = clamp(level, 1, 10);
    }

    tick(timestamp: number): void {
        if (this.lastTimestamp < 0) {
            this.lastTimestamp = timestamp;
            return;
        }
        // 限制单帧最大步长 100ms，避免切后台恢复后画面剧烈跳变
        const dtMs = Math.min(Math.max(timestamp - this.lastTimestamp, 0), 100);
        this.lastTimestamp = timestamp;
        const dtSec = dtMs / 1000;
        this.timeSeconds += dtSec;
        this.onTick(dtSec);
    }

    init(gl: WebGL2RenderingContext, _data: IContextData): void {
        if (this.program) return;

        const compiled = compileProgramWith(
            gl,
            fullscreenVs,
            this.getFragmentShader()
        );
        if (!compiled) return;

        this.program = compiled.program;
        this.vertShader = compiled.vertexShader;
        this.fragShader = compiled.fragmentShader;

        const vao = gl.createVertexArray();
        const vbo = gl.createBuffer();
        if (!vao || !vbo) return;

        this.vao = vao;
        this.vbo = vbo;

        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, FULLSCREEN_QUAD, gl.STATIC_DRAW);
        const posLoc = gl.getAttribLocation(this.program, 'a_pos');
        if (posLoc >= 0) {
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);

        this.uInput = gl.getUniformLocation(this.program, 'u_input');
        this.uTime = gl.getUniformLocation(this.program, 'u_time');
        this.uLevel = gl.getUniformLocation(this.program, 'u_level');
        this.uResolution = gl.getUniformLocation(this.program, 'u_resolution');
        this.uOverlay = gl.getUniformLocation(this.program, 'u_overlay');
        this.uHasOverlay = gl.getUniformLocation(this.program, 'u_hasOverlay');

        const alias = this.getOverlayAlias();
        if (alias) {
            const tex = this.materials.getImageByAlias(alias);
            if (tex) {
                this.uploadOverlayTexture(gl, tex);
            }
        }

        this.onInit(gl, this.program);
    }

    render(
        gl: WebGL2RenderingContext,
        input: WebGLTexture,
        output: WebGLFramebuffer | null,
        data: IContextData
    ): void {
        if (!this.program || !this.vao) return;

        gl.bindFramebuffer(gl.FRAMEBUFFER, output);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);

        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, input);
        if (this.uInput) {
            gl.uniform1i(this.uInput, 0);
        }

        if (this.uOverlay) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.overlayTexture);
            gl.uniform1i(this.uOverlay, 1);
        }
        if (this.uHasOverlay) {
            gl.uniform1f(this.uHasOverlay, this.hasOverlayTexture ? 1.0 : 0.0);
        }
        if (this.uTime) {
            gl.uniform1f(this.uTime, this.timeSeconds);
        }
        if (this.uLevel) {
            gl.uniform1f(this.uLevel, this.level);
        }
        if (this.uResolution) {
            gl.uniform2f(
                this.uResolution,
                gl.drawingBufferWidth || 1,
                gl.drawingBufferHeight || 1
            );
        }

        this.onBeforeRender(gl, data);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
    }

    destroy(gl: WebGL2RenderingContext): void {
        if (this.overlayTexture) {
            gl.deleteTexture(this.overlayTexture);
            this.overlayTexture = null;
            this.hasOverlayTexture = false;
        }
        if (this.vbo) {
            gl.deleteBuffer(this.vbo);
            this.vbo = null;
        }
        if (this.vao) {
            gl.deleteVertexArray(this.vao);
            this.vao = null;
        }
        if (this.program) {
            gl.deleteProgram(this.program);
            this.program = null;
        }
        if (this.vertShader) {
            gl.deleteShader(this.vertShader);
            this.vertShader = null;
        }
        if (this.fragShader) {
            gl.deleteShader(this.fragShader);
            this.fragShader = null;
        }
    }
}
