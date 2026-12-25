import fs from 'node:fs';
import path from 'node:path';

const LEGACY_DIR = path.resolve('..', 'legacy-xxchuanshuo');
const CONTENT_DIR = path.resolve('public', 'content');
const TILESET_RESERVE = 100000;
const TILESET_UNIT = 10000;

/** Read a legacy H5 Mota JS file (`var xxx = { ... }` or `main.floors.D1 = { ... }`) */
function loadLegacyObject(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const idx = raw.indexOf('{');
    if (idx === -1) {
        throw new Error(`Invalid legacy JS object in ${filePath}`);
    }
    return new Function(`return (${raw.slice(idx)})`)();
}

/** Read a template JSONC file preserving the header before `// --- SYSTEM PREFIX END --- //` */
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
    const body = JSON.stringify(data, null, 4);
    fs.writeFileSync(filePath, `${prefix}${body}\n`, 'utf8');
}

function mapLegacyTilesetNum(n) {
    const tilesetIndex = Math.floor(n / 10000) - 1;
    const cellOffset = n % 10000;
    return TILESET_RESERVE + tilesetIndex * TILESET_UNIT + cellOffset;
}

/** Parse legacy `\t[title,icon]\f[img,x,y]body` dialogue string into EventText params */
function parseLegacyText(raw) {
    let text = raw;
    let title;
    let icon;

    const titleMatch = text.match(/\\t\[([^\]]+)\]/);
    if (titleMatch) {
        const parts = titleMatch[1].split(',');
        title = parts[0].trim();
        if (parts[1]) {
            icon = parts[1].trim();
        }
        text = text.replace(titleMatch[0], '');
    }

    // Strip legacy portrait \f[16.png,0,0] prefix (keep clean text)
    text = text.replace(/\\f\[[^\]]+\]/g, '');

    const params = { text };
    if (title) params.title = title;
    if (icon) params.icon = icon;
    return params;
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

/** Convert legacy event action array into AnonTokyo statements */
function convertLegacyActions(actions) {
    const result = [];
    for (const action of actions) {
        if (typeof action === 'string') {
            result.push(callStmt('text', parseLegacyText(action), true));
            continue;
        }
        if (!action || typeof action !== 'object') continue;

        switch (action.type) {
            case 'comment':
                break;
            case 'setValue': {
                const rawVal = action.value;
                const numVal = Number(rawVal);
                const val = Number.isNaN(numVal) ? rawVal : numVal;
                const params = {
                    name: action.name,
                    value: val
                };
                if (action.operator && action.operator !== '=') {
                    params.operator = action.operator;
                }
                result.push(callStmt('setValue', params));
                break;
            }
            case 'setCurtain': {
                const params = {};
                if (Array.isArray(action.color)) {
                    const [r, g, b, a = 1] = action.color;
                    params.color = `rgba(${r}, ${g}, ${b}, ${a})`;
                } else if (typeof action.color === 'string') {
                    params.color = action.color;
                }
                if (action.time !== undefined) params.time = action.time;
                if (action.keep !== undefined) params.keep = action.keep;
                result.push(callStmt('setCurtain', params, true));
                break;
            }
            case 'playSound': {
                result.push(
                    callStmt('playSound', {
                        name: action.name
                    })
                );
                break;
            }
            case 'win': {
                const params = {};
                if (action.reason !== undefined) params.reason = action.reason;
                if (action.norank !== undefined) params.norank = action.norank;
                result.push(callStmt('win', params, true));
                break;
            }
            case 'if': {
                let exprKey = null;
                const cond = String(action.condition || '').replace(/\s+/g, '');
                if (cond.includes('flag:2区==1')) {
                    exprKey = 'xx:isArea2First';
                } else if (cond.includes('flag:3区==1')) {
                    exprKey = 'xx:isArea3First';
                } else if (cond.includes('flag:hard==1')) {
                    exprKey = 'xx:isEasyMode';
                } else {
                    throw new Error(`Unsupported legacy if condition: ${action.condition}`);
                }
                const stmt = {
                    type: 3,
                    branches: [
                        {
                            condition: { $expr: exprKey },
                            body: convertLegacyActions(action.true || [])
                        }
                    ]
                };
                if (action.false && action.false.length > 0) {
                    stmt.otherwise = convertLegacyActions(action.false);
                }
                result.push(stmt);
                break;
            }
            default:
                throw new Error(`Unsupported legacy event action type: ${action.type}`);
        }
    }
    return result;
}

