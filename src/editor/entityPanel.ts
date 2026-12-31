import {
    EditorFileChangeKind,
    IEditorFileSystem,
    IEditorPanel,
    IEditorPanelContext,
    IEditorPanelFactoryParam,
    IEditorPanelType,
    IResourceIdentifier
} from '@motajs/editor-core';
import { IMapTileGroup, MapTileCategory } from '@motajs/editor-impl/map';
import { ICodePanelOpener } from '@motajs/editor-impl/react';
import {
    buildTableTree,
    ITableRowNode,
    ITableSchemaNode,
    parseTableText,
    serializeTableText,
    setByFieldPath,
    SYSTEM_PREFIX_END_MARKER,
    TableGrid,
    TablePanelStatus
} from '@motajs/editor-impl/shared';
import { Button, Input, message, Segmented, Spin } from 'antd';
import {
    createElement,
    CSSProperties,
    FC,
    ReactElement,
    ReactNode,
    useState,
    useSyncExternalStore
} from 'react';
import {
    BatchConvertTilesModal,
    buildBatchConvertPlan,
    IBatchConvertRequest,
    ITilePreviewInfo
} from './batchConvertModal';

//#region 简易状态存储

class SimpleStore<T> {
    private current: T;
    private readonly listeners = new Set<() => void>();

    constructor(initialState: T) {
        this.current = initialState;
    }

    get state(): T {
        return this.current;
    }

