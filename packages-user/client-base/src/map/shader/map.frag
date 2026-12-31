#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec4 v_texCoord;
flat in vec4 v_texBounds;

out vec4 outColor;

uniform sampler2DArray u_sampler;

void main() {
    vec2 texSize = vec2(textureSize(u_sampler, 0).xy);
    vec2 fw = fwidth(v_texCoord.xy);
    vec4 texColor;
    // 仅在缩小时启用 4 点旋转网格超采样并钳位在图块安全边界内，正常/放大时保持锐利最近邻
    if (max(fw.x * texSize.x, fw.y * texSize.y) > 1.05) {
        vec2 o1 = vec2(0.125, 0.375) * fw;
        vec2 o2 = vec2(-0.375, 0.125) * fw;
        vec4 s0 = texture(
            u_sampler,
            vec3(clamp(v_texCoord.xy + o1, v_texBounds.xy, v_texBounds.zw), v_texCoord.z)
        );
        vec4 s1 = texture(
            u_sampler,
            vec3(clamp(v_texCoord.xy - o1, v_texBounds.xy, v_texBounds.zw), v_texCoord.z)
        );
        vec4 s2 = texture(
            u_sampler,
            vec3(clamp(v_texCoord.xy + o2, v_texBounds.xy, v_texBounds.zw), v_texCoord.z)
        );
        vec4 s3 = texture(
            u_sampler,
            vec3(clamp(v_texCoord.xy - o2, v_texBounds.xy, v_texBounds.zw), v_texCoord.z)
        );
        // 按预乘 alpha 加权平均，避免透明背景像素把黑色混入精灵边缘
        float alphaSum = s0.a + s1.a + s2.a + s3.a;
        vec3 rgbSum =
            s0.rgb * s0.a + s1.rgb * s1.a + s2.rgb * s2.a + s3.rgb * s3.a;
        texColor = alphaSum > 0.001
            ? vec4(rgbSum / alphaSum, alphaSum * 0.25)
            : vec4(0.0);
    } else {
        vec2 clampedUV = clamp(v_texCoord.xy, v_texBounds.xy, v_texBounds.zw);
        texColor = texture(u_sampler, vec3(clampedUV, v_texCoord.z));
    }

    float alpha = texColor.a * v_texCoord.a;
    // 低于阈值的透明像素直接 discard 来避免写深度区
    // 这里主要是为了剔除非透明素材的透明像素，如果素材有半透明像素需要单独声明为半透明素材
    if (alpha < 0.004) discard;
    outColor = vec4(texColor.rgb, alpha);
}
