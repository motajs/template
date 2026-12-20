import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** v2 动画文件头签名 `ANIM` */
const ANIMATION_SIGNATURE = 0x414e494d;
/** v2 动画版本号 */
const ANIMATION_VERSION = 2;
/** 固定头部长度（字节） */
const ANIMATION_HEADER_SIZE = 16;

interface ILegacyAnimationJson {
    readonly ratio?: number;
    readonly se?:
        | string
        | Record<
              string,
              string | { readonly name: string; readonly pitch?: number }
          >;
    readonly pitch?: Record<string, number>;
    readonly blend?: number;
    readonly bitmaps: readonly string[];
    readonly frames: readonly (readonly (readonly number[])[])[];
}

interface IPackedSprite {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

interface IPackResult {
    readonly bitmaps: readonly IPackedSprite[];
    readonly webpBase64: string;
}

interface IV2Sound {
    readonly name: string;
    readonly pitch?: number;
}

interface IV2Frame {
    readonly objects?: readonly number[][];
    readonly sound?: readonly IV2Sound[];
}

interface IV2Meta {
    readonly ratio: number;
    readonly blend: number;
    readonly bitmaps: readonly IPackedSprite[];
    readonly frame: readonly IV2Frame[];
}

const PYTHON_PACK_SCRIPT = `
import base64, io, json, sys
from PIL import Image

payload = json.loads(sys.stdin.read())
images = []
for b64 in payload["images"]:
    raw = base64.b64decode(b64)
    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    images.append(img)

if not images:
    print(json.dumps({"bitmaps": [], "webpBase64": ""}))
    sys.exit(0)

# 按行做简易货架装箱，保证单张无损 WebP 紧凑且无像素重叠
max_row_w = max(max(im.width for im in images), 512)
rects = []
cur_x = 0
cur_y = 0
row_h = 0
atlas_w = 0
for im in images:
    if cur_x > 0 and cur_x + im.width > max_row_w:
        cur_x = 0
        cur_y += row_h
        row_h = 0
    rects.append({"x": cur_x, "y": cur_y, "width": im.width, "height": im.height})
    cur_x += im.width
    row_h = max(row_h, im.height)
    atlas_w = max(atlas_w, cur_x)

atlas_h = cur_y + row_h
atlas = Image.new("RGBA", (max(1, atlas_w), max(1, atlas_h)), (0, 0, 0, 0))
for im, r in zip(images, rects):
    atlas.paste(im, (r["x"], r["y"]))

buf = io.BytesIO()
atlas.save(buf, format="WEBP", lossless=True, quality=100, method=4)
out = {
    "bitmaps": rects,
    "webpBase64": base64.b64encode(buf.getvalue()).decode("ascii")
}
print(json.dumps(out))
`;

/**
 * 剥离 data URL 前缀提取纯 base64 字符串
 */
function stripDataUrlPrefix(input: string): string {
    const comma = input.indexOf(',');
    return comma >= 0 ? input.slice(comma + 1) : input;
}

/**
 * 通过 Python Pillow 将多个 PNG 位图打包为单张无损 WebP 图集
 */
function packSpritesToWebp(base64Images: readonly string[]): IPackResult {
    const stdout = execFileSync('python', ['-c', PYTHON_PACK_SCRIPT], {
        input: JSON.stringify({ images: base64Images }),
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024
    });
    return JSON.parse(stdout) as IPackResult;
}

/**
 * 将旧版 v1 动画的 `se` / `pitch` 配置映射为按帧索引的 v2 音效表
 */
function collectFrameSounds(
    raw: ILegacyAnimationJson
): Map<number, IV2Sound[]> {
    const map = new Map<number, IV2Sound[]>();
    const add = (frameIdx: number, sound: IV2Sound) => {
        if (!sound.name) return;
        const list = map.get(frameIdx) ?? [];
        list.push(sound);
        map.set(frameIdx, list);
    };

    if (typeof raw.se === 'string' && raw.se.length > 0) {
        const pitchVal = raw.pitch?.['1'] ?? raw.pitch?.['0'];
        const sound: IV2Sound =
            typeof pitchVal === 'number' && Number.isFinite(pitchVal)
                ? { name: raw.se, pitch: pitchVal }
                : { name: raw.se };
        add(0, sound);
    } else if (raw.se && typeof raw.se === 'object') {
        for (const [key, entry] of Object.entries(raw.se)) {
            const idx = Math.max(0, Number(key) - 1);
            if (!Number.isInteger(idx)) continue;
            if (typeof entry === 'string') {
                const pitchVal = raw.pitch?.[key];
                const sound: IV2Sound =
                    typeof pitchVal === 'number' && Number.isFinite(pitchVal)
                        ? { name: entry, pitch: pitchVal }
                        : { name: entry };
                add(idx, sound);
            } else if (entry && typeof entry.name === 'string') {
                add(idx, {
                    name: entry.name,
                    pitch:
                        typeof entry.pitch === 'number' &&
                        Number.isFinite(entry.pitch)
                            ? entry.pitch
                            : undefined
                });
            }
        }
    }
    return map;
}

/**
 * 将单个旧版 v1 JSON 动画文件转换为新版 v2 二进制 Buffer
 */
function convertLegacyAnimationToV2(raw: ILegacyAnimationJson): Buffer {
    const legacyRatio =
        typeof raw.ratio === 'number' && raw.ratio > 0 ? raw.ratio : 1;

    // 过滤空位图占位符并建立旧索引 -> 新索引映射
    const indexMap = new Map<number, number>();
    const validBase64: string[] = [];
    for (let i = 0; i < raw.bitmaps.length; i++) {
        const item = raw.bitmaps[i];
        if (!item || item.trim().length === 0) continue;
        indexMap.set(i, validBase64.length);
        validBase64.push(stripDataUrlPrefix(item));
    }

    const packed = packSpritesToWebp(validBase64);
    const webpBytes = Buffer.from(packed.webpBase64, 'base64');
    const spriteCount = packed.bitmaps.length;

    const soundMap = collectFrameSounds(raw);
    const v2Frames: IV2Frame[] = raw.frames.map((frameObjs, frameIdx) => {
        const objects: number[][] = [];
        for (const obj of frameObjs) {
            const mappedIdx = indexMap.get(obj[0]);
            if (mappedIdx === undefined) continue;
            const x = obj[1] / legacyRatio;
            const y = obj[2] / legacyRatio;
            const scale = Math.max(1, obj[3] ?? 100);
            const opacity = Math.min(255, Math.max(0, obj[4] ?? 255));
            const tuple: number[] = [mappedIdx, x, y, scale, opacity];
            if (obj.length >= 6) {
                tuple.push(obj[5] ?? 0);
            }
            if (obj.length >= 7) {
                tuple.push(obj[6] ?? 0);
            }
            objects.push(tuple);
        }
        const sounds = soundMap.get(frameIdx);
        const frame: IV2Frame = {
            ...(objects.length > 0 ? { objects } : {}),
            ...(sounds && sounds.length > 0 ? { sound: sounds } : {})
        };
        return frame;
    });

    const meta: IV2Meta = {
        ratio: 1 / legacyRatio,
        blend: raw.blend === 1 ? 1 : 0,
        bitmaps: packed.bitmaps,
        frame: v2Frames
    };
    const metaBytes = Buffer.from(JSON.stringify(meta), 'utf8');

    const imageDataSize = 4 + spriteCount * 8 + webpBytes.length;
    const metaDataSize = metaBytes.length;
    const totalSize = ANIMATION_HEADER_SIZE + imageDataSize + metaDataSize;
    const out = Buffer.alloc(totalSize);

    // 写入 16 字节固定头
    out.writeUInt32BE(ANIMATION_SIGNATURE, 0);
    out.writeUInt32LE(ANIMATION_VERSION, 4);
    out.writeUInt32LE(imageDataSize, 8);
    out.writeUInt32LE(metaDataSize, 12);

    // 写入图像段：spriteCount + 尺寸表 + WebP
    let offset = ANIMATION_HEADER_SIZE;
    out.writeUInt32LE(spriteCount, offset);
    offset += 4;
    for (const bmp of packed.bitmaps) {
        out.writeUInt32LE(bmp.width, offset);
        out.writeUInt32LE(bmp.height, offset + 4);
        offset += 8;
    }
    webpBytes.copy(out, offset);
    offset += webpBytes.length;

    // 写入元数据 JSON
    metaBytes.copy(out, offset);

    return out;
}

function main(): void {
    const dir = process.argv[2] ?? 'public/content/animation';
    const files = readdirSync(dir).filter(f => f.endsWith('.animate'));
    for (const file of files) {
        const fullPath = join(dir, file);
        const buf = readFileSync(fullPath);
        if (buf.length >= 4 && buf.readUInt32BE(0) === ANIMATION_SIGNATURE) {
            console.log(`[skip] ${file} is already v2 ANIM format`);
            continue;
        }
        const json = JSON.parse(buf.toString('utf8')) as ILegacyAnimationJson;
        const v2 = convertLegacyAnimationToV2(json);
        writeFileSync(fullPath, v2);
        console.log(
            `[migrated] ${file}: ${buf.length} B (v1 JSON) -> ${v2.length} B (v2 ANIM)`
        );
    }
}

main();
