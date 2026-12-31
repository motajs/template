import '@motajs/editor-impl/styles.css';
import { message } from 'antd';
import {
    EditorCore,
    IEditorFileChange,
    IEditorFileSystem,
    IEditorPanel,
    IEditorPanelFactoryParam,
    IEditorPanelType
} from '@motajs/editor-core';
import {
    ASSET_PANEL_TYPE_ID,
    createAssetPanelType,
    UNDO_BLOCKED_MESSAGE
} from '@motajs/editor-impl/asset';
import {
    CODE_PANEL_TYPE_ID,
    createCodePanelType
} from '@motajs/editor-impl/code';
import {
    createEventPanelType,
    EVENT_PANEL_TYPE_ID
} from '@motajs/editor-impl/event';
import { createFileExplorerPanelType } from '@motajs/editor-impl/explorer';
import {
    createMapPanelType,
    IMapTileGroup,
    MAP_PANEL_TYPE_ID,
    MapTileCategory
} from '@motajs/editor-impl/map';
import { mountEditor } from '@motajs/editor-impl/mount';
import {
    ICodeFileRangeOpenRequest,
    ICodeFragmentOpenRequest,
    ICodePanelOpener,
    ITablePanelOpener,
    ITablePreset
} from '@motajs/editor-impl/react';
import { tablePanelType } from '@motajs/editor-impl/table';
import { TEMPLATE_ASSET_CATEGORIES } from './assetConfig';
import { createEntityPanelType, ENTITY_PANEL_TYPE_ID } from './entityPanel';
import { createTemplateEventCapabilities } from './eventAdapter';
import { createTemplateEventWidgets } from './eventWidgets';
import { createTemplateFieldValueRenderer } from './fieldWidgets';
import { createEditorFsClient } from './fsClient';
import { createTemplateMapCapabilities } from './mapAdapter';
import {
    createTemplatePointInspectorRenderer,
    loadTemplateMapEventMarks
} from './mapPointInspector';
import { createPreviewPanelType, PREVIEW_PANEL_TYPE_ID } from './previewPanel';
import {
    createGameConfigPanelType,
    GAME_CONFIG_PANEL_TYPE_ID,
    GameConfigTab
} from './gameConfigPanel';
import {
    loadTemplateTileCatalog,
    TEMPLATE_TEXTURE_LIST_PATH,
    TEMPLATE_TILE_TABLE_PATH
} from './tileCatalog';

//#region 常量与预设

const EXPLORER_PANEL_TYPE_ID = 'explorer';

const EDITOR_IGNORED_DIRS: readonly string[] = [
    'node_modules',
    '.git',
    'dist',
    '.vite',
    '.planning',
    'template'
];

const TEMPLATE_TABLE_PRESETS: readonly ITablePreset[] = [
    { name: '核心配置 (core)', path: 'public/content/core.jsonc' },
    { name: '渲染配置 (client)', path: 'public/content/client.jsonc' }
];

//#endregion

//#region 面板打开器

async function openPanelTab(
    core: EditorCore,
    typeId: string,
    openParam: Record<string, unknown> = {},
    resourcePath?: string
): Promise<boolean> {
    const tabId = core.shellSystem.openBlankTab();
    const opened = await core.shellSystem.openPanelInTab(
        tabId,
        typeId,
        openParam,
        resourcePath
    );
    if (!opened) {
        await core.shellSystem.closeTab(tabId);
    }
    return opened;
}

function createCodePanelOpener(core: EditorCore): ICodePanelOpener {
    return {
        open(request: ICodeFragmentOpenRequest): void {
            void openPanelTab(core, CODE_PANEL_TYPE_ID, { fragment: request });
        },
        openRange(request: ICodeFileRangeOpenRequest): void {
            const hasAnchors =
                request.startAnchor.length > 0 && request.endAnchor.length > 0;
            const openParam: Record<string, unknown> = hasAnchors
                ? {
                      target: { path: request.path },
                      selection: {
                          startAnchor: request.startAnchor,
                          endAnchor: request.endAnchor,
                          includeStartLine: request.includeStartLine
                      }
                  }
                : {
                      target: { path: request.path }
                  };
            void openPanelTab(
                core,
                CODE_PANEL_TYPE_ID,
                openParam,
                request.path
            );
        }
    };
}

function createTablePanelOpener(core: EditorCore): ITablePanelOpener {
    return {
        async open(
            param: Record<string, unknown>,
            path: string
        ): Promise<void> {
            await openPanelTab(core, tablePanelType.id, param, path);
        }
    };
}

//#endregion

//#region 图块目录缓存

function createTileCatalogProvider(
    fs: IEditorFileSystem
): () => Promise<readonly IMapTileGroup[]> {
    let cached: readonly IMapTileGroup[] | null = null;
    let pending: Promise<readonly IMapTileGroup[]> | null = null;

    fs.watch?.((change: IEditorFileChange) => {
        if (
            change.path === TEMPLATE_TEXTURE_LIST_PATH ||
            change.path === TEMPLATE_TILE_TABLE_PATH
        ) {
            cached = null;
        }
    });

    return async (): Promise<readonly IMapTileGroup[]> => {
        if (cached !== null) return cached;
        if (pending !== null) return pending;

        pending = loadTemplateTileCatalog(fs)
            .then(groups => {
                cached = groups;
                pending = null;
                return groups;
            })
            .catch(() => {
                pending = null;
                return [];
            });

        return pending;
    };
}