    setState(updater: (prev: T) => T): void {
        this.current = updater(this.current);
        for (const listener of this.listeners) {
            listener();
        }
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    getSnapshot = (): T => this.current;
}

function useSimpleStore<T>(store: SimpleStore<T>): T {
    return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

//#endregion

//#region 常量与配置

export const ENTITY_PANEL_TYPE_ID = 'entity';

export type EntityKind = 'enemy' | 'item' | 'tile';

interface IEntityCollectionSpec {
    readonly kind: EntityKind;
    readonly label: string;
    readonly dataPath: string;
    readonly schemaPath: string;
    readonly defaultPrefix: string;
    readonly createDefaultEntry: (nextNum: number) => Record<string, unknown>;
}

const ENTITY_SPECS: Readonly<Record<EntityKind, IEntityCollectionSpec>> = {
    enemy: {
        kind: 'enemy',
        label: '怪物',
        dataPath: 'public/content/enemy.jsonc',
        schemaPath: 'public/content/enemy.schema.jsonc',
        defaultPrefix: `// Type: packages-user/data-common/src/store/types IEnemyRawData\n${SYSTEM_PREFIX_END_MARKER}\n`,
        createDefaultEntry: (nextNum: number) => ({
            num: nextNum,
            attribute: {
                name: `新怪物_${nextNum}`,
                hp: 100,
                atk: 10,
                def: 0,
                money: 0,
                exp: 0,
                point: 0
            },
            special: {}
        })
    },
    item: {
        kind: 'item',
        label: '道具',
        dataPath: 'public/content/item.jsonc',
        schemaPath: 'public/content/item.schema.jsonc',
        defaultPrefix: `// Type: packages-user/data-common/src/store/types IItemRawData\n// ItemEffect: ./item.ts\n${SYSTEM_PREFIX_END_MARKER}\n`,
        createDefaultEntry: (nextNum: number) => ({
            num: nextNum,
            category: 2,
            name: `新道具_${nextNum}`,
            text: '',
            hideInToolbox: false
        })
    },
    tile: {
        kind: 'tile',
        label: '图块',
        dataPath: 'public/content/tile.jsonc',
        schemaPath: 'public/content/tile.schema.jsonc',
        defaultPrefix: `// Type: packages-user/data-common/src/store/types ITileRawData\n${SYSTEM_PREFIX_END_MARKER}\n`,
        createDefaultEntry: (nextNum: number) => ({
            num: nextNum,
            id: `tile_${nextNum}`,
            events: {},
            type: 2,
            eventPass: false,
            pass: { onlyEvents: true, outPass: 15, inPass: 15 }
        })
    }
};

const PATH_TO_KIND: Readonly<Record<string, EntityKind>> = {
    'public/content/enemy.jsonc': 'enemy',
    'public/content/item.jsonc': 'item',
    'public/content/tile.jsonc': 'tile'
};

type EntityListViewMode = 'list' | 'grid';

const LIST_WIDTH_MIN = 180;
const LIST_WIDTH_MAX = 680;
const LIST_WIDTH_DEFAULT = 260;
const LIST_WIDTH_STORAGE_KEY = 'mota-editor-entity-list-width';
const LIST_VIEW_MODE_STORAGE_KEY = 'mota-editor-entity-list-view-mode';

function readStoredListWidth(): number {
    try {
        const raw = window.localStorage.getItem(LIST_WIDTH_STORAGE_KEY);
        if (raw === null) return LIST_WIDTH_DEFAULT;
        const num = Number(raw);
        if (!Number.isFinite(num)) return LIST_WIDTH_DEFAULT;
        return Math.min(
            LIST_WIDTH_MAX,
            Math.max(LIST_WIDTH_MIN, Math.round(num))
        );
    } catch {
        return LIST_WIDTH_DEFAULT;
    }
}

function writeStoredListWidth(width: number): void {
    try {
        window.localStorage.setItem(LIST_WIDTH_STORAGE_KEY, String(width));
    } catch {
        // 忽略存储不可用
    }
}

function readStoredViewMode(): EntityListViewMode {
    try {
        const raw = window.localStorage.getItem(LIST_VIEW_MODE_STORAGE_KEY);
        return raw === 'grid' ? 'grid' : 'list';
    } catch {
        return 'list';
    }
}

function writeStoredViewMode(mode: EntityListViewMode): void {
    try {
        window.localStorage.setItem(LIST_VIEW_MODE_STORAGE_KEY, mode);
    } catch {
        // 忽略存储不可用
    }
}

interface IEntityViewState {
    readonly kind: EntityKind;
    readonly loading: boolean;
    readonly error?: string;
    readonly items: readonly Record<string, unknown>[];
    readonly schema?: ITableSchemaNode;
    readonly selectedIndex: number;
    readonly search: string;
    readonly unsaved: boolean;
    readonly saving: boolean;
    readonly tileUrls: Readonly<Record<string, string>>;
    readonly tilePreviews: ReadonlyMap<number, ITilePreviewInfo>;
    readonly tileIdByNum: ReadonlyMap<number, string>;
    readonly enemyNums: ReadonlySet<number>;
    readonly itemNums: ReadonlySet<number>;
    readonly catalogTilesetNums: ReadonlySet<number>;
    readonly tableTilesetNums: ReadonlySet<number>;
    readonly batchConvertTarget: 'enemy' | 'item' | null;
}

export interface IEntityPanelOptions {
    readonly fs: IEditorFileSystem;
    readonly getTileGroups: () => Promise<readonly IMapTileGroup[]>;
    readonly getCodeOpener: () => ICodePanelOpener | null;
}

//#endregion

//#region 辅助函数

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readEntityNum(item: Record<string, unknown>): number {
    return typeof item.num === 'number' && Number.isFinite(item.num)
        ? Math.trunc(item.num)
        : 0;
}

function readEntityLabel(
    kind: EntityKind,
    item: Record<string, unknown>
): string {
    if (kind === 'enemy' && isPlainRecord(item.attribute)) {
        const name = item.attribute.name;
        if (typeof name === 'string' && name.length > 0) return name;
    }
    if (typeof item.name === 'string' && item.name.length > 0) {
        return item.name;
    }
    if (typeof item.id === 'string' && item.id.length > 0) {
        return item.id;
    }
    return `#${readEntityNum(item)}`;
}

function buildTilePreviewMap(
    groups: readonly IMapTileGroup[]
): Map<number, ITilePreviewInfo> {
    const map = new Map<number, ITilePreviewInfo>();
    for (const group of groups) {
        for (const tile of group.tiles) {
            map.set(tile.number, {
                imagePath: group.imagePath,
                x: tile.column * group.cellWidth,
                y: tile.row * group.cellHeight,
                cellWidth: group.cellWidth,
                cellHeight: group.cellHeight
            });
        }
    }
    return map;
}

function createEntityIcon(): ReactNode {
    return createElement(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true },
        createElement('rect', {
            x: 2,
            y: 2,
            width: 5,
            height: 5,
            rx: 1,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4
        }),
        createElement('rect', {
            x: 9,
            y: 2,
            width: 5,
            height: 5,
            rx: 1,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4
        }),
        createElement('rect', {
            x: 2,
            y: 9,
            width: 5,
            height: 5,
            rx: 1,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4
        }),
        createElement('rect', {
            x: 9,
            y: 9,
            width: 5,
            height: 5,
            rx: 1,
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4
        })
    );
}

//#endregion

//#region 视图组件

interface IEntityPanelViewProps {
    readonly store: SimpleStore<IEntityViewState>;
    readonly onSwitchKind: (kind: EntityKind) => void;
    readonly onJumpToKind: (kind: EntityKind, num: number) => void;
    readonly onSearch: (value: string) => void;
    readonly onSelectIndex: (index: number) => void;
    readonly onChangeField: (path: string, value: unknown) => void;
    readonly onSave: () => void;
    readonly onAddItem: () => void;
    readonly onDeleteItem: () => void;
    readonly onCopyItem: () => void;
    readonly onPasteItem: () => void;
    readonly canPasteItem: boolean;
    readonly onOpenItemScript: () => void;
    readonly onOpenBatchConvert: (initialTarget: 'enemy' | 'item') => void;
    readonly onCloseBatchConvert: () => void;
    readonly onConfirmBatchConvert: (
        request: IBatchConvertRequest
    ) => Promise<void>;
}

function renderTileThumb(
    num: number,
    previews: ReadonlyMap<number, ITilePreviewInfo>,
    urls: Readonly<Record<string, string>>,
    thumbSize = 28
): ReactElement {
    const info = previews.get(num);
    const url = info === undefined ? undefined : urls[info.imagePath];
    const boxStyle: CSSProperties = {
        width: thumbSize,
        height: thumbSize,
        boxSizing: 'content-box',
        flexShrink: 0,
        borderRadius: 3,
        border: '1px solid #d0d7de',
        backgroundColor: '#f5f6f8',
        overflow: 'hidden',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center'
    };

    if (info === undefined || url === undefined) {
        return createElement(
            'span',
            { style: { ...boxStyle, fontSize: 10, color: '#656d76' } },
            num > 0 ? String(num) : '-'
        );
    }

    const scale = Math.min(
        thumbSize / info.cellWidth,
        thumbSize / info.cellHeight
    );
    const innerStyle: CSSProperties = {
        width: info.cellWidth,
        height: info.cellHeight,
        flexShrink: 0,
        backgroundImage: `url(${url})`,
        backgroundPosition: `-${info.x}px -${info.y}px`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        transform: `scale(${scale})`,
        transformOrigin: 'center'
    };

    return createElement(
        'span',
        { style: boxStyle },
        createElement('span', { style: innerStyle })
    );
}

function EntityPanelView(props: IEntityPanelViewProps): ReactElement {
    const state = useSimpleStore(props.store);
    const [listWidth, setListWidth] = useState<number>(readStoredListWidth);
    const [viewMode, setViewMode] =
        useState<EntityListViewMode>(readStoredViewMode);
    const [resizing, setResizing] = useState(false);
    const spec = ENTITY_SPECS[state.kind];
    const query = state.search.trim().toLowerCase();

    const handleSwitchViewMode = (mode: EntityListViewMode): void => {
        setViewMode(mode);
        writeStoredViewMode(mode);
    };

    const handleStartResize = (event: {
        clientX: number;
        preventDefault: () => void;
    }): void => {
        event.preventDefault();
        const startX = event.clientX;
        const startWidth = listWidth;
        let latestWidth = startWidth;
        setResizing(true);

        const handleMove = (moveEvent: PointerEvent): void => {
            const next = Math.min(
                LIST_WIDTH_MAX,
                Math.max(
                    LIST_WIDTH_MIN,
                    Math.round(startWidth + (moveEvent.clientX - startX))
                )
            );
            latestWidth = next;
            setListWidth(next);
        };

        const handleEnd = (): void => {
            window.removeEventListener('pointermove', handleMove);
            window.removeEventListener('pointerup', handleEnd);
            window.removeEventListener('pointercancel', handleEnd);
            setResizing(false);
            writeStoredListWidth(latestWidth);
        };

        window.addEventListener('pointermove', handleMove);
        window.addEventListener('pointerup', handleEnd);
        window.addEventListener('pointercancel', handleEnd);
    };

    const filtered: { item: Record<string, unknown>; index: number }[] = [];
    state.items.forEach((item, index) => {
        if (query.length === 0) {
            filtered.push({ item, index });
            return;
        }
        const num = readEntityNum(item);
        const label = readEntityLabel(state.kind, item).toLowerCase();
        const numText = String(num);
        const ownId = typeof item.id === 'string' ? item.id.toLowerCase() : '';
        const linkedTileId = (state.tileIdByNum.get(num) ?? '').toLowerCase();
        if (
            label.includes(query) ||
            numText.includes(query) ||
            ownId.includes(query) ||
            linkedTileId.includes(query)
        ) {
            filtered.push({ item, index });
        }
    });

    const selectedItem = state.items[state.selectedIndex];
    const selectedNum =
        selectedItem !== undefined ? readEntityNum(selectedItem) : 0;
    const canJumpEnemy =
        state.kind === 'tile' &&
        selectedNum > 0 &&
        state.enemyNums.has(selectedNum);
    const canJumpItem =
        state.kind === 'tile' &&
        selectedNum > 0 &&
        state.itemNums.has(selectedNum);
    const canJumpTile =
        (state.kind === 'enemy' || state.kind === 'item') &&
        selectedNum > 0 &&
        state.tileIdByNum.has(selectedNum);
    const rows: readonly ITableRowNode[] =
        selectedItem !== undefined && state.schema !== undefined
            ? buildTableTree(state.schema, selectedItem)
            : [];

    const toolbar = createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderBottom: '1px solid #d0d7de',
                background: '#f5f6f8',
                flexShrink: 0
            }
        },
        createElement(Segmented, {
            size: 'small',
            value: state.kind,
            options: [
                { label: '怪物', value: 'enemy' },
                { label: '道具', value: 'item' },
                { label: '图块', value: 'tile' }
            ],
            onChange: (value: unknown) => {
                if (value === 'enemy' || value === 'item' || value === 'tile') {
                    props.onSwitchKind(value);
                }
            }
        }),
        createElement(
            Button,
            {
                size: 'small',
                type: state.unsaved ? 'primary' : 'default',
                loading: state.saving,
                disabled: !state.unsaved,
                onClick: props.onSave
            },
            state.unsaved ? '保存*' : '已保存'
        ),
        createElement(
            Button,
            { size: 'small', onClick: props.onAddItem },
            '新增条目'
        ),
        createElement(
            Button,
            {
                size: 'small',
                onClick: () =>
                    props.onOpenBatchConvert(
                        state.kind === 'item' ? 'item' : 'enemy'
                    )
            },
            state.kind === 'tile' ? '批量转换' : '从图块批量转入'
        ),
        createElement(
            Button,
            {
                size: 'small',
                disabled: selectedItem === undefined,
                onClick: props.onCopyItem
            },
            '复制属性'
        ),
        createElement(
            Button,
            {
                size: 'small',
                disabled: selectedItem === undefined || !props.canPasteItem,
                onClick: props.onPasteItem
            },
            '粘贴属性'
        ),
        createElement(
            Button,
            {
                size: 'small',
                danger: true,
                disabled: selectedItem === undefined,
                onClick: props.onDeleteItem
            },
            '删除条目'
        ),
        state.kind === 'item'
            ? createElement(
                  Button,
                  { size: 'small', onClick: props.onOpenItemScript },
                  '编辑 item.ts 效果'
              )
            : null,
        canJumpEnemy
            ? createElement(
                  Button,
                  {
                      size: 'small',
                      onClick: () => props.onJumpToKind('enemy', selectedNum)
                  },
                  '跳转到怪物'
              )
            : null,
        canJumpItem
            ? createElement(
                  Button,
                  {
                      size: 'small',
                      onClick: () => props.onJumpToKind('item', selectedNum)
                  },
                  '跳转到道具'
              )
            : null,
        canJumpTile
            ? createElement(
                  Button,
                  {
                      size: 'small',
                      onClick: () => props.onJumpToKind('tile', selectedNum)
                  },
                  '跳转到图块'
              )
            : null,
        createElement(
            'span',
            { style: { marginLeft: 'auto', fontSize: 12, color: '#656d76' } },
            `${spec.label}共 ${state.items.length} 项`
        )
    );

    if (state.loading) {
        return createElement(
            'div',
            {
                style: {
                    display: 'flex',
                    flexDirection: 'column',
                    height: '100%'
                }
            },
            toolbar,
            createElement(
                'div',
                {
                    style: {
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8
                    }
                },
                createElement(Spin, { size: 'small' }),
                createElement('span', null, '正在读取实体数据...')
            )
        );
    }

    if (state.error !== undefined) {
        return createElement(
            'div',
            {
                style: {
                    display: 'flex',
                    flexDirection: 'column',
                    height: '100%'
                }
            },
            toolbar,
            createElement(
                'div',
                { style: { padding: 24, color: '#cf1322' } },
                `加载失败: ${state.error}`
            )
        );
    }

    const leftList = createElement(
        'div',
        {
            style: {
                width: listWidth,
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                background: '#ffffff',
                minHeight: 0
            }
        },
        createElement(
            'div',
            {
                style: {
                    padding: 8,
                    borderBottom: '1px solid #eef1f4',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                }
            },
            createElement(Input, {
                size: 'small',
                allowClear: true,
                style: { flex: 1, minWidth: 0 },
                placeholder: `搜索${spec.label}名称、ID 或编号`,
                value: state.search,
                onChange: (event: { target: { value: string } }) =>
                    props.onSearch(event.target.value)
            }),
            createElement(Segmented, {
                size: 'small',
                value: viewMode,
                options: [
                    { label: '列表', value: 'list' },
                    { label: '网格', value: 'grid' }
                ],
                onChange: (value: unknown) => {
                    if (value === 'list' || value === 'grid') {
                        handleSwitchViewMode(value);
                    }
                }
            })
        ),
        createElement(
            'div',
            {
                style: {
                    flex: 1,
                    overflow: 'auto',
                    minHeight: 0,
                    padding: viewMode === 'grid' ? 8 : 0
                }
            },
            viewMode === 'grid'
                ? createElement(
                      'div',
                      {
                          style: {
                              display: 'grid',
                              gridTemplateColumns:
                                  'repeat(auto-fill, minmax(64px, 1fr))',
                              gap: 6
                          }
                      },
                      filtered.map(({ item, index }) => {
                          const num = readEntityNum(item);
                          const label = readEntityLabel(state.kind, item);
                          const linkedId =
                              state.kind === 'tile'
                                  ? typeof item.id === 'string' &&
                                    item.id.length > 0
                                      ? item.id
                                      : `#${num}`
                                  : (state.tileIdByNum.get(num) ?? label);
                          const active = index === state.selectedIndex;
                          return createElement(
                              'button',
                              {
                                  key: `${num}-${index}`,
                                  type: 'button',
                                  title:
                                      linkedId !== label
                                          ? `${label} (${linkedId} #${num})`
                                          : `${label} (#${num})`,
                                  onClick: () => props.onSelectIndex(index),
                                  style: {
                                      display: 'flex',
                                      flexDirection: 'column',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: 3,
                                      padding: '6px 3px 4px',
                                      borderRadius: 4,
                                      border: active
                                          ? '2px solid #1677ff'
                                          : '1px solid #e5e8ec',
                                      background: active
                                          ? '#e6f4ff'
                                          : '#fafbfc',
                                      cursor: 'pointer',
                                      minWidth: 0
                                  }
                              },
                              renderTileThumb(
                                  num,
                                  state.tilePreviews,
                                  state.tileUrls,
                                  32
                              ),
                              createElement(
                                  'span',
                                  {
                                      style: {
                                          width: '100%',
                                          fontSize: 10,
                                          lineHeight: 1.2,
                                          color: active ? '#0958d9' : '#57606a',
                                          fontWeight: active ? 600 : 400,
                                          textAlign: 'center',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap'
                                      }
                                  },
                                  linkedId
                              )
                          );
                      })
                  )
                : filtered.map(({ item, index }) => {
                      const num = readEntityNum(item);
                      const label = readEntityLabel(state.kind, item);
                      const linkedId =
                          state.kind === 'tile'
                              ? undefined
                              : state.tileIdByNum.get(num);
                      const active = index === state.selectedIndex;
                      return createElement(
                          'button',
                          {
                              key: `${num}-${index}`,
                              type: 'button',
                              title:
                                  linkedId !== undefined
                                      ? `${label} (${linkedId} #${num})`
                                      : `${label} (#${num})`,
                              onClick: () => props.onSelectIndex(index),
                              style: {
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  width: '100%',
                                  padding: '5px 10px',
                                  border: 'none',
                                  borderBottom: '1px solid #f0f2f5',
                                  background: active
                                      ? '#e6f4ff'
                                      : 'transparent',
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  fontSize: 13
                              }
                          },
                          renderTileThumb(
                              num,
                              state.tilePreviews,
                              state.tileUrls
                          ),
                          createElement(
                              'span',
                              {
                                  style: {
                                      flex: 1,
                                      minWidth: 0,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      lineHeight: 1.25
                                  }
                              },
                              createElement(
                                  'span',
                                  {
                                      style: {
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap',
                                          fontWeight: active ? 600 : 400
                                      }
                                  },
                                  label
                              ),
                              linkedId !== undefined
                                  ? createElement(
                                        'span',
                                        {
                                            style: {
                                                fontSize: 11,
                                                color: '#8c8c8c',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap'
                                            }
                                        },
                                        linkedId
                                    )
                                  : null
                          ),
                          createElement(
                              'span',
                              {
                                  style: {
                                      fontSize: 11,
                                      color: '#656d76',
                                      flexShrink: 0
                                  }
                              },
                              `#${num}`
                          )
                      );
                  })
        )
    );

    const resizeHandle = createElement('div', {
        role: 'separator',
        'aria-orientation': 'vertical',
        title: '拖拽调整左侧列表宽度',
        onPointerDown: handleStartResize,
        style: {
            width: 5,
            flexShrink: 0,
            cursor: 'col-resize',
            background: resizing ? '#1677ff' : '#e5e8ec',
            transition: 'background 120ms ease'
        }
    });

    const rightForm = createElement(
        'div',
        {
            style: {
                position: 'relative',
                flex: 1,
                minWidth: 0,
                minHeight: 0,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column'
            }
        },
        selectedItem === undefined
            ? createElement(
                  'div',
                  { style: { padding: 24, color: '#656d76' } },
                  '请在左侧选择一个条目进行编辑。'
              )
            : createElement(TableGrid, {
                  status: TablePanelStatus.Ready,
                  rows,
                  formMode: true,
                  title: `${readEntityLabel(state.kind, selectedItem)} (#${readEntityNum(selectedItem)})`,
                  unsaved: state.unsaved,
                  onChange: props.onChangeField,
                  onSave: props.onSave
              })
    );

    const allTileNums = Array.from(
        new Set<number>([
            ...state.tilePreviews.keys(),
            ...state.tileIdByNum.keys()
        ])
    )
        .filter(
            n =>
                n > 0 &&
                !state.catalogTilesetNums.has(n) &&
                !state.tableTilesetNums.has(n)
        )
        .sort((a, b) => a - b);

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                minHeight: 0
            },
            onKeyDown: (event: {
                ctrlKey: boolean;
                metaKey: boolean;
                key: string;
                preventDefault: () => void;
            }) => {
                if (
                    (event.ctrlKey || event.metaKey) &&
                    event.key.toLowerCase() === 's'
                ) {
                    event.preventDefault();
                    props.onSave();
                }
            }
        },
        toolbar,
        createElement(
            'div',
            {
                style: {
                    flex: 1,
                    display: 'flex',
                    minHeight: 0,
                    overflow: 'hidden',
                    userSelect: resizing ? 'none' : undefined
                }
            },
            leftList,
            resizeHandle,
            rightForm
        ),
        createElement(BatchConvertTilesModal, {
            open: state.batchConvertTarget !== null,
            initialTarget: state.batchConvertTarget ?? 'enemy',
            tileNums: allTileNums,
            tileIdByNum: state.tileIdByNum,
            tilePreviews: state.tilePreviews,
            tileUrls: state.tileUrls,
            enemyNums: state.enemyNums,
            itemNums: state.itemNums,
            onCancel: props.onCloseBatchConvert,
            onConfirm: props.onConfirmBatchConvert
        })
    );
}

