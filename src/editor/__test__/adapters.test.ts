// @ts-expect-error 此处缺少 node:fs/promises 的模块声明，仅测试环境使用
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
    EditorEntryKind,
    IEditorDirectoryEntry,
    IEditorFileSystem
} from '@motajs/editor-core';
import {
    MapAutotileType,
    MapTextureReadType,
    MapTileCategory
} from '@motajs/editor-impl/map';
import {
    buildTableTree,
    ITableSchemaNode,
    parseTableText,
    SYSTEM_PREFIX_END_MARKER,
    TableTextParseStatus,
    validateValue
} from '@motajs/editor-impl/shared';
import {
    applyTemplateMapDataSection,
    applyTemplateMapProperties,
    createTemplateMapCapabilities,
    extractTemplateMapProperties,
    resolveTemplateMapPath,
    TEMPLATE_MAP_LIST_PATH,
    toTemplateMapDocument
} from '../mapAdapter';
import {
    parseLevelChooseFromRaw,
    parseLevelUpFromRaw,
    parseQuickShopsFromRaw,
    parseShopsFromRaw,
    serializeLevelChooseToRaw,
    serializeLevelUpToRaw,
    serializeQuickShopsToRaw,
    serializeShopsToRaw
} from '../gameConfigPanel';
import {
    buildTemplateTileCatalog,
    decodePassMask,
    loadTemplateTileCatalog,
    parseTemplateTilePass
} from '../tileCatalog';
import { BlockRegistry, IEventBlockNode } from '@motajs/editor-impl/event';
import {
    createTemplateBasePack,
    createTemplateEventPack,
    createTemplateEventPort,
    createTemplateEventTranslator
} from '../eventAdapter';
import {
    formatExprValue,
    formatTypedTargetValue,
    parseEventExpressionKeys,
    parseExprValue,
    parseTypedTargetValue,
    summarizeMoveSteps
} from '../eventWidgets';
import {
    parseChoicesArray,
    serializeChoicesArray,
    summarizeChoicesList,
    summarizeEnemyPatch
} from '../eventModals';
import { TEMPLATE_COMMAND_SPECS } from '../eventCommands';
import { buildBatchConvertPlan } from '../batchConvertModal';
import {
    createEditorResourceCatalog,
    findNextUnusedFaceDirection,
    hasDuplicateFaceDirection,
    priorityEntriesToRecord
} from '../fieldWidgets';
import {
    collectExistingEventIds,
    loadTemplateMapEventMarks,
    resolveUniqueEventId
} from '../mapPointInspector';

function createMemoryFs(
    initial: Record<string, string | Uint8Array> = {}
): IEditorFileSystem {
    const files = new Map<string, string | Uint8Array>(Object.entries(initial));
    return {
        async readFile(path: string): Promise<string> {
            const value = files.get(path);
            if (typeof value !== 'string') {
                throw new Error(`File not found: ${path}`);
            }
            return value;
        },
        async writeFile(path: string, data: string): Promise<void> {
            files.set(path, data);
        },
        async readBinary(path: string): Promise<Uint8Array> {
            const value = files.get(path);
            if (!(value instanceof Uint8Array)) {
                throw new Error(`File not found: ${path}`);
            }
            return value;
        },
        async writeBinary(path: string, data: Uint8Array): Promise<void> {
            files.set(path, data);
        },
        async listDirectory(): Promise<readonly IEditorDirectoryEntry[]> {
            return Array.from(files.keys()).map(name => ({
                name,
                kind: EditorEntryKind.File
            }));
        },
        async makeDirectory(): Promise<void> {
            // 内存文件系统无需显式建目录
        },
        async moveFile(source: string, destination: string): Promise<void> {
            const value = files.get(source);
            if (value === undefined) {
                throw new Error(`File not found: ${source}`);
            }
            files.delete(source);
            files.set(destination, value);
        },
        async deleteFile(path: string): Promise<void> {
            if (!files.has(path)) {
                throw new Error(`File not found: ${path}`);
            }
            files.delete(path);
        }
    };
}

