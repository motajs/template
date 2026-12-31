import {
    Button,
    Checkbox,
    Input,
    InputNumber,
    Modal,
    Segmented,
    Select
} from 'antd';
import {
    createElement,
    CSSProperties,
    ReactElement,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';

//#region 类型与默认配置

export interface ITilePreviewInfo {
    readonly imagePath: string;
    readonly x: number;
    readonly y: number;
    readonly cellWidth: number;
    readonly cellHeight: number;
}

export interface IBatchEnemyDefaults {
    readonly hp: number;
    readonly atk: number;
    readonly def: number;
    readonly money: number;
    readonly exp: number;
    readonly point: number;
}

export interface IBatchConvertRequest {
    readonly targetKind: 'enemy' | 'item';
    readonly selectedNums: readonly number[];
    readonly syncTileType: boolean;
    readonly jumpAfterConvert: boolean;
    readonly enemyDefaults: IBatchEnemyDefaults;
    readonly itemCategory: number;
    readonly itemHideInToolbox: boolean;
}

export interface IBatchConvertPlanResult {
    readonly createdEntities: readonly Record<string, unknown>[];
    readonly skippedNums: readonly number[];
    readonly nextTiles: readonly Record<string, unknown>[];
    readonly tileChanged: boolean;
}

const DEFAULT_ENEMY_VALUES: IBatchEnemyDefaults = {
    hp: 100,
    atk: 10,
    def: 0,
    money: 0,
    exp: 0,
    point: 0
};

const ITEM_CATEGORY_OPTIONS: readonly {
    readonly value: number;
    readonly label: string;
}[] = [
    { value: 3, label: '即捡即用 (Pick)' },
    { value: 2, label: '消耗道具 (Consumable)' },
    { value: 1, label: '永久道具 (Constant)' },
    { value: 4, label: '装备 (Equipment)' }
];

//#endregion

//#region 纯逻辑规划（可单测）

function toSafeNumber(val: string | number | null, fallback: number): number {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim().length > 0) {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
}

/**
 * 计算批量转换的新增实体条目、跳过编号及同步更新后的图块表
 */
export function buildBatchConvertPlan(params: {
    readonly request: IBatchConvertRequest;
    readonly existingTargetNums: ReadonlySet<number>;
    readonly existingTiles: readonly Record<string, unknown>[];
    readonly tileIdByNum: ReadonlyMap<number, string>;
}): IBatchConvertPlanResult {
    const { request, existingTargetNums, existingTiles, tileIdByNum } = params;
    const uniqueNums = Array.from(
        new Set(request.selectedNums.filter(n => Number.isInteger(n) && n > 0))
    ).sort((a, b) => a - b);

    const createdEntities: Record<string, unknown>[] = [];
    const skippedNums: number[] = [];
    const createdNumSet = new Set<number>();

    for (const num of uniqueNums) {
        if (existingTargetNums.has(num)) {
            skippedNums.push(num);
            continue;
        }
        createdNumSet.add(num);
        const tileId = tileIdByNum.get(num);
        if (request.targetKind === 'enemy') {
            createdEntities.push({
                num,
                attribute: {
                    name: tileId ?? `新怪物_${num}`,
                    hp: request.enemyDefaults.hp,
                    atk: request.enemyDefaults.atk,
                    def: request.enemyDefaults.def,
                    money: request.enemyDefaults.money,
                    exp: request.enemyDefaults.exp,
                    point: request.enemyDefaults.point
                },
                special: {}
            });
        } else {
            createdEntities.push({
                num,
                category: request.itemCategory,
                name: tileId ?? `新道具_${num}`,
                text: '',
                hideInToolbox: request.itemHideInToolbox
            });
        }
    }

    if (!request.syncTileType || createdNumSet.size === 0) {
        return {
            createdEntities,
            skippedNums,
            nextTiles: existingTiles,
            tileChanged: false
        };
    }

    // TileType: Enemy = 4, Item = 3
    const targetTileType = request.targetKind === 'enemy' ? 4 : 3;
    let tileChanged = false;
    const seenTileNums = new Set<number>();
    const nextTiles = existingTiles.map(tile => {
        const rawNum = tile.num;
        if (typeof rawNum !== 'number') return tile;
        const num = Math.trunc(rawNum);
        seenTileNums.add(num);
        if (!createdNumSet.has(num)) return tile;
        if (tile.type === targetTileType) return tile;
        tileChanged = true;
        return { ...tile, type: targetTileType };
    });

    for (const num of createdNumSet) {
        if (seenTileNums.has(num)) continue;
        tileChanged = true;
        nextTiles.push({
            num,
            id: tileIdByNum.get(num) ?? `tile_${num}`,
            events: {},
            type: targetTileType,
            eventPass: request.targetKind === 'item',
            pass: { onlyEvents: true, outPass: 15, inPass: 15 }
        });
    }

    return {
        createdEntities,
        skippedNums,
        nextTiles,
        tileChanged
    };
}

//#endregion

//#region 弹窗视图

export interface IBatchConvertTilesModalProps {
    readonly open: boolean;
    readonly initialTarget: 'enemy' | 'item';
    readonly tileNums: readonly number[];
    readonly tileIdByNum: ReadonlyMap<number, string>;
    readonly tilePreviews: ReadonlyMap<number, ITilePreviewInfo>;
    readonly tileUrls: Readonly<Record<string, string>>;
    readonly enemyNums: ReadonlySet<number>;
    readonly itemNums: ReadonlySet<number>;
    readonly onCancel: () => void;
    readonly onConfirm: (request: IBatchConvertRequest) => Promise<void>;
}

function renderGridThumb(
    num: number,
    previews: ReadonlyMap<number, ITilePreviewInfo>,
    urls: Readonly<Record<string, string>>
): ReactElement {
    const info = previews.get(num);
    const url = info === undefined ? undefined : urls[info.imagePath];
    const thumbSize = 32;
    const boxStyle: CSSProperties = {
        width: thumbSize,
        height: thumbSize,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0
    };
    if (info === undefined || url === undefined) {
        return createElement(
            'span',
            { style: { ...boxStyle, fontSize: 11, color: '#8c8c8c' } },
            `#${num}`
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

export function BatchConvertTilesModal(
    props: IBatchConvertTilesModalProps
): ReactElement {
    const [targetKind, setTargetKind] = useState<'enemy' | 'item'>(
        props.initialTarget
    );
    const [selectedNums, setSelectedNums] = useState<ReadonlySet<number>>(
        () => new Set()
    );
    const [search, setSearch] = useState('');
    const [onlyUnbound, setOnlyUnbound] = useState(true);
    const [syncTileType, setSyncTileType] = useState(true);
    const [jumpAfterConvert, setJumpAfterConvert] = useState(true);
    const [enemyDefaults, setEnemyDefaults] =
        useState<IBatchEnemyDefaults>(DEFAULT_ENEMY_VALUES);
    const [itemCategory, setItemCategory] = useState<number>(3);
    const [itemHideInToolbox, setItemHideInToolbox] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const lastClickedIndexRef = useRef<number | null>(null);

    useEffect(() => {
        if (!props.open) return;
        setTargetKind(props.initialTarget);
        setSelectedNums(new Set());
        setSearch('');
        setOnlyUnbound(true);
        setSubmitting(false);
        lastClickedIndexRef.current = null;
    }, [props.open, props.initialTarget]);

    const existingTargetNums =
        targetKind === 'enemy' ? props.enemyNums : props.itemNums;

    const visibleNums = useMemo(() => {
        const q = search.trim().toLowerCase();
        return props.tileNums.filter(num => {
            if (onlyUnbound && existingTargetNums.has(num)) return false;
            if (q.length === 0) return true;
            const id = (props.tileIdByNum.get(num) ?? '').toLowerCase();
            return String(num).includes(q) || id.includes(q);
        });
    }, [
        props.tileNums,
        props.tileIdByNum,
        onlyUnbound,
        existingTargetNums,
        search
    ]);

    const selectedArray = useMemo(
        () => Array.from(selectedNums).sort((a, b) => a - b),
        [selectedNums]
    );
    const newCount = useMemo(
        () => selectedArray.filter(num => !existingTargetNums.has(num)).length,
        [selectedArray, existingTargetNums]
    );
    const skipCount = selectedArray.length - newCount;

    const handleCellClick = (
        num: number,
        visibleIdx: number,
        shiftKey: boolean
    ): void => {
        if (shiftKey && lastClickedIndexRef.current !== null) {
            const start = Math.min(lastClickedIndexRef.current, visibleIdx);
            const end = Math.max(lastClickedIndexRef.current, visibleIdx);
            setSelectedNums(prev => {
                const next = new Set(prev);
                for (let i = start; i <= end; i += 1) {
                    const n = visibleNums[i];
                    if (n !== undefined) next.add(n);
                }
                return next;
            });
            lastClickedIndexRef.current = visibleIdx;
            return;
        }
        setSelectedNums(prev => {
            const next = new Set(prev);
            if (next.has(num)) next.delete(num);
            else next.add(num);
            return next;
        });
        lastClickedIndexRef.current = visibleIdx;
    };

    const handleSelectAllVisible = (): void => {
        setSelectedNums(prev => {
            const next = new Set(prev);
            for (const num of visibleNums) next.add(num);
            return next;
        });
    };

    const handleClearSelection = (): void => {
        setSelectedNums(new Set());
        lastClickedIndexRef.current = null;
    };

    const handleOk = async (): Promise<void> => {
        if (selectedArray.length === 0 || submitting) return;
        setSubmitting(true);
        try {
            await props.onConfirm({
                targetKind,
                selectedNums: selectedArray,
                syncTileType,
                jumpAfterConvert,
                enemyDefaults,
                itemCategory,
                itemHideInToolbox
            });
        } finally {
            setSubmitting(false);
        }
    };

    const targetLabel = targetKind === 'enemy' ? '怪物' : '道具';

    const enemyFieldRow = (
        label: string,
        key: keyof IBatchEnemyDefaults
    ): ReactElement =>
        createElement(
            'div',
            {
                key,
                style: {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2
                }
            },
            createElement(
                'span',
                { style: { fontSize: 11, color: '#656d76' } },
                label
            ),
            createElement(InputNumber, {
                size: 'small',
                style: { width: '100%' },
                value: enemyDefaults[key],
                onChange: (val: string | number | null) =>
                    setEnemyDefaults(prev => ({
                        ...prev,
                        [key]: toSafeNumber(val, 0)
                    }))
            })
        );

    return createElement(
        Modal,
        {
            open: props.open,
            title: `批量转换图块为${targetLabel}`,
            width: 920,
            destroyOnHidden: true,
            okText: `转换 ${newCount} 项为${targetLabel}`,
            cancelText: '取消',
            confirmLoading: submitting,
            okButtonProps: { disabled: newCount === 0 },
            onCancel: props.onCancel,
            onOk: () => {
                void handleOk();
            }
        },
        createElement(
            'div',
            { style: { display: 'flex', height: 480, gap: 14, minHeight: 0 } },
            // 左侧：方格平铺图块选择区
            createElement(
                'div',
                {
                    style: {
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        borderRight: '1px solid #e5e8ec',
                        paddingRight: 12
                    }
                },
                createElement(
                    'div',
                    {
                        style: {
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap'
                        }
                    },
                    createElement(Input, {
                        size: 'small',
                        allowClear: true,
                        style: { width: 180 },
                        placeholder: '筛选编号或图块 ID...',
                        value: search,
                        onChange: (e: { target: { value: string } }) =>
                            setSearch(e.target.value)
                    }),
                    createElement(
                        Checkbox,
                        {
                            checked: onlyUnbound,
                            onChange: (e: { target: { checked: boolean } }) =>
                                setOnlyUnbound(e.target.checked)
                        },
                        `仅显示尚未转为${targetLabel}的图块`
                    ),
                    createElement(
                        Button,
                        {
                            size: 'small',
                            style: { marginLeft: 'auto' },
                            disabled: visibleNums.length === 0,
                            onClick: handleSelectAllVisible
                        },
                        '全选当前'
                    ),
                    createElement(
                        Button,
                        {
                            size: 'small',
                            disabled: selectedNums.size === 0,
                            onClick: handleClearSelection
                        },
                        '清空'
                    )
                ),
                createElement(
                    'div',
                    { style: { fontSize: 11, color: '#656d76' } },
                    `共显示 ${visibleNums.length} 个图块。单击勾选/取消，按住 Shift 单击可连续区间选择。`
                ),
                createElement(
                    'div',
                    {
                        style: {
                            flex: 1,
                            overflow: 'auto',
                            minHeight: 0,
                            padding: 4,
                            background: '#fafbfc',
                            border: '1px solid #e5e8ec',
                            borderRadius: 4
                        }
                    },
                    visibleNums.length === 0
                        ? createElement(
                              'div',
                              {
                                  style: {
                                      padding: 32,
                                      textAlign: 'center',
                                      color: '#8c8c8c',
                                      fontSize: 12
                                  }
                              },
                              '没有符合条件的图块'
                          )
                        : createElement(
                              'div',
                              {
                                  style: {
                                      display: 'grid',
                                      gridTemplateColumns:
                                          'repeat(auto-fill, minmax(54px, 1fr))',
                                      gap: 6
                                  }
                              },
                              visibleNums.map((num, idx) => {
                                  const selected = selectedNums.has(num);
                                  const isEnemy = props.enemyNums.has(num);
                                  const isItem = props.itemNums.has(num);
                                  const tileId = props.tileIdByNum.get(num);
                                  const badgeText = isEnemy
                                      ? '怪'
                                      : isItem
                                        ? '道'
                                        : null;
                                  const badgeBg = isEnemy
                                      ? '#ff4d4f'
                                      : '#1677ff';
                                  const tooltipParts = [`#${num}`];
                                  if (tileId !== undefined) {
                                      tooltipParts.push(tileId);
                                  }
                                  if (isEnemy) tooltipParts.push('(已有怪物)');
                                  if (isItem) tooltipParts.push('(已有道具)');

                                  return createElement(
                                      'button',
                                      {
                                          key: num,
                                          type: 'button',
                                          title: tooltipParts.join(' '),
                                          onClick: (e: { shiftKey: boolean }) =>
                                              handleCellClick(
                                                  num,
                                                  idx,
                                                  e.shiftKey
                                              ),
                                          style: {
                                              position: 'relative',
                                              display: 'flex',
                                              flexDirection: 'column',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              gap: 2,
                                              padding: '5px 2px 4px',
                                              borderRadius: 4,
                                              border: selected
                                                  ? '2px solid #1677ff'
                                                  : '1px solid #d9dee3',
                                              background: selected
                                                  ? '#e6f4ff'
                                                  : '#ffffff',
                                              cursor: 'pointer',
                                              userSelect: 'none'
                                          }
                                      },
                                      badgeText !== null
                                          ? createElement(
                                                'span',
                                                {
                                                    style: {
                                                        position: 'absolute',
                                                        top: 1,
                                                        right: 1,
                                                        fontSize: 9,
                                                        lineHeight: '12px',
                                                        padding: '0 3px',
                                                        borderRadius: 2,
                                                        color: '#ffffff',
                                                        background: badgeBg
                                                    }
                                                },
                                                badgeText
                                            )
                                          : null,
                                      renderGridThumb(
                                          num,
                                          props.tilePreviews,
                                          props.tileUrls
                                      ),
                                      createElement(
                                          'span',
                                          {
                                              style: {
                                                  fontSize: 10,
                                                  lineHeight: 1.1,
                                                  color: selected
                                                      ? '#0958d9'
                                                      : '#57606a',
                                                  fontWeight: selected
                                                      ? 600
                                                      : 400
                                              }
                                          },
                                          String(num)
                                      )
                                  );
                              })
                          )
                )
            ),
            // 右侧：目标类型与初始参数配置
            createElement(
                'div',
                {
                    style: {
                        width: 248,
                        flexShrink: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12
                    }
                },
                createElement(
                    'div',
                    {
                        style: {
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6
                        }
                    },
                    createElement(
                        'div',
                        { style: { fontSize: 12, fontWeight: 600 } },
                        '转换目标类型'
                    ),
                    createElement(Segmented, {
                        block: true,
                        value: targetKind,
                        options: [
                            { label: '转为怪物', value: 'enemy' },
                            { label: '转为道具', value: 'item' }
                        ],
                        onChange: (val: unknown) => {
                            if (val === 'enemy' || val === 'item') {
                                setTargetKind(val);
                            }
                        }
                    })
                ),
                createElement(
                    'div',
                    {
                        style: {
                            padding: '8px 10px',
                            borderRadius: 4,
                            background: '#f5f6f8',
                            border: '1px solid #e5e8ec',
                            fontSize: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4
                        }
                    },
                    createElement(
                        'div',
                        null,
                        `已选图块：${selectedArray.length} 个`
                    ),
                    createElement(
                        'div',
                        { style: { color: '#1677ff', fontWeight: 600 } },
                        `将新增${targetLabel}：${newCount} 个`
                    ),
                    skipCount > 0
                        ? createElement(
                              'div',
                              { style: { color: '#8c8c8c', fontSize: 11 } },
                              `已存在将自动跳过：${skipCount} 个`
                          )
                        : null
                ),
                targetKind === 'enemy'
                    ? createElement(
                          'div',
                          {
                              style: {
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6
                              }
                          },
                          createElement(
                              'div',
                              { style: { fontSize: 12, fontWeight: 600 } },
                              '新怪物初始数值'
                          ),
                          createElement(
                              'div',
                              {
                                  style: {
                                      display: 'grid',
                                      gridTemplateColumns: '1fr 1fr',
                                      gap: 8
                                  }
                              },
                              enemyFieldRow('生命 (hp)', 'hp'),
                              enemyFieldRow('攻击 (atk)', 'atk'),
                              enemyFieldRow('防御 (def)', 'def'),
                              enemyFieldRow('金币 (money)', 'money'),
                              enemyFieldRow('经验 (exp)', 'exp'),
                              enemyFieldRow('加点 (point)', 'point')
                          )
                      )
                    : createElement(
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
                              { style: { fontSize: 12, fontWeight: 600 } },
                              '新道具初始配置'
                          ),
                          createElement(
                              'div',
                              {
                                  style: {
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 4
                                  }
                              },
                              createElement(
                                  'span',
                                  { style: { fontSize: 11, color: '#656d76' } },
                                  '道具分类'
                              ),
                              createElement(Select, {
                                  size: 'small',
                                  value: itemCategory,
                                  options: [...ITEM_CATEGORY_OPTIONS],
                                  onChange: (val: unknown) => {
                                      if (typeof val === 'number') {
                                          setItemCategory(val);
                                      }
                                  }
                              })
                          ),
                          createElement(
                              Checkbox,
                              {
                                  checked: itemHideInToolbox,
                                  onChange: (e: {
                                      target: { checked: boolean };
                                  }) => setItemHideInToolbox(e.target.checked)
                              },
                              '在道具栏中隐藏'
                          )
                      ),
                createElement(
                    'div',
                    {
                        style: {
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            paddingTop: 8,
                            borderTop: '1px solid #eef1f4'
                        }
                    },
                    createElement(
                        Checkbox,
                        {
                            checked: syncTileType,
                            onChange: (e: { target: { checked: boolean } }) =>
                                setSyncTileType(e.target.checked)
                        },
                        `同步将 tile.jsonc 分类设为${targetLabel}`
                    ),
                    createElement(
                        Checkbox,
                        {
                            checked: jumpAfterConvert,
                            onChange: (e: { target: { checked: boolean } }) =>
                                setJumpAfterConvert(e.target.checked)
                        },
                        `转换后跳转到「${targetLabel}」分页`
                    )
                )
            )
        )
    );
}

//#endregion
