import { ElementLocator, IWheelEvent, Font } from '@motajs/render';
import { DefaultProps, lwh } from '@motajs/render-vue';
import { GameUI, IUIController, SetupComponentOptions } from '@motajs/system';
import {
    defineComponent,
    ref,
    computed,
    onMounted,
    shallowReactive,
    markRaw
} from 'vue';
import {
    Page,
    PageExpose,
    Thumbnail,
    IClientBase,
    IGameUIPropsBase,
    IMapRenderer,
    useKey
} from '@user/client-base';
import {
    IHeroStateSave,
    IMapState,
    IMapStoreSave,
    MapState
} from '@user/data-base';
import { IHeroAttr, ISaveRead } from '@user/data-common';
import { IClientCore } from '@user/client-modules';
import { ICoreStateSaveMetadata } from '@user/data-state';
import {
    HALF_HEIGHT,
    HALF_WIDTH,
    IMainClientPlugin,
    MAIN_CLIENT_PLUGIN_ID,
    MAP_BLOCK_HEIGHT,
    MAP_BLOCK_WIDTH,
    MAP_WIDTH,
    POP_BOX_WIDTH
} from '@/client';
import { formatNumber } from '@/client/misc';
import { adjustGrid, IGridLayoutData } from '@user/client-base';
import { getConfirm } from './choices';
import { getInput } from './inputBox';
import { clearTextboxQueue } from './textbox';
import { clamp, isNil } from 'lodash-es';

/** 存档收藏与笔记在全局存储中的键名 */
export const GLOBAL_SAVE_META_KEY = '@system/save-meta';

export interface ISaveMetaStore {
    /** 已收藏的存档栏位索引列表 */
    readonly favorites: readonly number[];
    /** 存档栏位笔记映射（键为栏位索引字符串） */
    readonly notes: Readonly<Record<string, string>>;
}

/** 存档缩略图尺寸 */
export const SAVE_ITEM_SIZE = MAP_BLOCK_WIDTH * 10;
/** 单个存档上方显示第几号存档的高度 */
export const SAVE_ITEM_TOP = 24;
/** 单个存档下方显示这个存档信息的高度 */
export const SAVE_ITEM_DOWN = 24;
/** 单个存档高度，包括存档下方的信息 */
export const SAVE_ITEM_HEIGHT = SAVE_ITEM_SIZE + SAVE_ITEM_TOP + SAVE_ITEM_DOWN;
/** 存档间距 */
export const SAVE_INTERVAL = 20;
/** 存档下巴高度，即下方显示页码和返回按钮的高度 */
export const SAVE_DOWN_PAD = 30;
/** 存档页码数，调高并不会影响性能，但是如果玩家存档太多的话会导致存档体积很大 */
export const SAVE_PAGES = 1000;

const enum SaveMode {
    Save,
    Load,
    Other
}

export interface ISavePreviewData {
    /** 预览地图使用的临时楼层 id */
    readonly previewFloorId: string;
    /** 存档时刻的勇士基础属性 */
    readonly hero: IHeroAttr;
    /** 存档时刻的勇士横坐标 */
    readonly heroX: number;
    /** 存档时刻的勇士纵坐标 */
    readonly heroY: number;
    /** 存档时间戳 */
    readonly time: number;
}

export interface ISaveProps extends IGameUIPropsBase, DefaultProps {
    mode: SaveMode;
}

export interface SaveItemProps extends DefaultProps {
    index: number;
    selected: boolean;
    inDelete: boolean;
    favorite?: boolean;
    note?: string;
    data: ISavePreviewData | null;
    maps: IMapState;
    renderer: IMapRenderer;
}

export type SaveEmits = {
    /** 点击存档时触发 */
    emit: (index: number, exist: boolean) => void;
    /** 删除存档时触发 */
    delete: (index: number, exist: boolean) => void;
    /** 手动点击退出时触发 */
    exit: () => void;
};

const saveProps = {
    props: ['loc', 'controller', 'instance', 'mode', 'state'],
    emits: ['delete', 'emit', 'exit']
} satisfies SetupComponentOptions<ISaveProps, SaveEmits, keyof SaveEmits>;

