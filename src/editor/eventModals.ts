import { IEditorFileSystem } from '@motajs/editor-core';
import { IEventCustomParamRenderProps } from '@motajs/editor-impl/event';
import { IMapTileGroup } from '@motajs/editor-impl/map';
import { parseTableText } from '@motajs/editor-impl/shared';
import {
    Button,
    Checkbox,
    Input,
    InputNumber,
    Modal,
    Select,
    Tabs,
    Tag
} from 'antd';
import {
    createElement,
    CSSProperties,
    ReactElement,
    useEffect,
    useMemo,
    useState
} from 'react';
import {
    createEditorResourceCatalog,
    createTemplateFieldValueRenderer,
    EnemySpecialModal,
    formatSpecialTagText,
    ISpecialSchemaEntry,
    specialRecordToTuples,
    tuplesToSpecialRecord
} from './fieldWidgets';

//#region 类型与纯逻辑工具

export interface IEventTileOption {
    readonly id: string;
    readonly name: string;
    readonly num: number;
}

export interface IEventTileSpriteInfo {
    readonly imagePath: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface IEventModalTileSource {
    readonly tiles: readonly IEventTileOption[];
    readonly tileThumbByNum: ReadonlyMap<number, IEventTileSpriteInfo>;
}

export interface IEditableChoiceRow {
    readonly key: string;
    readonly numericKey: boolean;
    readonly text: string;
    readonly icon: string;
    readonly color: string;
    readonly disabled: boolean;
}

export interface IEnemyPatchValue {
    readonly attr?: Record<string, unknown>;
    readonly add?: Record<string, number>;
    readonly special?: {
        readonly clear?: boolean;
        readonly add?: readonly (readonly [number, unknown?])[];
        readonly remove?: readonly number[];
    };
}

const ENEMY_NUMERIC_FIELDS: readonly {
    readonly key: string;
    readonly label: string;
}[] = [
    { key: 'hp', label: '生命 (hp)' },
    { key: 'atk', label: '攻击 (atk)' },
    { key: 'def', label: '防御 (def)' },
    { key: 'money', label: '金币 (money)' },
    { key: 'exp', label: '经验 (exp)' },
    { key: 'point', label: '加点 (point)' }
];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPublicUrl(filePath: string): string {
    const normalized = filePath.replace(/\\/g, '/');
    if (normalized.startsWith('public/')) {
        return `/${normalized.slice('public/'.length)}`;
    }
    return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

function renderMiniSprite(
    sprite: IEventTileSpriteInfo | undefined
): ReactElement | null {
    if (!sprite) return null;
    const size = 16;
    const scale = Math.min(size / sprite.width, size / sprite.height);
    const outerStyle: CSSProperties = {
        display: 'inline-flex',
        width: size,
        height: size,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        verticalAlign: 'middle'
    };
    const innerStyle: CSSProperties = {
        width: sprite.width,
        height: sprite.height,
        flexShrink: 0,
        backgroundImage: `url(${toPublicUrl(sprite.imagePath)})`,
        backgroundPosition: `-${sprite.x}px -${sprite.y}px`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        transform: `scale(${scale})`,
        transformOrigin: 'center center'
    };
    return createElement(
        'span',
        { style: outerStyle },
        createElement('span', { style: innerStyle })
    );
}

function toOptionalFiniteNumber(
    val: string | number | null
): number | undefined {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim().length > 0) {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return parsed;
    }
    return undefined;
}

/**
 * 解析 `choices` JSON 字符串为可编辑选项行；若为 `$expr:` 或非标准结构则返回 null
 */
export function parseChoicesArray(
    raw: unknown
): readonly IEditableChoiceRow[] | null {
    if (typeof raw !== 'string') return [];
    const trimmed = raw.trim();
    if (trimmed.length === 0) return [];
    if (trimmed.startsWith('$expr:')) return null;
    const parsed = parseTableText(trimmed).value;
    if (!Array.isArray(parsed)) return null;
    const rows: IEditableChoiceRow[] = [];
    for (const item of parsed) {
        if (!Array.isArray(item) || item.length < 2) return null;
        const rawKey = item[0];
        const rawText = item[1];
        if (typeof rawKey !== 'string' && typeof rawKey !== 'number')
            return null;
        if (typeof rawText !== 'string') return null;
        const opt = item.length >= 3 && isRecord(item[2]) ? item[2] : null;
        const iconVal = opt?.icon;
        const icon =
            typeof iconVal === 'string'
                ? iconVal
                : typeof iconVal === 'number'
                  ? String(iconVal)
                  : '';
        const color = typeof opt?.color === 'string' ? opt.color : '';
        const disabled = opt?.need === false;
        rows.push({
            key: String(rawKey),
            numericKey: typeof rawKey === 'number',
            text: rawText,
            icon,
            color,
            disabled
        });
    }
    return rows;
}

/**
 * 将可编辑选项行序列化为紧凑 `ChoiceItem[]` JSON 字符串
 */
export function serializeChoicesArray(
    rows: readonly IEditableChoiceRow[]
): string {
    const out = rows.map(row => {
        const trimmedKey = row.key.trim();
        const key: string | number =
            row.numericKey && /^-?\d+(\.\d+)?$/.test(trimmedKey)
                ? Number(trimmedKey)
                : row.key;
        const opt: Record<string, unknown> = {};
        const iconTrimmed = row.icon.trim();
        if (iconTrimmed.length > 0) {
            opt.icon = /^-?\d+$/.test(iconTrimmed)
                ? Number(iconTrimmed)
                : iconTrimmed;
        }
        const colorTrimmed = row.color.trim();
        if (colorTrimmed.length > 0) {
            opt.color = colorTrimmed;
        }
        if (row.disabled) {
            opt.need = false;
        }
        if (Object.keys(opt).length > 0) {
            return [key, row.text, opt];
        }
        return [key, row.text];
    });
    return JSON.stringify(out);
}

/**
 * 生成选项列表的行内摘要文案
 */
export function summarizeChoicesList(raw: unknown): string {
    if (typeof raw === 'string' && raw.trim().startsWith('$expr:')) {
        return raw.trim();
    }
    const rows = parseChoicesArray(raw);
    if (rows === null) return '自定义 JSON (点击编辑)';
    if (rows.length === 0) return '空选项列表 (点击添加)';
    const labels = rows.slice(0, 3).map(r => r.text || r.key || '(未命名)');
    const more = rows.length > 3 ? ` 等 ${rows.length} 项` : '';
    return `${rows.length} 项: ${labels.join(' / ')}${more}`;
}

/**
 * 生成怪物属性修改对象的行内摘要文案
 */
export function summarizeEnemyPatch(raw: unknown): string {
    if (!isRecord(raw)) return '点击配置怪物属性修改';
    const parts: string[] = [];
    if (isRecord(raw.attr)) {
        const entries = Object.entries(raw.attr).filter(
            ([, v]) => v !== undefined && v !== null && v !== ''
        );
        if (entries.length > 0) {
            const preview = entries
                .slice(0, 2)
                .map(([k, v]) => `${k}=${String(v)}`)
                .join(', ');
            parts.push(
                entries.length > 2
                    ? `覆写 ${preview} 等${entries.length}项`
                    : `覆写 ${preview}`
            );
        }
    }
    if (isRecord(raw.add)) {
        const entries = Object.entries(raw.add).filter(
            ([, v]) => typeof v === 'number' && Number.isFinite(v)
        );
        if (entries.length > 0) {
            const preview = entries
                .slice(0, 2)
                .map(([k, v]) => {
                    const num = v as number;
                    return `${k}${num >= 0 ? '+' : ''}${num}`;
                })
                .join(', ');
            parts.push(
                entries.length > 2
                    ? `增量 ${preview} 等${entries.length}项`
                    : `增量 ${preview}`
            );
        }
    }
    if (isRecord(raw.special)) {
        const spParts: string[] = [];
        if (raw.special.clear === true) spParts.push('清空');
        if (Array.isArray(raw.special.add) && raw.special.add.length > 0) {
            spParts.push(`+${raw.special.add.length}`);
        }
        if (
            Array.isArray(raw.special.remove) &&
            raw.special.remove.length > 0
        ) {
            spParts.push(`-${raw.special.remove.length}`);
        }
        if (spParts.length > 0) {
            parts.push(`特属 ${spParts.join('/')}`);
        }
    }
    if (parts.length === 0) return '点击配置怪物属性修改';
    return parts.join(' | ');
}

//#endregion

//#region 选项列表可视化弹窗 (choices)

export function ChoicesListControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
    readonly loadTiles: () => Promise<IEventModalTileSource>;
}): ReactElement {
    const { renderProps, loadTiles } = props;
    const [open, setOpen] = useState(false);
    const [rows, setRows] = useState<IEditableChoiceRow[]>([]);
    const [rawMode, setRawMode] = useState(false);
    const [rawDraft, setRawDraft] = useState('[]');
    const [tileSource, setTileSource] = useState<IEventModalTileSource | null>(
        null
    );

    useEffect(() => {
        if (!open) return;
        let disposed = false;
        void loadTiles().then(src => {
            if (!disposed) setTileSource(src);
        });
        return () => {
            disposed = true;
        };
    }, [open, loadTiles]);

    const openEditor = (): void => {
        const text =
            typeof renderProps.value === 'string' ? renderProps.value : '[]';
        const parsed = parseChoicesArray(text);
        if (parsed === null) {
            setRows([]);
            setRawDraft(text);
            setRawMode(true);
        } else {
            setRows([...parsed]);
            setRawDraft(text);
            setRawMode(false);
        }
        setOpen(true);
    };

    const addRow = (): void => {
        const nextIndex = rows.length + 1;
        setRows(prev => [
            ...prev,
            {
                key: `opt${nextIndex}`,
                numericKey: false,
                text: `选项 ${nextIndex}`,
                icon: '',
                color: '',
                disabled: false
            }
        ]);
    };

    const updateRow = (
        index: number,
        patch: Partial<IEditableChoiceRow>
    ): void => {
        setRows(prev =>
            prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
        );
    };

    const moveRow = (index: number, delta: number): void => {
        setRows(prev => {
            const target = index + delta;
            if (target < 0 || target >= prev.length) return prev;
            const next = [...prev];
            const [picked] = next.splice(index, 1);
            next.splice(target, 0, picked);
            return next;
        });
    };

    const removeRow = (index: number): void => {
        setRows(prev => prev.filter((_, i) => i !== index));
    };

    const handleConfirm = (): void => {
        if (rawMode) {
            renderProps.onChange(rawDraft.trim() || '[]');
        } else {
            renderProps.onChange(serializeChoicesArray(rows));
        }
        setOpen(false);
    };

    const tileOptions = useMemo(() => {
        const tiles = tileSource?.tiles ?? [];
        return tiles.map(t => ({
            value: t.id,
            label: createElement(
                'span',
                {
                    style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5
                    }
                },
                renderMiniSprite(tileSource?.tileThumbByNum.get(t.num)),
                createElement(
                    'span',
                    null,
                    t.name && t.name !== t.id
                        ? `${t.name} (${t.id})`
                        : `${t.id} #${t.num}`
                )
            ),
            searchText: `${t.name} ${t.id} ${t.num}`.toLowerCase()
        }));
    }, [tileSource]);

    return createElement(
        'span',
        { style: { display: 'inline-flex', width: '100%' } },
        createElement(
            Button,
            {
                size: 'small',
                style: {
                    width: '100%',
                    textAlign: 'left',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    fontSize: 12
                },
                onClick: openEditor
            },
            summarizeChoicesList(renderProps.value)
        ),
        open
            ? createElement(
                  Modal,
                  {
                      open: true,
                      title: '可视化编辑选项列表',
                      width: 780,
                      maskClosable: false,
                      onCancel: () => setOpen(false),
                      onOk: handleConfirm,
                      okText: '确定',
                      cancelText: '取消'
                  },
                  createElement(
                      'div',
                      {
                          style: {
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10
                          }
                      },
                      !rawMode
                          ? createElement(
                                'div',
                                {
                                    style: {
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center'
                                    }
                                },
                                createElement(
                                    'span',
                                    {
                                        style: {
                                            fontSize: 12,
                                            color: '#595959'
                                        }
                                    },
                                    '每行对应一个选项，返回键值会写入 flagKey 或作为事件返回值'
                                ),
                                createElement(
                                    Button,
                                    {
                                        size: 'small',
                                        type: 'primary',
                                        onClick: addRow
                                    },
                                    '+ 添加选项'
                                )
                            )
                          : null,
                      rawMode
                          ? createElement(Input.TextArea, {
                                rows: 8,
                                value: rawDraft,
                                placeholder: 'JSON 选项数组或 $expr:...',
                                onChange: e => setRawDraft(e.target.value)
                            })
                          : createElement(
                                'div',
                                {
                                    style: {
                                        maxHeight: 340,
                                        overflowY: 'auto',
                                        border: '1px solid #d9d9d9',
                                        borderRadius: 6
                                    }
                                },
                                createElement(
                                    'div',
                                    {
                                        style: {
                                            display: 'grid',
                                            gridTemplateColumns:
                                                '28px 110px 1fr 140px 86px 56px 92px',
                                            gap: 6,
                                            padding: '6px 8px',
                                            background: '#fafafa',
                                            borderBottom: '1px solid #e8e8e8',
                                            fontSize: 12,
                                            fontWeight: 600,
                                            color: '#595959'
                                        }
                                    },
                                    createElement('span', null, '#'),
                                    createElement('span', null, '返回键值'),
                                    createElement('span', null, '显示文案'),
                                    createElement('span', null, '图标 (可选)'),
                                    createElement('span', null, '文字色'),
                                    createElement('span', null, '置灰'),
                                    createElement('span', null, '操作')
                                ),
                                rows.length === 0
                                    ? createElement(
                                          'div',
                                          {
                                              style: {
                                                  padding: 24,
                                                  textAlign: 'center',
                                                  color: '#8c8c8c',
                                                  fontSize: 12
                                              }
                                          },
                                          '暂无选项，请点击右上角「+ 添加选项」'
                                      )
                                    : rows.map((row, idx) =>
                                          createElement(
                                              'div',
                                              {
                                                  key: idx,
                                                  style: {
                                                      display: 'grid',
                                                      gridTemplateColumns:
                                                          '28px 110px 1fr 140px 86px 56px 92px',
                                                      gap: 6,
                                                      alignItems: 'center',
                                                      padding: '5px 8px',
                                                      borderBottom:
                                                          '1px solid #f0f0f0'
                                                  }
                                              },
                                              createElement(
                                                  'span',
                                                  {
                                                      style: {
                                                          fontSize: 11,
                                                          color: '#8c8c8c'
                                                      }
                                                  },
                                                  `${idx + 1}`
                                              ),
                                              createElement(Input, {
                                                  size: 'small',
                                                  value: row.key,
                                                  placeholder: '如 a / 0',
                                                  onChange: e =>
                                                      updateRow(idx, {
                                                          key: e.target.value
                                                      })
                                              }),
                                              createElement(Input, {
                                                  size: 'small',
                                                  value: row.text,
                                                  placeholder: '显示文本',
                                                  onChange: e =>
                                                      updateRow(idx, {
                                                          text: e.target.value
                                                      })
                                              }),
                                              createElement(Select, {
                                                  size: 'small',
                                                  allowClear: true,
                                                  showSearch: true,
                                                  optionFilterProp:
                                                      'searchText',
                                                  placeholder: '无图标',
                                                  value: row.icon || undefined,
                                                  options: tileOptions,
                                                  onChange: (val: unknown) =>
                                                      updateRow(idx, {
                                                          icon:
                                                              typeof val ===
                                                              'string'
                                                                  ? val
                                                                  : ''
                                                      })
                                              }),
                                              createElement(Input, {
                                                  size: 'small',
                                                  value: row.color,
                                                  placeholder: '#ffd700',
                                                  onChange: e =>
                                                      updateRow(idx, {
                                                          color: e.target.value
                                                      })
                                              }),
                                              createElement(Checkbox, {
                                                  checked: row.disabled,
                                                  onChange: e =>
                                                      updateRow(idx, {
                                                          disabled:
                                                              e.target.checked
                                                      })
                                              }),
                                              createElement(
                                                  'span',
                                                  {
                                                      style: {
                                                          display:
                                                              'inline-flex',
                                                          gap: 2
                                                      }
                                                  },
                                                  createElement(
                                                      Button,
                                                      {
                                                          size: 'small',
                                                          disabled: idx === 0,
                                                          onClick: () =>
                                                              moveRow(idx, -1)
                                                      },
                                                      '↑'
                                                  ),
                                                  createElement(
                                                      Button,
                                                      {
                                                          size: 'small',
                                                          disabled:
                                                              idx ===
                                                              rows.length - 1,
                                                          onClick: () =>
                                                              moveRow(idx, 1)
                                                      },
                                                      '↓'
                                                  ),
                                                  createElement(
                                                      Button,
                                                      {
                                                          size: 'small',
                                                          danger: true,
                                                          onClick: () =>
                                                              removeRow(idx)
                                                      },
                                                      '删'
                                                  )
                                              )
                                          )
                                      )
                            ),
                      createElement(
                          Checkbox,
                          {
                              checked: rawMode,
                              onChange: e => {
                                  const nextRaw = e.target.checked;
                                  if (nextRaw) {
                                      setRawDraft(serializeChoicesArray(rows));
                                      setRawMode(true);
                                  } else {
                                      const parsed =
                                          parseChoicesArray(rawDraft);
                                      if (parsed !== null) {
                                          setRows([...parsed]);
                                          setRawMode(false);
                                      }
                                  }
                              }
                          },
                          '切换到原始 JSON 编辑'
                      )
                  )
              )
            : null
    );
}