//#endregion

//#region 面板实现

class EntityPanel implements IEditorPanel {
    readonly id: string;
    private readonly context: IEditorPanelContext;
    private readonly options: IEntityPanelOptions;
    private readonly store: SimpleStore<IEntityViewState>;
    private readonly component: FC;
    private prefix: string = '';
    private objectUrls: string[] = [];
    private pendingSelectNum?: number;
    private copiedPayload?: {
        readonly kind: EntityKind;
        readonly data: Record<string, unknown>;
    };

    constructor(
        param: IEditorPanelFactoryParam,
        options: IEntityPanelOptions,
        initialKind: EntityKind,
        initialNum?: number
    ) {
        this.id = param.instanceId;
        this.context = param.context;
        this.options = options;
        this.pendingSelectNum = initialNum;
        this.store = new SimpleStore<IEntityViewState>({
            kind: initialKind,
            loading: true,
            items: [],
            selectedIndex: 0,
            search: '',
            unsaved: false,
            saving: false,
            tileUrls: {},
            tilePreviews: new Map(),
            tileIdByNum: new Map(),
            enemyNums: new Set(),
            itemNums: new Set(),
            catalogTilesetNums: new Set(),
            tableTilesetNums: new Set(),
            batchConvertTarget: null
        });

        this.component = () =>
            createElement(EntityPanelView, {
                store: this.store,
                onSwitchKind: (kind: EntityKind) => {
                    void this.switchKind(kind);
                },
                onJumpToKind: (kind: EntityKind, num: number) => {
                    this.pendingSelectNum = num;
                    void this.switchKind(kind);
                },
                onSearch: (search: string) => {
                    this.store.setState(prev => ({ ...prev, search }));
                },
                onSelectIndex: (selectedIndex: number) => {
                    this.store.setState(prev => ({ ...prev, selectedIndex }));
                },
                onChangeField: (path: string, value: unknown) => {
                    this.applyFieldChange(path, value);
                },
                onSave: () => {
                    void this.save();
                },
                onAddItem: () => {
                    this.addItem();
                },
                onDeleteItem: () => {
                    this.deleteCurrentItem();
                },
                onCopyItem: () => {
                    this.copyCurrentItem();
                },
                onPasteItem: () => {
                    this.pasteToCurrentItem();
                },
                canPasteItem:
                    this.copiedPayload !== undefined &&
                    this.copiedPayload.kind === this.store.state.kind,
                onOpenItemScript: () => {
                    void this.openCurrentItemScript();
                },
                onOpenBatchConvert: (initialTarget: 'enemy' | 'item') => {
                    this.store.setState(prev => ({
                        ...prev,
                        batchConvertTarget: initialTarget
                    }));
                },
                onCloseBatchConvert: () => {
                    this.store.setState(prev => ({
                        ...prev,
                        batchConvertTarget: null
                    }));
                },
                onConfirmBatchConvert: (request: IBatchConvertRequest) =>
                    this.executeBatchConvert(request)
            });
    }

