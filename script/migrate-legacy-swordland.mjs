import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const LEGACY_DIR = path.resolve('..', 'SwordLand 2.9');
const CONTENT_DIR = path.resolve('public', 'content');
const FIXTURE_DIR = path.resolve('test', 'fixtures', 'swordland-replays');

const DIR_TO_FACE = {
    left: 1,
    up: 2,
    right: 3,
    down: 4
};

const DIR_TO_PASS_BIT = {
    up: 1,
    right: 2,
    down: 4,
    left: 8
};

function loadLegacyVar(relPath) {
    const code = fs.readFileSync(path.join(LEGACY_DIR, relPath), 'utf8');
    const sb = {};
    vm.runInNewContext(code, sb);
    return sb[Object.keys(sb)[0]];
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
    fs.writeFileSync(filePath, `${prefix}${JSON.stringify(data)}\n`, 'utf8');
}

function writePrettyJsonc(filePath, prefix, data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
        filePath,
        `${prefix}${JSON.stringify(data, null, 4)}\n`,
        'utf8'
    );
}

function calcPassMask(blockedDirs) {
    let mask = 15;
    if (!Array.isArray(blockedDirs)) return mask;
    for (const d of blockedDirs) {
        const bit = DIR_TO_PASS_BIT[d];
        if (bit) mask &= ~bit;
    }
    return mask;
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
                out['5'] = Math.round(
                    (enemy.defValue ?? values.breakArmor ?? 0.9) * 100
                );
                break;
            case 8:
                out['6'] = Math.round(
                    (enemy.atkValue ?? values.counterAttack ?? 0.1) * 100
                );
                break;
            case 9:
                out['7'] = enemy.n ?? values.purify ?? 3;
                break;
            case 10:
                out['8'] = null;
                break;
            case 11: {
                const rawVamp = enemy.value ?? 0;
                const vampPct =
                    Math.abs(rawVamp - 1 / 3) < 1e-15 ? 100 / 3 : rawVamp * 100;
                out['9'] = {
                    vampire: vampPct,
                    add: Boolean(enemy.add)
                };
                break;
            }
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
                throw new Error(`Unknown legacy special code ${code}`);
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

function main() {
    const legacyData = loadLegacyVar('project/data.js');
    const legacyMaps = loadLegacyVar('project/maps.js');
    const legacyItems = loadLegacyVar('project/items.js');
    const legacyEnemys = loadLegacyVar('project/enemys.js');
    const values = legacyData.values;
    const floorIds = legacyData.main.floorIds;

    // 1. Load existing template content registries
    const tileFile = loadJsonc(path.join(CONTENT_DIR, 'tile.jsonc'));
    const itemFile = loadJsonc(path.join(CONTENT_DIR, 'item.jsonc'));
    const enemyFile = loadJsonc(path.join(CONTENT_DIR, 'enemy.jsonc'));
    const coreFile = loadJsonc(path.join(CONTENT_DIR, 'core.jsonc'));
    const mapListFile = loadJsonc(
        path.join(CONTENT_DIR, 'maps', '.list.jsonc')
    );
    const eventListFile = loadJsonc(
        path.join(CONTENT_DIR, 'events', '.list.jsonc')
    );

    const tileById = new Map();
    let maxTileNum = 0;
    for (const t of tileFile.data) {
        tileById.set(t.id, t);
        if (t.num > maxTileNum) maxTileNum = t.num;
    }

    // Collect all legacy tile numbers used across floors + setBlock targets
    const usedLegacyNums = new Set();
    const floorDataMap = new Map();
    for (const fid of floorIds) {
        const fl = loadLegacyFloor(fid);
        floorDataMap.set(fid, fl);
        for (const row of fl.map) {
            for (const v of row) {
                if (v > 0) usedLegacyNums.add(v);
            }
        }
    }
    // Also ensure key items and enemies used in events/difficulties exist
    for (const [numStr, def] of Object.entries(legacyMaps)) {
        const num = Number(numStr);
        if (
            def.id === 'greenSlime' ||
            def.id === 'steelGuard' ||
            def.id === 'lifeWand' ||
            def.id === 'yellowGem' ||
            def.id === 'orangeGem' ||
            def.id === 'poisonWine' ||
            def.id === 'weakWine' ||
            def.id === 'curseWine' ||
            def.id === 'superWine' ||
            def.id === 'pickaxe' ||
            def.id === 'bomb' ||
            def.id === 'centerFly' ||
            def.id === 'upFly' ||
            def.id === 'downFly'
        ) {
            usedLegacyNums.add(num);
        }
    }

    // Build legacyNum -> newNum mapping and update tile.jsonc
    const legacyNumToNew = new Map();
    for (const legacyNum of [...usedLegacyNums].sort((a, b) => a - b)) {
        const def = legacyMaps[legacyNum];
        if (!def) {
            throw new Error(`Missing legacy maps.js entry for #${legacyNum}`);
        }
        const id = def.id;
        let tile = tileById.get(id);

        const isItem = def.cls === 'items';
        const isEnemy = def.cls === 'enemys' || def.cls === 'enemy48';
        const isNpc = def.cls === 'npcs' || def.cls === 'npc48';
        const isDoor = def.trigger === 'openDoor';
        const tileType = isItem
            ? 4
            : isEnemy
              ? 5
              : isNpc
                ? 6
                : isDoor
                  ? 3
                  : 2;

        const eventPass =
            def.noPass !== undefined
                ? !def.noPass
                : def.canPass !== undefined
                  ? Boolean(def.canPass)
                  : isItem;
        const inPass = calcPassMask(def.cannotIn);
        const outPass = calcPassMask(def.cannotOut);
        const canBreak = Boolean(def.canBreak);

        if (!tile) {
            maxTileNum++;
            tile = {
                num: maxTileNum,
                id,
                events: {},
                type: tileType,
                eventPass,
                canBreak,
                pass: {
                    onlyEvents: false,
                    outPass,
                    inPass
                }
            };
            tileFile.data.push(tile);
            tileById.set(id, tile);
        } else {
            tile.eventPass = eventPass;
            tile.canBreak = canBreak;
            tile.pass = {
                onlyEvents: false,
                outPass,
                inPass
            };
            tile.events = {};
        }

        // Attach enemy-level afterBattle tile events (key is priority, trigger is on the event itself)
        if (id === 'swordsman') {
            tile.events['0'] = 'swordland:afterBattle-swordsman';
        } else if (id === 'soldier') {
            tile.events['0'] = 'swordland:afterBattle-soldier';
        } else if (id === 'greenSlime') {
            tile.events['0'] = 'swordland:bossAfterBattle';
        }

        legacyNumToNew.set(legacyNum, tile.num);
    }

    // 2. Update item.jsonc for all SwordLand items
    const itemByNum = new Map();
    for (const it of itemFile.data) {
        itemByNum.set(it.num, it);
    }

    const TOOL_IDS = new Set([
        'yellowKey',
        'blueKey',
        'redKey',
        'greenKey',
        'steelKey',
        'bigKey',
        'pickaxe',
        'icePickaxe',
        'bomb',
        'centerFly',
        'upFly',
        'downFly',
        'earthquake',
        'poisonWine',
        'weakWine',
        'curseWine',
        'superWine',
        'lifeWand',
        'jumpShoes',
        'yellowGem',
        'orangeGem'
    ]);
    const CONSTANT_IDS = new Set([
        'book',
        'fly',
        'coin',
        'freezeBadge',
        'cross',
        'amulet'
    ]);

    for (const [itemId, itemDef] of Object.entries(legacyItems)) {
        const tile = tileById.get(itemId);
        if (!tile) continue;
        const category = CONSTANT_IDS.has(itemId)
            ? 1
            : TOOL_IDS.has(itemId)
              ? 2
              : 3;
        const existing = itemByNum.get(tile.num);
        const rec = {
            num: tile.num,
            category,
            name: itemDef.name ?? itemId,
            text: itemDef.text ?? '',
            hideInToolbox: Boolean(itemDef.hideInToolbox)
        };
        if (existing) {
            Object.assign(existing, rec);
        } else {
            itemFile.data.push(rec);
            itemByNum.set(tile.num, rec);
        }
    }

    // 3. Update enemy.jsonc
    const newEnemies = [];
    for (const [enemyId, enemyDef] of Object.entries(legacyEnemys)) {
        const tile = tileById.get(enemyId);
        if (!tile) continue;
        newEnemies.push({
            num: tile.num,
            attribute: {
                name: enemyDef.name ?? enemyId,
                hp: enemyDef.hp ?? 0,
                atk: enemyDef.atk ?? 0,
                def: enemyDef.def ?? 0,
                money: enemyDef.money ?? 0,
                exp: enemyDef.exp ?? 0,
                point: enemyDef.point ?? 0
            },
            special: convertLegacySpecials(enemyDef, values)
        });
    }
    enemyFile.data = newEnemies;

    // 4. Write maps & point events
    const mapsDir = path.join(CONTENT_DIR, 'maps');
    for (const f of fs.readdirSync(mapsDir)) {
        if (f.endsWith('.jsonc') && f !== '.list.jsonc') {
            fs.unlinkSync(path.join(mapsDir, f));
        }
    }
    const eventsDir = path.join(CONTENT_DIR, 'events');
    for (const f of fs.readdirSync(eventsDir)) {
        if (f.endsWith('.jsonc') && f !== '.list.jsonc') {
            fs.unlinkSync(path.join(eventsDir, f));
        }
    }

    const generatedEvents = {};
    const registerJsonEvent = (id, trigger, statements) => {
        generatedEvents[id] = { trigger, statements };
    };

    const mapPrefix =
        '// Type: packages-user/data-common/src/store/types IMapRawData\n// --- SYSTEM PREFIX END --- //\n';

    for (const fid of floorIds) {
        const fl = floorDataMap.get(fid);
        const width = fl.width ?? 13;
        const height = fl.height ?? 13;
        const flat = new Array(width * height).fill(0);
        for (let y = 0; y < height; y++) {
            const row = fl.map[y] ?? [];
            for (let x = 0; x < width; x++) {
                const legacyNum = row[x] ?? 0;
                if (legacyNum > 0) {
                    const mapped = legacyNumToNew.get(legacyNum);
                    if (mapped === undefined) {
                        throw new Error(
                            `Unmapped tile #${legacyNum} at ${fid}(${x},${y})`
                        );
                    }
                    flat[y * width + x] = mapped;
                }
            }
        }

        const cellEvents = {};
        const addPointEvent = (x, y, eventId) => {
            const idx = String(y * width + x);
            if (!cellEvents[idx]) cellEvents[idx] = {};
            const prio = String(Object.keys(cellEvents[idx]).length);
            cellEvents[idx][prio] = eventId;
        };

        // changeFloor point events -> OnEnter (trigger 1)
        for (const [coord, cf] of Object.entries(fl.changeFloor ?? {})) {
            const [x, y] = coord.split(',').map(Number);
            const evId = `cf-${fid}-${x}-${y}`;
            const param = { floorId: cf.floorId };
            if (Array.isArray(cf.loc) && cf.loc.length >= 2) {
                param.x = cf.loc[0];
                param.y = cf.loc[1];
            }
            if (cf.stair) param.stair = cf.stair;
            if (cf.direction && DIR_TO_FACE[cf.direction]) {
                param.direction = DIR_TO_FACE[cf.direction];
            }
            if (cf.time !== undefined) param.time = cf.time;
            registerJsonEvent(evId, 'OnEnter', [
                callStmt('changeFloor', param, true)
            ]);
            addPointEvent(x, y, evId);
        }

        // Floor events (OnTouch = trigger 2)
        for (const [coord] of Object.entries(fl.events ?? {})) {
            const [x, y] = coord.split(',').map(Number);
            if (fid === 'MT10' && x === 6 && y === 1) {
                addPointEvent(x, y, 'swordland:mt10-boss');
            } else if (fid === 'MT11' && x === 2 && y === 1) {
                addPointEvent(x, y, 'swordland:npc-shop1');
            } else if (fid === 'MT12' && x === 6 && y === 1) {
                addPointEvent(x, y, 'swordland:npc-shop3');
            } else if (fid === 'MT16' && x === 2 && y === 1) {
                addPointEvent(x, y, 'swordland:npc-shop2');
            }
        }

        // afterBattle point events (trigger 5)
        for (const [coord, actions] of Object.entries(fl.afterBattle ?? {})) {
            const [x, y] = coord.split(',').map(Number);
            const stmts = [];
            for (const act of actions) {
                if (
                    act.type === 'setValue' &&
                    act.name?.startsWith('flag:') &&
                    act.operator === '+='
                ) {
                    const flagName = act.name.slice('flag:'.length);
                    stmts.push(
                        callStmt('swordland:incFlag', {
                            key: flagName,
                            delta: Number(act.value)
                        })
                    );
                }
            }
            if (stmts.length > 0) {
                const evId = `ab-${fid}-${x}-${y}`;
                registerJsonEvent(evId, 'OnAfterBattle', stmts);
                addPointEvent(x, y, evId);
            }
        }

        const mapRaw = {
            floorId: fid,
            title: fl.title ?? fid,
            canFlyTo: fl.canFlyTo !== false,
            canFlyFrom: fl.canFlyFrom !== false,
            canUseQuickShop: fl.canUseQuickShop !== false,
            cannotViewMap: Boolean(fl.cannotViewMap),
            cannotMoveDirectly: Boolean(fl.cannotMoveDirectly),
            underGround: Boolean(fl.underGround),
            defaultGround: 'ground',
            ratio: fl.ratio ?? 1,
            images: [],
            width,
            layerAlias: { '0': 'event' },
            map: { '0': flat },
            events: { '0': cellEvents }
        };
        if (Array.isArray(fl.upFloor)) mapRaw.upFloor = fl.upFloor;
        if (Array.isArray(fl.downFloor)) mapRaw.downFloor = fl.downFloor;
        writeJsonc(path.join(mapsDir, `${fid}.jsonc`), mapPrefix, mapRaw);
    }

    // 5. Update core.jsonc
    const heroInit = legacyData.firstData.hero;
    coreFile.data.name = legacyData.firstData.name;
    coreFile.data.title = legacyData.firstData.title;
    coreFile.data.version = 'Ver 2.9';
    coreFile.data.levelChoose = [
        {
            title: '我是大佬',
            name: '我是大佬',
            hard: 1,
            color: 'rgb(255, 0, 0)',
            event: 'swordland:hard-1'
        },
        {
            title: '我是萌新',
            name: '我是萌新',
            hard: 2,
            color: 'rgb(255, 0, 0)',
            event: 'swordland:hard-2'
        }
    ];
    coreFile.data.init = {
        startEvent: '',
        hero: {
            x: heroInit.loc.x,
            y: heroInit.loc.y,
            floorId: legacyData.firstData.floorId,
            equipSlots: ['武器', '盾牌'],
            attribute: {
                name: heroInit.name,
                level: heroInit.lv ?? 1,
                hp: heroInit.hp ?? 1500,
                hpmax: 0,
                atk: heroInit.atk ?? 10,
                def: heroInit.def ?? 10,
                mdef: heroInit.mdef ?? 0,
                mana: heroInit.mana ?? 0,
                manamax: 0,
                money: heroInit.money ?? 0,
                exp: heroInit.exp ?? 0
            }
        },
        shop: [],
        quickShops: [
            {
                id: 'shop1',
                title: '11F金币商店',
                type: 1,
                target: 'swordland:shop1',
                enabled: true
            },
            {
                id: 'shop2',
                title: '16F金币商店',
                type: 1,
                target: 'swordland:shop2',
                enabled: true
            },
            {
                id: 'shop3',
                title: '12F钥匙商店',
                type: 1,
                target: 'swordland:shop3',
                enabled: true
            }
        ]
    };
    coreFile.data.flag = {
        flyNearStair: false,
        flyRecordLocation: false,
        itemHint: false,
        enableNegativeDamage: false,
        betweenDamageMax: false,
        enablePick: true,
        ignoreChangeFLoor: false,
        allowDeadZone: false,
        enableTeleport: true,
        enableRouteFolding: true,
        enableTeleportMerge: false,
        hatredDecrease: true,
        hatred: values.hatred ?? 25,
        lavaDamage: values.lavaDamage ?? 100,
        poisonNetDamage: values.poisonDamage ?? 10,
        weakNetValue: values.weakValue ?? 0.2
    };

    writePrettyJsonc(
        path.join(CONTENT_DIR, 'core.jsonc'),
        coreFile.prefix,
        coreFile.data
    );
    writePrettyJsonc(
        path.join(CONTENT_DIR, 'tile.jsonc'),
        tileFile.prefix,
        tileFile.data
    );
    writePrettyJsonc(
        path.join(CONTENT_DIR, 'item.jsonc'),
        itemFile.prefix,
        itemFile.data
    );
    writePrettyJsonc(
        path.join(CONTENT_DIR, 'enemy.jsonc'),
        enemyFile.prefix,
        enemyFile.data
    );
    writePrettyJsonc(
        path.join(CONTENT_DIR, 'maps', '.list.jsonc'),
        mapListFile.prefix,
        floorIds
    );
    writePrettyJsonc(
        path.join(eventsDir, 'swordland-events.jsonc'),
        '// Type: packages-user/data-common/src/store/types Record<string, IGameEventRawData>\n// --- SYSTEM PREFIX END --- //\n',
        generatedEvents
    );
    writePrettyJsonc(
        path.join(CONTENT_DIR, 'events', '.list.jsonc'),
        eventListFile.prefix,
        ['swordland-events']
    );

    // 6. Decode all 94 replays into test/fixtures/swordland-replays/*.json
    fs.mkdirSync(FIXTURE_DIR, { recursive: true });
    for (const f of fs.readdirSync(FIXTURE_DIR)) {
        if (f.endsWith('.json')) fs.unlinkSync(path.join(FIXTURE_DIR, f));
    }

    const lzCtx = {};
    vm.runInNewContext(
        fs.readFileSync(
            path.join(LEGACY_DIR, 'libs/thirdparty/lz-string.min.js'),
            'utf8'
        ),
        lzCtx
    );
    const utilsCode = fs.readFileSync(
        path.join(LEGACY_DIR, 'libs/utils.js'),
        'utf8'
    );
    const decodeCtx = {
        window: {},
        core: {
            maps: {
                blocksInfo: legacyMaps,
                getBlockByNumber: n =>
                    legacyMaps[n] ? { event: legacyMaps[n] } : null,
                getBlockId: n => legacyMaps[n]?.id ?? null
            },
            getNumberById: () => null,
            material: { items: legacyItems },
            clone: x => structuredClone(x)
        },
        LZString: lzCtx.LZString
    };
    vm.runInNewContext(`${utilsCode}; this.u = new utils();`, decodeCtx);

    const manifest = JSON.parse(
        fs.readFileSync(
            path.join(LEGACY_DIR, 'replays', 'manifest.json'),
            'utf8'
        )
    );
    let writtenReplays = 0;
    for (const entry of manifest) {
        const rel = entry.file.replace(/^[^/]+\//, '');
        const fp = path.join(LEGACY_DIR, 'replays', rel);
        if (!fs.existsSync(fp)) continue;
        const raw = fs.readFileSync(fp, 'utf8').trim();
        const dec = lzCtx.LZString.decompressFromBase64(raw);
        let routeStr = dec || raw;
        if (routeStr.startsWith('{')) {
            try {
                routeStr = JSON.parse(routeStr).route || routeStr;
            } catch {}
        }
        const route = decodeCtx.u.decodeRoute(routeStr);
        const outObj = {
            id: entry.id,
            hard: entry.hard,
            ending: entry.ending,
            expected: {
                hp: Number(entry.hp),
                atk: Number(entry.atk),
                def: Number(entry.def),
                mdef: Number(entry.mdef),
                money: Number(entry.money),
                exp: Number(entry.experience),
                steps: Number(entry.steps)
            },
            count: route.length,
            route
        };
        fs.writeFileSync(
            path.join(FIXTURE_DIR, `${entry.id}.json`),
            JSON.stringify(outObj),
            'utf8'
        );
        writtenReplays++;
    }

    // Print generated item num mapping for item.ts reference
    const reportIds = [
        'redGem',
        'blueGem',
        'greenGem',
        'yellowGem',
        'redPotion',
        'bluePotion',
        'yellowPotion',
        'greenPotion',
        'sword1',
        'sword2',
        'sword3',
        'sword4',
        'sword5',
        'shield1',
        'shield2',
        'shield3',
        'shield4',
        'shield5',
        'superPotion',
        'dagger',
        'hammer',
        'lifeWand',
        'red1Gem',
        'blue1Gem',
        'green1Gem',
        'orangeGem',
        'bigCoin',
        'red1Potion',
        'blue1Potion',
        'yellow1Potion'
    ];
    console.log(
        `Migrated ${floorIds.length} floors, ${newEnemies.length} enemies, ${Object.keys(generatedEvents).length} events, ${writtenReplays} replays.`
    );
    console.log('Item tile nums:');
    for (const id of reportIds) {
        console.log(`  ${id}: ${tileById.get(id)?.num}`);
    }
}

main();