//#endregion

//#region 顶部菜单

function registerTopMenus(core: EditorCore): void {
    core.shellSystem.registerMenuItem({
        id: 'template-undo',
        title: '撤销',
        onClick: () => {
            void core.undoSystem.undo();
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-redo',
        title: '重做',
        onClick: () => {
            void core.undoSystem.redo();
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-explorer',
        title: '文件',
        onClick: () => {
            void openPanelTab(core, EXPLORER_PANEL_TYPE_ID);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-map',
        title: '地图',
        onClick: () => {
            void openPanelTab(core, MAP_PANEL_TYPE_ID);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-entity',
        title: '实体',
        onClick: () => {
            void openPanelTab(core, ENTITY_PANEL_TYPE_ID);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-event',
        title: '事件',
        onClick: () => {
            void openPanelTab(core, EVENT_PANEL_TYPE_ID);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-game-config',
        title: '配置',
        onClick: () => {
            void openPanelTab(core, GAME_CONFIG_PANEL_TYPE_ID);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-asset',
        title: '素材',
        onClick: () => {
            void openPanelTab(core, ASSET_PANEL_TYPE_ID);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-table',
        title: '表格',
        onClick: () => {
            void openPanelTab(core, tablePanelType.id);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-open-preview',
        title: '预览',
        onClick: () => {
            void openPanelTab(core, PREVIEW_PANEL_TYPE_ID);
        }
    });

    core.shellSystem.registerMenuItem({
        id: 'template-run-game',
        title: '新窗运行',
        onClick: () => {
            window.open('/', '_blank');
        }
    });
}

//#endregion

//#region 离开页面自动保存

interface ITrackedPanelEntry {
    readonly typeId: string;
    readonly panel: IEditorPanel;
}

function trackPanelTypeForAutoSave(
    panelType: IEditorPanelType,
    livePanels: Set<ITrackedPanelEntry>
): IEditorPanelType {
    return Object.freeze({
        ...panelType,
        create: (param: IEditorPanelFactoryParam): IEditorPanel => {
            const panel = panelType.create(param);
            const entry: ITrackedPanelEntry = { typeId: panelType.id, panel };
            livePanels.add(entry);
            const originalDispose = panel.dispose.bind(panel);
            panel.dispose = async (): Promise<void> => {
                livePanels.delete(entry);
                await originalDispose();
            };
            return panel;
        }
    });
}

async function saveTrackedPanel(entry: ITrackedPanelEntry): Promise<void> {
    if (entry.typeId === ASSET_PANEL_TYPE_ID) {
        const savable = entry.panel as { save?: () => Promise<unknown> };
        if (typeof savable.save === 'function') {
            await savable.save();
        }
        return;
    }
    await entry.panel.onSwitchOut();
}

//#endregion

//#region 启动入口

async function bootstrapEditor(): Promise<void> {
    const container = document.getElementById('editor-root');
    if (container === null) {
        throw new Error('Missing #editor-root mount container');
    }

    const fs = createEditorFsClient();
    const getTileGroups = createTileCatalogProvider(fs);
    const eventWidgets = createTemplateEventWidgets(fs, getTileGroups);
    const eventCapabilities = createTemplateEventCapabilities(fs, eventWidgets);
    const livePanels = new Set<ITrackedPanelEntry>();
    let codeOpener: ICodePanelOpener | null = null;
    let editorCoreRef: EditorCore | null = null;

    const openEntityByTileNumber = async (
        tileNum: number,
        mode: 'entity' | 'tile' = 'entity'
    ): Promise<void> => {
        if (editorCoreRef === null) return;
        let kind: 'enemy' | 'item' | 'tile' = 'tile';
        if (mode !== 'tile') {
            const groups = await getTileGroups();
            for (const group of groups) {
                const matched = group.tiles.some(
                    tile => tile.number === tileNum
                );
                if (!matched) continue;
                if (group.category === MapTileCategory.Enemy) {
                    kind = 'enemy';
                } else if (group.category === MapTileCategory.Item) {
                    kind = 'item';
                }
                break;
            }
        }
        await openPanelTab(editorCoreRef, ENTITY_PANEL_TYPE_ID, {
            kind,
            num: tileNum
        });
    };

    const mapCapabilities = createTemplateMapCapabilities(fs, {
        getTileGroups,
        readEventMarks: (mapId, doc) =>
            loadTemplateMapEventMarks(fs, mapId, doc),
        onEditTileEntity: (tileNum: number, mode?: 'entity' | 'tile') => {
            void openEntityByTileNumber(tileNum, mode);
        },
        renderPointInspector: createTemplatePointInspectorRenderer({
            fs,
            onOpenEvent: (eventId: string) => {
                if (editorCoreRef === null) return;
                void openPanelTab(editorCoreRef, EVENT_PANEL_TYPE_ID, {
                    target: { eventId }
                });
            },
            onOpenTileEntity: (tileNum: number, tileType: number) => {
                if (editorCoreRef === null) return;
                // TileType: Enemy = 4, Item = 3
                const kind =
                    tileType === 4 ? 'enemy' : tileType === 3 ? 'item' : 'tile';
                void openPanelTab(editorCoreRef, ENTITY_PANEL_TYPE_ID, {
                    kind,
                    num: tileNum
                });
            }
        })
    });

    const mounted = await mountEditor({
        container,
        fs,
        ignore: EDITOR_IGNORED_DIRS,
        assetCategories: TEMPLATE_ASSET_CATEGORIES,
        setup: (core: EditorCore) => {
            editorCoreRef = core;
            codeOpener = createCodePanelOpener(core);

            const registerTracked = (panelType: IEditorPanelType): void => {
                core.shellSystem.registerPanelType(
                    trackPanelTypeForAutoSave(panelType, livePanels)
                );
            };

            registerTracked(tablePanelType);
            registerTracked(createCodePanelType({}));
            registerTracked(
                createAssetPanelType({
                    categories: TEMPLATE_ASSET_CATEGORIES
                })
            );
            registerTracked(createMapPanelType(mapCapabilities));
            registerTracked(
                createEntityPanelType({
                    fs,
                    getTileGroups,
                    getCodeOpener: () => codeOpener
                })
            );
            registerTracked(createEventPanelType(eventCapabilities));
            registerTracked(
                createGameConfigPanelType({
                    fs,
                    getTileGroups,
                    onOpenEvent: (eventId: string) => {
                        void openPanelTab(core, EVENT_PANEL_TYPE_ID, {
                            target: { eventId }
                        });
                    }
                })
            );
            registerTracked(createPreviewPanelType());
            registerTracked(
                createFileExplorerPanelType({
                    listPanelTypes: (): readonly IEditorPanelType[] =>
                        core.shellSystem.listPanelTypes(),
                    findResourceTab: (path: string) =>
                        core.shellSystem.findResourceTab(path),
                    openPanel: (
                        typeId: string,
                        openParam: Record<string, unknown>,
                        path: string
                    ): Promise<boolean> =>
                        openPanelTab(core, typeId, openParam, path)
                })
            );

            core.undoSystem.addHook({
                onUndoBlocked: () => {
                    message.error(UNDO_BLOCKED_MESSAGE);
                }
            });

            registerTopMenus(core);
        },
        capabilities: (core: EditorCore) => ({
            tablePanel: createTablePanelOpener(core),
            tablePresets: TEMPLATE_TABLE_PRESETS,
            codePanel: codeOpener ?? createCodePanelOpener(core),
            renderFieldValue: createTemplateFieldValueRenderer({
                fs,
                getTileGroups,
                onOpenEvent: (eventId: string) => {
                    void openPanelTab(core, EVENT_PANEL_TYPE_ID, {
                        target: { eventId }
                    });
                },
                onOpenGameConfig: (tab: GameConfigTab) => {
                    void openPanelTab(core, GAME_CONFIG_PANEL_TYPE_ID, { tab });
                },
                onOpenFloorAreas: () => {
                    void openPanelTab(core, MAP_PANEL_TYPE_ID, {
                        areaMode: true
                    });
                }
            })
        }),
        onReady: async (core: EditorCore) => {
            await openPanelTab(core, EXPLORER_PANEL_TYPE_ID);
            await openPanelTab(core, MAP_PANEL_TYPE_ID);
        }
    });

    let autoSaveChain: Promise<void> = Promise.resolve();
    const triggerAutoSaveOnLeave = (): void => {
        const active = document.activeElement;
        if (
            active instanceof HTMLElement &&
            container.contains(active) &&
            (active instanceof HTMLInputElement ||
                active instanceof HTMLTextAreaElement)
        ) {
            active.blur();
        }
        autoSaveChain = autoSaveChain
            .then(async () => {
                // 等待失焦触发的表单草稿状态同步到面板后再落盘
                await new Promise<void>(resolve => {
                    window.setTimeout(resolve, 0);
                });
                const entries = Array.from(livePanels);
                await Promise.all(
                    entries.map(entry =>
                        saveTrackedPanel(entry).catch(() => undefined)
                    )
                );
                await editorCoreRef?.resourceSystem
                    .flushAllContent()
                    .catch(() => undefined);
            })
            .catch(() => undefined);
    };

    const handleVisibilityChange = (): void => {
        if (document.visibilityState === 'hidden') {
            triggerAutoSaveOnLeave();
        }
    };

    window.addEventListener('blur', triggerAutoSaveOnLeave);
    window.addEventListener('pagehide', triggerAutoSaveOnLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    window.addEventListener('beforeunload', () => {
        window.removeEventListener('blur', triggerAutoSaveOnLeave);
        window.removeEventListener('pagehide', triggerAutoSaveOnLeave);
        document.removeEventListener(
            'visibilitychange',
            handleVisibilityChange
        );
        triggerAutoSaveOnLeave();
        void mounted.dispose();
    });
}

void bootstrapEditor();

//#endregion