const saveBtnProps = {
    props: [
        'loc',
        'index',
        'selected',
        'inDelete',
        'favorite',
        'note',
        'data',
        'maps',
        'renderer'
    ]
} satisfies SetupComponentOptions<SaveItemProps>;

export const SaveItem = defineComponent<SaveItemProps>(props => {
    const font = Font.defaults({ size: 16 });
    const statusFont = Font.defaults({ size: 12 });

    const [loc, w, h] = lwh(props);

    const lineWidth = computed(() => (props.selected ? 4 : 2));
    const imgLoc = computed<ElementLocator>(() => {
        const size = w.value - 4;
        return [2, SAVE_ITEM_TOP, size, size];
    });

    const name = computed(() => {
        const base = props.index === -1 ? '自动存档' : `存档${props.index + 1}`;
        return props.favorite ? `★ ${base}` : base;
    });
    const statusText = computed(() => {
        if (!props.data) return '';
        const hero = props.data.hero;
        const hp = formatNumber(hero.hp);
        const atk = formatNumber(hero.atk);
        const def = formatNumber(hero.def);
        return `${hp}/${atk}/${def}`;
    });
    const timeText = computed(() => {
        if (props.note) return props.note;
        if (!props.data || props.data.time <= 0) return '';
        const date = new Date(props.data.time);
        return date.toLocaleString();
    });

    const strokeStyle = computed(() => {
        if (props.selected) return props.inDelete ? 'red' : 'gold';
        else return 'white';
    });

    const floorId = computed(() => props.data?.previewFloorId ?? '');

    const previewArea = computed<[number, number, number, number] | undefined>(
        () => {
            if (!props.data) return void 0;
            const map = props.maps.getMap(props.data.previewFloorId);
            if (!map) return void 0;
            const viewW = Math.min(MAP_BLOCK_WIDTH, map.width);
            const viewH = Math.min(MAP_BLOCK_HEIGHT, map.height);
            const startX = clamp(
                Math.floor(props.data.heroX - viewW / 2),
                0,
                Math.max(0, map.width - viewW)
            );
            const startY = clamp(
                Math.floor(props.data.heroY - viewH / 2),
                0,
                Math.max(0, map.height - viewH)
            );
            return [startX, startY, viewW, viewH];
        }
    );

    return () => (
        <container loc={loc.value} nocache>
            <text
                text={name.value}
                font={font}
                fillStyle={props.favorite ? 'gold' : 'white'}
                loc={[w.value / 2, 0]}
                anc={[0.5, 0]}
            />
            <g-rect
                loc={imgLoc.value}
                fill
                fillStyle="gray"
                cursor="pointer"
                zIndex={0}
            />
            <Thumbnail
                hidden={!props.data}
                loc={imgLoc.value}
                padStyle="gray"
                floorId={floorId.value}
                area={previewArea.value}
                heroLoc={
                    props.data
                        ? { x: props.data.heroX, y: props.data.heroY }
                        : void 0
                }
                maps={props.maps}
                renderer={props.renderer}
                size={(w.value - 4) / MAP_WIDTH}
                zIndex={5}
                noevent
            />
            <g-rect
                loc={imgLoc.value}
                stroke
                strokeStyle={strokeStyle.value}
                lineWidth={lineWidth.value}
                lineJoin="miter"
                zIndex={10}
                noevent
            />
            <text
                text={statusText.value}
                fillStyle="yellow"
                font={statusFont}
                loc={[w.value / 2, h.value - SAVE_ITEM_DOWN]}
                anc={[0.5, 0]}
            />
            <text
                text={timeText.value}
                fillStyle="yellow"
                font={statusFont}
                loc={[w.value / 2, h.value - SAVE_ITEM_DOWN + 12]}
                anc={[0.5, 0]}
            />
        </container>
    );
}, saveBtnProps);