//#endregion

//#region 怪物属性修改可视化弹窗 (setEnemy)

function normalizeEnemyPatch(raw: unknown): IEnemyPatchValue {
    if (!isRecord(raw)) return {};
    const out: {
        attr?: Record<string, unknown>;
        add?: Record<string, number>;
        special?: {
            clear?: boolean;
            add?: readonly (readonly [number, unknown?])[];
            remove?: readonly number[];
        };
    } = {};
    if (isRecord(raw.attr)) {
        out.attr = { ...raw.attr };
    }
    if (isRecord(raw.add)) {
        const addMap: Record<string, number> = {};
        for (const [k, v] of Object.entries(raw.add)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
                addMap[k] = v;
            }
        }
        if (Object.keys(addMap).length > 0) out.add = addMap;
    }
    if (isRecord(raw.special)) {
        const sp: {
            clear?: boolean;
            add?: readonly (readonly [number, unknown?])[];
            remove?: readonly number[];
        } = {};
        if (raw.special.clear === true) sp.clear = true;
        if (Array.isArray(raw.special.add) && raw.special.add.length > 0) {
            sp.add = raw.special.add as readonly (readonly [
                number,
                unknown?
            ])[];
        }
        if (
            Array.isArray(raw.special.remove) &&
            raw.special.remove.length > 0
        ) {
            sp.remove = raw.special.remove.filter(
                (n): n is number => typeof n === 'number' && Number.isInteger(n)
            );
        }
        if (sp.clear || sp.add || sp.remove) {
            out.special = sp;
        }
    }
    return out;
}