/** Map legacy 2.8.2 special list + enemy fields to new engine special map */
function convertLegacySpecials(enemy, values) {
    const rawList = Array.isArray(enemy.special)
        ? enemy.special
        : enemy.special
          ? [enemy.special]
          : [];
    const out = {};

    for (const code of rawList) {
        if (!code) continue;
        switch (code) {
            case 1: // 先攻
                out['1'] = null;
                break;
            case 2: // 魔攻
                out['2'] = null;
                break;
            case 3: // 坚固
                out['3'] = null;
                break;
            case 4: // 2连击
                out['4'] = 2;
                break;
            case 5: // 3连击
                out['4'] = 3;
                break;
            case 6: // N连击
                out['4'] = enemy.n || 4;
                break;
            case 7: // 破甲 (new engine stores percent, e.g. 28.2 for 0.282)
                out['5'] = Number(((enemy.defValue ?? values.breakArmor ?? 0.9) * 100).toFixed(6));
                break;
            case 8: // 反击
                out['6'] = Number(((enemy.atkValue ?? values.counterAttack ?? 0.1) * 100).toFixed(6));
                break;
            case 9: // 净化
                out['7'] = enemy.n ?? values.purify ?? 3;
                break;
            case 10: // 模仿
                out['8'] = null;
                break;
            case 11: // 吸血
                out['9'] = {
                    vampire: Number(((enemy.value ?? 0) * 100).toFixed(6)),
                    add: Boolean(enemy.add)
                };
                break;
            case 12: // 中毒
                out['10'] = values.poisonDamage ?? 10;
                break;
            case 13: // 衰弱
                out['11'] = values.weakValue ?? 20;
                break;
            case 14: // 诅咒
                out['12'] = null;
                break;
            case 15: // 领域
                out['13'] = {
                    zone: enemy.value ?? 0,
                    square: Boolean(enemy.zoneSquare),
                    range: enemy.range ?? 1
                };
                break;
            case 16: // 夹击
                out['14'] = null;
                break;
            case 17: // 仇恨
                out['15'] = null;
                break;
            case 18: // 阻击
                out['16'] = enemy.value ?? 0;
                break;
            case 19: // 自爆
                out['17'] = null;
                break;
            case 20: // 无敌
                out['18'] = null;
                break;
            case 21: // 退化
                out['19'] = {
                    atkValue: enemy.atkValue ?? 0,
                    defValue: enemy.defValue ?? 0
                };
                break;
            case 22: // 固伤
                out['20'] = enemy.damage ?? 0;
                break;
            case 23: // 重生
                out['21'] = null;
                break;
            case 24: // 激光
                out['22'] = enemy.value ?? 0;
                break;
            case 25: // 光环
                out['23'] = {
                    range: enemy.range ?? 0,
                    square: Boolean(enemy.zoneSquare),
                    hpBuff: enemy.value ?? 0,
                    atkBuff: enemy.atkValue ?? 0,
                    defBuff: enemy.defValue ?? 0,
                    add: Boolean(enemy.add)
                };
                break;
            case 26: // 支援
                out['24'] = null;
                break;
            case 27: // 捕捉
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

function main() {
    const legacyData = loadLegacyObject(path.join(LEGACY_DIR, 'project/data.js'));
    const legacyMaps = loadLegacyObject(path.join(LEGACY_DIR, 'project/maps.js'));
    const legacyEnemys = loadLegacyObject(path.join(LEGACY_DIR, 'project/enemys.js'));
    const legacyItems = loadLegacyObject(path.join(LEGACY_DIR, 'project/items.js'));

    const floorIds = legacyData.main.floorIds;
    const values = legacyData.values;

    // 1. Load existing template tile.jsonc and collect needed tileset tiles
    const tileFile = loadJsonc(path.join(CONTENT_DIR, 'tile.jsonc'));
    const baseTiles = tileFile.data.filter(t => t.num < TILESET_RESERVE);
    const tileById = new Map(baseTiles.map(t => [t.id, t]));

    const usedTilesetNums = new Set();
    const usedTilesetGrounds = new Set();
    const rawFloors = new Map();

    for (const fid of floorIds) {
        const floor = loadLegacyObject(path.join(LEGACY_DIR, `project/floors/${fid}.js`));
        rawFloors.set(fid, floor);
        if (floor.defaultGround && floor.defaultGround.startsWith('X')) {
            const legacyNum = Number(floor.defaultGround.slice(1));
            usedTilesetGrounds.add(legacyNum);
        }
        for (const row of floor.map || []) {
            for (const val of row) {
                if (val >= 10000) usedTilesetNums.add(val);
            }
        }
    }

    const allTilesetLegacyNums = [...new Set([...usedTilesetNums, ...usedTilesetGrounds])].sort(
        (a, b) => a - b
    );
    const extraTiles = [];
    for (const legacyNum of allTilesetLegacyNums) {
        const newNum = mapLegacyTilesetNum(legacyNum);
        const isGroundOnly = usedTilesetGrounds.has(legacyNum) && !usedTilesetNums.has(legacyNum);
        const entry = {
            num: newNum,
            id: `X${legacyNum}`,
            events: {},
            type: 8,
            eventPass: isGroundOnly,
            pass: {
                onlyEvents: true,
                outPass: 15,
                inPass: 15
            }
        };
        extraTiles.push(entry);
        tileById.set(entry.id, entry);
    }

    writeJsonc(path.join(CONTENT_DIR, 'tile.jsonc'), tileFile.prefix, [
        ...baseTiles,
        ...extraTiles
    ]);

    // 2. Update enemy.jsonc
    const enemyFile = loadJsonc(path.join(CONTENT_DIR, 'enemy.jsonc'));
    const existingEnemiesByNum = new Map(enemyFile.data.map(e => [e.num, e]));
    for (const [id, legacyEnemy] of Object.entries(legacyEnemys)) {
        const tile = tileById.get(id);
        if (!tile) continue;
        existingEnemiesByNum.set(tile.num, {
            num: tile.num,
            attribute: {
                name: legacyEnemy.name ?? id,
                hp: legacyEnemy.hp ?? 0,
                atk: legacyEnemy.atk ?? 0,
                def: legacyEnemy.def ?? 0,
                money: legacyEnemy.money ?? 0,
                exp: legacyEnemy.exp ?? 0,
                point: legacyEnemy.point ?? 0
            },
            special: convertLegacySpecials(legacyEnemy, values)
        });
    }
    const sortedEnemies = [...existingEnemiesByNum.values()].sort((a, b) => a.num - b.num);
    writeJsonc(path.join(CONTENT_DIR, 'enemy.jsonc'), enemyFile.prefix, sortedEnemies);

    // 3. Update item.jsonc (I332 -> Constant "楼层示意图", gems/potions/swords text)
    const itemFile = loadJsonc(path.join(CONTENT_DIR, 'item.jsonc'));
    const updatedItems = itemFile.data.map(item => {
        const tile = baseTiles.find(t => t.num === item.num);
        if (!tile) return item;
        const legacyItem = legacyItems[tile.id];
        if (!legacyItem) return item;
        if (tile.id === 'I332') {
            return {
                ...item,
                category: 1,
                name: legacyItem.name || '楼层示意图',
                text: legacyItem.text || '随时可以打开看',
                hideInToolbox: false
            };
        }
        return {
            ...item,
            name: legacyItem.name ?? item.name
        };
    });
    writeJsonc(path.join(CONTENT_DIR, 'item.jsonc'), itemFile.prefix, updatedItems);

    // 4. Generate maps D1..D40 & events/xxchuanshuo.jsonc
    const xxEvents = {
        'xx:easyIntro': {
            trigger: 'None',
            statements: [
                callStmt(
                    'text',
                    { text: '（简单难度：怪物减伤20%，血瓶数值翻倍！）' },
                    true
                )
            ]
        },
        'xx:levelUpSound': {
            trigger: 'None',
            statements: [
                callStmt('playSound', { name: '77.mp3' }),
                callStmt('tip', { text: '恭喜升级' })
            ]
        },
        'xx:useMapItem': {
            trigger: 'None',
            statements: [
                callStmt(
                    'showImage',
                    { code: 1, image: 'map.png', x: 0, y: 0, opacity: 1, time: 0 },
                    true
                ),
                callStmt('wait', {}, true),
                callStmt('hideImage', { code: 1, time: 0 }, true)
            ]
        }
    };

    const mapPrefix =
        '// Type: packages-user/data-common/src/store/types IMapRawData\n// --- SYSTEM PREFIX END --- //\n';

    for (const fid of floorIds) {
        const floor = rawFloors.get(fid);
        const width = floor.width || 13;
        const flatMap = [];
        for (const row of floor.map) {
            for (const val of row) {
                if (val === 0) {
                    flatMap.push(0);
                } else if (val >= 10000) {
                    flatMap.push(mapLegacyTilesetNum(val));
                } else {
                    const info = legacyMaps[val];
                    if (!info) {
                        throw new Error(`Unknown legacy tile ${val} on ${fid}`);
                    }
                    const tile = tileById.get(info.id);
                    if (!tile) {
                        throw new Error(`Unmapped tile id ${info.id} (legacy ${val}) on ${fid}`);
                    }
                    flatMap.push(tile.num);
                }
            }
        }

        const cellEvents = {};
        const addCellEvent = (x, y, eventId) => {
            const idx = String(y * width + x);
            if (!cellEvents[idx]) cellEvents[idx] = {};
            const priority = String(Object.keys(cellEvents[idx]).length);
            cellEvents[idx][priority] = eventId;
        };

        // firstArrive
        let firstArriveId;
        if (Array.isArray(floor.firstArrive) && floor.firstArrive.length > 0) {
            firstArriveId = `xx:${fid}:firstArrive`;
            xxEvents[firstArriveId] = {
                trigger: 'None',
                statements: convertLegacyActions(floor.firstArrive)
            };
        }

        // changeFloor
        for (const [coord, cf] of Object.entries(floor.changeFloor || {})) {
            const [x, y] = coord.split(',').map(Number);
            const evId = `xx:${fid}:cf_${x}_${y}`;
            const params = {
                floorId: cf.floorId
            };
            if (Array.isArray(cf.loc)) {
                params.x = cf.loc[0];
                params.y = cf.loc[1];
            } else if (cf.stair) {
                params.stair = cf.stair;
            }
            xxEvents[evId] = {
                trigger: 'OnEnter',
                statements: [callStmt('changeFloor', params, true)]
            };
            addCellEvent(x, y, evId);
        }

        // point events (e.g. D40 7,5 sign)
        for (const [coord, actions] of Object.entries(floor.events || {})) {
            if (!Array.isArray(actions) || actions.length === 0) continue;
            const [x, y] = coord.split(',').map(Number);
            const evId = `xx:${fid}:ev_${x}_${y}`;
            xxEvents[evId] = {
                trigger: 'OnTouch',
                statements: convertLegacyActions(actions)
            };
            addCellEvent(x, y, evId);
        }

        // beforeBattle
        for (const [coord, actions] of Object.entries(floor.beforeBattle || {})) {
            if (!Array.isArray(actions) || actions.length === 0) continue;
            const [x, y] = coord.split(',').map(Number);
            const evId = `xx:${fid}:beforeBattle_${x}_${y}`;
            xxEvents[evId] = {
                trigger: 'OnBeforeBattle',
                statements: convertLegacyActions(actions)
            };
            addCellEvent(x, y, evId);
        }

        // afterBattle
        for (const [coord, actions] of Object.entries(floor.afterBattle || {})) {
            if (!Array.isArray(actions) || actions.length === 0) continue;
            const [x, y] = coord.split(',').map(Number);
            const evId = `xx:${fid}:afterBattle_${x}_${y}`;
            xxEvents[evId] = {
                trigger: 'OnAfterBattle',
                statements: convertLegacyActions(actions)
            };
            addCellEvent(x, y, evId);
        }

        const mapRaw = {
            floorId: fid,
            title: floor.title || fid,
            canFlyTo: floor.canFlyTo !== false,
            canFlyFrom: floor.canFlyFrom !== false,
            canUseQuickShop: floor.canUseQuickShop !== false,
            cannotViewMap: Boolean(floor.cannotViewMap),
            defaultGround: floor.defaultGround || 'ground',
            ratio: floor.ratio ?? 1,
            bgm: floor.bgm || '1.mp3',
            images: [],
            width,
            map: {
                '0': flatMap
            },
            layerAlias: {
                '0': 'event'
            },
            events: Object.keys(cellEvents).length > 0 ? { '0': cellEvents } : {}
        };
        if (firstArriveId) {
            mapRaw.firstArrive = firstArriveId;
        }

        writeJsonc(path.join(CONTENT_DIR, 'maps', `${fid}.jsonc`), mapPrefix, mapRaw);
    }

    // Update maps/.list.jsonc
    const mapListFile = loadJsonc(path.join(CONTENT_DIR, 'maps/.list.jsonc'));
    writeJsonc(path.join(CONTENT_DIR, 'maps/.list.jsonc'), mapListFile.prefix, floorIds);

    // Write events/xxchuanshuo.jsonc, update events/common.jsonc & events/.list.jsonc
    const eventPrefix =
        '// Type: packages-user/data-common/src/event/types.ts GameEventGroupRaw\n// --- SYSTEM PREFIX END --- //\n';
    writeJsonc(path.join(CONTENT_DIR, 'events/xxchuanshuo.jsonc'), eventPrefix, xxEvents);

    const commonEventFile = loadJsonc(path.join(CONTENT_DIR, 'events/common.jsonc'));
    commonEventFile.data['game-start'] = {
        trigger: 'None',
        statements: [
            callStmt('setValue', { name: 'item:book', value: 1 }),
            {
                type: 3,
                branches: [
                    {
                        condition: { $expr: 'xx:isEasyMode' },
                        body: [
                            callStmt('setEnemy', {
                                enemy: 'devilKnight',
                                attr: { hp: 23200, atk: 450, def: 430 },
                                special: {
                                    add: [
                                        [4, 3],
                                        [5, Number((values.breakArmor * 100).toFixed(6))]
                                    ]
                                }
                            })
                        ]
                    }
                ]
            }
        ]
    };
    writeJsonc(
        path.join(CONTENT_DIR, 'events/common.jsonc'),
        commonEventFile.prefix,
        commonEventFile.data
    );

    const eventListFile = loadJsonc(path.join(CONTENT_DIR, 'events/.list.jsonc'));
    writeJsonc(path.join(CONTENT_DIR, 'events/.list.jsonc'), eventListFile.prefix, [
        'common',
        'xxchuanshuo'
    ]);

    // 5. Update core.jsonc
    const coreFile = loadJsonc(path.join(CONTENT_DIR, 'core.jsonc'));
    const levelUpList = legacyData.firstData.levelUp.map((entry, idx) => {
        const out = {
            need: Number(entry.need) || 0,
            title: entry.title || '',
            clear: Boolean(entry.clear)
        };
        if (idx > 0) {
            const add = {};
            for (const act of entry.action || []) {
                if (
                    act &&
                    typeof act === 'object' &&
                    act.type === 'setValue' &&
                    typeof act.name === 'string' &&
                    act.name.startsWith('status:') &&
                    act.operator === '+='
                ) {
                    const key = act.name.slice('status:'.length);
                    add[key] = (add[key] || 0) + Number(act.value);
                }
            }
            if (Object.keys(add).length > 0) {
                out.add = add;
            }
            out.event = 'xx:levelUpSound';
        }
        return out;
    });

    const newCore = {
        ...coreFile.data,
        name: legacyData.firstData.name,
        title: legacyData.firstData.title,
        version: legacyData.firstData.version,
        levelChoose: [
            {
                title: '心之初',
                name: '心之初',
                hard: 1,
                color: 'rgb(78, 255, 64)',
                event: 'xx:easyIntro'
            },
            {
                title: '心之终',
                name: '心之终',
                hard: 3,
                color: 'rgb(255, 68, 64)'
            }
        ],
        levelUp: levelUpList,
        floorAreas: [],
        init: {
            startEvent: 'game-start',
            hero: {
                x: legacyData.firstData.hero.loc.x,
                y: legacyData.firstData.hero.loc.y,
                direction: 2, // FaceDirection.Up
                floorId: legacyData.firstData.floorId,
                equipSlots: ['武器', '盾牌'],
                attribute: {
                    name: legacyData.firstData.hero.name || '秋月',
                    level: 0,
                    hp: legacyData.firstData.hero.hp,
                    hpmax: 0,
                    atk: legacyData.firstData.hero.atk,
                    def: legacyData.firstData.hero.def,
                    mdef: legacyData.firstData.hero.mdef,
                    mana: 0,
                    manamax: 0,
                    money: legacyData.firstData.hero.money,
                    exp: legacyData.firstData.hero.exp
                }
            },
            shop: [],
            quickShops: []
        },
        flag: {
            flyNearStair: false,
            flyRecordLocation: true,
            itemHint: false,
            enableNegativeDamage: false,
            betweenDamageMax: false,
            enablePick: true,
            ignoreChangeFLoor: true,
            allowDeadZone: false,
            enableTeleport: true,
            enableRouteFolding: true,
            enableTeleportMerge: true
        }
    };
    writeJsonc(path.join(CONTENT_DIR, 'core.jsonc'), coreFile.prefix, newCore);

    // 6. Copy tilesets, images, and audio files; update texture/.list.jsonc, audio/.list.jsonc, client.jsonc
    const texDir = path.join(CONTENT_DIR, 'texture');
    const audioDir = path.join(CONTENT_DIR, 'audio');

    const maxTilesetIdx = allTilesetLegacyNums.reduce(
        (max, n) => Math.max(max, Math.floor(n / 10000) - 1),
        0
    );
    const tilesetNames = legacyData.main.tilesets.slice(0, maxTilesetIdx + 1);
    for (const ts of tilesetNames) {
        const src = path.join(LEGACY_DIR, 'project/tilesets', ts);
        if (fs.existsSync(src)) {
            fs.copyFileSync(src, path.join(texDir, ts));
        }
    }

    const extraImages = [
        '11.png',
        '12.png',
        '13.png',
        '14.png',
        '15.png',
        '16.png',
        '17.png',
        '18.png',
        '19.png',
        '48.png',
        '112.png',
        'map.png',
        'bg.jpg',
        'hero.png'
    ];
    for (const img of extraImages) {
        const src = path.join(LEGACY_DIR, 'project/images', img);
        if (fs.existsSync(src)) {
            fs.copyFileSync(src, path.join(texDir, img));
        }
    }

    const texListFile = loadJsonc(path.join(CONTENT_DIR, 'texture/.list.jsonc'));
    const existingTextures = texListFile.data.textures.filter(
        t => t.type !== 'tileset'
    );
    const existingImageSources = new Set(
        existingTextures.filter(t => t.type === 'image').map(t => t.source)
    );
    const tilesetEntries = tilesetNames.map((ts, idx) => ({
        type: 'tileset',
        source: ts,
        identifier: {
            index: idx,
            alias: ts.replace(/\.png$/i, '')
        },
        cellWidth: 32,
        cellHeight: 32
    }));
    const newImageEntries = extraImages
        .filter(img => !existingImageSources.has(img))
        .map(img => ({ type: 'image', source: img }));

    // Insert tilesets right before images
    const firstImgIdx = existingTextures.findIndex(t => t.type === 'image');
    const mergedTextures = [
        ...existingTextures.slice(0, firstImgIdx),
        ...tilesetEntries,
        ...existingTextures.slice(firstImgIdx),
        ...newImageEntries
    ];
    writeJsonc(path.join(CONTENT_DIR, 'texture/.list.jsonc'), texListFile.prefix, {
        ...texListFile.data,
        textures: mergedTextures
    });

    // Copy bgms and 77.mp3
    const bgmFiles = ['0.mp3', '1.mp3', '2.mp3', '3.mp3', '4.mp3', 'boss.mp3'];
    for (const b of bgmFiles) {
        fs.copyFileSync(path.join(LEGACY_DIR, 'project/bgms', b), path.join(audioDir, b));
    }
    fs.copyFileSync(
        path.join(LEGACY_DIR, 'project/sounds/77.mp3'),
        path.join(audioDir, '77.mp3')
    );

    const audioListFile = loadJsonc(path.join(CONTENT_DIR, 'audio/.list.jsonc'));
    const existingAudioSources = new Set(audioListFile.data.map(a => a.source));
    const mergedAudio = [...audioListFile.data];
    for (const b of bgmFiles) {
        if (!existingAudioSources.has(b)) {
            mergedAudio.push({ type: 0, source: b });
        }
    }
    if (!existingAudioSources.has('77.mp3')) {
        mergedAudio.push({ type: 1, source: '77.mp3' });
    }
    writeJsonc(path.join(CONTENT_DIR, 'audio/.list.jsonc'), audioListFile.prefix, mergedAudio);

    // Update client.jsonc
    const clientFile = loadJsonc(path.join(CONTENT_DIR, 'client.jsonc'));
    writeJsonc(path.join(CONTENT_DIR, 'client.jsonc'), clientFile.prefix, {
        ...clientFile.data,
        titleBGM: '0.mp3',
        statusBarItems: [
            'enableFloor',
            'enableLv',
            'enableHP',
            'enableAtk',
            'enableDef',
            'enableMdef',
            'enableExp',
            'enableLevelUp'
        ]
    });

    console.log(
        `Migrated xxchuanshuo: ${floorIds.length} floors, ${sortedEnemies.length} enemies, ${extraTiles.length} tileset tiles, ${Object.keys(xxEvents).length} events.`
    );
}

main();