export const Save = defineComponent<ISaveProps, SaveEmits, keyof SaveEmits>(
    (props, { emit }) => {
        const font = Font.defaults({ size: 18 });
        const pageFont = Font.defaults({ size: 14 });

        /** 当前页上被选中的存档的posIndex */
        const selected = ref(0);
        const now = ref(0);
        const inDelete = ref(false);
        const favoriteSet = ref<Set<number>>(new Set());
        const noteMap = ref<Record<string, string>>({});
        const pageRef = ref<PageExpose>();

        const saveData: Record<number, ISavePreviewData | null> =
            shallowReactive({});
        const previewMaps = markRaw(new MapState(props.state));
        const refCache = new Map<string, Map<number, Uint32Array>>();
        let previewVersion = 0;

        const [loc, width, height] = lwh(props);

        const grid = computed<IGridLayoutData>(() =>
            adjustGrid(
                width.value,
                height.value - SAVE_DOWN_PAD,
                SAVE_ITEM_SIZE,
                SAVE_ITEM_HEIGHT,
                SAVE_INTERVAL
            )
        );

        const contentLoc = computed<ElementLocator>(() => {
            const cx = width.value / 2;
            const cy = (height.value - SAVE_DOWN_PAD) / 2;
            return [cx, cy, grid.value.width, grid.value.height];
        });

        const deleteLoc = computed<ElementLocator>(() => {
            const pad = (width.value - grid.value.width) / 2;
            return [pad, height.value - 13];
        });

        const favLoc = computed<ElementLocator>(() => {
            const pad = (width.value - grid.value.width) / 2;
            return [pad + 86, height.value - 13];
        });

        const noteLoc = computed<ElementLocator>(() => {
            const pad = (width.value - grid.value.width) / 2;
            return [pad + 138, height.value - 13];
        });

        const exitLoc = computed<ElementLocator>(() => {
            const pad = (width.value - grid.value.width) / 2;
            const right = width.value - pad;
            return [right, height.value - 13];
        });

        const persistSaveMeta = () => {
            const payload: ISaveMetaStore = {
                favorites: [...favoriteSet.value],
                notes: { ...noteMap.value }
            };
            void props.state.save.setGlobal(GLOBAL_SAVE_META_KEY, payload);
        };

        //#region 数据信息

        /**
         * 获取存档在当前页的序号，范围为 0 到 pageCap-1。
         */
        const getPosIndex = (index: number) => {
            if (index === -1) return 0;
            return (index % (grid.value.count - 1)) + 1;
        };

        /**
         * 获取存档的总序号，自动存档为 -1，其余存档从 0 开始，用于数据交互。
         */
        const getIndex = (posIndex: number, page: number) => {
            if (posIndex === 0) return -1;
            return page * (grid.value.count - 1) + posIndex - 1;
        };

        /** 构建预览地图 */
        const buildPreview = (
            posIndex: number,
            saveRead: ISaveRead<ReadonlyMap<string, unknown>> | null
        ): ISavePreviewData | null => {
            if (!saveRead) return null;
            const heroSave = saveRead.data.get(
                '@system/hero'
            ) as IHeroStateSave<IHeroAttr>;
            const mapSave = saveRead.data.get('@system/maps') as IMapStoreSave;
            const metaSave = saveRead.data.get(
                '@system/metadata'
            ) as ICoreStateSaveMetadata;
            if (!heroSave || !mapSave || !metaSave) return null;
            const realFloorId = heroSave.location.floorId;
            const previewFloorId = `__save_preview_${previewVersion}_${posIndex}`;
            if (isNil(realFloorId)) return null;
            const raw = props.state.mapStore.getMap(realFloorId);
            if (!raw) return null;
            const gameMap = previewMaps.fromRaw({
                ...raw,
                floorId: previewFloorId
            });
            if (!gameMap) return null;

            // 地图需要设置参考地图才可以读取存档
            const refMap = refCache.getOrInsertComputed(realFloorId, () => {
                const map = new Map<number, Uint32Array>();
                for (const [z, arr] of Object.entries(raw.map)) {
                    map.set(Number(z), new Uint32Array(arr));
                }
                return map;
            });
            gameMap.compareWith(refMap);

            const floorSave = mapSave?.floors.get(realFloorId);
            if (floorSave) {
                gameMap.loadState(floorSave, saveRead.compression);
            }

            return {
                previewFloorId,
                hero: heroSave.attribute.values,
                heroX: heroSave.location.x,
                heroY: heroSave.location.y,
                time: metaSave.date.getTime()
            };
        };

        const updateDataList = async (page: number) => {
            const promises: Promise<ISaveRead<
                ReadonlyMap<string, unknown>
            > | null>[] = [];
            for (let i = 0; i < grid.value.count; i++) {
                const index = getIndex(i, page);
                promises.push(props.state.save.load(index));
            }
            const before = page;
            const data = await Promise.all(promises);
            if (now.value !== before) return;
            previewVersion++;
            previewMaps.clear();
            props.state.replaySystem.disable();
            data.forEach((v, i) => {
                saveData[i] = buildPreview(i, v);
            });
            props.state.replaySystem.revert();
        };

        onMounted(async () => {
            const meta =
                await props.state.save.getGlobal<ISaveMetaStore>(
                    GLOBAL_SAVE_META_KEY
                );
            if (meta) {
                favoriteSet.value = new Set(meta.favorites ?? []);
                noteMap.value = { ...(meta.notes ?? {}) };
            }
            const lastSlot = await props.state.save.getLastSlot();
            selected.value = getPosIndex(lastSlot);
            const targetPage =
                lastSlot >= 0
                    ? Math.floor(lastSlot / Math.max(1, grid.value.count - 1))
                    : 0;
            if (targetPage !== now.value && pageRef.value) {
                pageRef.value.changePage(targetPage);
            } else {
                updateDataList(now.value);
            }
        });

        //#region 逻辑操作

        const exist = (index: number) => {
            return saveData[index] !== null;
        };

        const deleteData = (index: number) => {
            saveData[index] = null;
        };

        const emitSave = async (index: number) => {
            const posIndex = getPosIndex(index);
            if (inDelete.value) {
                const confirm = await getConfirm(
                    props.controller,
                    `确认要删除存档 ${index + 1}？`,
                    [HALF_WIDTH, HALF_HEIGHT, POP_BOX_WIDTH, HALF_HEIGHT],
                    [0.5, 0.5],
                    { winskin: 'winskin.png' }
                );
                if (confirm) {
                    emit('delete', index, exist(posIndex));
                    if (index !== -1 && exist(posIndex)) {
                        deleteData(posIndex);
                    }
                }
            } else {
                emit('emit', index, exist(posIndex));
            }
            selected.value = posIndex;
        };

        const toggleDelete = () => {
            inDelete.value = !inDelete.value;
        };

        const toggleFavoriteSelected = () => {
            const index = getIndex(selected.value, now.value);
            if (index < 0) return;
            const next = new Set(favoriteSet.value);
            if (next.has(index)) {
                next.delete(index);
                props.state.emitTip(`已取消收藏存档 ${index + 1}`);
            } else {
                next.add(index);
                props.state.emitTip(`已收藏存档 ${index + 1}`);
            }
            favoriteSet.value = next;
            persistSaveMeta();
        };

        const editNoteSelected = async () => {
            const index = getIndex(selected.value, now.value);
            if (index < 0) return;
            const keyStr = String(index);
            const currentNote = noteMap.value[keyStr] ?? '';
            const input = await getInput(
                props.controller,
                `编辑存档 ${index + 1} 笔记（留空清除）：`,
                [HALF_WIDTH, HALF_HEIGHT],
                POP_BOX_WIDTH,
                { input: { value: currentNote } }
            );
            const next = { ...noteMap.value };
            const trimmed = input.trim();
            if (trimmed) {
                next[keyStr] = trimmed;
            } else {
                delete next[keyStr];
            }
            noteMap.value = next;
            persistSaveMeta();
        };

        const exit = () => {
            emit('exit');
            props.controller.close(props.instance);
        };

        // #region 按键实现

        const key = useKey(props.state.hotkey.system)!;
        key.implement('@common/confirm', () => {
            emitSave(getIndex(selected.value, now.value));
        });
        key.implement('@common/exit', exit);
        key.implement('@ui/save', () => {
            if (props.mode === SaveMode.Save) exit();
        });
        key.implement('@ui/load', () => {
            if (props.mode === SaveMode.Load) exit();
        });
        key.implement('@ui/save-page-prev', () => {
            pageRef.value?.movePage(-1);
        });
        key.implement('@ui/save-page-next', () => {
            pageRef.value?.movePage(1);
        });
        key.implement('@ui/save-page-prev-10', () => {
            pageRef.value?.movePage(-10);
        });
        key.implement('@ui/save-page-next-10', () => {
            pageRef.value?.movePage(10);
        });
        key.implement('@ui/save-up', () => {
            if (!pageRef.value) return;
            const cols = grid.value.cols;
            const count = grid.value.count;
            if (selected.value >= cols) {
                selected.value -= cols;
            } else {
                if (now.value === 0) {
                    selected.value = 0;
                } else {
                    const selectedCol = selected.value % cols;
                    selected.value = count - (cols - selectedCol);
                    pageRef.value?.movePage(-1);
                }
            }
        });
        key.implement('@ui/save-down', () => {
            const cols = grid.value.cols;
            const count = grid.value.count;
            if (selected.value < count - cols) {
                selected.value += cols;
            } else {
                const selectedCol = selected.value % cols;
                selected.value = selectedCol;
                pageRef.value?.movePage(1);
            }
        });
        key.implement('@ui/save-left', () => {
            if (!pageRef.value) return;
            const count = grid.value.count;
            if (selected.value > 0) {
                selected.value--;
            } else {
                if (now.value > 0) {
                    selected.value = Math.max(0, count - 1);
                    pageRef.value?.movePage(-1);
                }
            }
        });
        key.implement('@ui/save-right', () => {
            const count = grid.value.count;
            if (selected.value < count - 1) {
                selected.value++;
            } else {
                selected.value = 0;
                pageRef.value?.movePage(1);
            }
        });

        //#region 事件监听

        // todo: 按住快速切换页码

        const wheel = (ev: IWheelEvent) => {
            const delta = Math.sign(ev.wheelY);
            if (ev.ctrlKey) {
                pageRef.value?.movePage(delta * 10);
            } else {
                pageRef.value?.movePage(delta);
            }
        };

        return () => (
            <container loc={loc.value}>
                <Page
                    ref={pageRef}
                    loc={[0, 0, width.value, height.value - 10]}
                    pages={SAVE_PAGES}
                    font={pageFont}
                    v-model:page={now.value}
                    onWheel={wheel}
                    onPageChange={updateDataList}
                >
                    {(page: number) => (
                        <container loc={contentLoc.value} anc={[0.5, 0.5]}>
                            {grid.value.locs.map((v, i) => {
                                const index = getIndex(i, page);
                                return (
                                    <SaveItem
                                        key={index}
                                        loc={v}
                                        index={index}
                                        selected={selected.value === i}
                                        inDelete={inDelete.value}
                                        favorite={favoriteSet.value.has(index)}
                                        note={noteMap.value[String(index)]}
                                        data={saveData[i]}
                                        maps={previewMaps}
                                        renderer={props.state.expandMapRenderer}
                                        onClick={() => emitSave(index)}
                                        onEnter={() => (selected.value = i)}
                                    />
                                );
                            })}
                        </container>
                    )}
                </Page>
                <text
                    text="删除模式"
                    loc={deleteLoc.value}
                    anc={[0, 1]}
                    font={font}
                    zIndex={10}
                    fillStyle={inDelete.value ? 'red' : 'white'}
                    onClick={toggleDelete}
                    cursor="pointer"
                />
                <text
                    text="收藏"
                    loc={favLoc.value}
                    anc={[0, 1]}
                    font={font}
                    zIndex={10}
                    fillStyle={
                        favoriteSet.value.has(
                            getIndex(selected.value, now.value)
                        )
                            ? 'gold'
                            : 'white'
                    }
                    onClick={toggleFavoriteSelected}
                    cursor="pointer"
                />
                <text
                    text="笔记"
                    loc={noteLoc.value}
                    anc={[0, 1]}
                    font={font}
                    zIndex={10}
                    fillStyle="white"
                    onClick={() => void editNoteSelected()}
                    cursor="pointer"
                />
                <text
                    text="返回游戏"
                    loc={exitLoc.value}
                    anc={[1, 1]}
                    font={font}
                    zIndex={10}
                    onClick={exit}
                    cursor="pointer"
                />
            </container>
        );
    },
    saveProps
);

