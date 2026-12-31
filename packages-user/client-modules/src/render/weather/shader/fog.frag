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

float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
        v += amp * valueNoise(p);
        p = rot * p * 2.04 + vec2(11.7, 5.3);
        amp *= 0.5;
    }
    return v;
}

// 9 点柔光散射采样，让雾浓区域呈现真实的光学“雾蒙蒙”虚化质感而非生硬蒙版
vec3 sampleMistyScene(vec2 uv, float blurPx) {
    vec2 texel = blurPx / max(u_resolution, vec2(1.0));
    vec3 sum = texture(u_input, uv).rgb * 0.24;
    sum += texture(u_input, clamp(uv + vec2(texel.x, 0.0), 0.001, 0.999)).rgb * 0.11;
    sum += texture(u_input, clamp(uv + vec2(-texel.x, 0.0), 0.001, 0.999)).rgb * 0.11;
    sum += texture(u_input, clamp(uv + vec2(0.0, texel.y), 0.001, 0.999)).rgb * 0.11;
    sum += texture(u_input, clamp(uv + vec2(0.0, -texel.y), 0.001, 0.999)).rgb * 0.11;
    vec2 diag = texel * 0.75;
    sum += texture(u_input, clamp(uv + vec2(diag.x, diag.y), 0.001, 0.999)).rgb * 0.08;
    sum += texture(u_input, clamp(uv + vec2(-diag.x, diag.y), 0.001, 0.999)).rgb * 0.08;
    sum += texture(u_input, clamp(uv + vec2(diag.x, -diag.y), 0.001, 0.999)).rgb * 0.08;
    sum += texture(u_input, clamp(uv + vec2(-diag.x, -diag.y), 0.001, 0.999)).rgb * 0.08;
    return sum;
}

void main() {
    float intensity = clamp((u_level - 1.0) / 9.0, 0.0, 1.0);
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = vec2(v_uv.x * aspect, v_uv.y);

    // 三层不同速度/尺度的卷动雾团（域扭曲形成真实流动丝缕，而非均匀灰层）
    float t = u_time * (0.055 + 0.055 * intensity);
    vec2 warp = vec2(
        fbm(p * 2.0 + vec2(t * 0.85, -t * 0.35)),
        fbm(p * 2.0 + vec2(-t * 0.45, t * 0.65) + vec2(5.2, 1.3))
    );
    float bank = fbm(p * 1.9 + warp * 1.15 + vec2(t * 1.0, t * 0.2));
    float wisps = fbm(p * 4.2 + warp * 0.75 + vec2(-t * 1.25, t * 0.45));
    float fineMist = fbm(p * 7.5 + vec2(t * 1.6, -t * 0.55));

    // 拉开雾团浓淡对比，既有透亮的雾隙也有翻涌的浓雾带
    float ribbonA = smoothstep(0.32, 0.78, bank);
    float ribbonB = smoothstep(0.36, 0.82, wisps);
    float mist = clamp(ribbonA * 0.58 + ribbonB * 0.32 + fineMist * 0.22, 0.0, 1.0);

    // 如已加载 fog.png，融合为局部流动雾气纹理
    if (u_hasOverlay > 0.5) {
        vec2 uv1 = v_uv * 1.3 + vec2(t * 0.55, t * 0.22);
        vec2 uv2 = v_uv * 2.0 - vec2(t * 0.38, -t * 0.26);
        vec4 tex1 = texture(u_overlay, uv1);
        vec4 tex2 = texture(u_overlay, uv2);
        float texMist = (tex1.a + tex2.a) * 0.5;
        mist = clamp(mist * 0.75 + texMist * 0.48, 0.0, 1.0);
    }

    // 边缘偏浓、中心适度通透，保持可玩性
    float dist = length((v_uv - 0.5) * vec2(aspect, 1.0));
    float edgeWeight = mix(0.58, 1.28, smoothstep(0.10, 0.75, dist));
    float fogDensity = clamp(mist * edgeWeight * mix(0.28, 0.86, intensity), 0.0, 0.88);

    // 光学雾散射：随雾浓度动态放大柔化模糊半径（1.5px ~ 5.5px）
    float blurRadius = fogDensity * mix(2.2, 6.0, intensity);
    vec3 sharpScene = texture(u_input, v_uv).rgb;
    vec3 blurredScene = sampleMistyScene(v_uv, blurRadius);
    vec3 scene = mix(sharpScene, blurredScene, clamp(fogDensity * 1.25, 0.0, 0.92));

    // 真实雾气会抬升暗部并降低饱和度、让高光泛出乳白散射晕
    float luma = dot(scene, vec3(0.299, 0.587, 0.114));
    vec3 lowSat = mix(scene, vec3(luma), fogDensity * 0.48);
    vec3 mistColor = mix(vec3(0.76, 0.83, 0.88), vec3(0.92, 0.95, 0.98), ribbonB);

    // 暗部乳白抬升 + 雾团叠加
    vec3 lifted = lowSat + mistColor * (fogDensity * 0.18 * (1.0 - luma));
    vec3 color = mix(lifted, mistColor, fogDensity * 0.62);

    outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