describe('tileCatalog', () => {
    // 校验 4 位通行位掩码到四方向布尔对象的正确映射
    it('decodes 4-bit PassBit masks into directional booleans', () => {
        expect(decodePassMask(15)).toEqual({
            up: true,
            right: true,
            down: true,
            left: true
        });
        expect(decodePassMask(1)).toEqual({
            up: true,
            right: false,
            down: false,
            left: false
        });
        expect(decodePassMask(14)).toEqual({
            up: false,
            right: true,
            down: true,
            left: true
        });
    });

    // 校验 tile.jsonc 的 onlyEvents 与 outPass/inPass 转换
    it('parses template tile pass object with onlyEvents and masks', () => {
        const pass = parseTemplateTilePass({
            onlyEvents: true,
            outPass: 8,
            inPass: 7
        });
        expect(pass.onlyEventLayer).toBe(true);
        expect(pass.out).toEqual({
            up: false,
            right: false,
            down: false,
            left: true
        });
        expect(pass.in).toEqual({
            up: true,
            right: true,
            down: true,
            left: false
        });
    });

    // 校验 grid、rowAnimate、autotile、tileset、defaultFrames 与跳过 image 的综合解析
    it('builds neutral tile catalog from template texture list and tile table', () => {
        const textureText = JSON.stringify({
            textures: [
                {
                    type: 'grid',
                    source: 'terrains0.png',
                    map: [1, 2],
                    width: 32,
                    height: 32
                },
                {
                    type: 'rowAnimate',
                    source: 'terrainsAnim0.png',
                    map: [39, 40],
                    width: 32,
                    height: 32
                },
                {
                    type: 'autotile',
                    source: 'autotile.png',
                    identifier: 232,
                    autotileType: 1,
                    connections: ['wall']
                },
                {
                    type: 'tileset',
                    source: 'magictower.png',
                    identifier: { index: 0, alias: 'magictower' },
                    cellWidth: 32,
                    cellHeight: 32
                },
                {
                    type: 'image',
                    source: 'hero.png'
                }
            ],
            defaultFrames: {
                '39': 0
            }
        });

        const tileText = JSON.stringify([
            {
                num: 1,
                id: 'ground',
                type: 2,
                pass: { onlyEvents: true, outPass: 15, inPass: 15 }
            },
            {
                num: 2,
                id: 'wall',
                type: 2,
                pass: { onlyEvents: true, outPass: 0, inPass: 0 }
            },
            {
                num: 39,
                id: 'lava',
                type: 2,
                pass: { onlyEvents: true, outPass: 15, inPass: 15 }
            },
            {
                num: 40,
                id: 'water',
                type: 2,
                pass: { onlyEvents: true, outPass: 15, inPass: 15 }
            },
            {
                num: 232,
                id: 'autotile',
                type: 6,
                pass: { onlyEvents: true, outPass: 15, inPass: 15 }
            }
        ]);

        const groups = buildTemplateTileCatalog({
            textureText,
            tileText,
            dimensions: {
                'public/content/texture/terrains0.png': {
                    width: 64,
                    height: 32
                },
                'public/content/texture/terrainsAnim0.png': {
                    width: 128,
                    height: 64
                },
                'public/content/texture/autotile.png': {
                    width: 384,
                    height: 128
                },
                'public/content/texture/magictower.png': {
                    width: 64,
                    height: 32
                },
                'public/content/texture/hero.png': { width: 128, height: 128 }
            }
        });

        expect(groups).toHaveLength(4);

        const animGroup = groups.find(
            g => g.read === MapTextureReadType.RowAnimate
        );
        expect(animGroup).toBeDefined();
        expect(animGroup?.frames).toBe(4);
        expect(animGroup?.tiles[0]).toMatchObject({
            number: 39,
            column: 0,
            row: 0,
            defaultFrame: 0
        });
        expect(animGroup?.tiles[1]).toMatchObject({
            number: 40,
            column: 0,
            row: 1
        });

        const autotileGroup = groups.find(
            g => g.category === MapTileCategory.Autotile
        );
        expect(autotileGroup?.autotile).toEqual({
            type: MapAutotileType.Big3x4,
            connections: [2]
        });
        expect(autotileGroup?.frames).toBe(4);

        const tilesetGroup = groups.find(
            g => g.category === MapTileCategory.Tileset
        );
        expect(tilesetGroup?.tiles.map(t => t.number)).toEqual([
            100000, 100001
        ]);
    });
});

