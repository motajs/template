import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const LEGACY_DIR = path.resolve('..', '【H5】斯莉英雄传');
const CONTENT_DIR = path.resolve('public', 'content');
const SRC_CONTENT_DIR = path.resolve('src', 'content');
const TILESET_RESERVE = 100000;
const TILESET_UNIT = 10000;

const LEGACY_ID_ALIASES = {
    shoes: 'amulet',
    snow: 'freezeBadge',
    moneyPocket: 'pack',
    'blueShop-left': 'blueShopLeft',
    'blueShop-right': 'blueShopRight',
    'pinkShop-left': 'pinkShopLeft',
    'pinkShop-right': 'pinkShopRight'
};

const DIR_TO_FACE = {
    left: 1,
    up: 2,
    right: 3,
    down: 4
};

const PASSABLE_TERRAIN_IDS = new Set([
    'upFloor',
    'downFloor',
    'arrowUp',
    'arrowDown',
    'arrowLeft',
    'arrowRight',
    'flower',
    'light',
    'ski',
    'portal',
    'starPortal',
    'upPortal',
    'leftPortal',
    'downPortal',
    'rightPortal',
    'lavaNet',
    'poisonNet',
    'weakNet',
    'curseNet'
]);

function loadLegacyVar(relPath, varName) {
    const code = fs.readFileSync(path.join(LEGACY_DIR, relPath), 'utf8');
    const sb = {};
    vm.runInNewContext(code, sb);
    return sb[varName];
}

function loadLegacyFloor(fid) {
    const code = fs.readFileSync(
        path.join(LEGACY_DIR, 'project', 'floors', `${fid}.js`),
        'utf8'
    );
    const sb = { main: { floors: {} } };
    vm.runInNewContext(code, sb);
    return sb.main.floors[fid];
}

function loadJsonc(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const marker = '// --- SYSTEM PREFIX END --- //';
    const idx = raw.indexOf(marker);
    if (idx === -1) {
        return { prefix: '', data: JSON.parse(raw) };
    }
    const prefix = raw.slice(0, idx + marker.length) + '\n';
    const data = JSON.parse(raw.slice(idx + marker.length));
    return { prefix, data };
}

function writeJsonc(filePath, prefix, data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const body = JSON.stringify(data);
    fs.writeFileSync(filePath, `${prefix}${body}\n`, 'utf8');
}

function writePrettyJsonc(filePath, prefix, data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const body = JSON.stringify(data, null, 4);
    fs.writeFileSync(filePath, `${prefix}${body}\n`, 'utf8');
}

function mapLegacyTilesetNum(n) {
    const tilesetIndex = Math.floor(n / 10000) - 1;
    const cellOffset = n % 10000;
    return TILESET_RESERVE + tilesetIndex * TILESET_UNIT + cellOffset;
}

function canonicalId(id) {
    return LEGACY_ID_ALIASES[id] ?? id;
}

function convertLegacySpecials(enemy, values) {
    const rawSpecial = enemy.special;
    const list = Array.isArray(rawSpecial)
        ? rawSpecial
        : typeof rawSpecial === 'number' && rawSpecial > 0
          ? [rawSpecial]
          : [];
    const out = {};

    for (const code of list) {
        if (code === 0) continue;
        switch (code) {
            case 1:
                out['1'] = null;
                break;
            case 2:
                out['2'] = null;
                break;
            case 3:
                out['3'] = null;
                break;
            case 4:
                out['4'] = 2;
                break;
            case 5:
                out['4'] = 3;
                break;
            case 6:
                out['4'] = enemy.n ?? 4;
                break;
            case 7:
                out['5'] = Math.round((values.breakArmor ?? 0.9) * 100);
                break;
            case 8:
                out['6'] = Math.round((values.counterAttack ?? 0.1) * 100);
                break;
            case 9:
                out['7'] = values.purify ?? 3;
                break;
            case 10:
                out['8'] = null;
                break;
            case 11:
                out['9'] = {
                    vampire: (enemy.value ?? 0) * 100,
                    add: Boolean(enemy.add)
                };
                break;
            case 12:
                out['10'] = values.poisonDamage ?? 10;
                break;
            case 13:
                out['11'] = values.weakValue ?? 0.3;
                break;
            case 14:
                out['12'] = null;
                break;
            case 15:
                out['13'] = {
                    zone: enemy.value ?? 0,
                    square: Boolean(enemy.zoneSquare),
                    range: enemy.range ?? 1
                };
                break;
            case 16:
                out['14'] = null;
                break;
            case 17:
                out['15'] = null;
                break;
            case 18:
                out['16'] = enemy.value ?? 0;
                break;
            case 19:
                out['17'] = null;
                break;
            case 20:
                out['18'] = null;
                break;
            case 21:
                out['19'] = {
                    atkValue: enemy.atkValue ?? 0,
                    defValue: enemy.defValue ?? 0
                };
                break;
            case 22:
                out['20'] = enemy.damage ?? 0;
                break;
            case 23:
                out['21'] = null;
                break;
            case 24:
                out['22'] = enemy.value ?? 0;
                break;
            case 25:
                out['23'] = {
                    range: enemy.range ?? 0,
                    square: Boolean(enemy.zoneSquare),
                    hpBuff: enemy.value ?? 0,
                    atkBuff: enemy.atkValue ?? 0,
                    defBuff: enemy.defValue ?? 0,
                    add: Boolean(enemy.add)
                };
                break;
            case 26:
                out['24'] = null;
                break;
            case 27:
                out['25'] = null;
                break;
            default:
                if (code >= 28 && code <= 55) {
                    out[String(code)] = null;
                } else {
                    throw new Error(`Unknown legacy special code ${code}`);
                }
        }
    }

    if (enemy.notBomb) {
        out['27'] = null;
    }

    return out;
}

function callStmt(functionName, parameters, isAsync = false) {
    const stmt = {
        type: 1,
        functionName,
        builtIn: true,
        parameters
    };
    if (isAsync) stmt.async = true;
    return stmt;
}

function normalizeStatusName(name) {
    if (name === 'status:lv') return 'status:level';
    if (name === 'status:experience') return 'status:exp';
    if (name.startsWith('item:')) {
        const itemId = canonicalId(name.slice('item:'.length));
        return `item:${itemId}`;
    }
    return name;
}

function switchFlagKey(name, ctx) {
    const sw = name.slice('switch:'.length);
    return `switch:${ctx.fid}@${ctx.x}@${ctx.y}:${sw}`;
}

function parseConditionExpr(rawCond, ctx) {
    const cond = String(rawCond).trim();
    if (cond === '1' || cond === 'true') {
        return { $expr: 'sili:true' };
    }
    if (cond.startsWith('!')) {
        const inner = cond.slice(1).trim();
        const key = inner.startsWith('switch:')
            ? `flag:${switchFlagKey(inner, ctx)}`
            : normalizeStatusName(inner);
        return { $expr: 'sili:cond', arg: { not: key } };
    }
    const cmpMatch = cond.match(
        /^([a-zA-Z0-9_:\u4e00-\u9fa5.]+)\s*(==|!=|<=|>=|<|>)\s*(.+)$/
    );
    if (cmpMatch) {
        const rawLhs = cmpMatch[1].trim();
        const op = cmpMatch[2];
        const rawRhs = cmpMatch[3].trim();
        const lhs = rawLhs.startsWith('switch:')
            ? `flag:${switchFlagKey(rawLhs, ctx)}`
            : normalizeStatusName(rawLhs);
        let rhs = Number(rawRhs);
        if (Number.isNaN(rhs)) {
            rhs = rawRhs.startsWith('switch:')
                ? `flag:${switchFlagKey(rawRhs, ctx)}`
                : normalizeStatusName(rawRhs);
        } else if (rawLhs === 'status:lv') {
            // Legacy lv is 1-based; engine level is 0-based
            rhs = rhs - 1;
        }
        return { $expr: 'sili:cond', arg: { lhs, op, rhs } };
    }
    if (cond.startsWith('switch:')) {
        return {
            $expr: 'sili:cond',
            arg: { truthy: `flag:${switchFlagKey(cond, ctx)}` }
        };
    }
    if (cond.startsWith('flag:')) {
        return { $expr: 'sili:cond', arg: { truthy: cond } };
    }
    // Fallback expression
    return { $expr: 'sili:cond', arg: { raw: cond } };
}