function buildCleanEnemyPatch(
    attrDraft: Record<string, unknown>,
    addDraft: Record<string, number>,
    specialClear: boolean,
    specialAddRecord: Record<string, unknown>,
    specialRemove: readonly number[]
): IEnemyPatchValue | undefined {
    const cleanAttr: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(attrDraft)) {
        if (v !== undefined && v !== null && v !== '') {
            cleanAttr[k] = v;
        }
    }
    const cleanAdd: Record<string, number> = {};
    for (const [k, v] of Object.entries(addDraft)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
            cleanAdd[k] = v;
        }
    }
    const addTuples = specialRecordToTuples(specialAddRecord);
    const cleanRemove = Array.from(new Set(specialRemove)).sort(
        (a, b) => a - b
    );
    const hasSpecial =
        specialClear || addTuples.length > 0 || cleanRemove.length > 0;

    const result: {
        attr?: Record<string, unknown>;
        add?: Record<string, number>;
        special?: {
            clear?: boolean;
            add?: readonly (readonly [number, unknown?])[];
            remove?: readonly number[];
        };
    } = {};
    if (Object.keys(cleanAttr).length > 0) result.attr = cleanAttr;
    if (Object.keys(cleanAdd).length > 0) result.add = cleanAdd;
    if (hasSpecial) {
        result.special = {
            ...(specialClear ? { clear: true } : {}),
            ...(addTuples.length > 0 ? { add: addTuples } : {}),
            ...(cleanRemove.length > 0 ? { remove: cleanRemove } : {})
        };
    }
    return Object.keys(result).length > 0 ? result : undefined;
}