describe('mapAdapter', () => {
    // 校验地图路径解析会认领普通楼层并排除 .list.jsonc
    it('resolves template map jsonc paths and excludes dot files', () => {
        expect(resolveTemplateMapPath('public/content/maps/MT0.jsonc')).toBe(
            'MT0'
        );
        expect(resolveTemplateMapPath('public/content/maps/.list.jsonc')).toBe(
            null
        );
        expect(resolveTemplateMapPath('public/content/tile.jsonc')).toBe(null);
    });

    // 校验楼层转换与写回保留未编辑字段并在图层重排时同步迁移 events
    it('roundtrips map data while preserving extra fields and remapping layer events', () => {
        const raw: Record<string, unknown> = {
            floorId: 'MT0',
            title: '主塔 0 层',
            canFlyTo: true,
            canFlyFrom: true,
            canUseQuickShop: true,
            cannotViewMap: false,
            defaultGround: 'ground',
            ratio: 1,
            weather: ['rain', 3],
            images: [{ name: 'bg.jpg', x: 0, y: 0 }],
            width: 2,
            map: {
                '0': [1, 2, 3, 4],
                '1': [5, 0, 0, 6]
            },
            layerAlias: {
                '0': 'bg',
                '1': 'event'
            },
            events: {
                '1': { '0': { '0': 'MT0:npc_0_0' } }
            }
        };

        const doc = toTemplateMapDocument(raw, []);
        expect(doc.width).toBe(2);
        expect(doc.height).toBe(2);
        expect(doc.layers[0].isEventLayer).toBe(false);
        expect(doc.layers[1].isEventLayer).toBe(true);

        const reordered = applyTemplateMapDataSection(raw, {
            id: 'MT0',
            title: '主塔 0 层改',
            width: 2,
            height: 2,
            layers: [doc.layers[1], doc.layers[0]]
        });

        expect(reordered.title).toBe('主塔 0 层改');
        expect(reordered.weather).toEqual(['rain', 3]);
        expect(reordered.images).toEqual([{ name: 'bg.jpg', x: 0, y: 0 }]);
        expect(reordered.layerAlias).toEqual({ '0': 'event', '1': 'bg' });
        expect(reordered.events).toEqual({
            '0': { '0': { '0': 'MT0:npc_0_0' } }
        });
    });

    // 校验负深度背景层（如 -1: bg）与前景层（1: fg）在加载与保存后均保持正确相对深度
    it('preserves negative bg layers and relative depths around event layer', () => {
        const raw: Record<string, unknown> = {
            floorId: 'MT_BG',
            title: '多层测试',
            width: 2,
            map: {
                '-1': [10, 0, 0, 0],
                '0': [0, 20, 0, 0],
                '1': [0, 0, 30, 0]
            },
            layerAlias: {
                '-1': 'bg',
                '0': 'event',
                '1': 'fg'
            },
            events: {
                '0': { '1': { '0': 'MT_BG:npc_1_0' } }
            }
        };

        const doc = toTemplateMapDocument(raw, []);
        expect(doc.layers.map(layer => layer.name)).toEqual([
            'bg',
            'event',
            'fg'
        ]);
        expect(doc.layers.map(layer => layer.isEventLayer)).toEqual([
            false,
            true,
            false
        ]);

        const saved = applyTemplateMapDataSection(raw, {
            id: 'MT_BG',
            title: '多层测试',
            width: 2,
            height: 2,
            layers: doc.layers
        });
        expect(saved.layerAlias).toEqual({
            '-1': 'bg',
            '0': 'event',
            '1': 'fg'
        });
        expect(saved.map).toEqual({
            '-1': [10, 0, 0, 0],
            '0': [0, 20, 0, 0],
            '1': [0, 0, 30, 0]
        });
        expect(saved.events).toEqual({
            '0': { '1': { '0': 'MT_BG:npc_1_0' } }
        });
    });

    // 校验属性提取与回写仅修改 Schema 字段且保留核心地图结构
    it('extracts and applies floor properties without touching map geometry', () => {
        const raw: Record<string, unknown> = {
            floorId: 'MT0',
            title: '主塔 0 层',
            canFlyTo: true,
            bgm: 'bgm.opus',
            ratio: 2,
            width: 1,
            map: { '0': [0] },
            layerAlias: { '0': 'event' },
            events: {}
        };

        const props = extractTemplateMapProperties(raw);
        expect(props).toEqual({ canFlyTo: true, bgm: 'bgm.opus', ratio: 2 });

        const updated = applyTemplateMapProperties(raw, {
            ...props,
            bgm: '',
            underGround: true
        });
        expect(updated.bgm).toBeUndefined();
        expect(updated.underGround).toBe(true);
        expect(updated.map).toEqual({ '0': [0] });
    });

    // 校验 createTemplateMapCapabilities 读写根数组 .list.jsonc 并保留系统前缀
    it('lists, creates, saves and deletes maps with system prefixes preserved', async () => {
        const listPrefix = `// Type: string[], without \`.jsonc\` suffix\n${SYSTEM_PREFIX_END_MARKER}`;
        const mapPrefix = `// Type: packages-user/data-common/src/store/types IMapRawData\n${SYSTEM_PREFIX_END_MARKER}`;

        const fs = createMemoryFs({
            [TEMPLATE_MAP_LIST_PATH]: `${listPrefix}\n["MT0"]`,
            'public/content/maps/MT0.jsonc': `${mapPrefix}\n${JSON.stringify({
                floorId: 'MT0',
                title: '主塔 0 层',
                canFlyTo: true,
                canFlyFrom: true,
                canUseQuickShop: true,
                cannotViewMap: false,
                defaultGround: 'ground',
                ratio: 1,
                images: [],
                width: 2,
                map: { '0': [0, 0, 0, 0] },
                layerAlias: { '0': 'event' },
                events: {}
            })}`
        });

        const caps = createTemplateMapCapabilities(fs, {
            getTileGroups: () => []
        });

        const list = await caps.listMaps();
        expect(list).toEqual({
            summaries: [{ id: 'MT0', title: '主塔 0 层' }],
            missingIds: []
        });

        const created = await caps.createMap?.({
            id: 'MT1',
            title: '主塔 1 层',
            width: 3,
            height: 3
        });
        expect(created?.id).toBe('MT1');

        const updatedListText = await fs.readFile(TEMPLATE_MAP_LIST_PATH);
        expect(updatedListText.startsWith(listPrefix)).toBe(true);
        expect(updatedListText).toContain('"MT1"');

        await caps.saveMapTitle?.('MT0', '起始大厅');
        const mt0Text = await fs.readFile('public/content/maps/MT0.jsonc');
        expect(mt0Text.startsWith(mapPrefix)).toBe(true);
        expect(mt0Text).toContain('起始大厅');

        await caps.deleteMap?.('MT1');
        const afterDelete = await caps.listMaps();
        expect(afterDelete.summaries.map(s => s.id)).toEqual(['MT0']);
    });

    // 校验真实 public/content 数据可完整构建图块目录并打开 sample0 地图
    it('loads real template public/content tile catalog and opens sample0', async () => {
        const toDiskUrl = (rel: string): URL =>
            new URL(`../../../${rel}`, import.meta.url);
        const readOnlyDiskFs: IEditorFileSystem = {
            readFile: rel => readFile(toDiskUrl(rel), 'utf8'),
            writeFile: async () => {
                throw new Error('readonly');
            },
            readBinary: async rel =>
                new Uint8Array(await readFile(toDiskUrl(rel))),
            writeBinary: async () => {
                throw new Error('readonly');
            },
            listDirectory: async () => [],
            makeDirectory: async () => undefined,
            moveFile: async () => {
                throw new Error('readonly');
            },
            deleteFile: async () => {
                throw new Error('readonly');
            }
        };

        const groups = await loadTemplateTileCatalog(readOnlyDiskFs);
        expect(groups.length).toBeGreaterThan(20);

        const categories = new Set(groups.map(g => g.category));
        expect(categories.has(MapTileCategory.Terrain)).toBe(true);
        expect(categories.has(MapTileCategory.Item)).toBe(true);
        expect(categories.has(MapTileCategory.Enemy)).toBe(true);
        expect(categories.has(MapTileCategory.Npc)).toBe(true);
        expect(categories.has(MapTileCategory.Autotile)).toBe(true);
        expect(categories.has(MapTileCategory.Tileset)).toBe(true);

        const caps = createTemplateMapCapabilities(readOnlyDiskFs, {
            getTileGroups: () => groups
        });
        const list = await caps.listMaps();
        expect(list.missingIds).toEqual([]);
        expect(list.summaries.some(s => s.id === 'sample0')).toBe(true);

        const sample0 = await caps.openMap('sample0');
        expect(sample0.width).toBe(13);
        expect(sample0.height).toBe(13);
        expect(sample0.layers[0].isEventLayer).toBe(true);
        expect(sample0.defaultGround).toBe(17);

        const props = await caps.readProperties?.('sample0');
        expect(props?.bgm).toBe('bgm.opus');
    });
});

