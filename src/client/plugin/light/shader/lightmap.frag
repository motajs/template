#version 300 es
precision highp float;
precision mediump int;

in vec2 v_uv;
out vec4 outColor;

// 世界空间 RG8 遮挡图：R 通道为墙高 [0..1]，G 通道为四向邻接位掩码（bit0左 bit1右 bit2上 bit3下）
uniform sampler2D u_occluder;
// 当前地图宽高（格数）
uniform ivec2 u_mapSize;
// 视口标准尺寸对应的格数（renderWidth / cellWidth, renderHeight / cellHeight）
uniform vec2 u_viewTiles;
// MapRenderer.transform 的逆矩阵，将屏幕 NDC 映射回地图局部 NDC
uniform mat3 u_invTransform;
// 光线浸入遮挡墙体边缘的深度（单位：地图格）
uniform float u_immerse;
// 当前生效光源数量
uniform int u_lightCount;

const int MAX_LIGHTS = 32;
const int MAX_DDA_STEPS = 48;
const int TYNDALL_STEPS = 12;

layout(std140) uniform LightBlock {
    // xy: 光源格坐标, z: 内衰减半径(格), w: 最大照射半径(格)
    vec4 u_posRadius[MAX_LIGHTS];
    // rgba: 光源颜色与染色权重 (0..1)
    vec4 u_color[MAX_LIGHTS];
    // x: 强度倍率, y: 是否遮挡(>0.5), z: 光源高度(墙高倍数), w: 丁达尔散射强度(0..1)
    vec4 u_params[MAX_LIGHTS];
};

// Interleaved Gradient Noise：低样本下消除体积光步进带状条纹
float ign(vec2 fragCoord) {
    return fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
}

// 2D 射线与 AABB 求交，返回 (tEnter, tExit)，t 沿 ro + t * rd 归一化
vec2 intersectBox(vec2 ro, vec2 rd, vec2 bMin, vec2 bMax) {
    vec2 invRd = vec2(
        abs(rd.x) < 1e-6 ? 1e20 : 1.0 / rd.x,
        abs(rd.y) < 1e-6 ? 1e20 : 1.0 / rd.y
    );
    vec2 t0 = (bMin - ro) * invRd;
    vec2 t1 = (bMax - ro) * invRd;
    vec2 tMin = min(t0, t1);
    vec2 tMax = max(t0, t1);
    return vec2(max(tMin.x, tMin.y), min(tMax.x, tMax.y));
}

// 2.5D 网格 DDA 遮挡检测：支持相邻墙无缝拼接 + 暴露墙面 immerse 浸墙 + 高射光高度 H 有限影长
float traceVisibility(vec2 origin, float zOrigin, vec2 lightPos, float lightHeight) {
    vec2 rd = lightPos - origin;
    float dist = length(rd);
    if (dist < 1e-4) return 1.0;

    ivec2 cell = ivec2(floor(origin));
    ivec2 endCell = ivec2(floor(lightPos));

    ivec2 stepDir = ivec2(rd.x >= 0.0 ? 1 : -1, rd.y >= 0.0 ? 1 : -1);
    vec2 tDelta = vec2(
        abs(rd.x) < 1e-6 ? 1e20 : abs(1.0 / rd.x),
        abs(rd.y) < 1e-6 ? 1e20 : abs(1.0 / rd.y)
    );
    float nextX = rd.x >= 0.0 ? (float(cell.x + 1) - origin.x) : (origin.x - float(cell.x));
    float nextY = rd.y >= 0.0 ? (float(cell.y + 1) - origin.y) : (origin.y - float(cell.y));
    vec2 tMax = vec2(
        abs(rd.x) < 1e-6 ? 1e20 : nextX * tDelta.x,
        abs(rd.y) < 1e-6 ? 1e20 : nextY * tDelta.y
    );

    float tCurr = 0.0;
    for (int stepIdx = 0; stepIdx < MAX_DDA_STEPS; stepIdx++) {
        // 高射光射线高度超过最高墙顶 1.0 后不可能再被遮挡，提前退出
        if (lightHeight > 1.0 && mix(zOrigin, lightHeight, tCurr) >= 1.0) {
            return 1.0;
        }
        if (
            cell != endCell &&
            cell.x >= 0 &&
            cell.y >= 0 &&
            cell.x < u_mapSize.x &&
            cell.y < u_mapSize.y
        ) {
            vec2 occ = texelFetch(u_occluder, cell, 0).rg;
            if (occ.r > 0.001) {
                int mask = int(floor(occ.g * 255.0 + 0.5));
                float padL = (mask & 1) != 0 ? 0.0 : u_immerse;
                float padR = (mask & 2) != 0 ? 0.0 : u_immerse;
                float padT = (mask & 4) != 0 ? 0.0 : u_immerse;
                float padB = (mask & 8) != 0 ? 0.0 : u_immerse;
                vec2 bMin = vec2(float(cell.x) + padL, float(cell.y) + padT);
                vec2 bMax = vec2(float(cell.x + 1) - padR, float(cell.y + 1) - padB);
                vec2 hit = intersectBox(origin, rd, bMin, bMax);
                if (hit.y > 0.0001 && hit.x < min(1.0, hit.y)) {
                    float tHit = max(hit.x, 0.0);
                    float zHit = mix(zOrigin, lightHeight, tHit);
                    if (zHit < occ.r) {
                        return 0.0;
                    }
                }
            }
        }

        if (cell == endCell || tCurr >= 1.0) {
            break;
        }
        if (tMax.x < tMax.y) {
            tCurr = tMax.x;
            tMax.x += tDelta.x;
            cell.x += stepDir.x;
        } else {
            tCurr = tMax.y;
            tMax.y += tDelta.y;
            cell.y += stepDir.y;
        }
    }
    return 1.0;
}

