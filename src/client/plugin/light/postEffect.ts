import { compileProgramWith } from '@motajs/render';
import {
    IContextData,
    IMapRenderer,
    IMapRendererPostEffect
} from '@user/client-base';
import { clamp } from 'lodash-es';
import { TRANSPARENT_RGBA } from './color';
import lightVert from './shader/light.vert?raw';
import lightmapFrag from './shader/lightmap.frag?raw';
import blurFrag from './shader/blur.frag?raw';
import compositeFrag from './shader/composite.frag?raw';
import { IResolvedPointLight, LightRgba, MAX_LIGHT_COUNT } from './types';

/** 全屏四边形顶点数据（pos.xy + uv.xy，TRIANGLE_STRIP） */
const FULLSCREEN_QUAD = new Float32Array([
    -1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1
]);

/** UBO 绑定点索引（对应 LightBlock） */
const LIGHT_UBO_BINDING = 0;

/** 单个光源占用 3 个 vec4（posRadius / color / params），共 12 个 float */
const FLOATS_PER_LIGHT_BLOCK = MAX_LIGHT_COUNT * 12;

interface ICompiledProgram {
    readonly program: WebGLProgram;
    readonly vertexShader: WebGLShader;
    readonly fragmentShader: WebGLShader;
}

interface IOffscreenTarget {
    readonly fbo: WebGLFramebuffer;
    readonly tex: WebGLTexture;
}

/**
 * 计算列主序 3x3 矩阵的逆矩阵，写入 `out`；奇异矩阵时回退为单位矩阵
 */
function invertMat3ColumnMajor(
    src: ArrayLike<number>,
    out: Float32Array
): void {
    const a00 = src[0];
    const a01 = src[1];
    const a02 = src[2];
    const a10 = src[3];
    const a11 = src[4];
    const a12 = src[5];
    const a20 = src[6];
    const a21 = src[7];
    const a22 = src[8];

    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;

    const det = a00 * b01 + a01 * b11 + a02 * b21;
    if (Math.abs(det) < 1e-8) {
        out[0] = 1;
        out[1] = 0;
        out[2] = 0;
        out[3] = 0;
        out[4] = 1;
        out[5] = 0;
        out[6] = 0;
        out[7] = 0;
        out[8] = 1;
        return;
    }

    const invDet = 1 / det;
    out[0] = b01 * invDet;
    out[1] = (-a22 * a01 + a02 * a21) * invDet;
    out[2] = (a12 * a01 - a02 * a11) * invDet;
    out[3] = b11 * invDet;
    out[4] = (a22 * a00 - a02 * a20) * invDet;
    out[5] = (-a12 * a00 + a02 * a10) * invDet;
    out[6] = b21 * invDet;
    out[7] = (-a21 * a00 + a01 * a20) * invDet;
    out[8] = (a11 * a00 - a01 * a10) * invDet;
}

/**
 * 基于 WebGL2 的地图 2.5D 光照后处理效果：
 * 1. 半分辨率生成光照贴图（支持普通圆形光、贴地遮挡与丁达尔光、高射光有限阴影与斜射光柱）；
 * 2. 可选双遍分离高斯模糊柔化阴影边缘与体积散射；
 * 3. 全分辨率合成至原场景帧缓冲。
 */
export class MapLightPostEffect implements IMapRendererPostEffect {
    //#region 公共状态与配置

    enabled: boolean = false;

    /** 当前环境暗幕颜色（归一化 RGBA） */
    private ambient: LightRgba = TRANSPARENT_RGBA;
    /** 光线浸入遮挡墙体的像素深度 */
    private immersePx: number = 4;
    /** 阴影与体积光模糊半径（基准渲染像素） */
    private blurPx: number = 3;
    /** 当前生效光源数量 */
    private lightCount: number = 0;

    //#endregion

    //#region WebGL2 资源

    private gl: WebGL2RenderingContext | null = null;
    private initialized: boolean = false;

    private lightmapProg: ICompiledProgram | null = null;
    private blurProg: ICompiledProgram | null = null;
    private compositeProg: ICompiledProgram | null = null;

    private vao: WebGLVertexArrayObject | null = null;
    private vbo: WebGLBuffer | null = null;
    private lightUbo: WebGLBuffer | null = null;
    private occluderTex: WebGLTexture | null = null;