function parseValueExpr(rawName, rawVal, ctx) {
    if (typeof rawVal === 'number') {
        return rawName === 'status:lv' ? rawVal - 1 : rawVal;
    }
    const str = String(rawVal).trim();
    if (str === 'true') return true;
    if (str === 'false') return false;
    if (
        (str.startsWith("'") && str.endsWith("'")) ||
        (str.startsWith('"') && str.endsWith('"'))
    ) {
        return str.slice(1, -1);
    }
    const num = Number(str);
    if (!Number.isNaN(num) && str !== '') {
        return rawName === 'status:lv' ? num - 1 : num;
    }
    // Expressions like `item:redKey*5000` or `flag:redfuck`
    const mulMatch = str.match(/^([a-zA-Z0-9_:\u4e00-\u9fa5]+)\s*\*\s*(-?\d+(?:\.\d+)?)$/);
    if (mulMatch) {
        return {
            $expr: 'sili:val',
            arg: { ref: normalizeStatusName(mulMatch[1]), mul: Number(mulMatch[2]) }
        };
    }
    if (/^(flag|status|item):/.test(str)) {
        return {
            $expr: 'sili:val',
            arg: { ref: normalizeStatusName(str) }
        };
    }
    // Unused common events like 加点事件 / 滑冰事件 / 毒衰咒处理
    return { $expr: 'sili:val', arg: { raw: str } };
}

function parseMoveSteps(steps) {
    const out = [];
    for (const step of steps || []) {
        if (typeof step === 'string') {
            const parts = step.split(':');
            const dirName = parts[0];
            const count = parts.length > 1 ? Number(parts[1]) || 1 : 1;
            const face = DIR_TO_FACE[dirName];
            if (face) {
                for (let i = 0; i < count; i++) {
                    out.push({ type: 0, move: face });
                }
            }
        }
    }
    return out;
}

function parseFunctionAction(fnStr) {
    const s = fnStr.trim();
    const rmMatch = s.match(
        /core\.removeMaps\(\s*["']([^"']+)["']\s*(?:,\s*["']([^"']+)["']\s*)?\)/
    );
    if (rmMatch) {
        return callStmt('sili:removeMaps', {
            fromId: rmMatch[1],
            toId: rmMatch[2] ?? rmMatch[1]
        });
    }
    const resMatch = s.match(
        /core\.resumeMaps\(\s*["']([^"']+)["']\s*(?:,\s*["']([^"']+)["']\s*)?\)/
    );
    if (resMatch) {
        return callStmt('sili:resumeMaps', {
            fromId: resMatch[1],
            toId: resMatch[2] ?? resMatch[1]
        });
    }
    if (s.includes('/= 1e8')) {
        return callStmt('sili:scaleStats', { divisor: 1e8 });
    }
    if (s.includes('/= 100')) {
        return callStmt('sili:scaleStats', { divisor: 100 });
    }
    if (s.includes('*= 100')) {
        return callStmt('sili:scaleStats', { factor: 100 });
    }
    if (s.includes('mdef*25')) {
        return callStmt('sili:doctorHeal25', {});
    }
    if (s.includes('var fgs =')) {
        return callStmt('sili:resetFlagsMap600', {});
    }
    // Ignore 滑冰事件 / 毒衰咒处理 snippets (not used in replay path)
    return null;
}

function buildItemEffectCode(id, rawEffect, cls) {
    if (id === 'bigKey') {
        return `    useEffect(_item, state) {\n        state.hero.items.addItem('yellowKey', 1);\n        state.hero.items.addItem('blueKey', 1);\n        state.hero.items.addItem('redKey', 1);\n    }`;
    }
    if (id === 'superPotion') {
        return `    canUse() {\n        return true;\n    },\n    useEffect(_item, state) {\n        const attr = state.hero.getModifiableAttribute();\n        const gain = (attr.getBaseAttribute('mdef') + attr.getBaseAttribute('atk') + attr.getBaseAttribute('def')) * 53;\n        attr.add('hp', gain);\n    }`;
    }
    if (id === 'I403') {
        return `    canUse() {\n        return true;\n    },\n    useEffect(_item, state) {\n        const attr = state.hero.getModifiableAttribute();\n        const gain = attr.getBaseAttribute('mdef') * 38;\n        attr.add('hp', gain);\n    }`;
    }
    if (id === 'I402') {
        return `    canUse() {\n        return false;\n    }`;
    }
    if (id === 'lifeWand') {
        return `    canUse() {\n        return false;\n    }`;
    }
    if (cls === 'items' && rawEffect) {
        const usesDynamicPotion =
            /core\.values\.(red|blue|yellow|green)Potion/.test(rawEffect);
        const lines = [];
        for (const line of rawEffect.split(/[;\n]/)) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            // e.g. core.status.hero.atk += core.values.redJewel * ratio * 10
            const m = trimmed.match(
                /^core\.status\.hero\.(hp|atk|def|mdef|money)\s*\+=\s*(.+)$/
            );
            if (!m) {
                throw new Error(`Cannot parse itemEffect for ${id}: ${trimmed}`);
            }
            const field = m[1];
            const rhs = m[2]
                .replace(/core\.values\.redJewel/g, '1')
                .replace(/core\.values\.blueJewel/g, '1')
                .replace(/core\.values\.greenJewel/g, '5')
                .replace(
                    /core\.values\.redPotion/g,
                    "state.flags.getFieldValueDefaults('redPotion', 25)"
                )
                .replace(
                    /core\.values\.bluePotion/g,
                    "state.flags.getFieldValueDefaults('bluePotion', 50)"
                )
                .replace(
                    /core\.values\.yellowPotion/g,
                    "state.flags.getFieldValueDefaults('yellowPotion', 100)"
                )
                .replace(
                    /core\.values\.greenPotion/g,
                    "state.flags.getFieldValueDefaults('greenPotion', 200)"
                );
            lines.push(`        attr.add('${field}', ${rhs});`);
        }
        if (lines.length > 0) {
            if (usesDynamicPotion) {
                return `    useEffect(_item, state) {\n        const attr = state.hero.getModifiableAttribute();\n        const ratio = state.hero.location.map?.ratio ?? 1;\n        void ratio;\n${lines.join('\n')}\n    }`;
            }
            return `    attrEffect(attr, ratio) {\n        void ratio;\n${lines.join('\n')}\n    }`;
        }
    }
    return null;
}