export function EnemyPatchControl(props: {
    readonly renderProps: IEventCustomParamRenderProps;
    readonly fs: IEditorFileSystem;
    readonly getTileGroups: () => Promise<readonly IMapTileGroup[]>;
}): ReactElement {
    const { renderProps, fs, getTileGroups } = props;
    const [open, setOpen] = useState(false);
    const [specialModalOpen, setSpecialModalOpen] = useState(false);
    const [attrDraft, setAttrDraft] = useState<Record<string, unknown>>({});
    const [addDraft, setAddDraft] = useState<Record<string, number>>({});
    const [specialClear, setSpecialClear] = useState(false);
    const [specialAddRecord, setSpecialAddRecord] = useState<
        Record<string, unknown>
    >({});
    const [specialRemove, setSpecialRemove] = useState<number[]>([]);
    const [specialDefs, setSpecialDefs] = useState<
        readonly ISpecialSchemaEntry[]
    >([]);
    const [rawMode, setRawMode] = useState(false);
    const [rawDraft, setRawDraft] = useState('{}');

    const resourceCatalog = useMemo(
        () => createEditorResourceCatalog(fs, getTileGroups),
        [fs, getTileGroups]
    );
    const fieldRenderer = useMemo(
        () =>
            createTemplateFieldValueRenderer({
                fs,
                getTileGroups,
                onOpenEvent: () => undefined
            }),
        [fs, getTileGroups]
    );

    useEffect(() => {
        if (!open) return;
        let disposed = false;
        void resourceCatalog.getSpecials().then(defs => {
            if (!disposed) setSpecialDefs(defs);
        });
        return () => {
            disposed = true;
        };
    }, [open, resourceCatalog]);

    const defByCode = useMemo(() => {
        const map = new Map<number, ISpecialSchemaEntry>();
        for (const item of specialDefs) map.set(item.code, item);
        return map;
    }, [specialDefs]);

    const openEditor = (): void => {
        const normalized = normalizeEnemyPatch(renderProps.value);
        setAttrDraft(normalized.attr ? { ...normalized.attr } : {});
        setAddDraft(normalized.add ? { ...normalized.add } : {});
        setSpecialClear(normalized.special?.clear === true);
        setSpecialAddRecord(tuplesToSpecialRecord(normalized.special?.add));
        setSpecialRemove(
            normalized.special?.remove ? [...normalized.special.remove] : []
        );
        setRawDraft(JSON.stringify(normalized, null, 2));
        setRawMode(false);
        setOpen(true);
    };

    const handleConfirm = (): void => {
        if (rawMode) {
            const parsed = parseTableText(rawDraft).value;
            if (isRecord(parsed) && Object.keys(parsed).length > 0) {
                renderProps.onChange(parsed);
            } else {
                renderProps.onChange(undefined);
            }
            setOpen(false);
            return;
        }
        const next = buildCleanEnemyPatch(
            attrDraft,
            addDraft,
            specialClear,
            specialAddRecord,
            specialRemove
        );
        renderProps.onChange(next);
        setOpen(false);
    };

    const setAttrField = (key: string, val: unknown): void => {
        setAttrDraft(prev => {
            const next = { ...prev };
            if (val === undefined || val === null || val === '') {
                delete next[key];
            } else {
                next[key] = val;
            }
            return next;
        });
    };

    const setAddField = (key: string, val: number | undefined): void => {
        setAddDraft(prev => {
            const next = { ...prev };
            if (val === undefined) {
                delete next[key];
            } else {
                next[key] = val;
            }
            return next;
        });
    };

    const addedCodes = useMemo(
        () =>
            Object.keys(specialAddRecord)
                .map(Number)
                .filter(n => Number.isInteger(n) && n > 0)
                .sort((a, b) => a - b),
        [specialAddRecord]
    );

    const removeSelectOptions = useMemo(
        () =>
            specialDefs.map(def => ({
                value: def.code,
                label: `#${def.code} ${def.name}`
            })),
        [specialDefs]
    );

    const attrTabContent = createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 8
            }
        },
        createElement(
            'div',
            {
                style: {
                    border: '1px solid #e8e8e8',
                    borderRadius: 6,
                    overflow: 'hidden'
                }
            },
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '140px 1fr 1fr',
                        gap: 8,
                        padding: '6px 10px',
                        background: '#fafafa',
                        borderBottom: '1px solid #e8e8e8',
                        fontSize: 12,
                        fontWeight: 600,
                        color: '#595959'
                    }
                },
                createElement('span', null, '属性项'),
                createElement('span', null, '直接覆写 (attr，留空不改)'),
                createElement('span', null, '增量修改 (add，可填负数)')
            ),
            createElement(
                'div',
                {
                    style: {
                        display: 'grid',
                        gridTemplateColumns: '140px 1fr 1fr',
                        gap: 8,
                        alignItems: 'center',
                        padding: '6px 10px',
                        borderBottom: '1px solid #f0f0f0'
                    }
                },
                createElement(
                    'span',
                    { style: { fontSize: 12 } },
                    '显示名称 (name)'
                ),
                createElement(Input, {
                    size: 'small',
                    allowClear: true,
                    placeholder: '留空保持原名',
                    value:
                        typeof attrDraft.name === 'string'
                            ? attrDraft.name
                            : '',
                    onChange: e => setAttrField('name', e.target.value)
                }),
                createElement(
                    'span',
                    { style: { fontSize: 11, color: '#bfbfbf' } },
                    '仅支持覆写'
                )
            ),
            ...ENEMY_NUMERIC_FIELDS.map(field =>
                createElement(
                    'div',
                    {
                        key: field.key,
                        style: {
                            display: 'grid',
                            gridTemplateColumns: '140px 1fr 1fr',
                            gap: 8,
                            alignItems: 'center',
                            padding: '6px 10px',
                            borderBottom: '1px solid #f0f0f0'
                        }
                    },
                    createElement(
                        'span',
                        { style: { fontSize: 12 } },
                        field.label
                    ),
                    createElement(InputNumber, {
                        size: 'small',
                        style: { width: '100%' },
                        placeholder: '留空不覆写',
                        value:
                            typeof attrDraft[field.key] === 'number'
                                ? (attrDraft[field.key] as number)
                                : null,
                        onChange: (v: string | number | null) =>
                            setAttrField(field.key, toOptionalFiniteNumber(v))
                    }),
                    createElement(InputNumber, {
                        size: 'small',
                        style: { width: '100%' },
                        placeholder: '如 +50 / -20',
                        value:
                            typeof addDraft[field.key] === 'number'
                                ? addDraft[field.key]
                                : null,
                        onChange: (v: string | number | null) =>
                            setAddField(field.key, toOptionalFiniteNumber(v))
                    })
                )
            )
        )
    );

    const specialTabContent = createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                padding: '4px 0'
            }
        },
        createElement(
            Checkbox,
            {
                checked: specialClear,
                onChange: e => setSpecialClear(e.target.checked)
            },
            '先清空怪物原有全部特殊属性 (clear)'
        ),
        createElement(
            'div',
            {
                style: {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: 10,
                    border: '1px solid #e8e8e8',
                    borderRadius: 6
                }
            },
            createElement(
                'div',
                {
                    style: {
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }
                },
                createElement(
                    'span',
                    { style: { fontSize: 12, fontWeight: 600 } },
                    `添加 / 覆写特殊属性 (add，已配置 ${addedCodes.length} 项)`
                ),
                createElement(
                    Button,
                    {
                        size: 'small',
                        type: 'primary',
                        onClick: () => setSpecialModalOpen(true)
                    },
                    '配置特殊属性...'
                )
            ),
            addedCodes.length === 0
                ? createElement(
                      'span',
                      { style: { fontSize: 12, color: '#8c8c8c' } },
                      '未配置新增或覆写的特殊属性'
                  )
                : createElement(
                      'div',
                      {
                          style: {
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 4
                          }
                      },
                      addedCodes.map(code => {
                          const def = defByCode.get(code);
                          const text = formatSpecialTagText(
                              def,
                              code,
                              specialAddRecord[String(code)]
                          );
                          return createElement(
                              Tag,
                              {
                                  key: code,
                                  closable: true,
                                  onClose: () => {
                                      setSpecialAddRecord(prev => {
                                          const next = { ...prev };
                                          delete next[String(code)];
                                          return next;
                                      });
                                  }
                              },
                              text
                          );
                      })
                  )
        ),
        createElement(
            'div',
            {
                style: {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: 10,
                    border: '1px solid #e8e8e8',
                    borderRadius: 6
                }
            },
            createElement(
                'span',
                { style: { fontSize: 12, fontWeight: 600 } },
                '移除指定特殊属性 (remove)'
            ),
            createElement(Select, {
                mode: 'multiple',
                size: 'small',
                allowClear: true,
                showSearch: true,
                optionFilterProp: 'label',
                style: { width: '100%' },
                placeholder: '选择要从怪物身上移除的特殊属性',
                value: specialRemove,
                options: removeSelectOptions,
                onChange: (vals: unknown) => {
                    if (Array.isArray(vals)) {
                        setSpecialRemove(
                            vals.filter(
                                (v): v is number => typeof v === 'number'
                            )
                        );
                    }
                }
            })
        )
    );

    return createElement(
        'span',
        { style: { display: 'inline-flex', width: '100%' } },
        createElement(
            Button,
            {
                size: 'small',
                style: {
                    width: '100%',
                    textAlign: 'left',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    fontSize: 12
                },
                onClick: openEditor
            },
            summarizeEnemyPatch(renderProps.value)
        ),
        open
            ? createElement(
                  Modal,
                  {
                      open: true,
                      title: '可视化修改怪物属性',
                      width: 680,
                      maskClosable: false,
                      onCancel: () => setOpen(false),
                      onOk: handleConfirm,
                      okText: '确定',
                      cancelText: '取消'
                  },
                  createElement(
                      'div',
                      {
                          style: {
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10
                          }
                      },
                      rawMode
                          ? createElement(Input.TextArea, {
                                rows: 10,
                                value: rawDraft,
                                placeholder:
                                    '{ "attr": {}, "add": {}, "special": {} }',
                                onChange: e => setRawDraft(e.target.value)
                            })
                          : createElement(Tabs, {
                                size: 'small',
                                items: [
                                    {
                                        key: 'attr',
                                        label: '数值覆写与增减',
                                        children: attrTabContent
                                    },
                                    {
                                        key: 'special',
                                        label: '特殊属性变更',
                                        children: specialTabContent
                                    }
                                ]
                            }),
                      createElement(
                          'div',
                          {
                              style: {
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center'
                              }
                          },
                          createElement(
                              Checkbox,
                              {
                                  checked: rawMode,
                                  onChange: e => {
                                      const nextRaw = e.target.checked;
                                      if (nextRaw) {
                                          const current =
                                              buildCleanEnemyPatch(
                                                  attrDraft,
                                                  addDraft,
                                                  specialClear,
                                                  specialAddRecord,
                                                  specialRemove
                                              ) ?? {};
                                          setRawDraft(
                                              JSON.stringify(current, null, 2)
                                          );
                                          setRawMode(true);
                                      } else {
                                          const parsed =
                                              parseTableText(rawDraft).value;
                                          if (isRecord(parsed)) {
                                              const norm =
                                                  normalizeEnemyPatch(parsed);
                                              setAttrDraft(
                                                  norm.attr
                                                      ? { ...norm.attr }
                                                      : {}
                                              );
                                              setAddDraft(
                                                  norm.add
                                                      ? { ...norm.add }
                                                      : {}
                                              );
                                              setSpecialClear(
                                                  norm.special?.clear === true
                                              );
                                              setSpecialAddRecord(
                                                  tuplesToSpecialRecord(
                                                      norm.special?.add
                                                  )
                                              );
                                              setSpecialRemove(
                                                  norm.special?.remove
                                                      ? [...norm.special.remove]
                                                      : []
                                              );
                                              setRawMode(false);
                                          }
                                      }
                                  }
                              },
                              '切换到原始 JSON 编辑'
                          ),
                          !rawMode
                              ? createElement(
                                    Button,
                                    {
                                        size: 'small',
                                        danger: true,
                                        onClick: () => {
                                            setAttrDraft({});
                                            setAddDraft({});
                                            setSpecialClear(false);
                                            setSpecialAddRecord({});
                                            setSpecialRemove([]);
                                        }
                                    },
                                    '重置全部修改'
                                )
                              : null
                      )
                  )
              )
            : null,
        specialModalOpen
            ? createElement(EnemySpecialModal, {
                  open: true,
                  title: '配置要添加或覆写的怪物特殊属性',
                  value: specialAddRecord,
                  catalog: resourceCatalog,
                  renderFieldValue: fieldRenderer,
                  onCancel: () => setSpecialModalOpen(false),
                  onConfirm: next => {
                      setSpecialAddRecord(next);
                      setSpecialModalOpen(false);
                  }
              })
            : null
    );
}

//#endregion