    private async openCurrentItemScript(): Promise<void> {
        const opener = this.options.getCodeOpener();
        if (opener === null) return;

        const itemScriptPath = 'src/content/item.ts';
        const selected = this.store.state.items[this.store.state.selectedIndex];
        const num = typeof selected?.num === 'number' ? selected.num : -1;

        if (num < 0) {
            opener.openRange({
                path: itemScriptPath,
                startAnchor: '',
                endAnchor: ''
            });
            return;
        }

        const exportKey = `item${String(num).padStart(3, '0')}`;
        const source = await this.options.fs
            .readFile(itemScriptPath)
            .catch(() => '');
        const declMatch = new RegExp(`export\\s+const\\s+${exportKey}\\b`).exec(
            source
        );

        if (declMatch === null) {
            opener.openRange({
                path: itemScriptPath,
                startAnchor: '',
                endAnchor: ''
            });
            return;
        }

        const startAnchor = declMatch[0];
        const searchFrom = declMatch.index + startAnchor.length;
        const splitMarker = '// --- SYSTEM ITEM SPLIT --- //';
        const endMarker = '// --- SYSTEM ITEM END --- //';
        const splitPos = source.indexOf(splitMarker, searchFrom);
        const endPos = source.indexOf(endMarker, searchFrom);

        let endAnchor = '';
        if (splitPos !== -1 && (endPos === -1 || splitPos < endPos)) {
            endAnchor = splitMarker;
        } else if (endPos !== -1) {
            endAnchor = endMarker;
        }

        opener.openRange({
            path: itemScriptPath,
            startAnchor,
            endAnchor,
            includeStartLine: true
        });
    }