function main() {
    const legacyData = loadLegacyVar(
        'project/data.js',
        'data_a1e2fb4a_e986_4524_b0da_9b7ba7c0874d'
    );
    const legacyMaps = loadLegacyVar(
        'project/maps.js',
        'maps_90f36752_8815_4be8_b32b_d7fad1d0542e'
    );
    if (!legacyMaps[17]) {
        legacyMaps[17] = { cls: 'terrains', id: 'airwall', noPass: true };
    }
    const legacyEnemys = loadLegacyVar(
        'project/enemys.js',
        'enemys_fcae963b_31c9_42b4_b48c_bb48d09f3f80'
    );
    const legacyItemsObj = loadLegacyVar(
        'project/items.js',
        'items_296f5d02_12fd_4166_a7c1_b5e830c9ee3a'
    );
    const legacyEventsObj = loadLegacyVar(
        'project/events.js',
        'events_c12a15a8_c380_4b28_8144_256cba95f760'
    );

    const floorIds = legacyData.main.floorIds;
    const values = legacyData.values;

    // Load all 602 floors
    const rawFloors = new Map();
    for (const fid of floorIds) {
        rawFloors.set(fid, loadLegacyFloor(fid));
    }

    // 1. Build tile.jsonc starting from template baseTiles
    const tileFile = loadJsonc(path.join(CONTENT_DIR, 'tile.jsonc'));
    const baseTiles = tileFile.data.filter(t => t.num < TILESET_RESERVE);
    const tileById = new Map(baseTiles.map(t => [t.id, t]));
    let nextTileNum = Math.max(...baseTiles.map(t => t.num)) + 1;

    // Update breakable/freezable flags on baseTiles from legacy maps.js
    const legacyBreakableIds = new Set(['yellowWall', 'whiteWall', 'blueWall']);
    for (const info of Object.values(legacyMaps)) {
        if (info.canBreak) {
            legacyBreakableIds.add(canonicalId(info.id));
        }
    }
    for (const tile of baseTiles) {
        if (legacyBreakableIds.has(tile.id)) {
            tile.canBreak = true;
        }
        if (tile.id === 'lava') {
            tile.canFreeze = true;
        }
        // Legacy 2.6.x: terrains/animates on event layer default to noPass=true unless noPass===false
        if (
            (tile.type === 2 || tile.type === 3) &&
            !PASSABLE_TERRAIN_IDS.has(tile.id)
        ) {
            tile.eventPass = false;
        }
    }

    // Map legacy normal tile numbers (< 10000) to template/new tile entries
    const legacyNumToNewNum = new Map();
    const extraNormalTiles = [];

    for (const [rawNumStr, info] of Object.entries(legacyMaps)) {
        const rawNum = Number(rawNumStr);
        if (rawNum >= 10000) continue;
        const cid = canonicalId(info.id);
        let tile = tileById.get(cid);
        if (!tile) {
            let type = 2; // Terrain
            let eventPass = false;
            if (info.cls === 'enemys' || info.cls === 'enemy48') {
                type = 5;
                eventPass = false;
            } else if (info.cls === 'npcs' || info.cls === 'npc48') {
                type = 6;
                eventPass = false;
            } else if (info.cls === 'items') {
                type = 4;
                eventPass = true;
            } else if (info.cls === 'autotile') {
                type = 7;
                eventPass = false;
            } else if (info.cls === 'animates') {
                type = 3;
                eventPass = info.noPass === false || PASSABLE_TERRAIN_IDS.has(cid);
            } else if (info.cls === 'terrains') {
                type = 2;
                eventPass = info.noPass === false || PASSABLE_TERRAIN_IDS.has(cid);
            }
            tile = {
                num: nextTileNum++,
                id: cid,
                events: {},
                type,
                eventPass,
                pass: {
                    onlyEvents: true,
                    outPass: 15,
                    inPass: 15
                }
            };
            if (legacyBreakableIds.has(cid)) {
                tile.canBreak = true;
            }
            tileById.set(cid, tile);
            extraNormalTiles.push(tile);
        }
        legacyNumToNewNum.set(rawNum, tile.num);
    }

    // Ensure smartKey4 tile exists
    let smartKey4Tile = tileById.get('smartKey4');
    if (!smartKey4Tile) {
        smartKey4Tile = {
            num: nextTileNum++,
            id: 'smartKey4',
            events: {},
            type: 4,
            eventPass: true,
            pass: {
                onlyEvents: true,
                outPass: 15,
                inPass: 15
            }
        };
        tileById.set('smartKey4', smartKey4Tile);
        extraNormalTiles.push(smartKey4Tile);
    }

    // Collect all used tileset numbers across all 602 floors (map, bgmap, fgmap, setBlock)
    const usedTilesetNums = new Set();
    const passableTilesetNums = new Set();
    for (const [rawNumStr, info] of Object.entries(legacyMaps)) {
        const rawNum = Number(rawNumStr);
        if (rawNum >= 10000) {
            usedTilesetNums.add(rawNum);
            if (info.noPass === false) {
                passableTilesetNums.add(rawNum);
            }
        }
    }
    const scanSetBlock = ev => {
        if (!ev || typeof ev === 'string') return;
        if (Array.isArray(ev)) {
            for (const x of ev) scanSetBlock(x);
            return;
        }
        if (ev.type === 'setBlock' && typeof ev.number === 'string' && ev.number.startsWith('X')) {
            usedTilesetNums.add(Number(ev.number.slice(1)));
        }
        for (const k of ['true', 'false', 'data', 'yes', 'no']) {
            if (ev[k]) scanSetBlock(ev[k]);
        }
        if (ev.choices) {
            for (const c of ev.choices) scanSetBlock(c.action);
        }
    };
    for (const [fid, fl] of rawFloors.entries()) {
        for (const layerKey of ['map', 'bgmap', 'fgmap']) {
            for (const row of fl[layerKey] || []) {
                for (const val of row) {
                    if (val >= 10000) usedTilesetNums.add(val);
                }
            }
        }
        scanSetBlock(fl.firstArrive);
        scanSetBlock(fl.eachArrive);
        for (const v of Object.values(fl.events || {})) scanSetBlock(v);
        for (const v of Object.values(fl.afterBattle || {})) scanSetBlock(v);
        void fid;
    }

    const extraTilesetTiles = [];
    for (const legacyNum of [...usedTilesetNums].sort((a, b) => a - b)) {
        const newNum = mapLegacyTilesetNum(legacyNum);
        const rawTilesetMeta = legacyMaps[legacyNum];
        const explicitPass =
            rawTilesetMeta?.noPass === false ||
            rawTilesetMeta?.noPass === 'false';
        const entry = {
            num: newNum,
            id: `X${legacyNum}`,
            events: {},
            type: 8,
            eventPass: explicitPass || passableTilesetNums.has(legacyNum),
            pass: {
                onlyEvents: true,
                outPass: 15,
                inPass: 15
            }
        };
        extraTilesetTiles.push(entry);
        tileById.set(entry.id, entry);
    }

    const allTiles = [...baseTiles, ...extraNormalTiles, ...extraTilesetTiles];
    writeJsonc(path.join(CONTENT_DIR, 'tile.jsonc'), tileFile.prefix, allTiles);
    console.log(
        `Wrote tile.jsonc: ${baseTiles.length} base + ${extraNormalTiles.length} custom + ${extraTilesetTiles.length} tileset = ${allTiles.length}`
    );

    // 2. Build enemy.jsonc
    const enemyFile = loadJsonc(path.join(CONTENT_DIR, 'enemy.jsonc'));
    const enemyByNum = new Map();
    for (const [id, legacyEnemy] of Object.entries(legacyEnemys)) {
        const cid = canonicalId(id);
        const tile = tileById.get(cid);
        if (!tile) {
            throw new Error(`Missing tile for enemy ${id}`);
        }
        enemyByNum.set(tile.num, {
            num: tile.num,
            attribute: {
                name: legacyEnemy.name ?? id,
                hp: legacyEnemy.hp ?? 0,
                atk: legacyEnemy.atk ?? 0,
                def: legacyEnemy.def ?? 0,
                money: legacyEnemy.money ?? 0,
                exp: legacyEnemy.experience ?? 0,
                point: legacyEnemy.point ?? 0
            },
            special: convertLegacySpecials(legacyEnemy, values)
        });
    }
    const sortedEnemies = [...enemyByNum.values()].sort((a, b) => a.num - b.num);
    writeJsonc(path.join(CONTENT_DIR, 'enemy.jsonc'), enemyFile.prefix, sortedEnemies);
    console.log(`Wrote enemy.jsonc: ${sortedEnemies.length} enemies`);

    // 3. Build item.jsonc and src/content/siliItems.ts
    const itemFile = loadJsonc(path.join(CONTENT_DIR, 'item.jsonc'));
    const itemByNum = new Map(itemFile.data.map(it => [it.num, { ...it }]));
    const siliItemEffectExports = [];
    const overriddenTemplateItemNums = new Set();

    const clsToCategory = (id, cls) => {
        if (id === 'bigKey') return 3; // bigKeyIsBox = true -> Pick!
        if (id === 'lifeWand') return 1; // Constant in Sili
        if (cls === 'constants') return 1;
        if (cls === 'tools' || cls === 'keys') return 2;
        if (cls === 'items') return 3;
        return 2;
    };

    for (const [rawId, meta] of Object.entries(legacyItemsObj.items)) {
        const cid = canonicalId(rawId);
        const tile = tileById.get(cid);
        if (!tile) continue;
        const category = clsToCategory(rawId, meta.cls);
        const entry = {
            num: tile.num,
            category,
            name: meta.name ?? cid,
            text: typeof meta.text === 'string' ? meta.text : '',
            hideInToolbox: meta.cls === 'keys' || rawId === 'I402' ? false : Boolean(meta.hideInToolbox)
        };
        if (meta.cls === 'keys') {
            entry.hideInToolbox = !['greenKey', 'steelKey'].includes(rawId);
        }
        itemByNum.set(tile.num, entry);

        const effectBody = buildItemEffectCode(
            rawId,
            legacyItemsObj.itemEffect[rawId],
            meta.cls
        );
        if (effectBody) {
            const exportName = `item${tile.num.toString().padStart(3, '0')}`;
            siliItemEffectExports.push(
                `export const ${exportName}: ItemEffect = {\n${effectBody}\n};`
            );
            overriddenTemplateItemNums.add(tile.num);
        }
    }

    // Add smartKey4 constant item
    itemByNum.set(smartKey4Tile.num, {
        num: smartKey4Tile.num,
        category: 1,
        name: '快捷键4',
        text: '旧版快捷键4智能道具调度',
        hideInToolbox: true
    });
    const smartKey4Export = `item${smartKey4Tile.num.toString().padStart(3, '0')}`;
    siliItemEffectExports.push(`function canUseCandidateItem(state: ICoreState, id: string): number | null {
    const num = state.tileStore.num(id);
    if (num === undefined) return null;
    if (state.hero.items.itemCount(num) <= 0) return null;
    const raw = state.itemStore.getData(num);
    if (!raw) return null;
    const ok = raw.effect?.canUse?.(raw, state) ?? true;
    return ok ? num : null;
}

export const ${smartKey4Export}: ItemEffect = {
    canUse(_item, state) {
        const candidates = [
            'icePickaxe',
            'freezeBadge',
            'earthquake',
            'upFly',
            'downFly',
            'jumpShoes',
            'poisonWine',
            'weakWine',
            'curseWine',
            'superWine'
        ];
        for (const id of candidates) {
            if (canUseCandidateItem(state, id) !== null) {
                return true;
            }
        }
        return false;
    },
    useEffect(_item, state) {
        const candidates = [
            'icePickaxe',
            'freezeBadge',
            'earthquake',
            'upFly',
            'downFly',
            'jumpShoes',
            'poisonWine',
            'weakWine',
            'curseWine',
            'superWine'
        ];
        for (const id of candidates) {
            const num = canUseCandidateItem(state, id);
            if (num !== null) {
                state.hero.items.useItem(num, true);
                return;
            }
        }
    }
};`);

    const sortedItems = [...itemByNum.values()].sort((a, b) => a.num - b.num);
    writeJsonc(path.join(CONTENT_DIR, 'item.jsonc'), itemFile.prefix, sortedItems);
    console.log(
        `Wrote item.jsonc: ${sortedItems.length} items (${siliItemEffectExports.length} custom effects)`
    );

    const siliItemsTs = `import { IHeroAttribute } from '@user/data-base';
import { IHeroAttr, IItemEffect } from '@user/data-common';
import { ICoreState } from '@user/data-state';

type ItemEffect = IItemEffect<IHeroAttr, ICoreState, IHeroAttribute<IHeroAttr>>;

${siliItemEffectExports.join('\n\n')}
`;
    fs.writeFileSync(path.join(SRC_CONTENT_DIR, 'siliItems.ts'), siliItemsTs, 'utf8');

    // Also update src/content/item.ts so overridden base items defer to siliItems
    const itemTsPath = path.join(SRC_CONTENT_DIR, 'item.ts');
    let itemTs = fs.readFileSync(itemTsPath, 'utf8');
    // Remove previously appended siliItems export if re-running
    itemTs = itemTs.replace(/\n\/\/ --- SILI OVERRIDES ---[\s\S]*$/, '');
    // Comment out overridden base item exports in src/content/item.ts
    for (const num of overriddenTemplateItemNums) {
        const name = `item${num.toString().padStart(3, '0')}`;
        const re = new RegExp(`export const ${name}: ItemEffect =`, 'g');
        itemTs = itemTs.replace(re, `const base_${name}: ItemEffect =`);
    }
    itemTs += `\n// --- SILI OVERRIDES ---\nexport * from './siliItems';\n`;
    // Keep unused base_ vars lint-clean by referencing them via void if needed
    const baseRefs = [...overriddenTemplateItemNums]
        .filter(num => itemTs.includes(`const base_item${num.toString().padStart(3, '0')}:`))
        .map(num => `void base_item${num.toString().padStart(3, '0')};`);
    if (baseRefs.length > 0) {
        itemTs += `${baseRefs.join('\n')}\n`;
    }
    fs.writeFileSync(itemTsPath, itemTs, 'utf8');

    // Helper: map any raw legacy map cell to engine tile num
    function mapCellNum(val) {
        if (val === 0) return 0;
        if (val >= 10000) return mapLegacyTilesetNum(val);
        const mapped = legacyNumToNewNum.get(val);
        if (mapped === undefined) {
            throw new Error(`Unknown legacy tile number: ${val}`);
        }
        return mapped;
    }

    // Track all coordinates targeted by `show` across all 602 floors
    const shownCoords = new Set();
    const scanShowTargets = (ev, defaultFid) => {
        if (!ev || typeof ev === 'string') return;
        if (Array.isArray(ev)) {
            for (const x of ev) scanShowTargets(x, defaultFid);
            return;
        }
        if (ev.type === 'show' && ev.loc) {
            const targetFid = ev.floorId || defaultFid;
            const locs = Array.isArray(ev.loc[0]) ? ev.loc : [ev.loc];
            for (const [x, y] of locs) {
                shownCoords.add(`${targetFid}:${x},${y}`);
            }
        }
        for (const k of ['true', 'false', 'data', 'yes', 'no']) {
            if (ev[k]) scanShowTargets(ev[k], defaultFid);
        }
        if (ev.choices) {
            for (const c of ev.choices) scanShowTargets(c.action, defaultFid);
        }
    };
    for (const [fid, fl] of rawFloors.entries()) {
        scanShowTargets(fl.firstArrive, fid);
        scanShowTargets(fl.eachArrive, fid);
        for (const v of Object.values(fl.events || {})) scanShowTargets(v, fid);
        for (const v of Object.values(fl.afterBattle || {})) scanShowTargets(v, fid);
    }

    let choiceCounter = 0;

    function convertActions(actions, ctx) {
        const out = [];
        for (const action of actions || []) {
            if (typeof action === 'string') {
                out.push(callStmt('text', { text: action }, true));
                continue;
            }
            if (!action || typeof action !== 'object') continue;

            switch (action.type) {
                case 'comment':
                    break;
                case 'tip':
                    out.push(callStmt('tip', { text: action.text ?? '' }));
                    break;
                case 'setValue': {
                    const name = action.name.startsWith('switch:')
                        ? `flag:${switchFlagKey(action.name, ctx)}`
                        : normalizeStatusName(action.name);
                    const value = parseValueExpr(action.name, action.value, ctx);
                    out.push(callStmt('setValue', { name, value }));
                    break;
                }
                case 'addValue': {
                    const name = action.name.startsWith('switch:')
                        ? `flag:${switchFlagKey(action.name, ctx)}`
                        : normalizeStatusName(action.name);
                    const value = parseValueExpr(action.name, action.value, ctx);
                    out.push(
                        callStmt('setValue', { name, value, operator: '+=' })
                    );
                    break;
                }
                case 'if': {
                    const stmt = {
                        type: 3,
                        branches: [
                            {
                                condition: parseConditionExpr(action.condition, ctx),
                                body: convertActions(action.true || [], ctx)
                            }
                        ]
                    };
                    if (Array.isArray(action.false) && action.false.length > 0) {
                        stmt.otherwise = convertActions(action.false, ctx);
                    }
                    out.push(stmt);
                    break;
                }
                case 'while': {
                    out.push({
                        type: 5,
                        condition: parseConditionExpr(action.condition, ctx),
                        body: convertActions(action.data || [], ctx)
                    });
                    break;
                }
                case 'exit': {
                    out.push(
                        ctx.isEnemyOverride
                            ? { type: 2, value: false }
                            : { type: 2 }
                    );
                    break;
                }
                case 'revisit': {
                    // Handled by enclosing loop in 11F魔族黑商
                    out.push({ type: 7 }); // Continue
                    break;
                }
                case 'choices': {
                    const flagKey = `__siliChoice_${++choiceCounter}`;
                    const choiceItems = (action.choices || []).map((c, idx) => [
                        idx,
                        c.text ?? String(idx)
                    ]);
                    out.push(
                        callStmt(
                            'choices',
                            {
                                text: action.text ?? '',
                                flagKey,
                                choices: choiceItems
                            },
                            true
                        )
                    );
                    const branches = (action.choices || []).map((c, idx) => ({
                        condition: {
                            $expr: 'sili:choiceIs',
                            arg: { flagKey, value: idx }
                        },
                        body: convertActions(c.action || [], ctx)
                    }));
                    if (branches.length > 0) {
                        out.push({ type: 3, branches });
                    }
                    break;
                }
                case 'confirm': {
                    const flagKey = `__siliChoice_${++choiceCounter}`;
                    out.push(
                        callStmt(
                            'choices',
                            {
                                text: action.text ?? '',
                                flagKey,
                                choices: [
                                    [0, '确定'],
                                    [1, '取消']
                                ]
                            },
                            true
                        )
                    );
                    out.push({
                        type: 3,
                        branches: [
                            {
                                condition: {
                                    $expr: 'sili:choiceIs',
                                    arg: { flagKey, value: 0 }
                                },
                                body: convertActions(action.yes || [], ctx)
                            },
                            {
                                condition: {
                                    $expr: 'sili:choiceIs',
                                    arg: { flagKey, value: 1 }
                                },
                                body: convertActions(action.no || [], ctx)
                            }
                        ]
                    });
                    break;
                }
                case 'input': {
                    out.push(
                        callStmt(
                            'input',
                            { text: action.text ?? '', flagKey: 'input' },
                            true
                        )
                    );
                    break;
                }
                case 'battle': {
                    if (action.id) {
                        const tile = tileById.get(canonicalId(action.id));
                        if (!tile) {
                            throw new Error(`Unknown battle enemy id: ${action.id}`);
                        }
                        out.push(
                            callStmt('battle', { enemy: tile.num, force: true }, true)
                        );
                    } else if (action.loc) {
                        out.push(
                            callStmt(
                                'battle',
                                { x: action.loc[0], y: action.loc[1], force: true },
                                true
                            )
                        );
                    }
                    break;
                }
                case 'setEnemy': {
                    const tile = tileById.get(canonicalId(action.id));
                    if (!tile) {
                        throw new Error(`Unknown setEnemy id: ${action.id}`);
                    }
                    if (action.name === 'special') {
                        let parsed;
                        if (Array.isArray(action.value)) {
                            parsed = action.value;
                        } else if (
                            typeof action.value === 'string' &&
                            action.value.trim().startsWith('[')
                        ) {
                            parsed = JSON.parse(action.value);
                        } else {
                            parsed = Number(action.value);
                        }
                        const legacyEnemy = legacyEnemys[action.id] || {};
                        const converted = convertLegacySpecials(
                            { ...legacyEnemy, special: parsed },
                            values
                        );
                        const addList = Object.entries(converted).map(
                            ([code, val]) => [Number(code), val]
                        );
                        out.push(
                            callStmt('setEnemy', {
                                enemy: tile.num,
                                special: { clear: true, add: addList }
                            })
                        );
                    } else {
                        const attrName =
                            action.name === 'experience' ? 'exp' : action.name;
                        out.push(
                            callStmt('setEnemy', {
                                enemy: tile.num,
                                attr: { [attrName]: Number(action.value) }
                            })
                        );
                    }
                    break;
                }
                case 'openDoor': {
                    const [dx, dy] = action.loc || [ctx.x, ctx.y];
                    const params = { x: dx, y: dy, needKey: false };
                    if (action.floorId) params.floorId = action.floorId;
                    out.push(callStmt('openDoor', params, true));
                    break;
                }
                case 'hide': {
                    const targetFid = action.floorId || ctx.fid;
                    let locs;
                    if (!action.loc) {
                        locs = [[ctx.x, ctx.y]];
                    } else if (Array.isArray(action.loc[0])) {
                        locs = action.loc;
                    } else {
                        locs = [action.loc];
                    }
                    for (const [hx, hy] of locs) {
                        const coordKey = `${targetFid}:${hx},${hy}`;
                        const params = {
                            x: hx,
                            y: hy,
                            clearEvent: !shownCoords.has(coordKey)
                        };
                        if (action.floorId) params.floorId = action.floorId;
                        out.push(callStmt('removeBlock', params, true));
                    }
                    break;
                }
                case 'show': {
                    const targetFid = action.floorId || ctx.fid;
                    const targetFl = rawFloors.get(targetFid);
                    const locs = Array.isArray(action.loc?.[0])
                        ? action.loc
                        : [action.loc || [ctx.x, ctx.y]];
                    for (const [sx, sy] of locs) {
                        const origLegacy = targetFl?.map?.[sy]?.[sx] ?? 0;
                        if (origLegacy === 0) continue;
                        const params = {
                            x: sx,
                            y: sy,
                            tile: mapCellNum(origLegacy)
                        };
                        if (action.floorId) params.floorId = action.floorId;
                        out.push(callStmt('setBlock', params));
                    }
                    break;
                }
                case 'setBlock': {
                    let mappedTile;
                    if (typeof action.number === 'number') {
                        mappedTile = mapCellNum(action.number);
                    } else if (typeof action.number === 'string') {
                        const tile = tileById.get(canonicalId(action.number));
                        if (!tile) {
                            throw new Error(`Unknown setBlock tile: ${action.number}`);
                        }
                        mappedTile = tile.num;
                    } else {
                        break;
                    }
                    let locs;
                    if (!action.loc) {
                        locs = [[ctx.x, ctx.y]];
                    } else if (Array.isArray(action.loc[0])) {
                        locs = action.loc;
                    } else {
                        locs = [action.loc];
                    }
                    for (const [bx, by] of locs) {
                        const params = { x: bx, y: by, tile: mappedTile };
                        if (action.floorId) params.floorId = action.floorId;
                        out.push(callStmt('setBlock', params));
                    }
                    break;
                }
                case 'changeFloor': {
                    const params = { floorId: action.floorId };
                    if (Array.isArray(action.loc)) {
                        params.x = action.loc[0];
                        params.y = action.loc[1];
                    } else if (action.stair === 'upFloor' || action.stair === 'downFloor') {
                        params.stair = action.stair;
                    }
                    if (action.direction && DIR_TO_FACE[action.direction]) {
                        params.direction = DIR_TO_FACE[action.direction];
                    }
                    if (action.time !== undefined) params.time = action.time;
                    out.push(callStmt('changeFloor', params, true));
                    break;
                }
                case 'changePos': {
                    const params = {};
                    if (Array.isArray(action.loc)) {
                        params.x = action.loc[0];
                        params.y = action.loc[1];
                    }
                    if (action.direction && DIR_TO_FACE[action.direction]) {
                        params.direction = DIR_TO_FACE[action.direction];
                    }
                    out.push(callStmt('changePos', params));
                    break;
                }
                case 'moveHero': {
                    const steps = parseMoveSteps(action.steps);
                    if (steps.length > 0) {
                        out.push(
                            callStmt(
                                'moveHero',
                                { steps, ignoreTerrain: true },
                                true
                            )
                        );
                    }
                    break;
                }
                case 'jumpHero': {
                    if (Array.isArray(action.loc)) {
                        out.push(
                            callStmt(
                                'jumpHero',
                                {
                                    x: action.loc[0],
                                    y: action.loc[1],
                                    ignoreTerrain: true
                                },
                                true
                            )
                        );
                    }
                    break;
                }
                case 'move': {
                    const steps = parseMoveSteps(action.steps);
                    if (Array.isArray(action.loc) && steps.length > 0) {
                        out.push(
                            callStmt(
                                'moveBlock',
                                {
                                    x: action.loc[0],
                                    y: action.loc[1],
                                    steps,
                                    keep: action.keep ?? false
                                },
                                true
                            )
                        );
                    }
                    break;
                }
                case 'jump': {
                    if (Array.isArray(action.from) && Array.isArray(action.to)) {
                        out.push(
                            callStmt(
                                'jumpBlock',
                                {
                                    x: action.from[0],
                                    y: action.from[1],
                                    toX: action.to[0],
                                    toY: action.to[1],
                                    keep: action.keep ?? false
                                },
                                true
                            )
                        );
                    }
                    break;
                }
                case 'openShop': {
                    out.push(callStmt('sili:openShop', { id: action.id }));
                    break;
                }
                case 'disableShop': {
                    out.push(
                        callStmt('disableShop', {
                            id: action.id,
                            enabled: false
                        })
                    );
                    break;
                }
                case 'useItem': {
                    const tile = tileById.get(canonicalId(action.id));
                    if (tile) {
                        out.push(
                            callStmt('useItem', {
                                item: tile.num,
                                noRoute: true
                            })
                        );
                    }
                    break;
                }
                case 'win': {
                    out.push(callStmt('win', { reason: action.reason ?? '' }));
                    break;
                }
                case 'lose': {
                    out.push(callStmt('lose', { reason: action.reason ?? '' }));
                    break;
                }
                case 'function': {
                    const fnStmt = parseFunctionAction(action.function || '');
                    if (fnStmt) out.push(fnStmt);
                    break;
                }
                case 'showImage':
                case 'hideImage':
                case 'moveImage':
                case 'rotateImage':
                case 'scaleImage':
                case 'playBgm':
                case 'pauseBgm':
                case 'resumeBgm':
                case 'loadBgm':
                case 'freeBgm':
                case 'playSound':
                case 'stopSound':
                case 'setCurtain':
                case 'screenFlash':
                case 'vibrate':
                case 'sleep':
                case 'follow':
                case 'unfollow':
                case 'showHero':
                case 'hideHero':
                case 'setHeroIcon':
                case 'callBook':
                case 'update':
                case 'updateEnemys':
                case 'setText':
                case 'setWeather':
                case 'animate':
                case 'waitAsync':
                case 'stopAsync':
                    // No-op in headless verification; omit heavy cutscene/image noise for speed
                    break;
                case 'setGlobalValue':
                case 'setGlobalFlag': {
                    out.push(
                        callStmt('setGlobalValue', {
                            key: action.name,
                            value: parseValueExpr(action.name, action.value, ctx)
                        })
                    );
                    break;
                }
                case 'switch':
                case 'trigger':
                    // Only in unused legacy template commonEvents (毒衰咒处理 / 滑冰事件)
                    break;
                default:
                    throw new Error(`Unhandled legacy event type: ${action.type}`);
            }
        }
        return out;
    }

    // 4. Generate common events (startEvent, shops, levelUp flag events)
    const commonEvents = {};
    commonEvents['game-start'] = {
        trigger: 'None',
        statements: [
            callStmt('setValue', { name: 'item:smartKey4', value: 1 }),
            ...convertActions(legacyData.firstData.startText, {
                fid: 'MT0',
                x: 6,
                y: 12,
                isEnemyOverride: false
            })
        ]
    };

    for (const shop of legacyData.firstData.shops || []) {
        const rawCommon = legacyEventsObj.commonEvent?.[shop.commonEvent];
        if (!rawCommon) continue;
        let statements = convertActions(rawCommon, {
            fid: 'common',
            x: 0,
            y: 0,
            isEnemyOverride: false
        });
        if (shop.commonEvent === '11F魔族黑商') {
            statements = [
                {
                    type: 5,
                    condition: { $expr: 'sili:true' },
                    body: [...statements, { type: 6 }] // Break unless revisit Continued
                }
            ];
        }
        commonEvents[`shop:${shop.id}`] = {
            trigger: 'None',
            statements
        };
    }

    // 5. Generate all 602 maps, floor events (chunked into 6 groups), and autoEvents
    // Clean old maps first
    const mapsDir = path.join(CONTENT_DIR, 'maps');
    for (const file of fs.readdirSync(mapsDir)) {
        if (file.endsWith('.jsonc') && file !== '.list.jsonc') {
            fs.unlinkSync(path.join(mapsDir, file));
        }
    }

    const mapPrefix =
        '// Type: packages-user/data-common/src/store/types IMapRawData\n// --- SYSTEM PREFIX END --- //\n';
    const eventPrefix =
        '// Type: packages-user/data-common/src/store/types GameEventGroupRaw\n// --- SYSTEM PREFIX END --- //\n';

    const CHUNK_SIZE = 100;
    const eventChunks = [];
    const autoEventsByFloor = {};

    for (let idx = 0; idx < floorIds.length; idx++) {
        const fid = floorIds[idx];
        const fl = rawFloors.get(fid);
        const chunkIdx = Math.floor(idx / CHUNK_SIZE);
        if (!eventChunks[chunkIdx]) eventChunks[chunkIdx] = {};
        const chunkEvents = eventChunks[chunkIdx];

        const width = fl.width || 13;
        const height = fl.height || 13;
        const flatMap = [];
        for (let y = 0; y < height; y++) {
            const row = fl.map[y] || [];
            for (let x = 0; x < width; x++) {
                const rawVal = row[x] ?? 0;
                const evObj = fl.events?.[`${x},${y}`];
                if (
                    evObj &&
                    !Array.isArray(evObj) &&
                    evObj.enable === false
                ) {
                    flatMap.push(0);
                } else {
                    flatMap.push(mapCellNum(rawVal));
                }
            }
        }

        const layerAlias = { '0': 'event' };
        const mapLayers = { '0': flatMap };

        if (Array.isArray(fl.bgmap) && fl.bgmap.length > 0) {
            const flatBg = [];
            let hasNonZero = false;
            for (let y = 0; y < height; y++) {
                const row = fl.bgmap[y] || [];
                for (let x = 0; x < width; x++) {
                    const mapped = mapCellNum(row[x] ?? 0);
                    if (mapped !== 0) hasNonZero = true;
                    flatBg.push(mapped);
                }
            }
            if (hasNonZero) {
                layerAlias['1'] = 'bg';
                mapLayers['1'] = flatBg;
            }
        }

        if (Array.isArray(fl.fgmap) && fl.fgmap.length > 0) {
            const flatFg = [];
            let hasNonZero = false;
            for (let y = 0; y < height; y++) {
                const row = fl.fgmap[y] || [];
                for (let x = 0; x < width; x++) {
                    const mapped = mapCellNum(row[x] ?? 0);
                    if (mapped !== 0) hasNonZero = true;
                    flatFg.push(mapped);
                }
            }
            if (hasNonZero) {
                layerAlias['2'] = 'fg';
                mapLayers['2'] = flatFg;
            }
        }

        const cellEvents = {};
        const addCellEvent = (x, y, eventId) => {
            const cellIdx = String(y * width + x);
            if (!cellEvents[cellIdx]) cellEvents[cellIdx] = {};
            const priority = String(Object.keys(cellEvents[cellIdx]).length);
            cellEvents[cellIdx][priority] = eventId;
        };

        // firstArrive
        let firstArriveId;
        if (Array.isArray(fl.firstArrive) && fl.firstArrive.length > 0) {
            const stmts = convertActions(fl.firstArrive, {
                fid,
                x: 0,
                y: 0,
                isEnemyOverride: false
            });
            if (stmts.length > 0) {
                firstArriveId = `sili:${fid}:firstArrive`;
                chunkEvents[firstArriveId] = {
                    trigger: 'None',
                    statements: stmts
                };
            }
        }

        // eachArrive
        let eachArriveId;
        if (Array.isArray(fl.eachArrive) && fl.eachArrive.length > 0) {
            const stmts = convertActions(fl.eachArrive, {
                fid,
                x: 0,
                y: 0,
                isEnemyOverride: false
            });
            if (stmts.length > 0) {
                eachArriveId = `sili:${fid}:eachArrive`;
                chunkEvents[eachArriveId] = {
                    trigger: 'None',
                    statements: stmts
                };
            }
        }

        // changeFloor
        for (const [coord, cf] of Object.entries(fl.changeFloor || {})) {
            const [x, y] = coord.split(',').map(Number);
            const evId = `sili:${fid}:cf_${x}_${y}`;
            const params = { floorId: cf.floorId };
            if (Array.isArray(cf.loc)) {
                params.x = cf.loc[0];
                params.y = cf.loc[1];
            } else if (cf.stair === 'upFloor' || cf.stair === 'downFloor') {
                params.stair = cf.stair;
            } else if (
                cf.stair === ':symmetry_x' ||
                cf.stair === ':symmetry_y' ||
                cf.stair === ':symmetry' ||
                cf.stair === ':now'
            ) {
                let targetFid = cf.floorId;
                if (targetFid === ':before') targetFid = floorIds[idx - 1];
                else if (targetFid === ':next') targetFid = floorIds[idx + 1];
                else if (targetFid === ':now') targetFid = fid;
                const targetFl = rawFloors.get(targetFid);
                const tw = targetFl?.width || 13;
                const th = targetFl?.height || 13;
                if (cf.stair === ':symmetry_x') {
                    params.x = tw - 1 - x;
                    params.y = y;
                } else if (cf.stair === ':symmetry_y') {
                    params.x = x;
                    params.y = th - 1 - y;
                } else if (cf.stair === ':symmetry') {
                    params.x = tw - 1 - x;
                    params.y = th - 1 - y;
                } else {
                    params.x = x;
                    params.y = y;
                }
            }
            if (cf.direction && DIR_TO_FACE[cf.direction]) {
                params.direction = DIR_TO_FACE[cf.direction];
            }
            if (cf.time !== undefined) params.time = cf.time;
            const origLegacyNum = fl.map[y]?.[x] ?? 0;
            const origNewNum = mapCellNum(origLegacyNum);
            const tileEntry =
                origNewNum > 0
                    ? allTiles.find(t => t.num === origNewNum)
                    : null;
            const cfTrigger =
                origLegacyNum === 0 || (tileEntry && tileEntry.eventPass)
                    ? 'OnEnter'
                    : 'OnTouch';
            const evObj = fl.events?.[coord];
            const disabledInitially =
                origLegacyNum > 0 &&
                evObj &&
                !Array.isArray(evObj) &&
                evObj.enable === false;
            const cfStmt = callStmt('changeFloor', params, true);
            const stmts = disabledInitially
                ? [
                      {
                          type: 3,
                          branches: [
                              {
                                  condition: {
                                      $expr: 'sili:hasBlock',
                                      arg: { x, y }
                                  },
                                  body: [cfStmt]
                              }
                          ]
                      }
                  ]
                : [cfStmt];
            chunkEvents[evId] = {
                trigger: cfTrigger,
                statements: stmts
            };
            addCellEvent(x, y, evId);
        }

        // events
        for (const [coord, evRaw] of Object.entries(fl.events || {})) {
            const [x, y] = coord.split(',').map(Number);
            const isArray = Array.isArray(evRaw);
            const actions = isArray ? evRaw : evRaw.data || [];
            const origLegacyNum = fl.map[y]?.[x] ?? 0;
            const origInfo = legacyMaps[origLegacyNum];
            const isEnemyTile =
                origInfo &&
                (origInfo.cls === 'enemys' || origInfo.cls === 'enemy48');
            const isDoorTile = origInfo && origInfo.trigger === 'openDoor';
            const isOverride =
                (isEnemyTile || isDoorTile) &&
                !isArray &&
                evRaw.trigger === 'action';
            if (actions.length === 0 && !isOverride) {
                continue;
            }

            const origNewNum = mapCellNum(origLegacyNum);
            const tileEntry =
                origNewNum > 0
                    ? allTiles.find(t => t.num === origNewNum)
                    : null;
            const trigger =
                origLegacyNum === 0 || (tileEntry && tileEntry.eventPass)
                    ? 'OnEnter'
                    : 'OnTouch';

            const stmts = convertActions(actions, {
                fid,
                x,
                y,
                isEnemyOverride: isOverride
            });
            if (isOverride) {
                stmts.push({ type: 2, value: false });
            }
            if (stmts.length === 0) continue;

            const evId = `sili:${fid}:ev_${x}_${y}`;
            chunkEvents[evId] = {
                trigger,
                statements: stmts
            };
            addCellEvent(x, y, evId);
        }

        // afterBattle
        for (const [coord, abRaw] of Object.entries(fl.afterBattle || {})) {
            const actions = Array.isArray(abRaw) ? abRaw : abRaw.data || [];
            if (actions.length === 0) continue;
            const [x, y] = coord.split(',').map(Number);
            const stmts = convertActions(actions, {
                fid,
                x,
                y,
                isEnemyOverride: false
            });
            if (stmts.length === 0) continue;
            const evId = `sili:${fid}:ab_${x}_${y}`;
            chunkEvents[evId] = {
                trigger: 'OnAfterBattle',
                statements: stmts
            };
            addCellEvent(x, y, evId);
        }

        // autoEvent
        for (const [coord, aeMap] of Object.entries(fl.autoEvent || {})) {
            const [ax, ay] = coord.split(',').map(Number);
            for (const [aeIdx, ae] of Object.entries(aeMap || {})) {
                if (!ae) continue;
                const doorCond = String(ae.condition || '').match(
                    /^flag:([a-zA-Z0-9_]+)\s*==\s*(\d+)$/
                );
                if (doorCond) {
                    const openAct = (ae.data || []).find(
                        a => a && a.type === 'openDoor'
                    );
                    const [dx, dy] = openAct?.loc || [ax, ay];
                    if (!autoEventsByFloor[fid]) autoEventsByFloor[fid] = [];
                    autoEventsByFloor[fid].push({
                        id: `${fid}:${ax},${ay}:${aeIdx}`,
                        kind: 'door',
                        flagKey: doorCond[1],
                        targetValue: Number(doorCond[2]),
                        x: dx,
                        y: dy
                    });
                } else if (fid === 'MT39' && ax === 5 && ay === 8) {
                    if (!autoEventsByFloor[fid]) autoEventsByFloor[fid] = [];
                    autoEventsByFloor[fid].push({
                        id: `${fid}:${ax},${ay}:${aeIdx}`,
                        kind: 'hideSelf',
                        switchKey: `switch:${fid}@${ax}@${ay}:A`,
                        x: ax,
                        y: ay
                    });
                } else {
                    throw new Error(
                        `Unexpected autoEvent on ${fid} at ${coord}: ${JSON.stringify(ae)}`
                    );
                }
            }
        }

        const defaultGroundId = fl.defaultGround
            ? canonicalId(fl.defaultGround)
            : 'ground';
        const mapRaw = {
            floorId: fid,
            title: fl.title ?? fid,
            width,
            ratio: fl.item_ratio ?? 1,
            canFlyTo: fl.canFlyTo !== false,
            canFlyFrom: fl.canFlyFrom !== false,
            canUseQuickShop: fl.canUseQuickShop !== false,
            cannotViewMap: Boolean(fl.cannotViewMap),
            defaultGround: tileById.has(defaultGroundId)
                ? defaultGroundId
                : 'ground',
            layerAlias,
            map: mapLayers,
            events: { '0': cellEvents }
        };
        if (firstArriveId) mapRaw.firstArrive = firstArriveId;
        if (eachArriveId) mapRaw.eachArrive = eachArriveId;
        if (Array.isArray(fl.upFloor)) mapRaw.upFloor = fl.upFloor;
        if (Array.isArray(fl.downFloor)) mapRaw.downFloor = fl.downFloor;
        if (Array.isArray(fl.flyPoint)) mapRaw.flyPoint = fl.flyPoint;
        if (fl.underGround) mapRaw.underGround = true;
        if (fl.cannotMoveDirectly) mapRaw.cannotMoveDirectly = true;

        writeJsonc(path.join(mapsDir, `${fid}.jsonc`), mapPrefix, mapRaw);
    }

    // Write maps/.list.jsonc
    const mapListFile = loadJsonc(path.join(mapsDir, '.list.jsonc'));
    writePrettyJsonc(
        path.join(mapsDir, '.list.jsonc'),
        mapListFile.prefix,
        floorIds
    );

    // Clean old event files & write new chunks
    const eventsDir = path.join(CONTENT_DIR, 'events');
    for (const file of fs.readdirSync(eventsDir)) {
        if (file.endsWith('.jsonc') && file !== '.list.jsonc') {
            fs.unlinkSync(path.join(eventsDir, file));
        }
    }
    const eventGroupNames = ['sili-common'];
    writeJsonc(
        path.join(eventsDir, 'sili-common.jsonc'),
        eventPrefix,
        commonEvents
    );
    for (let i = 0; i < eventChunks.length; i++) {
        const name = `sili-part-${i}`;
        eventGroupNames.push(name);
        writeJsonc(
            path.join(eventsDir, `${name}.jsonc`),
            eventPrefix,
            eventChunks[i]
        );
    }
    const eventListFile = loadJsonc(path.join(eventsDir, '.list.jsonc'));
    writePrettyJsonc(
        path.join(eventsDir, '.list.jsonc'),
        eventListFile.prefix,
        eventGroupNames
    );
    console.log(
        `Wrote ${floorIds.length} maps and ${eventGroupNames.length} event groups`
    );

    // 6. Write src/content/siliAutoEvents.ts
    const autoEventsTs = `export interface ISiliDoorAutoEvent {
    readonly id: string;
    readonly kind: 'door';
    readonly flagKey: string;
    readonly targetValue: number;
    readonly x: number;
    readonly y: number;
}

export interface ISiliHideSelfAutoEvent {
    readonly id: string;
    readonly kind: 'hideSelf';
    readonly switchKey: string;
    readonly x: number;
    readonly y: number;
}

export type SiliAutoEvent = ISiliDoorAutoEvent | ISiliHideSelfAutoEvent;

export const SILI_AUTO_EVENTS_BY_FLOOR: Readonly<
    Record<string, readonly SiliAutoEvent[]>
> = ${JSON.stringify(autoEventsByFloor, null, 4)};
`;
    fs.writeFileSync(
        path.join(SRC_CONTENT_DIR, 'siliAutoEvents.ts'),
        autoEventsTs,
        'utf8'
    );

    // 7. Build core.jsonc (with all 56 levelUp entries & 7 quickShops)
    const coreFile = loadJsonc(path.join(CONTENT_DIR, 'core.jsonc'));
    const levelUpEntries = (legacyData.firstData.levelUp || []).map((lv, i) => {
        const add = {};
        for (const a of lv.action || []) {
            if (!a || typeof a !== 'object') continue;
            if (a.type === 'setValue' && typeof a.value === 'string') {
                const m = a.value.match(
                    /^status:(hp|atk|def|mdef)\s*\+\s*([0-9.]+(?:e[+-]?\d+)?)$/i
                );
                if (m) {
                    add[m[1]] = (add[m[1]] || 0) + Number(m[2]);
                }
            } else if (a.type === 'addValue' && a.name?.startsWith('status:')) {
                const field = a.name.slice('status:'.length);
                add[field] = (add[field] || 0) + Number(a.value);
            }
        }
        const entry = {
            need: Number(lv.need || 0),
            title: lv.title || String(i + 1)
        };
        if (lv.clear) entry.clear = true;
        if (Object.keys(add).length > 0) entry.add = add;
        if ([9, 10, 11, 12, 13, 22, 29].includes(i)) {
            entry.event = `sili:lv${i}`;
        }
        return entry;
    });

    const quickShops = (legacyData.firstData.shops || []).map(shop => ({
        id: shop.id,
        title: shop.textInList || shop.id,
        type: 1, // CommonEvent
        target: `shop:${shop.id}`,
        enabled: true
    }));

    const coreConfig = {
        ...coreFile.data,
        name: legacyData.firstData.name,
        title: legacyData.firstData.title,
        version: legacyData.firstData.version,
        levelChoose: [
            {
                title: '咸鱼（50%免伤；100%回血）',
                name: 'Easy',
                hard: 1,
                color: 'rgb(0, 255, 0)'
            },
            {
                title: '圣洁（25%免伤；50%回血）',
                name: 'Normal',
                hard: 2,
                color: 'rgb(255, 255, 0)'
            },
            {
                title: '孤狼（无）',
                name: 'Hard',
                hard: 3,
                color: 'rgb(255, 0, 0)'
            }
        ],
        levelUp: levelUpEntries,
        floorAreas: [],
        init: {
            startEvent: 'game-start',
            hero: {
                x: legacyData.firstData.hero.loc.x,
                y: legacyData.firstData.hero.loc.y,
                direction: DIR_TO_FACE[legacyData.firstData.hero.loc.direction] ?? 2,
                floorId: legacyData.firstData.floorId,
                equipSlots: [],
                attribute: {
                    name: legacyData.firstData.hero.name || '斯莉',
                    level: 0,
                    hp: legacyData.firstData.hero.hp,
                    hpmax: 0,
                    atk: legacyData.firstData.hero.atk,
                    def: legacyData.firstData.hero.def,
                    mdef: legacyData.firstData.hero.mdef,
                    mana: 0,
                    manamax: 0,
                    money: legacyData.firstData.hero.money,
                    exp: legacyData.firstData.hero.experience
                }
            },
            shop: [],
            quickShops
        },
        flag: {
            flyNearStair: true,
            flyRecordLocation: false,
            itemHint: false,
            enableNegativeDamage: true,
            betweenDamageMax: true,
            enablePick: false,
            ignoreChangeFLoor: true,
            hatredDecrease: false,
            hatred: values.hatred ?? 2,
            weakNetValue: values.weakValue ?? 0.3,
            allowDeadZone: false,
            enableTeleport: true,
            enableRouteFolding: false,
            enableTeleportMerge: false
        }
    };
    writePrettyJsonc(
        path.join(CONTENT_DIR, 'core.jsonc'),
        coreFile.prefix,
        coreConfig
    );
    console.log(
        `Wrote core.jsonc: ${levelUpEntries.length} levels, ${quickShops.length} quickShops`
    );
}

main();