    private lightmapTarget: IOffscreenTarget | null = null;
    private blurTarget: IOffscreenTarget | null = null;
    private halfWidth: number = 0;
    private halfHeight: number = 0;

    // 光照贴图着色器 uniform
    private lmOccluderLoc: WebGLUniformLocation | null = null;
    private lmMapSizeLoc: WebGLUniformLocation | null = null;
    private lmViewTilesLoc: WebGLUniformLocation | null = null;
    private lmInvTransformLoc: WebGLUniformLocation | null = null;
    private lmImmerseLoc: WebGLUniformLocation | null = null;
    private lmLightCountLoc: WebGLUniformLocation | null = null;

    // 模糊着色器 uniform
    private blurTexLoc: WebGLUniformLocation | null = null;
    private blurTexelSizeLoc: WebGLUniformLocation | null = null;
    private blurDirLoc: WebGLUniformLocation | null = null;
    private blurRadiusLoc: WebGLUniformLocation | null = null;

    // 合成着色器 uniform
    private compSceneLoc: WebGLUniformLocation | null = null;
    private compLightmapLoc: WebGLUniformLocation | null = null;
    private compAmbientLoc: WebGLUniformLocation | null = null;

    //#endregion

    //#region CPU 暂存缓冲与脏标记

    /** LightBlock UBO 暂存数据，按 std140 连续存放 3 组 vec4[32] */
    private readonly uboBuffer: Float32Array = new Float32Array(
        FLOATS_PER_LIGHT_BLOCK
    );
    private uboDirty: boolean = true;

    /** 遮挡图暂存数据（RG8） */
    private occluderData: Uint8Array = new Uint8Array(2);
    private occluderWidth: number = 1;
    private occluderHeight: number = 1;
    private occluderDirty: boolean = true;

    /** 复用的 3x3 逆变换矩阵缓冲，避免每帧分配 */
    private readonly invTransform: Float32Array = new Float32Array(9);

    //#endregion

    constructor(private readonly renderer: IMapRenderer) {}

    //#region 外部状态更新接口

    enable(): void {
        this.enabled = true;
    }

    disable(): void {
        this.enabled = false;
    }

    /**
     * 更新当前帧的环境光参数与全部点光源数据
     */
    setSceneData(
        ambient: LightRgba,
        immersePx: number,
        blurPx: number,
        lights: readonly IResolvedPointLight[]
    ): void {
        this.ambient = ambient;
        this.immersePx = Math.max(0, immersePx);
        this.blurPx = Math.max(0, blurPx);

        const count = Math.min(lights.length, MAX_LIGHT_COUNT);
        this.lightCount = count;

        const posOffset = 0;
        const colOffset = MAX_LIGHT_COUNT * 4;
        const paramOffset = MAX_LIGHT_COUNT * 8;

        for (let i = 0; i < count; i++) {
            const light = lights[i];
            const base = i * 4;

            this.uboBuffer[posOffset + base] = light.x;
            this.uboBuffer[posOffset + base + 1] = light.y;
            this.uboBuffer[posOffset + base + 2] = light.innerRadius;
            this.uboBuffer[posOffset + base + 3] = light.radius;

            this.uboBuffer[colOffset + base] = light.color[0];
            this.uboBuffer[colOffset + base + 1] = light.color[1];
            this.uboBuffer[colOffset + base + 2] = light.color[2];
            this.uboBuffer[colOffset + base + 3] = light.color[3];

            this.uboBuffer[paramOffset + base] = light.intensity;
            this.uboBuffer[paramOffset + base + 1] = light.occluded ? 1 : 0;
            this.uboBuffer[paramOffset + base + 2] = light.height;
            this.uboBuffer[paramOffset + base + 3] = light.tyndall;
        }
        this.uboDirty = true;
    }

    /**
     * 更新当前地图的 RG8 遮挡图数据（R: 墙高, G: 四向邻接掩码）
     */
    setOccluderData(width: number, height: number, data: Uint8Array): void {
        this.occluderWidth = Math.max(1, width);
        this.occluderHeight = Math.max(1, height);
        this.occluderData = data;
        this.occluderDirty = true;
    }

    //#endregion

    //#region WebGL2 初始化与资源管理