describe('content schemas', () => {
    const readProjectText = (rel: string): Promise<string> =>
        readFile(new URL(`../../../${rel}`, import.meta.url), 'utf8');

    // 校验 core.jsonc、client.jsonc 与 texture/.list.jsonc 全部满足对应 schema 且行树正常展开
    it('validates real core, client, and texture list documents against their schemas', async () => {
        const pairs = [
            ['public/content/core.jsonc', 'public/content/core.schema.jsonc'],
            [
                'public/content/client.jsonc',
                'public/content/client.schema.jsonc'
            ],
            [
                'public/content/texture/.list.jsonc',
                'public/content/texture/.list.schema.jsonc'
            ]
        ] as const;

        for (const [dataPath, schemaPath] of pairs) {
            const [dataText, schemaText] = await Promise.all([
                readProjectText(dataPath),
                readProjectText(schemaPath)
            ]);
            const parsedData = parseTableText(dataText);
            const parsedSchema = parseTableText(schemaText);

            expect(parsedData.status).toBe(TableTextParseStatus.Conforming);
            expect(parsedSchema.status).toBe(TableTextParseStatus.Conforming);

            const schema = parsedSchema.value as ITableSchemaNode;
            expect(validateValue(schema, parsedData.value)).toBe(true);

            const rows = buildTableTree(schema, parsedData.value);
            expect(rows.length).toBeGreaterThan(0);
        }
    });

    // 校验 texture/.list.jsonc 与 audio/.list.jsonc 的每一条素材条目都符合对应 .schema.jsonc
    it('validates every real texture and audio list item against asset entry schemas', async () => {
        const [texListText, texSchemaText, audioListText, audioSchemaText] =
            await Promise.all([
                readProjectText('public/content/texture/.list.jsonc'),
                readProjectText('public/content/texture/.schema.jsonc'),
                readProjectText('public/content/audio/.list.jsonc'),
                readProjectText('public/content/audio/.schema.jsonc')
            ]);

        const texSchema = parseTableText(texSchemaText)
            .value as ITableSchemaNode;
        const texDoc = parseTableText(texListText).value as {
            textures: unknown[];
        };
        expect(texDoc.textures.length).toBeGreaterThan(0);
        for (const entry of texDoc.textures) {
            expect(validateValue(texSchema, entry)).toBe(true);
        }

        const audioSchema = parseTableText(audioSchemaText)
            .value as ITableSchemaNode;
        const audioList = parseTableText(audioListText).value as unknown[];
        expect(audioList.length).toBeGreaterThan(0);
        for (const entry of audioList) {
            expect(validateValue(audioSchema, entry)).toBe(true);
        }
    });

    // 校验 enemy.jsonc、item.jsonc 与 tile.jsonc 全部实体条目符合对应单条目 schema
    it('validates every real enemy, item, and tile entry against entity schemas', async () => {
        const entityPairs = [
            ['public/content/enemy.jsonc', 'public/content/enemy.schema.jsonc'],
            ['public/content/item.jsonc', 'public/content/item.schema.jsonc'],
            ['public/content/tile.jsonc', 'public/content/tile.schema.jsonc']
        ] as const;

        for (const [dataPath, schemaPath] of entityPairs) {
            const [dataText, schemaText] = await Promise.all([
                readProjectText(dataPath),
                readProjectText(schemaPath)
            ]);
            const parsedSchema = parseTableText(schemaText);
            expect(parsedSchema.status).toBe(TableTextParseStatus.Conforming);

            const schema = parsedSchema.value as ITableSchemaNode;
            const list = parseTableText(dataText).value as unknown[];
            expect(Array.isArray(list)).toBe(true);
            expect(list.length).toBeGreaterThan(0);

            for (const entry of list) {
                expect(validateValue(schema, entry)).toBe(true);
            }
        }
    });
});

