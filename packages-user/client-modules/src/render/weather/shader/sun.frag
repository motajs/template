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

// 温暖漂浮微尘光斑
float dustMotes(vec2 uv, float aspect, float t) {
    vec2 p = vec2(uv.x * aspect, uv.y) * 8.0;
    p += vec2(-t * 0.12, t * 0.18);
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;
    float h = hash21(cell + 3.7);
    if (h < 0.74) return 0.0;
    float phase = h * 6.2831;
    vec2 center = vec2(sin(t * 0.7 + phase), cos(t * 0.55 + phase)) * 0.25;
    float d = length(f - center);
    float glow = smoothstep(0.11, 0.01, d);
    float pulse = 0.55 + 0.45 * sin(t * 1.9 + phase);
    return glow * pulse;
}

void main() {
    float intensity = clamp((u_level - 1.0) / 9.0, 0.0, 1.0);
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 sp = vec2(v_uv.x, 1.0 - v_uv.y);

    // 光源位于画面右上方外部，形成自然斜向丁达尔光束
    vec2 sunPos = vec2(1.06, -0.06);
    vec2 delta = (sp - sunPos) * vec2(aspect, 1.0);
    float dist = length(delta);
    float angle = atan(delta.y, delta.x);

    // 多频柔和体积光束（带缓慢呼吸起伏）
    float breath = 0.86 + 0.14 * sin(u_time * 0.85);
    float ray1 = 0.5 + 0.5 * sin(angle * 11.0 + u_time * 0.32);
    float ray2 = 0.5 + 0.5 * sin(angle * 19.0 - u_time * 0.21 + 1.4);
    float ray3 = 0.5 + 0.5 * sin(angle * 6.0 + u_time * 0.14 + 2.7);
    float rays = pow(ray1 * 0.50 + ray2 * 0.30 + ray3 * 0.20, 1.8);
    float rayFalloff = exp(-dist * 1.45);
    float sunHalo = exp(-dist * 2.6);

    float motes = dustMotes(sp, aspect, u_time) * exp(-dist * 0.9);

    vec4 base = texture(u_input, v_uv);

    // 柔和暖金色调增强
    vec3 warm = base.rgb * mix(vec3(1.0), vec3(1.06, 1.02, 0.94), 0.30 + 0.35 * intensity);
    vec3 beamColor = vec3(1.0, 0.91, 0.68);
    vec3 haloColor = vec3(1.0, 0.95, 0.80);

    float beamWeight = rays * rayFalloff * breath * mix(0.14, 0.42, intensity);
    float haloWeight = sunHalo * breath * mix(0.10, 0.32, intensity);

    vec3 color = warm + beamColor * beamWeight + haloColor * haloWeight;
    color += vec3(1.0, 0.95, 0.78) * motes * (0.14 + 0.18 * intensity);

    // 如已加载 sun.png，按柔和呼吸透明度叠加原贴图光晕
    if (u_hasOverlay > 0.5) {
        vec4 tex = texture(u_overlay, sp);
        float texAlpha = tex.a * breath * mix(0.08, 0.28, intensity);
        color = mix(color, max(color, tex.rgb), texAlpha);
    }

    outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
