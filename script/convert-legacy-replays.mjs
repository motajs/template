import fs from 'node:fs';
import path from 'node:path';

const LEGACY_DIR = path.resolve('..', 'legacy-xxchuanshuo');
const OUT_DIR = path.resolve('test', 'replays');

function loadLegacyObject(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const idx = raw.indexOf('{');
    return new Function(`return (${raw.slice(idx)})`)();
}

function main() {
    const data = loadLegacyObject(path.join(LEGACY_DIR, 'project/data.js'));
    const maps = loadLegacyObject(path.join(LEGACY_DIR, 'project/maps.js'));
    globalThis.core = {
        floorIds: data.main.floorIds,
        maps: { blocksInfo: maps }
    };

    const lzCode = fs.readFileSync(
        path.join(LEGACY_DIR, 'libs/thirdparty/lz-string.min.js'),
        'utf8'
    );
    const LZString = new Function(`${lzCode}; return LZString;`)();
    const utilsCode = fs.readFileSync(
        path.join(LEGACY_DIR, 'libs/utils.js'),
        'utf8'
    );
    const utils = new Function(`${utilsCode}; return new utils();`)();

    fs.mkdirSync(OUT_DIR, { recursive: true });
    const replayDir = path.join(LEGACY_DIR, 'replays');
    const files = fs
        .readdirSync(replayDir)
        .filter(f => f.endsWith('.h5route'))
        .sort();

    for (const file of files) {
        const raw = fs.readFileSync(path.join(replayDir, file), 'utf8').trim();
        const text = LZString.decompressFromBase64(raw);
        const route = utils.decodeRoute(text);
        const id = file.replace(/\.h5route$/i, '');
        const outPath = path.join(OUT_DIR, `${id}.legacy.json`);
        fs.writeFileSync(
            outPath,
            JSON.stringify({ id, count: route.length, route }),
            'utf8'
        );
        console.log(`Exported ${outPath} (${route.length} actions)`);
    }
}

main();
