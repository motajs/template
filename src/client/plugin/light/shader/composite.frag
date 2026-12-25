#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_scene;
uniform sampler2D u_lightmap;
uniform vec4 u_ambient;

void main() {
    vec4 scene = texture(u_scene, v_uv);
    vec4 lm = texture(u_lightmap, v_uv);

    // 根据光照透光率驱散环境暗幕，同时用软叠加着色避免亮色贴图过曝发白
    float darkAlpha = clamp(u_ambient.a * (1.0 - lm.a), 0.0, 1.0);
    vec3 darkened = mix(scene.rgb, u_ambient.rgb, darkAlpha);
    vec3 lit = darkened + lm.rgb * (1.0 - darkened * 0.72) * 0.65;

    outColor = vec4(clamp(lit, 0.0, 1.0), scene.a);
}