    private createOffscreenTarget(
        gl: WebGL2RenderingContext,
        width: number,
        height: number
    ): IOffscreenTarget | null {
        const fbo = gl.createFramebuffer();
        const tex = gl.createTexture();
        if (!fbo || !tex) {
            if (fbo) gl.deleteFramebuffer(fbo);
            if (tex) gl.deleteTexture(tex);
            return null;
        }

        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA8,
            width,
            height,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            tex,
            0
        );
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);

        return { fbo, tex };
    }

    private ensureHalfTargets(
        gl: WebGL2RenderingContext,
        fullWidth: number,
        fullHeight: number
    ): boolean {
        const targetW = Math.max(1, Math.ceil(fullWidth * 0.5));
        const targetH = Math.max(1, Math.ceil(fullHeight * 0.5));
        if (
            this.lightmapTarget &&
            this.blurTarget &&
            this.halfWidth === targetW &&
            this.halfHeight === targetH
        ) {
            return true;
        }

        this.deleteOffscreenTargets(gl);
        this.lightmapTarget = this.createOffscreenTarget(gl, targetW, targetH);
        this.blurTarget = this.createOffscreenTarget(gl, targetW, targetH);
        if (!this.lightmapTarget || !this.blurTarget) {
            this.deleteOffscreenTargets(gl);
            return false;
        }
        this.halfWidth = targetW;
        this.halfHeight = targetH;
        return true;
    }

    private deleteOffscreenTargets(gl: WebGL2RenderingContext): void {
        if (this.lightmapTarget) {
            gl.deleteFramebuffer(this.lightmapTarget.fbo);
            gl.deleteTexture(this.lightmapTarget.tex);
            this.lightmapTarget = null;
        }
        if (this.blurTarget) {
            gl.deleteFramebuffer(this.blurTarget.fbo);
            gl.deleteTexture(this.blurTarget.tex);
            this.blurTarget = null;
        }
        this.halfWidth = 0;
        this.halfHeight = 0;
    }

    private uploadOccluderIfDirty(gl: WebGL2RenderingContext): void {
        if (!this.occluderDirty || !this.occluderTex) return;
        this.occluderDirty = false;

        gl.bindTexture(gl.TEXTURE_2D, this.occluderTex);
        // 地图宽度可能为奇数（如 13），RG8 每像素 2 字节，必须按 1 字节对齐避免行错位
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RG8,
            this.occluderWidth,
            this.occluderHeight,
            0,
            gl.RG,
            gl.UNSIGNED_BYTE,
            this.occluderData
        );
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.bindTexture(gl.TEXTURE_2D, null);
    }

    private uploadUboIfDirty(gl: WebGL2RenderingContext): void {
        if (!this.uboDirty || !this.lightUbo) return;
        this.uboDirty = false;

        gl.bindBuffer(gl.UNIFORM_BUFFER, this.lightUbo);
        gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.uboBuffer);
        gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    }

    init(gl: WebGL2RenderingContext, _data: IContextData): void {
        if (this.initialized) return;
        this.gl = gl;

        const lmProg = compileProgramWith(gl, lightVert, lightmapFrag);
        const blProg = compileProgramWith(gl, lightVert, blurFrag);
        const cpProg = compileProgramWith(gl, lightVert, compositeFrag);
        if (!lmProg || !blProg || !cpProg) {
            this.deleteProgram(gl, lmProg);
            this.deleteProgram(gl, blProg);
            this.deleteProgram(gl, cpProg);
            return;
        }

        const vao = gl.createVertexArray();
        const vbo = gl.createBuffer();
        const lightUbo = gl.createBuffer();
        const occluderTex = gl.createTexture();
        if (!vao || !vbo || !lightUbo || !occluderTex) {
            this.deleteProgram(gl, lmProg);
            this.deleteProgram(gl, blProg);
            this.deleteProgram(gl, cpProg);
            if (vao) gl.deleteVertexArray(vao);
            if (vbo) gl.deleteBuffer(vbo);
            if (lightUbo) gl.deleteBuffer(lightUbo);
            if (occluderTex) gl.deleteTexture(occluderTex);
            return;
        }

        this.lightmapProg = lmProg;
        this.blurProg = blProg;
        this.compositeProg = cpProg;
        this.vao = vao;
        this.vbo = vbo;
        this.lightUbo = lightUbo;
        this.occluderTex = occluderTex;

        // 全屏四边形 VAO：layout(0) 顶点坐标 + layout(1) 纹理坐标
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, FULLSCREEN_QUAD, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);

        // 光源数组 UBO
        gl.bindBuffer(gl.UNIFORM_BUFFER, lightUbo);
        gl.bufferData(
            gl.UNIFORM_BUFFER,
            this.uboBuffer.byteLength,
            gl.DYNAMIC_DRAW
        );
        gl.bindBuffer(gl.UNIFORM_BUFFER, null);
        const blockIndex = gl.getUniformBlockIndex(
            lmProg.program,
            'LightBlock'
        );
        if (blockIndex !== gl.INVALID_INDEX) {
            gl.uniformBlockBinding(
                lmProg.program,
                blockIndex,
                LIGHT_UBO_BINDING
            );
        }

        // 遮挡纹理：NEAREST 精确按格采样
        gl.bindTexture(gl.TEXTURE_2D, occluderTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);

        // 缓存 uniform 位置
        this.lmOccluderLoc = gl.getUniformLocation(
            lmProg.program,
            'u_occluder'
        );
        this.lmMapSizeLoc = gl.getUniformLocation(lmProg.program, 'u_mapSize');
        this.lmViewTilesLoc = gl.getUniformLocation(
            lmProg.program,
            'u_viewTiles'
        );
        this.lmInvTransformLoc = gl.getUniformLocation(
            lmProg.program,
            'u_invTransform'
        );
        this.lmImmerseLoc = gl.getUniformLocation(lmProg.program, 'u_immerse');
        this.lmLightCountLoc = gl.getUniformLocation(
            lmProg.program,
            'u_lightCount'
        );

        this.blurTexLoc = gl.getUniformLocation(blProg.program, 'u_texture');
        this.blurTexelSizeLoc = gl.getUniformLocation(
            blProg.program,
            'u_texelSize'
        );
        this.blurDirLoc = gl.getUniformLocation(blProg.program, 'u_dir');
        this.blurRadiusLoc = gl.getUniformLocation(blProg.program, 'u_radius');

        this.compSceneLoc = gl.getUniformLocation(cpProg.program, 'u_scene');
        this.compLightmapLoc = gl.getUniformLocation(
            cpProg.program,
            'u_lightmap'
        );
        this.compAmbientLoc = gl.getUniformLocation(
            cpProg.program,
            'u_ambient'
        );

        this.initialized = true;
        this.occluderDirty = true;
        this.uboDirty = true;
    }

    //#endregion

    //#region 多遍后处理渲染

    render(
        gl: WebGL2RenderingContext,
        input: WebGLTexture,
        output: WebGLFramebuffer | null,
        _data: IContextData
    ): void {
        if (
            !this.initialized ||
            !this.lightmapProg ||
            !this.blurProg ||
            !this.compositeProg ||
            !this.vao ||
            !this.lightUbo ||
            !this.occluderTex
        ) {
            return;
        }

        const fullW = Math.max(
            1,
            gl.drawingBufferWidth || this.renderer.canvas.width || 1
        );
        const fullH = Math.max(
            1,
            gl.drawingBufferHeight || this.renderer.canvas.height || 1
        );
        if (!this.ensureHalfTargets(gl, fullW, fullH)) return;
        const lightmapTarget = this.lightmapTarget!;
        const blurTarget = this.blurTarget!;

        this.uploadOccluderIfDirty(gl);
        this.uploadUboIfDirty(gl);

        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(this.vao);

        // Pass 1：半分辨率光照贴图生成（含 DDA 阴影、高射光高度判定与丁达尔散射）
        const cellW = Math.max(this.renderer.cellWidth, 1);
        const cellH = Math.max(this.renderer.cellHeight, 1);
        const viewTilesX = this.renderer.renderWidth / cellW;
        const viewTilesY = this.renderer.renderHeight / cellH;
        const immerseTiles = clamp(this.immersePx / cellW, 0, 0.45);
        invertMat3ColumnMajor(this.renderer.transform.mat, this.invTransform);

        gl.bindFramebuffer(gl.FRAMEBUFFER, lightmapTarget.fbo);
        gl.viewport(0, 0, this.halfWidth, this.halfHeight);
        gl.useProgram(this.lightmapProg.program);
        gl.bindBufferBase(gl.UNIFORM_BUFFER, LIGHT_UBO_BINDING, this.lightUbo);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.occluderTex);
        if (this.lmOccluderLoc) gl.uniform1i(this.lmOccluderLoc, 0);
        if (this.lmMapSizeLoc) {
            gl.uniform2i(
                this.lmMapSizeLoc,
                this.occluderWidth,
                this.occluderHeight
            );
        }
        if (this.lmViewTilesLoc) {
            gl.uniform2f(this.lmViewTilesLoc, viewTilesX, viewTilesY);
        }
        if (this.lmInvTransformLoc) {
            gl.uniformMatrix3fv(
                this.lmInvTransformLoc,
                false,
                this.invTransform
            );
        }
        if (this.lmImmerseLoc) gl.uniform1f(this.lmImmerseLoc, immerseTiles);
        if (this.lmLightCountLoc) {
            gl.uniform1i(this.lmLightCountLoc, this.lightCount);
        }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Pass 2 & 3：半分辨率分离高斯模糊（按基准渲染宽度换算半径，保持不同 DPI 下柔化观感一致）
        const blurScale =
            this.halfWidth / Math.max(this.renderer.renderWidth, 1);
        const blurRadiusHalf = this.blurPx * blurScale;
        if (blurRadiusHalf >= 0.5) {
            const invHalfW = 1 / this.halfWidth;
            const invHalfH = 1 / this.halfHeight;
            gl.useProgram(this.blurProg.program);
            if (this.blurTexLoc) gl.uniform1i(this.blurTexLoc, 0);
            if (this.blurTexelSizeLoc) {
                gl.uniform2f(this.blurTexelSizeLoc, invHalfW, invHalfH);
            }
            if (this.blurRadiusLoc) {
                gl.uniform1f(this.blurRadiusLoc, blurRadiusHalf);
            }

            // 横向模糊：lightmapTex -> blurFBO
            gl.bindFramebuffer(gl.FRAMEBUFFER, blurTarget.fbo);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, lightmapTarget.tex);
            if (this.blurDirLoc) gl.uniform2f(this.blurDirLoc, 1, 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

            // 纵向模糊：blurTex -> lightmapFBO
            gl.bindFramebuffer(gl.FRAMEBUFFER, lightmapTarget.fbo);
            gl.bindTexture(gl.TEXTURE_2D, blurTarget.tex);
            if (this.blurDirLoc) gl.uniform2f(this.blurDirLoc, 0, 1);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        // Pass 4：全分辨率合成到输出 FBO
        gl.bindFramebuffer(gl.FRAMEBUFFER, output);
        gl.viewport(0, 0, fullW, fullH);
        gl.useProgram(this.compositeProg.program);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, input);
        if (this.compSceneLoc) gl.uniform1i(this.compSceneLoc, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, lightmapTarget.tex);
        if (this.compLightmapLoc) gl.uniform1i(this.compLightmapLoc, 1);

        if (this.compAmbientLoc) {
            gl.uniform4f(
                this.compAmbientLoc,
                this.ambient[0],
                this.ambient[1],
                this.ambient[2],
                this.ambient[3]
            );
        }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // 恢复 WebGL2 状态，避免污染后续后处理效果与下一帧地图绘制
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
    }

    //#endregion

    //#region 资源销毁

    private deleteProgram(
        gl: WebGL2RenderingContext,
        prog: ICompiledProgram | null
    ): void {
        if (!prog) return;
        gl.deleteProgram(prog.program);
        gl.deleteShader(prog.vertexShader);
        gl.deleteShader(prog.fragmentShader);
    }

    /**
     * 释放全部 WebGL2 着色器、缓冲区与纹理资源
     */
    destroy(gl?: WebGL2RenderingContext | null): void {
        const ctx = gl ?? this.gl;
        if (!ctx) return;

        this.deleteOffscreenTargets(ctx);
        this.deleteProgram(ctx, this.lightmapProg);
        this.deleteProgram(ctx, this.blurProg);
        this.deleteProgram(ctx, this.compositeProg);
        this.lightmapProg = null;
        this.blurProg = null;
        this.compositeProg = null;

        if (this.vao) {
            ctx.deleteVertexArray(this.vao);
            this.vao = null;
        }
        if (this.vbo) {
            ctx.deleteBuffer(this.vbo);
            this.vbo = null;
        }
        if (this.lightUbo) {
            ctx.deleteBuffer(this.lightUbo);
            this.lightUbo = null;
        }
        if (this.occluderTex) {
            ctx.deleteTexture(this.occluderTex);
            this.occluderTex = null;
        }
        this.gl = null;
        this.initialized = false;
    }

    //#endregion
}
