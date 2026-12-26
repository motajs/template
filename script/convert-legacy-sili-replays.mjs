import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const LEGACY_DIR = path.resolve('..', '【H5】斯莉英雄传');
const OUT_DIR = path.resolve('test', 'replays', 'sili');

const sb = {};
vm.runInNewContext(
    fs.readFileSync(path.join(LEGACY_DIR, 'project/maps.js'), 'utf8'),
    sb
);
vm.runInNewContext(
    fs.readFileSync(
        path.join(LEGACY_DIR, 'libs/thirdparty/lz-string.min.js'),
        'utf8'
    ),
    sb
);
sb.core = {
    maps: {
        blocksInfo: sb.maps_90f36752_8815_4be8_b32b_d7fad1d0542e
    }
};
vm.runInNewContext(
    fs.readFileSync(path.join(LEGACY_DIR, 'libs/utils.js'), 'utf8'),
    sb
);
const legacyUtils = new sb.utils();

const manifest = JSON.parse(
    fs.readFileSync(path.join(LEGACY_DIR, 'replays/manifest.json'), 'utf8')
);
const vol3 = manifest.filter(x => x.ending === '第三卷，道临天下');

fs.mkdirSync(OUT_DIR, { recursive: true });
const index = [];
let totalActions = 0;

for (const entry of vol3) {
    const raw = fs
        .readFileSync(path.join(LEGACY_DIR, 'replays', entry.file), 'utf8')
        .trim();
    const dec = sb.LZString.decompressFromBase64(raw);
    const route = legacyUtils.decodeRoute(dec);
    totalActions += route.length;

    const record = {
        id: entry.id,
        hard: entry.hard,
        ending: entry.ending,
        expected: {
            hp: Number(entry.hp),
            atk: Number(entry.atk),
            def: Number(entry.def),
            mdef: Number(entry.mdef),
            money: Number(entry.money),
            exp: Number(entry.experience)
        },
        count: route.length,
        route
    };

    fs.writeFileSync(
        path.join(OUT_DIR, `${entry.id}.legacy.json`),
        JSON.stringify(record),
        'utf8'
    );
    index.push({
        id: entry.id,
        hard: entry.hard,
        expected: record.expected,
        count: route.length
    });
}

fs.writeFileSync(
    path.join(OUT_DIR, 'index.json'),
    JSON.stringify(index, null, 2) + '\n',
    'utf8'
);
console.log(
    `Converted ${index.length} vol3 replays (${totalActions} total actions) into ${OUT_DIR}`
);