describe('eventAdapter', () => {
    const readProjectText = (rel: string): Promise<string> =>
        readFile(new URL(`../../../${rel}`, import.meta.url), 'utf8');

    // 校验 96 条引擎内建指令与精简基础包全部注册到 BlockRegistry，且移除无用测试积木
    it('registers all 96 built-in engine commands cleanly and drops demo data blocks', () => {
        expect(TEMPLATE_COMMAND_SPECS).toHaveLength(96);
        const registry = new BlockRegistry();
        const baseRes = registry.registerPack(createTemplateBasePack());
        expect(baseRes.ok).toBe(true);
        expect(baseRes.registeredBlockTypes).not.toContain('data.variable');
        expect(baseRes.registeredBlockTypes).not.toContain('data.text');
        expect(baseRes.registeredBlockTypes).not.toContain(
            'call.externalEvent'
        );
        const tplRes = registry.registerPack(createTemplateEventPack());
        expect(tplRes.ok).toBe(true);
        expect(tplRes.registeredBlockTypes).toContain('mota.text');
        expect(tplRes.registeredBlockTypes).toContain('mota.input');
        expect(tplRes.registeredBlockTypes).toContain('mota.setLightAmbient');
        expect(tplRes.registeredBlockTypes).not.toContain('mota.exit');
    });

    // 校验事件双向翻译器可无损解析全部真实事件与全积木参考事件，且不含未知积木
    it('roundtrips all real template events and allBlocksShowcase cleanly with zero unknown blocks', async () => {
        const translator = createTemplateEventTranslator();
        const files = [
            'public/content/events/common.jsonc',
            'public/content/events/sample0.jsonc',
            'public/content/events/sample1.jsonc',
            'public/content/events/sample2.jsonc',
            'public/content/events/sampleTest.jsonc',
            'public/content/events/allBlocksShowcase.jsonc'
        ];

        const isBlockNodeArray = (
            val: unknown
        ): val is readonly IEventBlockNode[] =>
            Array.isArray(val) &&
            val.length > 0 &&
            typeof val[0] === 'object' &&
            val[0] !== null &&
            'type' in val[0] &&
            Array.isArray((val[0] as { params?: unknown }).params);

        const hasUnknown = (blocks: readonly IEventBlockNode[]): boolean => {
            for (const block of blocks) {
                if (block.type === 'unknown') return true;
                for (const p of block.params) {
                    if (isBlockNodeArray(p) && hasUnknown(p)) {
                        return true;
                    }
                }
            }
            return false;
        };

        for (const filePath of files) {
            const group = parseTableText(await readProjectText(filePath))
                .value as Record<
                string,
                { trigger?: string; statements: unknown[] }
            >;
            const ids = Object.keys(group);
            expect(ids.length).toBeGreaterThan(0);

            for (const id of ids) {
                const raw = group[id];
                const neutral = translator.toNeutral({
                    id,
                    trigger: raw.trigger ?? 'None',
                    data: raw
                });
                expect(neutral.ok).toBe(true);
                expect(neutral.value).toBeDefined();
                expect(hasUnknown(neutral.value!.blocks)).toBe(false);

                const back = translator.toReal(neutral.value!);
                expect(back.ok).toBe(true);
                const backObj = back.value as {
                    trigger: string;
                    statements: unknown[];
                };
                expect(backObj.statements).toEqual(raw.statements);
            }
        }
    });

    // 校验事件集端口将地图事件归入默认折叠分组并支持创建、写回与删除
    it('groups map events as defaultCollapsed while preserving CRUD and prefix', async () => {
        const groupPrefix = `// Type: packages-user/data-common/src/event/types.ts GameEventGroupRaw\n${SYSTEM_PREFIX_END_MARKER}`;
        const fs = createMemoryFs({
            'public/content/events/.list.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n["common", "sample0"]`,
            'public/content/events/common.jsonc': `${groupPrefix}\n${JSON.stringify(
                {
                    'game-start': { trigger: 'None', statements: [] }
                }
            )}`,
            'public/content/events/sample0.jsonc': `${groupPrefix}\n${JSON.stringify(
                {
                    'sample0:npc_2_3': { trigger: 'OnTouch', statements: [] }
                }
            )}`
        });

        const port = createTemplateEventPort(fs);
        const list = await port.list();
        const commonItem = list.find(r => r.id === 'game-start');
        const mapItem = list.find(r => r.id === 'sample0:npc_2_3');
        expect(commonItem?.group).toBeUndefined();
        expect(mapItem?.group).toBe('sample0');
        expect(mapItem?.defaultCollapsed).toBe(true);

        await port.create({
            id: 'custom-tip',
            trigger: 'OnTouch',
            data: { trigger: 'OnTouch', statements: [] }
        });

        const afterCreate = await fs.readFile(
            'public/content/events/common.jsonc'
        );
        expect(afterCreate.startsWith(groupPrefix)).toBe(true);
        expect(afterCreate).toContain('custom-tip');

        await port.remove('custom-tip');
        const afterRemove = await port.list();
        expect(afterRemove.map(r => r.id)).toEqual([
            'game-start',
            'sample0:npc_2_3'
        ]);
    });

    // 校验表达式键提取、复合目标/表达式值编解码与移动步摘要纯逻辑
    it('parses event expressions, typed targets, expr values, and move step summaries', async () => {
        const eventSource = await readProjectText('src/content/event.ts');
        const keys = parseEventExpressionKeys(eventSource);
        expect(keys).toContain('useLifeWand:hasMultiple');
        expect(keys).toContain('useLifeWand:healAmount');

        expect(parseTypedTargetValue('status:hp')).toEqual({
            mode: 'status',
            body: 'hp'
        });
        expect(parseTypedTargetValue('item:yellowKey')).toEqual({
            mode: 'item',
            body: 'yellowKey'
        });
        expect(parseTypedTargetValue('flag:score')).toEqual({
            mode: 'flag',
            body: 'score'
        });
        expect(parseTypedTargetValue('$expr:useLifeWand:count')).toEqual({
            mode: 'expr',
            body: 'useLifeWand:count'
        });
        expect(formatTypedTargetValue('status', 'atk')).toBe('status:atk');
        expect(formatTypedTargetValue('expr', 'k')).toBe('$expr:k');

        expect(parseExprValue('$expr:useLifeWand:hasMultiple')).toEqual({
            mode: 'expr',
            body: 'useLifeWand:hasMultiple'
        });
        expect(parseExprValue('$expr:status:hp')).toEqual({
            mode: 'status',
            body: 'hp'
        });
        expect(parseExprValue('$expr:item:yellowKey')).toEqual({
            mode: 'item',
            body: 'yellowKey'
        });
        expect(parseExprValue('$expr:flag:visited')).toEqual({
            mode: 'flag',
            body: 'visited'
        });
        expect(parseExprValue('100')).toEqual({
            mode: 'literal',
            body: '100'
        });
        expect(formatExprValue('status', 'atk')).toBe('$expr:status:atk');
        expect(formatExprValue('item', 'blueKey')).toBe('$expr:item:blueKey');
        expect(formatExprValue('flag', 'step')).toBe('$expr:flag:step');
        expect(formatExprValue('expr', 'foo')).toBe('$expr:foo');
        expect(formatExprValue('literal', '42')).toBe('42');

        const parsedChoices = parseChoicesArray(
            JSON.stringify([
                ['hp', '生命 +100'],
                ['atk', '攻击 +2', { icon: 'redGem', color: '#ff4d4f' }]
            ])
        );
        expect(parsedChoices).toHaveLength(2);
        expect(parsedChoices?.[1].icon).toBe('redGem');
        expect(serializeChoicesArray(parsedChoices!)).toBe(
            JSON.stringify([
                ['hp', '生命 +100'],
                ['atk', '攻击 +2', { icon: 'redGem', color: '#ff4d4f' }]
            ])
        );
        expect(
            summarizeChoicesList(serializeChoicesArray(parsedChoices!))
        ).toContain('2 项');
        expect(
            summarizeEnemyPatch({
                attr: { hp: 200 },
                add: { atk: 10 },
                special: { add: [[1, null]] }
            })
        ).toContain('覆写 hp=200');

        const summary = summarizeMoveSteps(
            JSON.stringify([
                { type: 0, move: 2 },
                { type: 0, move: 6 },
                { type: 3, value: 4 }
            ])
        );
        expect(summary).toContain('↑');
        expect(summary).toContain('→');
        expect(summary).toContain('3 步');
    });

    // 校验地图事件角标按触发器着色并正确标出出生点、楼梯与单格图块事件
    it('loads map event marks with trigger colors and special point badges', async () => {
        const fs = createMemoryFs({
            'public/content/core.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n${JSON.stringify(
                { init: { hero: { floorId: 'sample0', x: 6, y: 10 } } }
            )}`,
            'public/content/events/.list.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n["sample0"]`,
            'public/content/events/sample0.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n${JSON.stringify(
                {
                    'sample0:npc': { trigger: 'OnTouch', statements: [] },
                    'sample0:battle': {
                        trigger: 'OnAfterBattle',
                        statements: []
                    }
                }
            )}`,
            'public/content/maps/sample0.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n${JSON.stringify(
                {
                    floorId: 'sample0',
                    width: 13,
                    upFloor: [6, 0],
                    events: {
                        '0': {
                            '15': { '0': 'sample0:npc', '1': 'sample0:battle' }
                        }
                    },
                    tileEvents: {
                        '0': {
                            '16': { '0': 'sample0:npc' }
                        }
                    }
                }
            )}`
        });
        const dummyDoc = toTemplateMapDocument(
            {
                floorId: 'sample0',
                title: '0',
                width: 13,
                map: { '0': new Array(169).fill(0) },
                layerAlias: { '0': 'event' }
            },
            []
        );
        const marks = await loadTemplateMapEventMarks(fs, 'sample0', dummyDoc);
        const evMark = marks.find(m => m.x === 2 && m.y === 1);
        expect(evMark?.colors).toEqual([0xff3b30, 0xfadb14]);
        const tileEvMark = marks.find(m => m.x === 3 && m.y === 1);
        expect(tileEvMark?.colors).toEqual([0xff3b30]);
        const startMark = marks.find(m => m.x === 6 && m.y === 10);
        expect(startMark?.badge).toBe('S');
        const upMark = marks.find(m => m.x === 6 && m.y === 0);
        expect(upMark?.badge).toBe('▲');
    });

    // 校验怪物特殊属性 Schema 涵盖 1-27 全部内置属性且参数 Schema 合法
    it('loads valid special.schema.jsonc covering all 27 built-in enemy specials', async () => {
        const text = await readFile(
            'public/content/special.schema.jsonc',
            'utf-8'
        );
        const parsed = parseTableText(text);
        expect(parsed.status).toBe(TableTextParseStatus.Conforming);
        const specials = (parsed.value as { specials: { code: number }[] })
            .specials;
        expect(specials.map(s => s.code)).toEqual(
            Array.from({ length: 27 }, (_, idx) => idx + 1)
        );
    });

    // 校验新建事件 ID 碰撞时按 _2、_3 自增避开已有事件
    it('increments unique event id suffix when colliding with existing ids', () => {
        const used = collectExistingEventIds({
            commonEventIds: ['common:intro'],
            mapEventGroups: [
                {
                    groupName: 'sampleTestHub',
                    ids: ['sampleTestHub:npc_2_6', 'sampleTestHub:npc_2_6_2']
                }
            ],
            boundEvents: [],
            boundTileEvents: []
        });
        expect(resolveUniqueEventId('sampleTestHub:npc_1_1', used)).toBe(
            'sampleTestHub:npc_1_1'
        );
        expect(resolveUniqueEventId('sampleTestHub:npc_2_6', used)).toBe(
            'sampleTestHub:npc_2_6_3'
        );
    });

    // 校验事件适配器新建事件分组文件时，系统前缀标记与 JSON 正文之间包含换行
    it('writes a newline between system prefix marker and JSON body when creating event group', async () => {
        const files: Record<string, string> = {
            'public/content/events/.list.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n[]`
        };
        const fs = createMemoryFs(files);
        const port = createTemplateEventPort(fs);
        await port.create({
            id: 'sampleNew:npc_1_2',
            trigger: 'OnTouch',
            data: { trigger: 'OnTouch', statements: [] }
        });
        const written = await fs.readFile(
            'public/content/events/sampleNew.jsonc'
        );
        expect(written).toContain(`${SYSTEM_PREFIX_END_MARKER}\n{`);
        const parsed = parseTableText(written);
        expect(parsed.status).toBe(TableTextParseStatus.Conforming);
    });

    // 校验编辑器资源目录能正确读取装备槽、勇士数值属性与关联了图块 ID 的道具列表
    it('loads equip slots, numeric hero attributes, and items with tile ids from resource catalog', async () => {
        const fs = createMemoryFs({
            'public/content/core.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n${JSON.stringify(
                {
                    init: {
                        hero: {
                            equipSlots: ['武器', '盾牌'],
                            attribute: {
                                name: '勇士',
                                hp: 1000,
                                atk: 10,
                                def: 10
                            }
                        }
                    }
                }
            )}`,
            'public/content/tile.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n${JSON.stringify(
                [
                    { num: 65, id: 'yellowKey' },
                    { num: 66, id: 'blueKey' }
                ]
            )}`,
            'public/content/item.jsonc': `${SYSTEM_PREFIX_END_MARKER}\n${JSON.stringify(
                [
                    { num: 65, name: '黄钥匙' },
                    { num: 66, name: '蓝钥匙' }
                ]
            )}`
        });
        const catalog = createEditorResourceCatalog(fs);
        expect(await catalog.getEquipSlots()).toEqual(['武器', '盾牌']);
        const attrs = await catalog.getHeroAttributes();
        expect(attrs.map(a => a.key)).toEqual(['hp', 'atk', 'def']);
        const items = await catalog.getItems();
        expect(items).toEqual([
            { num: 65, id: 'yellowKey', name: '黄钥匙' },
            { num: 66, id: 'blueKey', name: '蓝钥匙' }
        ]);
    });

    // 校验朝向绑定去重检测与下一可用朝向查找，以及优先级事件映射序列化
    it('detects duplicate face directions and converts priority entries cleanly', () => {
        expect(
            hasDuplicateFaceDirection([
                [1, 10],
                [2, 11]
            ])
        ).toBe(false);
        expect(
            hasDuplicateFaceDirection([
                [2, 10],
                [2, 11]
            ])
        ).toBe(true);
        expect(findNextUnusedFaceDirection(new Set([1, 2]))).toBe(3);
        expect(
            findNextUnusedFaceDirection(new Set([1, 2, 3, 4, 5, 6, 7, 8]))
        ).toBeNull();
        expect(
            priorityEntriesToRecord([
                { priority: 0, eventId: 'evA' },
                { priority: 2, eventId: 'evB' }
            ])
        ).toEqual({ '0': 'evA', '2': 'evB' });
    });

    // 校验图块批量转换为怪物/道具时自动跳过已存在编号并同步更新图块分类
    it('plans batch tile conversion skipping existing entries and syncing tile type', () => {
        const plan = buildBatchConvertPlan({
            request: {
                targetKind: 'enemy',
                selectedNums: [127, 200, 201],
                syncTileType: true,
                jumpAfterConvert: true,
                enemyDefaults: {
                    hp: 250,
                    atk: 30,
                    def: 15,
                    money: 5,
                    exp: 3,
                    point: 0
                },
                itemCategory: 3,
                itemHideInToolbox: false
            },
            existingTargetNums: new Set([127]),
            existingTiles: [
                { num: 127, id: 'greenSlime', type: 4 },
                { num: 200, id: 'bossA', type: 2 }
            ],
            tileIdByNum: new Map([
                [127, 'greenSlime'],
                [200, 'bossA']
            ])
        });

        expect(plan.skippedNums).toEqual([127]);
        expect(plan.createdEntities).toHaveLength(2);
        expect(plan.createdEntities[0]).toMatchObject({
            num: 200,
            attribute: { name: 'bossA', hp: 250, atk: 30, def: 15 }
        });
        expect(plan.createdEntities[1]).toMatchObject({
            num: 201,
            attribute: { name: '新怪物_201', hp: 250 }
        });
        expect(plan.tileChanged).toBe(true);
        expect(plan.nextTiles.find(t => t.num === 200)?.type).toBe(4);
        expect(plan.nextTiles.find(t => t.num === 201)?.type).toBe(4);
    });

    // 校验道具商店与快捷商店数据经可视化草稿解析与序列化后无损往返
    it('round-trips item shops and quick shops through shop panel helpers', () => {
        const rawShops = [
            {
                id: 'shop1',
                name: '钥匙店',
                enabled: true,
                items: [
                    [65, 99],
                    [66, 50]
                ],
                prices: [[65, 10, 5]]
            },
            {
                id: 'expShop',
                name: '经验店',
                enabled: false,
                currency: 'exp',
                items: [[71, 20]],
                prices: [[71, 30, 15]]
            }
        ];

        const parsedShops = parseShopsFromRaw(rawShops);
        expect(parsedShops).toHaveLength(2);
        expect(parsedShops[0].goods).toEqual([
            { itemNum: 65, count: 99, buyPrice: 10, sellPrice: 5 },
            { itemNum: 66, count: 50, buyPrice: null, sellPrice: null }
        ]);
        expect(serializeShopsToRaw(parsedShops)).toEqual(rawShops);

        const rawQuick = [
            {
                id: 'q1',
                title: '钥匙商店',
                type: 0,
                target: 'shop1',
                enabled: true
            },
            {
                id: 'q2',
                title: '祭坛',
                type: 1,
                target: 'common:altar',
                enabled: false
            }
        ];

        const parsedQuick = parseQuickShopsFromRaw(rawQuick);
        expect(serializeQuickShopsToRaw(parsedQuick)).toEqual(rawQuick);

        const rawLevels = [
            { title: '简单', name: 'easy', hard: 1, color: 'rgb(0, 255, 0)' },
            {
                title: '困难',
                name: 'hard',
                hard: 3,
                color: 'rgb(255, 0, 0)',
                event: 'hard-init'
            }
        ];
        expect(
            serializeLevelChooseToRaw(parseLevelChooseFromRaw(rawLevels))
        ).toEqual(rawLevels);

        const rawLevelUp = [
            { need: 100, title: '见习', add: { hp: 100, atk: 5 } },
            {
                need: 300,
                add: { hp: 200, def: 10 },
                event: 'lv2-event',
                clear: true
            }
        ];
        expect(serializeLevelUpToRaw(parseLevelUpFromRaw(rawLevelUp))).toEqual(
            rawLevelUp
        );
    });

    // 校验地图适配器的 readFloorAreas 与 saveFloorAreas 读写 core.jsonc 并保留系统前缀及其他配置
    it('reads and saves floorAreas in core.jsonc while preserving prefix and sibling fields', async () => {
        const corePrefix = `// Type: packages-user/data-state/src/common.ts ICoreStateCoreConfig\n${SYSTEM_PREFIX_END_MARKER}\n`;
        const fs = createMemoryFs({
            'public/content/core.jsonc': `${corePrefix}${JSON.stringify({ name: 'demo', floorAreas: [{ start: 0, end: 1 }], flag: { enablePick: true } }, null, 2)}`
        });
        const caps = createTemplateMapCapabilities(fs, {
            getTileGroups: () => []
        });

        const initial = await caps.readFloorAreas?.();
        expect(initial).toEqual([[{ start: 0, end: 1 }]]);

        await caps.saveFloorAreas?.([
            [
                { start: 0, end: 0 },
                { start: 3, end: 3 }
            ],
            [{ start: 1, end: 2 }]
        ]);

        const updated = await caps.readFloorAreas?.();
        expect(updated).toEqual([
            [
                { start: 0, end: 0 },
                { start: 3, end: 3 }
            ],
            [{ start: 1, end: 2 }]
        ]);

        const savedText = await fs.readFile('public/content/core.jsonc');
        expect(savedText.startsWith(corePrefix)).toBe(true);
        const savedObj = parseTableText(savedText).value as Record<
            string,
            unknown
        >;
        expect(savedObj.name).toBe('demo');
        expect(savedObj.flag).toEqual({ enablePick: true });
    });

    // 校验 buildTemplateTileCatalog 对未显式填宽高的高分 Big3x4 与 Small2x3 自动元件按高度比例推导单格尺寸与真实帧数
    it('infers cell size and frame count for high-res autotiles without explicit width/height', () => {
        const textureText = JSON.stringify([
            {
                source: 'hi-grass.png',
                type: 'autotile',
                identifier: 21,
                autotileType: 1
            },
            {
                source: 'hi-water.png',
                type: 'autotile',
                identifier: 22,
                autotileType: 1
            },
            {
                source: 'hi-small.png',
                type: 'autotile',
                identifier: 23,
                autotileType: 0
            }
        ]);
        const tileText = JSON.stringify([
            { num: 21, id: 'hiGrass', type: 6 },
            { num: 22, id: 'hiWater', type: 6 },
            { num: 23, id: 'hiSmall', type: 6 }
        ]);
        const groups = buildTemplateTileCatalog({
            textureText,
            tileText,
            dimensions: {
                'public/content/texture/hi-grass.png': {
                    width: 384,
                    height: 512
                },
                'public/content/texture/hi-water.png': {
                    width: 1536,
                    height: 512
                },
                'public/content/texture/hi-small.png': {
                    width: 256,
                    height: 384
                }
            }
        });

        expect(groups).toHaveLength(3);
        expect(groups[0]).toMatchObject({
            cellWidth: 128,
            cellHeight: 128,
            columns: 3,
            rows: 4,
            frames: 1
        });
        expect(groups[1]).toMatchObject({
            cellWidth: 128,
            cellHeight: 128,
            columns: 12,
            rows: 4,
            frames: 4
        });
        expect(groups[2]).toMatchObject({
            cellWidth: 128,
            cellHeight: 128,
            columns: 2,
            rows: 3,
            frames: 1
        });
    });
});