export const SaveUI = new GameUI('save', Save);

export interface SaveValidation {
    readonly valid: boolean;
    readonly message: string;
}

export type SaveValidationFunction = (
    index: number,
    exist: boolean
) => SaveValidation;

interface ISelectSaveResult {
    /** 选中的存档索引 */
    readonly index: number;
    /** 当前客户端状态对象 */
    readonly state: IClientBase;
}

/**
 * 打开存读档界面并让用户选择一个存档。如果用户手动关闭了存档界面，返回 -2，否则返回用户选择的存档索引。
 * 自动存档的索引为 -1，其余存档从 0 开始计数。参数参考 {@link ISaveProps}，事件不可自定义。
 * @param controller 在哪个控制器上打开
 * @param loc 存读档界面的坐标
 * @param mode 存档界面的模式，包括 `SaveMode.Save` 和 `SaveMode.Load` 两种模式
 * @param validate 自定义验证函数，对于不符合验证规则的会提示无法选择
 * @param props 传递给存读档界面的参数
 * @returns 选择的存档索引
 */
function selectSaveInternal(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    mode: SaveMode,
    validate?: SaveValidationFunction,
    props?: ISaveProps
): Promise<ISelectSaveResult> {
    const validateDelete = (index: number, exist: boolean): SaveValidation => {
        if (index === -1) {
            return { message: '不能删除自动存档！', valid: false };
        } else {
            return { message: '无法删除该存档！', valid: exist };
        }
    };

    const { promise, resolve } = Promise.withResolvers<ISelectSaveResult>();

    const instance = controller.open(SaveUI, {
        loc,
        ...props,
        mode,
        onEmit: (index: number, exist: boolean) => {
            // TODO: 现在只能通过这种方式获取 state，能不能有其他更合理方式？
            const pb = controller.createPropsBase(instance);
            if (!validate) {
                controller.close(instance);
                resolve({ index, state: pb.state });
                return;
            }
            const validation = validate(index, exist);
            if (validation.valid) {
                controller.close(instance);
                resolve({ index, state: pb.state });
            } else {
                pb.state.emitTip(validation.message);
            }
        },
        onDelete: (index: number, exist: boolean) => {
            const pb = controller.createPropsBase(instance);
            const validation = validateDelete(index, exist);
            if (validation.valid) {
                pb.state.save.deleteSave(index);
                pb.state.emitTip('删除存档成功！');
            } else {
                pb.state.emitTip(validation.message);
            }
        },
        onExit: () => {
            const pb = controller.createPropsBase(instance);
            resolve({ index: -2, state: pb.state });
        }
    });

    return promise;
}