    async initialize(): Promise<void> {
        await Promise.all([
            this.loadTilePreviews(),
            this.loadEntityCrossIndex(),
            this.loadKind(this.store.state.kind)
        ]);
    }

    async dispose(): Promise<void> {
        for (const url of this.objectUrls) {
            URL.revokeObjectURL(url);
        }
        this.objectUrls = [];
    }

    render(): FC {
        return this.component;
    }

    getTitle(): string {
        const spec = ENTITY_SPECS[this.store.state.kind];
        return `实体数据 - ${spec.label}`;
    }

    async onFocus(): Promise<void> {}

    async onBlur(): Promise<void> {}

    async onSwitchIn(param?: Record<string, unknown>): Promise<void> {
        const targetKind =
            param !== undefined &&
            (param.kind === 'enemy' ||
                param.kind === 'item' ||
                param.kind === 'tile')
                ? param.kind
                : undefined;
        const targetNum =
            param !== undefined && typeof param.num === 'number'
                ? param.num
                : undefined;
        if (targetKind !== undefined && targetKind !== this.store.state.kind) {
            this.pendingSelectNum = targetNum;
            await this.switchKind(targetKind);
            return;
        }
        if (targetNum !== undefined) {
            this.selectByNum(targetNum);
        }
    }

    async onSwitchOut(): Promise<void> {
        if (this.store.state.unsaved) {
            await this.save();
        }
    }

