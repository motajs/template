#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_input;
uniform float u_time;
uniform float u_level;
uniform vec2 u_resolution;

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}

// 单层斜向雨丝（带尾迹渐隐与错落随机）
float rainLayer(vec2 uv, float cols, float rows, float speed, float wind, float thickness, float density) {
    vec2 p = uv;
    p.x += p.y * wind;
    p.y -= u_time * speed;

    vec2 grid = vec2(cols, rows);
    vec2 cell = floor(p * grid);
    vec2 f = fract(p * grid);

    vec2 rnd = hash22(cell);
    if (rnd.x > density) return 0.0;

    float xCenter = 0.15 + rnd.y * 0.7;
    float dx = abs(f.x - xCenter);
    float widthMask = smoothstep(thickness, thickness * 0.15, dx);

    // 雨丝头部偏亮、尾部渐细淡出
    float len = 0.45 + 0.45 * fract(rnd.x * 17.3);
    float head = fract(rnd.y * 13.7 + u_time * (0.2 + rnd.x * 0.15));
    float localY = fract(f.y - head);
    float lengthMask = smoothstep(0.0, 0.08, localY) * smoothstep(len, 0.08, localY);

    return widthMask * lengthMask * (0.65 + 0.35 * rnd.y);
}

// 地面细微溅水波纹
float rainRipples(vec2 uv, float aspect, float density) {
    vec2 p = vec2(uv.x * aspect, uv.y) * 9.0;
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;

    vec2 rnd = hash22(cell + 19.7);
    if (rnd.x > density) return 0.0;

    float phase = fract(u_time * (0.9 + rnd.y * 0.6) + rnd.x * 6.2831);
    vec2 center = (rnd - 0.5) * 0.5;
    float d = length(f - center);
    float radius = phase * 0.36;
    float ring = smoothstep(0.035, 0.0, abs(d - radius));
    float fade = (1.0 - phase) * (1.0 - phase);
    return ring * fade;
}

// 远景雷电折线轮廓（仅在主闪瞬间于画面上方闪现）
float lightningBolt(vec2 sp, float seed) {
    float baseX = 0.18 + hash12(vec2(seed, 3.17)) * 0.64;
    // 用多频正弦叠加构造不规则折线主干
    float zig =
        sin(sp.y * 22.0 + seed * 11.3) * 0.028 +
        sin(sp.y * 53.0 + seed * 27.1) * 0.012 +
        sin(sp.y * 107.0 + seed * 5.7) * 0.005;
    float boltX = baseX + zig + (sp.y - 0.2) * (hash12(vec2(seed, 9.41)) - 0.5) * 0.25;
    float d = abs(sp.x - boltX);
    float core = smoothstep(0.006, 0.0012, d);
    float glow = exp(-d * 26.0) * 0.55;
    // 主干从顶部劈落至中上部逐渐消散
    float vertMask = smoothstep(0.78, 0.18, sp.y);
    return (core + glow) * vertMask;
}

void main() {
    float intensity = clamp((u_level - 1.0) / 9.0, 0.0, 1.0);
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 sp = vec2(v_uv.x, 1.0 - v_uv.y);

    float wind = 0.16 + 0.16 * intensity;
    float density = mix(0.22, 0.80, intensity);

    // 三层视差雨丝：远景细密、中景主体、近景高亮
    float farRain = rainLayer(sp + vec2(0.13, 0.0), 46.0 * aspect, 7.0, 1.55 + 0.4 * intensity, wind * 0.85, 0.045, density * 0.88);
    float midRain = rainLayer(sp + vec2(0.37, 0.2), 28.0 * aspect, 4.5, 2.35 + 0.6 * intensity, wind, 0.055, density);
    float nearRain = rainLayer(sp + vec2(0.71, 0.5), 16.0 * aspect, 3.0, 3.25 + 0.8 * intensity, wind * 1.15, 0.068, density * 0.72);

    float ripples = rainRipples(sp, aspect, mix(0.12, 0.48, intensity));

    // 近景雨滴对背景产生轻微折射偏移
    vec2 refractOffset = vec2(nearRain * 0.0045, -nearRain * 0.0025);
    vec4 base = texture(u_input, clamp(v_uv + refractOffset, 0.001, 0.999));

    // 阴雨冷色调与暗角
    float luma = dot(base.rgb, vec3(0.299, 0.587, 0.114));
    vec3 desaturated = mix(base.rgb, vec3(luma), 0.12 + 0.22 * intensity);
    vec3 coolTint = desaturated * mix(vec3(1.0), vec3(0.80, 0.87, 1.02), 0.25 + 0.42 * intensity);

    vec2 centered = v_uv - 0.5;
    float vignette = 1.0 - dot(centered, centered) * (0.28 + 0.42 * intensity);
    vec3 color = coolTint * clamp(vignette, 0.56, 1.0);

    // 叠加雨丝与水花高光
    vec3 streakColor = vec3(0.78, 0.90, 1.0);
    float rainStrength = farRain * 0.24 + midRain * 0.40 + nearRain * 0.56;
    color = mix(color, streakColor, clamp(rainStrength * (0.65 + 0.35 * intensity), 0.0, 0.82));
    color += vec3(0.75, 0.88, 1.0) * ripples * (0.12 + 0.16 * intensity);

    // 雷雨效果（level >= 7）：自然双闪天光 + 瞬时电光折线
    if (u_level >= 7.0) {
        float stormFactor = clamp((u_level - 6.5) / 3.5, 0.0, 1.0);
        // 周期约 3.2~4.2 秒，高等级触发更频繁
        float period = mix(4.2, 2.8, stormFactor);
        float slot = floor(u_time / period);
        float localT = fract(u_time / period) * period;
        float triggerTime = 0.4 + hash12(vec2(slot, 12.37)) * (period * 0.45);
        float chance = hash12(vec2(slot, 7.13));

        if (chance > 0.28 && localT >= triggerTime) {
            float dt = localT - triggerTime;
            // 主闪 + 0.14 秒后二次余闪
            float flash1 = exp(-dt * 11.0);
            float dt2 = max(dt - 0.14, 0.0);
            float flash2 = step(0.14, dt) * 0.72 * exp(-dt2 * 14.0);
            float flash = (flash1 + flash2) * step(dt, 0.65);

            // 天光从上方照亮整个地图并打亮雨丝
            float skyGrad = mix(0.65, 1.25, 1.0 - sp.y);
            vec3 flashCol = vec3(0.72, 0.84, 1.0);
            color += flashCol * flash * skyGrad * (0.34 + 0.28 * stormFactor);
            color += vec3(0.90, 0.96, 1.0) * rainStrength * flash * 0.45;

            // 主闪极短窗口内浮现电光折线
            float bolt = lightningBolt(sp, slot) * flash1 * step(dt, 0.16);
            color += vec3(0.86, 0.93, 1.0) * bolt * (0.45 + 0.45 * stormFactor);
        }
    }

    outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
