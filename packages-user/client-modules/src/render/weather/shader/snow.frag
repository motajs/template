#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_input;
uniform float u_time;
uniform float u_level;
uniform vec2 u_resolution;

float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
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

// 单层景深雪花（支持强风斜吹、正弦飘摆、3x3 无截断邻域）
float snowLayer(
    vec2 uv,
    float aspect,
    float scale,
    float fallSpeed,
    float windSpeed,
    float windShear,
    float swayAmp,
    float swayFreq,
    float radius,
    float softness,
    float density
) {
    vec2 p = vec2(uv.x * aspect, uv.y) * scale;
    p.x += p.y * windShear - u_time * windSpeed;
    p.y -= u_time * fallSpeed;
    p.x += sin(u_time * swayFreq + p.y * 0.42) * swayAmp;

    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;

    float accum = 0.0;
    for (int ox = -1; ox <= 1; ox++) {
        for (int oy = -1; oy <= 1; oy++) {
            vec2 neighbor = vec2(float(ox), float(oy));
            vec2 id = cell + neighbor;
            vec2 rnd = hash22(id + scale * 3.17);
            if (rnd.x > density) continue;

            float phase = rnd.y * 6.28318;
            vec2 drift = vec2(
                sin(u_time * (swayFreq + rnd.x * 0.8) + phase) * 0.25,
                cos(u_time * 0.7 + phase) * 0.10
            );
            vec2 center = neighbor + (rnd - 0.5) * 0.56 + drift;
            float d = length(f - center);
            float r = radius * (0.65 + 0.60 * fract(rnd.x * 19.1));
            float flake = smoothstep(r, r * softness, d);
            float twinkle = 0.78 + 0.22 * sin(u_time * 2.4 + phase);
            accum += flake * twinkle;
        }
    }
    return clamp(accum, 0.0, 1.0);
}

void main() {
    float intensity = clamp((u_level - 1.0) / 9.0, 0.0, 1.0);
    // 高等级（level >= 6）逐步进入大雪纷飞 / 暴风雪态势
    float blizzard = smoothstep(0.45, 1.0, intensity);
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 sp = vec2(v_uv.x, 1.0 - v_uv.y);

    float density = mix(0.24, 0.94, intensity);
    float speedMul = mix(1.0, 2.35, blizzard);
    float windBase = mix(0.05, 3.6, blizzard);
    float shear = mix(0.04, 0.42, blizzard);

    // 五层景深雪花：极远雪尘 + 远景细雪 + 中远景 + 中近景 + 近景大柔焦飞雪
    float s0 = snowLayer(sp + vec2(0.07, 0.51), aspect, 28.0, 0.55 * speedMul, windBase * 0.45, shear * 0.7, 0.25, 0.8, 0.11, 0.30, density * (0.4 + 0.6 * blizzard));
    float s1 = snowLayer(sp, aspect, 18.0, 0.75 * speedMul, windBase * 0.65, shear * 0.85, 0.38, 1.0, 0.125, 0.24, density * 0.95);
    float s2 = snowLayer(sp + vec2(0.23, 0.41), aspect, 12.0, 1.15 * speedMul, windBase * 0.95, shear, 0.55, 1.3, 0.155, 0.20, density * 0.90);
    float s3 = snowLayer(sp + vec2(0.61, 0.17), aspect, 7.2, 1.65 * speedMul, windBase * 1.35, shear * 1.15, 0.72, 1.6, 0.19, 0.15, density * 0.70);
    float s4 = snowLayer(sp + vec2(0.89, 0.73), aspect, 4.2, 2.25 * speedMul, windBase * 1.85, shear * 1.25, 0.85, 1.9, 0.24, 0.08, density * (0.28 + 0.38 * blizzard));

    // 高等级横向吹雪风雾条纹，强化大雪纷飞的动势
    float windStreak = 0.0;
    if (blizzard > 0.01) {
        vec2 wp = vec2(sp.x * aspect * 1.8 - u_time * (1.4 + 1.2 * blizzard), sp.y * 7.5 - u_time * 0.85);
        wp.x += sp.y * 1.4;
        float n1 = valueNoise(wp);
        float n2 = valueNoise(wp * 2.1 + vec2(-u_time * 0.9, 3.1));
        windStreak = smoothstep(0.42, 0.85, n1 * 0.6 + n2 * 0.4) * blizzard * 0.24;
    }

    vec4 base = texture(u_input, v_uv);

    // 清冷冬日调色与四角霜白柔光
    vec3 frosty = mix(base.rgb, base.rgb * vec3(0.92, 0.96, 1.06), 0.22 + 0.34 * intensity);
    vec2 centered = v_uv - 0.5;
    float edgeFrost = smoothstep(0.16, 0.70, length(centered)) * (0.06 + 0.18 * intensity);
    vec3 color = mix(frosty, vec3(0.90, 0.95, 1.0), edgeFrost + windStreak);

    // 逐层叠加雪花亮度
    vec3 snowCol = vec3(0.97, 0.99, 1.0);
    float snowMask = s0 * 0.32 + s1 * 0.45 + s2 * 0.65 + s3 * 0.82 + s4 * 0.68;
    color = mix(color, snowCol, clamp(snowMask, 0.0, 0.96));

    outColor = vec4(color, 1.0);
}