    async onUpdateResource(): Promise<void> {}

    async onResourceChange(
        id: IResourceIdentifier,
        kind: EditorFileChangeKind
    ): Promise<void> {
        if (id in PATH_TO_KIND && kind === EditorFileChangeKind.Change) {
            void this.loadEntityCrossIndex();
        }
        const spec = ENTITY_SPECS[this.store.state.kind];
        if (
            id === spec.dataPath &&
            kind === EditorFileChangeKind.Change &&
            !this.store.state.unsaved
        ) {
            await this.loadKind(this.store.state.kind);
        }
    }

    async undo(): Promise<void> {}

    async redo(): Promise<void> {}

    private async loadEntityCrossIndex(): Promise<void> {
        const [tileText, enemyText, itemText] = await Promise.all([
            this.options.fs
                .readFile(ENTITY_SPECS.tile.dataPath)
                .catch(() => null),
            this.options.fs
                .readFile(ENTITY_SPECS.enemy.dataPath)
                .catch(() => null),
            this.options.fs
                .readFile(ENTITY_SPECS.item.dataPath)
                .catch(() => null)
        ]);

        const tileIdByNum = new Map<number, string>();
        const tableTilesetNums = new Set<number>();
        if (tileText !== null) {
            const parsed = parseTableText(tileText).value;
            if (Array.isArray(parsed)) {
                for (const item of parsed) {
                    if (!isPlainRecord(item) || typeof item.num !== 'number') {
                        continue;
                    }
                    const num = Math.trunc(item.num);
                    if (typeof item.id === 'string' && item.id.length > 0) {
                        tileIdByNum.set(num, item.id);
                    }
                    // TileType.Tileset === 7
                    if (item.type === 7) {
                        tableTilesetNums.add(num);
                    }
                }
            }
        }

        const enemyNums = new Set<number>();
        if (enemyText !== null) {
            const parsed = parseTableText(enemyText).value;
            if (Array.isArray(parsed)) {
                for (const item of parsed) {
                    if (isPlainRecord(item)) {
                        const num = readEntityNum(item);
                        if (num > 0) enemyNums.add(num);
                    }
                }
            }
        }

        const itemNums = new Set<number>();
        if (itemText !== null) {
            const parsed = parseTableText(itemText).value;
            if (Array.isArray(parsed)) {
                for (const item of parsed) {
                    if (isPlainRecord(item)) {
                        const num = readEntityNum(item);
                        if (num > 0) itemNums.add(num);
                    }
                }
            }
        }

        this.store.setState(prev => ({
            ...prev,
            tileIdByNum,
            enemyNums,
            itemNums,
            tableTilesetNums
        }));
    }

