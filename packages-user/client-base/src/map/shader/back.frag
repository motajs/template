#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec3 v_texCoord;
out vec4 outColor;

uniform sampler2DArray u_sampler;

void main() {
    vec2 texSize = vec2(textureSize(u_sampler, 0).xy);
    vec2 fw = fwidth(v_texCoord.xy);
    // 缩小时启用 4 点旋转网格超采样，抑制地板纹理近邻降采样锯齿与摩尔纹
    if (max(fw.x * texSize.x, fw.y * texSize.y) > 1.05) {
        vec2 o1 = vec2(0.125, 0.375) * fw;
        vec2 o2 = vec2(-0.375, 0.125) * fw;
        vec4 s0 = texture(u_sampler, vec3(v_texCoord.xy + o1, v_texCoord.z));
        vec4 s1 = texture(u_sampler, vec3(v_texCoord.xy - o1, v_texCoord.z));
        vec4 s2 = texture(u_sampler, vec3(v_texCoord.xy + o2, v_texCoord.z));
        vec4 s3 = texture(u_sampler, vec3(v_texCoord.xy - o2, v_texCoord.z));
        outColor = (s0 + s1 + s2 + s3) * 0.25;
        return;
    }
    outColor = texture(u_sampler, v_texCoord);
}
