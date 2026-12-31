#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_texture;
uniform vec2 u_texelSize;
uniform vec2 u_dir;
uniform float u_radius;

void main() {
    float r = clamp(u_radius, 0.0, 16.0);
    if (r < 0.5) {
        outColor = texture(u_texture, v_uv);
        return;
    }
    int steps = int(ceil(r));
    float sigma = max(r * 0.45, 0.5);
    float invTwoSigmaSq = 1.0 / (2.0 * sigma * sigma);

    vec4 sum = texture(u_texture, v_uv);
    float weightSum = 1.0;

    for (int i = 1; i <= 16; i++) {
        if (i > steps) break;
        float fi = float(i);
        float w = exp(-(fi * fi) * invTwoSigmaSq);
        vec2 offset = u_dir * u_texelSize * fi;
        sum += texture(u_texture, clamp(v_uv + offset, 0.0, 1.0)) * w;
        sum += texture(u_texture, clamp(v_uv - offset, 0.0, 1.0)) * w;
        weightSum += 2.0 * w;
    }

    outColor = sum / weightSum;
}