    private async loadTilePreviews(): Promise<void> {
        const groups = await this.options.getTileGroups().catch(() => []);
        const tilePreviews = buildTilePreviewMap(groups);
        const catalogTilesetNums = new Set<number>();
        const imagePaths = new Set<string>();
        for (const group of groups) {
            imagePaths.add(group.imagePath);
            if (group.category === MapTileCategory.Tileset) {
                for (const tile of group.tiles) {
                    catalogTilesetNums.add(tile.number);
                }
            }
        }

        const tileUrls: Record<string, string> = {};
        await Promise.all(
            Array.from(imagePaths).map(async imagePath => {
                const bytes = await this.options.fs
                    .readBinary(imagePath)
                    .catch(() => null);
                if (bytes === null) return;
                const copy = new Uint8Array(bytes.byteLength);
                copy.set(bytes);
                const url = URL.createObjectURL(
                    new Blob([copy], { type: 'image/png' })
                );
                this.objectUrls.push(url);
                tileUrls[imagePath] = url;
            })
        );

        this.store.setState(prev => ({
            ...prev,
            tilePreviews,
            tileUrls,
            catalogTilesetNums
        }));
    }

    private async switchKind(kind: EntityKind): Promise<void> {
        if (this.store.state.unsaved) {
            await this.save();
        }
        await this.loadKind(kind);
    }