/**
 * 打开存读档界面并让用户选择一个存档。如果用户手动关闭了存档界面，返回 -2，否则返回用户选择的存档索引。
 * 自动存档的索引为 -1，其余存档从 0 开始计数。参数参考 {@link ISaveProps}，事件不可自定义。
 *
 * 使用示例：
 * ```ts
 * const index = await selectSave(props.controller, [0, 0, 416, 416]);
 * if (index === -2) {
 *   // 如果用户未选择存档，而是关闭了存档。
 * } else if (index === 0) {
 *   // 用户选择了自动存档。
 * } else {
 *   // 用户选择了一个存档。
 * }
 * ```
 * @param controller 在哪个控制器上打开
 * @param loc 存读档界面的坐标
 * @param mode 存档界面的模式，包括 `SaveMode.Save` 和 `SaveMode.Load` 两种模式
 * @param validate 自定义验证函数，对于不符合验证规则的会提示无法选择
 * @param props 传递给存读档界面的参数
 * @returns 选择的存档索引
 */
export function selectSave(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    mode: SaveMode,
    validate?: SaveValidationFunction,
    props?: ISaveProps
) {
    return selectSaveInternal(controller, loc, mode, validate, props).then(
        result => result.index
    );
}

/**
 * 判断当前游戏状态是否禁止手动存档
 * @param state 客户端基础状态对象
 */