// 平滑径向衰减：innerRadius 内保持 1.0，outerRadius 处平滑落到 0.0
float radialFalloff(float dist, float innerR, float outerR) {
    if (dist >= outerR) return 0.0;
    if (dist <= innerR) return 1.0;
    float t = clamp((outerR - dist) / max(outerR - innerR, 1e-4), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

void main() {
    vec2 screenNdc = v_uv * 2.0 - 1.0;
    vec2 mapNdc = (u_invTransform * vec3(screenNdc, 1.0)).xy;
    vec2 worldTile = vec2(
        (mapNdc.x + 1.0) * 0.5 * u_viewTiles.x,
        (1.0 - mapNdc.y) * 0.5 * u_viewTiles.y
    );

    vec3 accColor = vec3(0.0);
    float accReveal = 0.0;
    float noise = ign(gl_FragCoord.xy);

    for (int i = 0; i < MAX_LIGHTS; i++) {
        if (i >= u_lightCount) break;
        vec4 pr = u_posRadius[i];
        vec4 col = u_color[i];
        vec4 param = u_params[i];

        vec2 lightPos = pr.xy;
        float innerR = pr.z;
        float outerR = pr.w;
        float intensity = param.x;
        bool occluded = param.y > 0.5;
        float lightHeight = param.z;
        float tyndall = param.w;

        if (outerR <= 0.0 || intensity <= 0.0) continue;

        float dist = distance(worldTile, lightPos);
        if (dist >= outerR) continue;

        float falloff = radialFalloff(dist, innerR, outerR);
        float vis = occluded
            ? traceVisibility(worldTile, 0.0, lightPos, lightHeight)
            : 1.0;
        float direct = clamp(falloff * intensity * vis, 0.0, 1.0);

        float volumetric = 0.0;
        if (occluded && tyndall > 0.001) {
            float scatterSum = 0.0;
            vec2 toLightDir = dist > 1e-4 ? (lightPos - worldTile) / dist : vec2(0.0);
            if (lightHeight > 1.05) {
                // 高射光体积散射：沿像素上方微倾空气柱积分，越过墙顶斜射出光柱
                float maxColumnZ = min(lightHeight * 0.85, 1.35);
                for (int k = 0; k < TYNDALL_STEPS; k++) {
                    float u = (float(k) + noise) / float(TYNDALL_STEPS);
                    float zSample = u * maxColumnZ;
                    vec2 samplePos = worldTile + toLightDir * (u * 0.35);
                    float sv = traceVisibility(samplePos, zSample, lightPos, lightHeight);
                    scatterSum += sv * (1.0 - 0.35 * u);
                }
            } else {
                // 低位缝隙丁达尔：沿像素到光源方向采样空气散射，门缝柱缝拉出光束
                for (int k = 0; k < TYNDALL_STEPS; k++) {
                    float u = (float(k) + noise) / float(TYNDALL_STEPS);
                    vec2 samplePos = mix(worldTile, lightPos, u * 0.65);
                    float sampleDist = distance(samplePos, lightPos);
                    float sf = radialFalloff(sampleDist, innerR, outerR);
                    float sv = traceVisibility(samplePos, 0.0, lightPos, lightHeight);
                    scatterSum += sv * sf;
                }
            }
            volumetric = clamp((scatterSum / float(TYNDALL_STEPS)) * tyndall * intensity * falloff, 0.0, 1.0);
        }

        float reveal = clamp(direct + volumetric * 0.65, 0.0, 1.0);
        // 顺序无关的 Screen 累积，多盏灯叠加平滑自然且不依赖添加顺序
        accReveal = 1.0 - (1.0 - accReveal) * (1.0 - reveal);

        vec3 tint = col.rgb * clamp(col.a * (direct + volumetric * 1.15), 0.0, 1.0);
        if (col.a < 0.01 && volumetric > 0.001) {
            tint += vec3(0.95, 0.96, 1.0) * (volumetric * 0.28);
        }
        accColor = 1.0 - (1.0 - accColor) * (1.0 - clamp(tint, 0.0, 1.0));
    }

    outColor = vec4(accColor, accReveal);
}