    private async loadKind(kind: EntityKind): Promise<void> {
        const spec = ENTITY_SPECS[kind];
        this.store.setState(prev => ({
            ...prev,
            kind,
            loading: true,
            error: undefined,
            search: '',
            selectedIndex: 0,
            unsaved: false
        }));

        const loaded = await Promise.all([
            this.options.fs.readFile(spec.dataPath),
            this.options.fs.readFile(spec.schemaPath)
        ]).catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.store.setState(prev => ({
                ...prev,
                loading: false,
                error: msg
            }));
            return null;
        });

        if (loaded === null) return;

        const parsedData = parseTableText(loaded[0]);
        const parsedSchema = parseTableText(loaded[1]);
        const rawList = Array.isArray(parsedData.value) ? parsedData.value : [];
        const items = rawList.filter(isPlainRecord);
        const schema = isPlainRecord(parsedSchema.value)
            ? (parsedSchema.value as ITableSchemaNode)
            : undefined;

        this.prefix =
            parsedData.prefix.length > 0
                ? parsedData.prefix
                : spec.defaultPrefix;

        this.context.reportResourcePaths([spec.dataPath]);
        const targetNum = this.pendingSelectNum;
        this.pendingSelectNum = undefined;
        let selectedIndex = 0;
        if (targetNum !== undefined) {
            const matched = items.findIndex(
                item => readEntityNum(item) === targetNum
            );
            if (matched >= 0) selectedIndex = matched;
        }
        this.store.setState(prev => ({
            ...prev,
            kind,
            loading: false,
            error: undefined,
            items,
            schema,
            selectedIndex,
            unsaved: false
        }));
    }

    private selectByNum(num: number): void {
        const idx = this.store.state.items.findIndex(
            item => readEntityNum(item) === num
        );
        if (idx >= 0) {
            this.store.setState(prev => ({ ...prev, selectedIndex: idx }));
        }
    }

    private copyCurrentItem(): void {
        const state = this.store.state;
        const current = state.items[state.selectedIndex];
        if (current === undefined) return;
        this.copiedPayload = {
            kind: state.kind,
            data: JSON.parse(JSON.stringify(current)) as Record<string, unknown>
        };
        this.store.setState(prev => ({ ...prev }));
        message.success('已复制当前条目属性');
    }

    private pasteToCurrentItem(): void {
        const state = this.store.state;
        const current = state.items[state.selectedIndex];
        if (
            current === undefined ||
            this.copiedPayload === undefined ||
            this.copiedPayload.kind !== state.kind
        ) {
            return;
        }
        const cloned = JSON.parse(
            JSON.stringify(this.copiedPayload.data)
        ) as Record<string, unknown>;
        cloned.num = current.num;
        if (typeof current.id === 'string') {
            cloned.id = current.id;
        }
        const nextItems = state.items.map((item, idx) =>
            idx === state.selectedIndex ? cloned : item
        );
        this.store.setState(prev => ({
            ...prev,
            items: nextItems,
            unsaved: true
        }));
        message.success('已粘贴属性（已保留当前编号与 ID）');
    }

    private applyFieldChange(path: string, value: unknown): void {
        const state = this.store.state;
        const current = state.items[state.selectedIndex];
        if (current === undefined) return;

        const updated = setByFieldPath(current, path, value);
        if (!isPlainRecord(updated)) return;

        const nextItems = state.items.map((item, idx) =>
            idx === state.selectedIndex ? updated : item
        );
        this.store.setState(prev => ({
            ...prev,
            items: nextItems,
            unsaved: true
        }));
    }

    private addItem(): void {
        const state = this.store.state;
        const spec = ENTITY_SPECS[state.kind];
        let maxNum = 0;
        for (const item of state.items) {
            const num = readEntityNum(item);
            if (num > maxNum) maxNum = num;
        }
        const created = spec.createDefaultEntry(maxNum + 1);
        const nextItems = [...state.items, created];
        this.store.setState(prev => ({
            ...prev,
            items: nextItems,
            selectedIndex: nextItems.length - 1,
            unsaved: true
        }));
    }

    private deleteCurrentItem(): void {
        const state = this.store.state;
        if (
            state.selectedIndex < 0 ||
            state.selectedIndex >= state.items.length
        ) {
            return;
        }
        const nextItems = state.items.filter(
            (_, idx) => idx !== state.selectedIndex
        );
        const nextIndex = Math.min(state.selectedIndex, nextItems.length - 1);
        this.store.setState(prev => ({
            ...prev,
            items: nextItems,
            selectedIndex: Math.max(0, nextIndex),
            unsaved: true
        }));
    }

    private async save(): Promise<void> {
        const state = this.store.state;
        if (state.saving || !state.unsaved) return;

        const spec = ENTITY_SPECS[state.kind];
        this.store.setState(prev => ({ ...prev, saving: true }));
        const serialized = serializeTableText(state.items, this.prefix);

        const ok = await this.options.fs
            .writeFile(spec.dataPath, serialized)
            .then(() => true)
            .catch((err: unknown) => {
                const msg = err instanceof Error ? err.message : String(err);
                message.error(`保存失败: ${msg}`);
                return false;
            });

        this.store.setState(prev => ({
            ...prev,
            saving: false,
            unsaved: ok ? false : prev.unsaved
        }));

        if (ok) {
            void this.loadEntityCrossIndex();
            message.success(`已保存 ${spec.label}数据`);
        }
    }

    private async executeBatchConvert(
        request: IBatchConvertRequest
    ): Promise<void> {
        if (this.store.state.unsaved) {
            await this.save();
        }

        const targetSpec = ENTITY_SPECS[request.targetKind];
        const tileSpec = ENTITY_SPECS.tile;
        const [targetText, tileText] = await Promise.all([
            this.options.fs.readFile(targetSpec.dataPath).catch(() => null),
            this.options.fs.readFile(tileSpec.dataPath).catch(() => null)
        ]);

        const parsedTarget =
            targetText !== null
                ? parseTableText(targetText)
                : { prefix: targetSpec.defaultPrefix, value: [] };
        const existingTargets = Array.isArray(parsedTarget.value)
            ? parsedTarget.value.filter(isPlainRecord)
            : [];
        const existingTargetNums = new Set<number>(
            existingTargets.map(readEntityNum).filter(n => n > 0)
        );

        const parsedTiles =
            tileText !== null
                ? parseTableText(tileText)
                : { prefix: tileSpec.defaultPrefix, value: [] };
        const existingTiles = Array.isArray(parsedTiles.value)
            ? parsedTiles.value.filter(isPlainRecord)
            : [];

        const plan = buildBatchConvertPlan({
            request,
            existingTargetNums,
            existingTiles,
            tileIdByNum: this.store.state.tileIdByNum
        });

        if (plan.createdEntities.length === 0) {
            message.info(`所选图块均已存在对应${targetSpec.label}，未新增条目`);
            this.store.setState(prev => ({
                ...prev,
                batchConvertTarget: null
            }));
            return;
        }

        const nextTargets = [...existingTargets, ...plan.createdEntities];
        const targetPrefix =
            parsedTarget.prefix.length > 0
                ? parsedTarget.prefix
                : targetSpec.defaultPrefix;
        await this.options.fs.writeFile(
            targetSpec.dataPath,
            serializeTableText(nextTargets, targetPrefix)
        );

        if (plan.tileChanged) {
            const tilePrefix =
                parsedTiles.prefix.length > 0
                    ? parsedTiles.prefix
                    : tileSpec.defaultPrefix;
            await this.options.fs.writeFile(
                tileSpec.dataPath,
                serializeTableText(plan.nextTiles, tilePrefix)
            );
        }

        await this.loadEntityCrossIndex();
        const firstNewNum = readEntityNum(plan.createdEntities[0]);
        this.store.setState(prev => ({
            ...prev,
            batchConvertTarget: null
        }));

        if (request.jumpAfterConvert) {
            this.pendingSelectNum = firstNewNum;
            await this.loadKind(request.targetKind);
        } else if (
            this.store.state.kind === request.targetKind ||
            (this.store.state.kind === 'tile' && plan.tileChanged)
        ) {
            const keepNum = this.store.state.items[
                this.store.state.selectedIndex
            ]
                ? readEntityNum(
                      this.store.state.items[this.store.state.selectedIndex]
                  )
                : undefined;
            this.pendingSelectNum = keepNum;
            await this.loadKind(this.store.state.kind);
        }

        const skipText =
            plan.skippedNums.length > 0
                ? `（已跳过 ${plan.skippedNums.length} 个已存在项）`
                : '';
        message.success(
            `已批量转换 ${plan.createdEntities.length} 个${targetSpec.label}${skipText}`
        );
    }
}

/**
 * 创建样板实体数据面板类型（统一编辑 enemy.jsonc / item.jsonc / tile.jsonc）
 * @param options 文件系统、图块目录与代码面板打开器
 */
export function createEntityPanelType(
    options: IEntityPanelOptions
): IEditorPanelType {
    return Object.freeze({
        id: ENTITY_PANEL_TYPE_ID,
        name: '实体数据编辑器',
        icon: createEntityIcon(),
        reuseTab: true,
        canOpen: (filePath: string): boolean => filePath in PATH_TO_KIND,
        createOpenParam: (filePath: string): Record<string, unknown> => ({
            kind: PATH_TO_KIND[filePath] ?? 'enemy'
        }),
        create: (param: IEditorPanelFactoryParam): IEditorPanel => {
            const rawKind = param.openParam?.kind;
            const kind: EntityKind =
                rawKind === 'item' || rawKind === 'tile' ? rawKind : 'enemy';
            const num =
                typeof param.openParam?.num === 'number'
                    ? param.openParam.num
                    : undefined;
            return new EntityPanel(param, options, kind, num);
        }
    });
}

//#endregion