export function isSaveForbidden(state: IClientBase): boolean {
    return Boolean(state.flags.getFieldValueDefaults('forbidSave', false));
}

/**
 * 打开存档界面并在指定位置存档。如果用户手动关闭了存档界面，返回 -2，否则返回用户选择的存档索引。
 * 自动存档的索引为 -1，其余存档从 0 开始计数。参数参考 {@link ISaveProps}，事件不可自定义。
 * @param controller 在哪个控制器上打开
 * @param loc 存读档界面的坐标
 * @param props 传递给存读档界面的参数
 * @returns 选择的存档索引
 */
export async function saveSave(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    props?: ISaveProps,
    ignoreForbid: boolean = false
) {
    const validate = (index: number): SaveValidation => {
        if (index === -1) {
            return { message: '不能存档至自动存档！', valid: false };
        } else {
            return { message: '', valid: true };
        }
    };
    const { index, state } = await selectSaveInternal(
        controller,
        loc,
        SaveMode.Save,
        validate,
        props
    );
    if (index === -2) {
        state.soundPlayer.play('cancel.opus');
        return false;
    }
    if (!ignoreForbid && isSaveForbidden(state)) {
        state.soundPlayer.play('error.opus');
        state.emitTip('当前禁止存档！');
        return false;
    }
    await state.save.save(index, state);
    state.soundPlayer.play('save.opus');
    state.emitTip('存档成功！');
    return true;
}

