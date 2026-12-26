#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_input;
uniform sampler2D u_overlay;
uniform float u_hasOverlay;
uniform float u_time;
uniform float u_level;
uniform vec2 u_resolution;

float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm3(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
        v += amp * valueNoise(p);
        p = rot * p * 2.02 + vec2(7.1, 3.7);
        amp *= 0.5;
    }
    return v;
}

// 采样云朵密度：优先用两层不同流速与尺度的 cloud.png 硬件纹理采样（极低 GPU 开销），无贴图时回退轻量 3 阶 FBM
float sampleCloudShape(vec2 uv, float aspect, float t, float coverage) {
    float raw;
    if (u_hasOverlay > 0.5) {
        vec2 uv1 = vec2(uv.x * 0.58 * aspect + t * 0.30, uv.y * 0.95 + t * 0.09);
        vec2 uv2 = vec2(uv.x * 0.92 * aspect + t * 0.18 + 0.37, uv.y * 1.45 - t * 0.05 + 0.21);
        float a1 = texture(u_overlay, uv1).a;
        float a2 = texture(u_overlay, uv2).a;
        raw = a1 * 0.65 + a2 * 0.50;
    } else {
        vec2 p = vec2(uv.x * aspect, uv.y);
        raw = fbm3(p * 2.4 + vec2(t * 0.9, t * 0.28));
    }

    float threshold = mix(0.46, 0.20, coverage);
    return smoothstep(threshold, threshold + 0.36, raw);
}

void main() {
    float intensity = clamp((u_level - 1.0) / 9.0, 0.0, 1.0);
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    float t = u_time * (0.045 + 0.055 * intensity);

    // 1. 地面云影（向右下偏移采样）
    vec2 shadowUv = v_uv - vec2(0.05, -0.05);
    float shadowMask = sampleCloudShape(shadowUv, aspect, t, intensity);

    // 2. 半空实体白云，利用硬件屏幕导数 dFdx/dFdy 零开销求受光面梯度
    float cloudMask = sampleCloudShape(v_uv, aspect, t, intensity);
    float grad = (-dFdx(cloudMask) + dFdy(cloudMask)) * 28.0;
    float rimLight = clamp(grad + 0.58, 0.0, 1.0);

    vec4 base = texture(u_input, v_uv);

    // 云影压暗地图地面，云隙保留自然通透并透出微微暖阳
    float shadowDepth = mix(0.24, 0.50, intensity);
    vec3 ground = base.rgb * mix(vec3(1.0), vec3(0.58, 0.66, 0.82), shadowMask * shadowDepth);
    float sunGap = (1.0 - shadowMask) * (1.0 - cloudMask);
    ground += vec3(0.05, 0.045, 0.02) * sunGap * (0.4 + 0.4 * intensity);

    // 叠加清晰可见的半透明蓬松白云（受光面银白、背光面冷蓝灰）
    vec3 cloudColor = mix(vec3(0.74, 0.80, 0.89), vec3(0.97, 0.98, 1.0), rimLight);
    float cloudAlpha = cloudMask * mix(0.32, 0.62, intensity);
    vec3 color = mix(ground, cloudColor, cloudAlpha);

    outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