/**
 * 将读取到的存档完整应用到当前客户端运行态：
 * 先中止进行中的事件、清理弹窗队列与临时动画/画面特效，再兜底清理旧存档中缺失的可存档渲染模块，最后执行全量 loadState。
 * @param state 客户端基础状态对象
 * @param saveRead 读取到的存档内容与压缩等级
 */
export async function applySaveToState(
    state: IClientBase,
    saveRead: ISaveRead<ReadonlyMap<string, unknown>>
): Promise<void> {
    await state.eventSystem.abortAll();
    clearTextboxQueue(state);
    state.animationManager.stopAll();
    state.heroRenderer.stopAnimate();

    if ('getClientPlugin' in state) {
        const core = state as IClientCore;
        const mainClient = core.getClientPlugin<IMainClientPlugin>(
            MAIN_CLIENT_PLUGIN_ID
        );
        mainClient?.plugin.screenEffect.reset();
        mainClient?.plugin.viewportController.reset();
        if (!saveRead.data.has('image-overlay')) {
            mainClient?.plugin.imageOverlay.reset();
        }
        if (!saveRead.data.has('weather')) {
            core.weather.clearWeather();
        }
    }
    if (!saveRead.data.has('hero-render')) {
        state.heroRenderer.setAlpha(1);
        state.heroRenderer.setVisible(true);
        state.heroRenderer.setIcon('');
        state.heroRenderer.removeAllFollowers();
    }

    state.loadState(saveRead.data, saveRead.compression);
}

/**
 * 打开读档界面并读取指定存档。如果用户手动关闭了存档界面，返回 -2，否则返回用户选择的存档索引。
 * 自动存档的索引为 -1，其余存档从 0 开始计数。参数参考 {@link ISaveProps}，事件不可自定义。
 * @param controller 在哪个控制器上打开
 * @param loc 存读档界面的坐标
 * @param props 传递给存读档界面的参数
 * @returns 选择的存档索引
 */
export async function saveLoad(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    props?: ISaveProps
) {
    const validate = (_: number, exist: boolean): SaveValidation => {
        return { message: '无效的存档！', valid: exist };
    };
    const { index, state } = await selectSaveInternal(
        controller,
        loc,
        SaveMode.Load,
        validate,
        props
    );
    if (index === -2) {
        state.soundPlayer.play('cancel.opus');
        return false;
    }
    const data = await state.save.load(index);
    if (!data) {
        state.soundPlayer.play('error.opus');
        return false;
    }
    await state.save.setLastSlot(index);
    await applySaveToState(state, data);
    state.soundPlayer.play('load.opus');
    state.emitTip('读档成功！');
    return true;
}

/**
 * 打开存读档界面并让用户选择一个存档，同时要求存档必须存在。如果用户手动关闭了存档界面，返回 -2，否则返回用户选择的存档索引。
 * 自动存档的索引为 -1，其余存档从 0 开始计数。参数参考 {@link ISaveProps}，事件不可自定义。
 * @param controller 在哪个控制器上打开
 * @param loc 存读档界面的坐标
 * @param props 传递给存读档界面的参数
 * @returns 选择的存档索引
 */
export async function selectExistSave(
    controller: IUIController<IGameUIPropsBase>,
    loc: ElementLocator,
    props?: ISaveProps
) {
    const validate = (_: number, exist: boolean): SaveValidation => {
        return { message: '无效的存档！', valid: exist };
    };
    const index = await selectSave(
        controller,
        loc,
        SaveMode.Load,
        validate,
        props
    );
    return index;
}
