import { IEditorFileSystem } from '@motajs/editor-core';
import {
    BlockRegistry,
    CheckboxParam,
    CustomParam,
    DividerParam,
    EVENT_NEUTRAL_VERSION,
    EventBlockTone,
    EventCustomParamRenderer,
    IEventBlockNode,
    IEventBlockPack,
    IEventBlockSchema,
    IEventEditorCapabilities,
    IEventSetPort,
    IEventSetRecord,
    IEventTranslateResult,
    IEventTranslator,
    IEventTriggerOption,
    INeutralEvent,
    InputParam,
    MultiLineCodeParam,
    SubBlockParam,
    TextParam
} from '@motajs/editor-impl/event';
import { IPointSelectOpener } from '@motajs/editor-impl/react';
import {
    parseTableText,
    serializeTableText,
    SYSTEM_PREFIX_END_MARKER
} from '@motajs/editor-impl/shared';
import {
    buildCommandBlockSchemas,
    COMMAND_SPEC_BY_NAME,
    COMMAND_SPEC_BY_TYPE,
    ICommandFieldSpec,
    ITemplateCommandSpec
} from './eventCommands';

//#region 常量与类型

export const TEMPLATE_EVENTS_DIR = 'public/content/events';
export const TEMPLATE_EVENTS_LIST_PATH = 'public/content/events/.list.jsonc';

const DEFAULT_EVENT_GROUP_PREFIX = `// Type: packages-user/data-common/src/event/types.ts GameEventGroupRaw\n${SYSTEM_PREFIX_END_MARKER}\n`;
const EXPR_TAG_PREFIX = '$expr:';

const STMT_EXPRESSION = 0;
const STMT_CALL = 1;
const STMT_RETURN = 2;
const STMT_IF = 3;
const STMT_SWITCH = 4;
const STMT_LOOP = 5;
const STMT_BREAK = 6;
const STMT_CONTINUE = 7;
const STMT_EXIT = 9;

interface IRawEventRecord {
    readonly trigger?: string | number;
    readonly statements: readonly unknown[];
}

export const TEMPLATE_EVENT_TRIGGERS: readonly IEventTriggerOption[] = [
    { id: 'None', label: '无触发器 (None)' },
    { id: 'OnTouch', label: '触碰图块 (OnTouch)' },
    { id: 'OnEnter', label: '进入图块 (OnEnter)' },
    { id: 'OnLeave', label: '离开图块 (OnLeave)' },
    { id: 'OnBeforeBattle', label: '战斗前 (OnBeforeBattle)' },
    { id: 'OnAfterBattle', label: '战斗后 (OnAfterBattle)' },
    { id: 'OnBeforeOpenDoor', label: '开门前 (OnBeforeOpenDoor)' },
    { id: 'OnAfterOpenDoor', label: '开门后 (OnAfterOpenDoor)' },
    { id: 'OnAfterGetItem', label: '拾取道具后 (OnAfterGetItem)' },
    { id: 'OnBeforeChangeFloor', label: '切层前 (OnBeforeChangeFloor)' },
    { id: 'OnAfterChangeFloor', label: '切层后 (OnAfterChangeFloor)' }
];

const TRIGGER_NUM_TO_NAME: readonly string[] = TEMPLATE_EVENT_TRIGGERS.map(
    item => item.id
);

//#endregion

//#region 辅助函数

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeTriggerName(trigger: unknown): string {
    if (typeof trigger === 'string' && trigger.length > 0) return trigger;
    if (
        typeof trigger === 'number' &&
        Number.isInteger(trigger) &&
        trigger >= 0 &&
        trigger < TRIGGER_NUM_TO_NAME.length
    ) {
        return TRIGGER_NUM_TO_NAME[trigger];
    }
    return 'None';
}

function encodeValueText(value: unknown): string {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    if (isPlainRecord(value) && typeof value.$expr === 'string') {
        return `${EXPR_TAG_PREFIX}${value.$expr}`;
    }
    return JSON.stringify(value);
}

function decodeValueText(text: unknown): unknown {
    if (typeof text !== 'string') return text;
    if (text.startsWith(EXPR_TAG_PREFIX)) {
        return { $expr: text.slice(EXPR_TAG_PREFIX.length) };
    }
    return text;
}

function decodeNumericOrExpr(text: unknown): unknown {
    if (typeof text === 'number') return text;
    if (typeof text !== 'string') return 0;
    const trimmed = text.trim();
    if (trimmed.startsWith(EXPR_TAG_PREFIX)) {
        return { $expr: trimmed.slice(EXPR_TAG_PREFIX.length) };
    }
    const parsed = Number(trimmed);
    return trimmed.length > 0 && Number.isFinite(parsed) ? parsed : trimmed;
}

function decodeScalarOrExpr(text: unknown): unknown {
    if (typeof text !== 'string') return text;
    const trimmed = text.trim();
    if (trimmed.startsWith(EXPR_TAG_PREFIX)) {
        return { $expr: trimmed.slice(EXPR_TAG_PREFIX.length) };
    }
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    if (trimmed === 'null') return null;
    if (trimmed.length > 0 && !Number.isNaN(Number(trimmed))) {
        return Number(trimmed);
    }
    if (
        (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
        (trimmed.startsWith('{') && trimmed.endsWith('}'))
    ) {
        const parsed = parseTableText(trimmed).value;
        if (parsed !== undefined) return parsed;
    }
    return text;
}

function decodeTileOrExpr(text: unknown): unknown {
    if (typeof text === 'number') return text;
    if (typeof text !== 'string') return '';
    const trimmed = text.trim();
    if (trimmed.startsWith(EXPR_TAG_PREFIX)) {
        return { $expr: trimmed.slice(EXPR_TAG_PREFIX.length) };
    }
    if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
    return trimmed;
}

function decodeJsonOrExpr(text: unknown): unknown {
    if (typeof text !== 'string') return text;
    const trimmed = text.trim();
    if (trimmed.length === 0) return undefined;
    if (trimmed.startsWith(EXPR_TAG_PREFIX)) {
        return { $expr: trimmed.slice(EXPR_TAG_PREFIX.length) };
    }
    const parsed = parseTableText(trimmed).value;
    return parsed !== undefined ? parsed : trimmed;
}

function decodeOptionalSelect(
    field: ICommandFieldSpec,
    text: unknown
): unknown {
    if (typeof text !== 'string') return text;
    const trimmed = text.trim();
    if (trimmed.length === 0) return field.required ? '' : undefined;
    if (trimmed.startsWith(EXPR_TAG_PREFIX)) {
        return { $expr: trimmed.slice(EXPR_TAG_PREFIX.length) };
    }
    if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
    return trimmed;
}

function isFiniteCoord(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function getFieldKeys(field: ICommandFieldSpec): readonly string[] {
    if (field.kind === 'point') {
        return [field.xKey ?? 'x', field.yKey ?? 'y'];
    }
    if (field.kind === 'floorPoint' || field.kind === 'floorTarget') {
        return [
            field.xKey ?? 'x',
            field.yKey ?? 'y',
            field.floorKey ?? 'floorId'
        ];
    }
    if (field.kind === 'enemyPatch') {
        return ['attr', 'add', 'special'];
    }
    return [field.key];
}

function encodeFieldFromParams(
    field: ICommandFieldSpec,
    params: Record<string, unknown>
): unknown {
    if (field.kind === 'enemyPatch') {
        const result: Record<string, unknown> = {};
        if (params.attr !== undefined) result.attr = params.attr;
        if (params.add !== undefined) result.add = params.add;
        if (params.special !== undefined) result.special = params.special;
        return Object.keys(result).length > 0 ? result : undefined;
    }
    if (field.kind === 'point' || field.kind === 'floorPoint') {
        const x = params[field.xKey ?? 'x'];
        const y = params[field.yKey ?? 'y'];
        if (!isFiniteCoord(x) || !isFiniteCoord(y)) {
            return field.required ? [0, 0] : undefined;
        }
        if (field.kind === 'floorPoint') {
            const floorId = params[field.floorKey ?? 'floorId'];
            if (typeof floorId === 'string' && floorId.length > 0) {
                return [x, y, floorId];
            }
        }
        return [x, y];
    }
    if (field.kind === 'floorTarget') {
        const floorId = params[field.floorKey ?? 'floorId'];
        const x = params[field.xKey ?? 'x'];
        const y = params[field.yKey ?? 'y'];
        const result: Record<string, unknown> = {};
        if (typeof floorId === 'string' && floorId.length > 0) {
            result.floorId = floorId;
        }
        if (isFiniteCoord(x) && isFiniteCoord(y)) {
            result.x = x;
            result.y = y;
        }
        if (Object.keys(result).length === 0) {
            return field.floorRequired ? { floorId: '' } : undefined;
        }
        return result;
    }
    return encodeFieldToParam(field, params[field.key]);
}

function decodeParamIntoOutput(
    field: ICommandFieldSpec,
    rawParam: unknown,
    outParams: Record<string, unknown>
): void {
    if (field.kind === 'enemyPatch') {
        if (isPlainRecord(rawParam)) {
            if (rawParam.attr !== undefined) outParams.attr = rawParam.attr;
            if (rawParam.add !== undefined) outParams.add = rawParam.add;
            if (rawParam.special !== undefined) {
                outParams.special = rawParam.special;
            }
        }
        return;
    }
    if (field.kind === 'point' || field.kind === 'floorPoint') {
        const xKey = field.xKey ?? 'x';
        const yKey = field.yKey ?? 'y';
        const floorKey = field.floorKey ?? 'floorId';
        if (
            Array.isArray(rawParam) &&
            rawParam.length >= 2 &&
            isFiniteCoord(rawParam[0]) &&
            isFiniteCoord(rawParam[1])
        ) {
            outParams[xKey] = rawParam[0];
            outParams[yKey] = rawParam[1];
            if (
                field.kind === 'floorPoint' &&
                typeof rawParam[2] === 'string' &&
                rawParam[2].length > 0
            ) {
                outParams[floorKey] = rawParam[2];
            }
        } else if (field.required) {
            outParams[xKey] = 0;
            outParams[yKey] = 0;
        }
        return;
    }
    if (field.kind === 'floorTarget') {
        const xKey = field.xKey ?? 'x';
        const yKey = field.yKey ?? 'y';
        const floorKey = field.floorKey ?? 'floorId';
        if (isPlainRecord(rawParam)) {
            const floorId =
                typeof rawParam.floorId === 'string'
                    ? rawParam.floorId.trim()
                    : '';
            if (floorId.length > 0 || field.floorRequired) {
                outParams[floorKey] = floorId;
            }
            if (isFiniteCoord(rawParam.x) && isFiniteCoord(rawParam.y)) {
                outParams[xKey] = rawParam.x;
                outParams[yKey] = rawParam.y;
            }
        } else if (field.floorRequired) {
            outParams[floorKey] = '';
        }
        return;
    }
    const decoded = decodeParamToField(field, rawParam);
    if (decoded !== undefined) {
        outParams[field.key] = decoded;
    }
}

function encodeFieldToParam(field: ICommandFieldSpec, value: unknown): unknown {
    switch (field.kind) {
        case 'boolFalse':
        case 'boolRequired':
            return Boolean(value);
        case 'boolTrue':
            return value === undefined ? true : Boolean(value);
        case 'json':
        case 'jsonLine':
        case 'moveSteps':
        case 'choicesList':
        case 'eventList':
            if (value === undefined) return '';
            if (isPlainRecord(value) && typeof value.$expr === 'string') {
                return `${EXPR_TAG_PREFIX}${value.$expr}`;
            }
            return JSON.stringify(value);
        default:
            return encodeValueText(value);
    }
}

function decodeParamToField(
    field: ICommandFieldSpec,
    rawParam: unknown
): unknown {
    switch (field.kind) {
        case 'boolFalse':
            return rawParam === true ? true : undefined;
        case 'boolTrue':
            return rawParam === false ? false : undefined;
        case 'boolRequired':
            return Boolean(rawParam);
        case 'number': {
            const text = typeof rawParam === 'string' ? rawParam.trim() : '';
            if (text.length === 0) return field.required ? 0 : undefined;
            return decodeNumericOrExpr(text);
        }
        case 'tile':
        case 'enemy':
        case 'item':
        case 'equipSlot':
        case 'idOrNum': {
            const text = typeof rawParam === 'string' ? rawParam.trim() : '';
            if (text.length === 0) return field.required ? '' : undefined;
            return decodeTileOrExpr(text);
        }
        case 'select':
            return decodeOptionalSelect(field, rawParam);
        case 'value':
        case 'exprValue': {
            const text = typeof rawParam === 'string' ? rawParam : '';
            if (text.trim().length === 0)
                return field.required ? '' : undefined;
            return decodeScalarOrExpr(text);
        }
        case 'json':
        case 'jsonLine':
        case 'moveSteps':
        case 'choicesList':
        case 'eventList': {
            const decoded = decodeJsonOrExpr(rawParam);
            if (decoded === undefined && field.required) return [];
            return decoded;
        }
        case 'code':
        case 'multiline':
        case 'typedTarget':
        case 'floor':
        case 'layer':
        case 'bgm':
        case 'sound':
        case 'image':
        case 'animation':
        case 'font':
        case 'shop':
        case 'heroIcon':
        case 'floorField':
        case 'string': {
            const text = typeof rawParam === 'string' ? rawParam : '';
            if (text.length === 0) return field.required ? '' : undefined;
            return decodeValueText(text);
        }
        case 'point':
        case 'floorPoint':
        case 'floorTarget':
        case 'enemyPatch':
            return undefined;
    }
}

function readSubBlocks(value: unknown): readonly IEventBlockNode[] {
    if (!Array.isArray(value)) return [];
    return value.filter(
        (item): item is IEventBlockNode =>
            isPlainRecord(item) && typeof item.type === 'string'
    );
}

function buildUnknownNode(raw: unknown): IEventBlockNode {
    return {
        type: 'unknown',
        params: [],
        raw
    };
}

function canMapToCommandSpec(
    spec: ITemplateCommandSpec,
    params: Record<string, unknown>,
    rawAsync: unknown
): boolean {
    const specKeys = new Set<string>();
    for (const field of spec.fields) {
        for (const key of getFieldKeys(field)) {
            specKeys.add(key);
        }
        if (field.kind === 'point' || field.kind === 'floorPoint') {
            const xVal = params[field.xKey ?? 'x'];
            const yVal = params[field.yKey ?? 'y'];
            const hasX = xVal !== undefined;
            const hasY = yVal !== undefined;
            if (hasX !== hasY) return false;
            if (hasX && (!isFiniteCoord(xVal) || !isFiniteCoord(yVal))) {
                return false;
            }
            if (field.kind === 'floorPoint') {
                const floorVal = params[field.floorKey ?? 'floorId'];
                if (floorVal !== undefined) {
                    if (typeof floorVal !== 'string' || !hasX) return false;
                }
            }
        } else if (field.kind === 'floorTarget') {
            const xVal = params[field.xKey ?? 'x'];
            const yVal = params[field.yKey ?? 'y'];
            const floorVal = params[field.floorKey ?? 'floorId'];
            const hasX = xVal !== undefined;
            const hasY = yVal !== undefined;
            if (hasX !== hasY) return false;
            if (hasX && (!isFiniteCoord(xVal) || !isFiniteCoord(yVal))) {
                return false;
            }
            if (floorVal !== undefined && typeof floorVal !== 'string') {
                return false;
            }
        }
    }
    for (const key of Object.keys(params)) {
        if (!specKeys.has(key)) return false;
    }
    const wantAsync = spec.stmtAsync === true;
    const hasAsync = rawAsync === true;
    if (wantAsync !== hasAsync) return false;
    return true;
}

//#endregion

//#region 样板积木包

/**
 * 创建精简基础积木包（移除无引擎语义的 data.variable / data.text，并为条件与返回值接入类型化表达式控件）
 */
export function createTemplateBasePack(): IEventBlockPack {
    const blocks: IEventBlockSchema[] = [
        {
            type: 'control.if',
            label: '条件',
            description: '根据条件执行「那么 / 否则」两组子块',
            category: '流程',
            tone: EventBlockTone.Control,
            params: [
                new CustomParam({
                    widget: 'exprValue',
                    width: 380,
                    defaultValue: '',
                    placeholder: '条件表达式或固定值'
                }),
                new SubBlockParam({ label: '那么' }),
                new SubBlockParam({ label: '否则' })
            ]
        },
        {
            type: 'control.loop',
            label: '循环',
            description:
                '重复执行循环体直到条件不再成立（可设置标签供跳出循环指定）',
            category: '流程',
            tone: EventBlockTone.Control,
            params: [
                new CustomParam({
                    widget: 'exprValue',
                    width: 380,
                    defaultValue: '',
                    placeholder: '循环条件表达式'
                }),
                new TextParam('循环标签'),
                new InputParam({
                    width: 120,
                    defaultValue: '',
                    placeholder: '可选，供跳出指定'
                }),
                new SubBlockParam({ label: '循环体' })
            ]
        },
        {
            type: 'control.return',
            label: '返回值',
            description: '结束当前事件并返回一个值',
            category: '流程',
            tone: EventBlockTone.Return,
            params: [
                new CustomParam({
                    widget: 'exprValue',
                    width: 344,
                    defaultValue: '',
                    placeholder: '返回值或表达式'
                })
            ]
        },
        {
            type: 'comment.note',
            label: '注释',
            description: '写一段不会执行的说明',
            category: '注释',
            tone: EventBlockTone.Comment,
            params: [
                new InputParam({
                    width: 280,
                    defaultValue: '',
                    placeholder: '输入说明文字（不会执行）'
                })
            ]
        },
        {
            type: 'comment.foldMarker',
            label: '折叠标记',
            description: '把子块收进可折叠的标记，名称只给人看',
            category: '注释',
            tone: EventBlockTone.Comment,
            params: [
                new TextParam('放入子块的内容可折叠'),
                new DividerParam({ marginLeft: 8, marginRight: 8 }),
                new TextParam('折叠标记名称'),
                new InputParam({
                    width: 180,
                    defaultValue: '',
                    placeholder: '分组名称'
                }),
                new SubBlockParam()
            ]
        }
    ];
    return {
        id: 'builtin:event-generic',
        version: 2,
        blocks
    };
}

/**
 * 创建样板引擎专用积木包（内建指令 + 流程/语句补充块 + 通用调用兜底块）
 */
export function createTemplateEventPack(): IEventBlockPack {
    const flowBlocks: IEventBlockSchema[] = [
        {
            type: 'mota.switch',
            label: '多分支选择 (switch)',
            description: '按匹配表达式依次检查多个分支',
            category: '流程',
            tone: EventBlockTone.Control,
            params: [
                new TextParam('匹配'),
                new CustomParam({
                    widget: 'exprValue',
                    width: 360,
                    defaultValue: '',
                    placeholder: '待匹配值或表达式'
                }),
                new SubBlockParam({ label: '分支列表 (switchCase)' }),
                new SubBlockParam({ label: '默认否则' })
            ]
        },
        {
            type: 'mota.switchCase',
            label: '选择分支 (case)',
            description: '配合多分支选择使用的单个匹配条件分支',
            category: '流程',
            tone: EventBlockTone.Control,
            params: [
                new TextParam('当等于'),
                new CustomParam({
                    widget: 'exprValue',
                    width: 344,
                    defaultValue: '',
                    placeholder: '分支匹配值'
                }),
                new SubBlockParam({ label: '执行' })
            ]
        },
        {
            type: 'mota.expression',
            label: '执行表达式',
            description: '执行一条 $expr 表达式语句',
            category: '流程',
            tone: EventBlockTone.Call,
            params: [
                new TextParam('表达式'),
                new CustomParam({
                    widget: 'exprValue',
                    width: 380,
                    defaultValue: '',
                    placeholder: '选择或输入表达式'
                }),
                new TextParam('后台异步'),
                new CheckboxParam({ defaultValue: false })
            ]
        },
        {
            type: 'mota.break',
            label: '跳出循环 (break)',
            description:
                '跳出当前循环，或填写外层循环的「循环标签」直接跳出外层循环',
            category: '流程',
            tone: EventBlockTone.Control,
            params: [
                new TextParam('目标循环标签'),
                new InputParam({
                    width: 128,
                    defaultValue: '',
                    placeholder: '留空=当前循环'
                })
            ]
        },
        {
            type: 'mota.continue',
            label: '继续循环 (continue)',
            description: '直接进入下一次循环迭代',
            category: '流程',
            tone: EventBlockTone.Control,
            params: []
        },
        {
            type: 'mota.stmtExit',
            label: '立即结束事件 (exit)',
            description: '直接中止整个事件执行',
            category: '流程',
            tone: EventBlockTone.Return,
            params: []
        },
        {
            type: 'mota.call',
            label: '通用调用指令',
            description: '调用自定义指令或携带扩展参数的 JSON 指令',
            category: '调用',
            tone: EventBlockTone.Call,
            params: [
                new TextParam('指令'),
                new InputParam({
                    width: 120,
                    defaultValue: '',
                    placeholder: '指令函数名'
                }),
                new TextParam('后台异步'),
                new CheckboxParam({ defaultValue: true }),
                new TextParam('内建指令'),
                new CheckboxParam({ defaultValue: true }),
                new MultiLineCodeParam({
                    defaultValue: '{}',
                    maxLines: 4,
                    placeholder: 'JSON 参数对象'
                })
            ]
        }
    ];

    const blocks: IEventBlockSchema[] = [
        ...buildCommandBlockSchemas(),
        ...flowBlocks
    ];

    return {
        id: 'template:mota-events',
        version: 2,
        blocks
    };
}

//#endregion

//#region 双向翻译器

function buildNestedIfBlock(
    branches: readonly Record<string, unknown>[],
    startIndex: number,
    otherwise: readonly unknown[]
): IEventBlockNode {
    const branch = branches[startIndex];
    const condition = encodeValueText(branch.condition);
    const thenBlocks = Array.isArray(branch.body)
        ? branch.body.map(statementToBlock)
        : [];
    const elseBlocks =
        startIndex + 1 < branches.length
            ? [buildNestedIfBlock(branches, startIndex + 1, otherwise)]
            : otherwise.map(statementToBlock);
    return {
        type: 'control.if',
        params: [condition, thenBlocks, elseBlocks]
    };
}

function callStatementToBlock(raw: Record<string, unknown>): IEventBlockNode {
    const fn = typeof raw.functionName === 'string' ? raw.functionName : '';
    const params = isPlainRecord(raw.parameters) ? raw.parameters : {};
    const builtIn = raw.builtIn !== false;
    const spec = builtIn ? COMMAND_SPEC_BY_NAME.get(fn) : undefined;

    if (
        spec !== undefined &&
        raw.save !== true &&
        canMapToCommandSpec(spec, params, raw.async)
    ) {
        const encoded = spec.fields.map(field =>
            encodeFieldFromParams(field, params)
        );
        return {
            type: `mota.${spec.name}`,
            params: encoded
        };
    }

    return {
        type: 'mota.call',
        params: [
            fn,
            Boolean(raw.async),
            builtIn,
            JSON.stringify(params, null, 2)
        ]
    };
}

function statementToBlock(raw: unknown): IEventBlockNode {
    if (!isPlainRecord(raw)) return buildUnknownNode(raw);

    if (raw.type === STMT_CALL) {
        return callStatementToBlock(raw);
    }

    if (raw.type === STMT_EXPRESSION) {
        return {
            type: 'mota.expression',
            params: [encodeValueText(raw.expression), Boolean(raw.async)]
        };
    }

    if (raw.type === STMT_IF) {
        const rawBranches = Array.isArray(raw.branches) ? raw.branches : [];
        const branches = rawBranches.filter(isPlainRecord);
        if (branches.length > 0 && branches.length === rawBranches.length) {
            const otherwise = Array.isArray(raw.otherwise) ? raw.otherwise : [];
            return buildNestedIfBlock(branches, 0, otherwise);
        }
        return buildUnknownNode(raw);
    }

    if (raw.type === STMT_SWITCH) {
        const rawBranches = Array.isArray(raw.branches) ? raw.branches : [];
        const branches = rawBranches.filter(isPlainRecord);
        if (branches.length === rawBranches.length) {
            const caseNodes: IEventBlockNode[] = branches.map(branch => ({
                type: 'mota.switchCase',
                params: [
                    encodeValueText(branch.condition),
                    Array.isArray(branch.body)
                        ? branch.body.map(statementToBlock)
                        : []
                ]
            }));
            const otherwise = Array.isArray(raw.otherwise)
                ? raw.otherwise.map(statementToBlock)
                : [];
            return {
                type: 'mota.switch',
                params: [encodeValueText(raw.pattern), caseNodes, otherwise]
            };
        }
        return buildUnknownNode(raw);
    }

    if (raw.type === STMT_LOOP) {
        if (
            raw.initializer === undefined &&
            raw.iterator === undefined &&
            raw.skipInitialCheck !== true
        ) {
            const label = typeof raw.label === 'string' ? raw.label : '';
            return {
                type: 'control.loop',
                params: [
                    encodeValueText(raw.condition),
                    label,
                    Array.isArray(raw.body)
                        ? raw.body.map(statementToBlock)
                        : []
                ]
            };
        }
        return buildUnknownNode(raw);
    }

    if (raw.type === STMT_RETURN) {
        return {
            type: 'control.return',
            params: [encodeValueText(raw.value)]
        };
    }

    if (raw.type === STMT_BREAK) {
        return {
            type: 'mota.break',
            params: [typeof raw.label === 'string' ? raw.label : '']
        };
    }
    if (raw.type === STMT_CONTINUE) {
        return { type: 'mota.continue', params: [] };
    }
    if (raw.type === STMT_EXIT) {
        return { type: 'mota.stmtExit', params: [] };
    }

    return buildUnknownNode(raw);
}

function commandBlockToStatement(
    spec: ITemplateCommandSpec,
    params: readonly unknown[]
): Record<string, unknown> {
    const outParams: Record<string, unknown> = {};
    for (let i = 0; i < spec.fields.length; i++) {
        decodeParamIntoOutput(spec.fields[i], params[i], outParams);
    }
    const stmt: Record<string, unknown> = {
        type: STMT_CALL,
        functionName: spec.name,
        builtIn: true
    };
    if (spec.stmtAsync === true) {
        stmt.async = true;
    }
    stmt.parameters = outParams;
    return stmt;
}

function flattenIfBlock(node: IEventBlockNode): Record<string, unknown> {
    const branches: { condition: unknown; body: unknown[] }[] = [];
    let current: IEventBlockNode | null = node;
    let otherwise: unknown[] = [];

    while (current !== null) {
        const p = current.params;
        const thenBlocks = readSubBlocks(p[1]).map(blockToStatement);
        const elseNodes = readSubBlocks(p[2]);
        branches.push({
            condition: decodeValueText(p[0] ?? ''),
            body: thenBlocks
        });
        if (elseNodes.length === 1 && elseNodes[0].type === 'control.if') {
            current = elseNodes[0];
        } else {
            otherwise = elseNodes.map(blockToStatement);
            current = null;
        }
    }

    const result: Record<string, unknown> = {
        type: STMT_IF,
        branches
    };
    if (otherwise.length > 0) {
        result.otherwise = otherwise;
    }
    return result;
}

function blockToStatement(node: IEventBlockNode): unknown {
    if (node.raw !== undefined) return node.raw;

    const spec = COMMAND_SPEC_BY_TYPE.get(node.type);
    if (spec !== undefined) {
        return commandBlockToStatement(spec, node.params);
    }

    const p = node.params;

    if (node.type === 'mota.call') {
        const fn = typeof p[0] === 'string' ? p[0] : '';
        const isAsync = Boolean(p[1]);
        const builtIn = p[2] !== false;
        const rawJson = typeof p[3] === 'string' ? p[3] : '{}';
        const parsed = parseTableText(rawJson).value;
        const parameters = isPlainRecord(parsed) ? parsed : {};
        const stmt: Record<string, unknown> = {
            type: STMT_CALL,
            functionName: fn,
            builtIn
        };
        if (isAsync) stmt.async = true;
        stmt.parameters = parameters;
        return stmt;
    }

    if (node.type === 'mota.expression') {
        const stmt: Record<string, unknown> = {
            type: STMT_EXPRESSION,
            expression: decodeValueText(p[0] ?? '')
        };
        if (p[1] === true) stmt.async = true;
        return stmt;
    }

    if (node.type === 'control.if') {
        return flattenIfBlock(node);
    }

    if (node.type === 'mota.switch') {
        const caseNodes = readSubBlocks(p[1]);
        const branches = caseNodes
            .filter(item => item.type === 'mota.switchCase')
            .map(item => ({
                condition: decodeScalarOrExpr(item.params[0] ?? ''),
                body: readSubBlocks(item.params[1]).map(blockToStatement)
            }));
        const otherwise = readSubBlocks(p[2]).map(blockToStatement);
        const result: Record<string, unknown> = {
            type: STMT_SWITCH,
            pattern: decodeValueText(p[0] ?? ''),
            branches
        };
        if (otherwise.length > 0) result.otherwise = otherwise;
        return result;
    }

    if (node.type === 'control.loop') {
        const label = typeof p[1] === 'string' ? p[1].trim() : '';
        const stmt: Record<string, unknown> = {
            type: STMT_LOOP,
            condition: decodeValueText(p[0] ?? ''),
            body: readSubBlocks(p[2]).map(blockToStatement)
        };
        if (label.length > 0) stmt.label = label;
        return stmt;
    }

    if (node.type === 'control.return') {
        const rawVal = typeof p[0] === 'string' ? p[0].trim() : '';
        return rawVal.length > 0
            ? { type: STMT_RETURN, value: decodeNumericOrExpr(rawVal) }
            : { type: STMT_RETURN };
    }

    if (node.type === 'mota.break') {
        const label = typeof p[0] === 'string' ? p[0].trim() : '';
        return label.length > 0
            ? { type: STMT_BREAK, label }
            : { type: STMT_BREAK };
    }
    if (node.type === 'mota.continue') return { type: STMT_CONTINUE };
    if (node.type === 'mota.stmtExit') return { type: STMT_EXIT };

    return {
        type: STMT_CALL,
        functionName: node.type,
        builtIn: false,
        parameters: { params: node.params }
    };
}

/**
 * 创建样板事件双向翻译器（IRawGameEvent <-> INeutralEvent）
 */
export function createTemplateEventTranslator(): IEventTranslator {
    return {
        toNeutral(
            record: IEventSetRecord
        ): IEventTranslateResult<INeutralEvent> {
            const raw = record.data;
            if (!isPlainRecord(raw)) {
                return {
                    ok: false,
                    diagnostics: [
                        {
                            code: 'TEMPLATE_EVENT_INVALID',
                            message: '事件数据不是合法对象'
                        }
                    ],
                    value: undefined
                };
            }

            const statements = Array.isArray(raw.statements)
                ? raw.statements
                : [];
            return {
                ok: true,
                diagnostics: [],
                value: {
                    version: EVENT_NEUTRAL_VERSION,
                    trigger: normalizeTriggerName(
                        raw.trigger ?? record.trigger
                    ),
                    blocks: statements.map(statementToBlock)
                }
            };
        },

        toReal(neutral: INeutralEvent): IEventTranslateResult<unknown> {
            const raw: IRawEventRecord = {
                trigger: normalizeTriggerName(neutral.trigger),
                statements: neutral.blocks.map(blockToStatement)
            };
            return { ok: true, diagnostics: [], value: raw };
        }
    };
}

//#endregion

//#region 磁盘事件集端口

interface ILoadedEventGroup {
    readonly groupName: string;
    readonly filePath: string;
    readonly prefix: string;
    readonly events: Record<string, unknown>;
}

async function readEventGroupNames(fs: IEditorFileSystem): Promise<string[]> {
    const text = await fs.readFile(TEMPLATE_EVENTS_LIST_PATH).catch(() => null);
    if (text === null) return ['common'];

    const parsed = parseTableText(text).value;
    if (!Array.isArray(parsed)) return ['common'];

    return parsed.filter(
        (item): item is string => typeof item === 'string' && item.length > 0
    );
}

async function readEventGroupFile(
    fs: IEditorFileSystem,
    groupName: string
): Promise<ILoadedEventGroup> {
    const filePath = `${TEMPLATE_EVENTS_DIR}/${groupName}.jsonc`;
    const text = await fs.readFile(filePath).catch(() => null);
    if (text === null) {
        return {
            groupName,
            filePath,
            prefix: DEFAULT_EVENT_GROUP_PREFIX,
            events: {}
        };
    }

    const parsed = parseTableText(text);
    const prefix =
        parsed.prefix.length > 0 ? parsed.prefix : DEFAULT_EVENT_GROUP_PREFIX;
    const events = isPlainRecord(parsed.value) ? { ...parsed.value } : {};
    return { groupName, filePath, prefix, events };
}

function resolveTargetGroupName(
    eventId: string,
    knownGroups: readonly string[]
): string {
    const colonIndex = eventId.indexOf(':');
    if (colonIndex > 0) {
        const prefix = eventId.slice(0, colonIndex);
        if (knownGroups.includes(prefix)) return prefix;
    }
    return knownGroups.includes('common')
        ? 'common'
        : (knownGroups[0] ?? 'common');
}

/**
 * 创建面向 `public/content/events/*.jsonc` 的事件集端口
 * @param fs 编辑器文件系统
 */
export function createTemplateEventPort(fs: IEditorFileSystem): IEventSetPort {
    const ownerMap = new Map<string, string>();

    const loadAllGroups = async (): Promise<ILoadedEventGroup[]> => {
        const names = await readEventGroupNames(fs);
        const groups = await Promise.all(
            names.map(name => readEventGroupFile(fs, name))
        );
        ownerMap.clear();
        for (const group of groups) {
            for (const eventId of Object.keys(group.events)) {
                ownerMap.set(eventId, group.groupName);
            }
        }
        return groups;
    };

    const ensureGroupInList = async (groupName: string): Promise<void> => {
        const names = await readEventGroupNames(fs);
        if (names.includes(groupName)) return;
        const text = await fs
            .readFile(TEMPLATE_EVENTS_LIST_PATH)
            .catch(() => null);
        const prefix = text !== null ? parseTableText(text).prefix : '';
        await fs.makeDirectory(TEMPLATE_EVENTS_DIR);
        await fs.writeFile(
            TEMPLATE_EVENTS_LIST_PATH,
            serializeTableText([...names, groupName], prefix)
        );
    };

    return {
        async list(): Promise<readonly IEventSetRecord[]> {
            const groups = await loadAllGroups();
            const records: IEventSetRecord[] = [];
            for (const group of groups) {
                const isMapGroup = group.groupName !== 'common';
                for (const eventId of Object.keys(group.events)) {
                    const raw = group.events[eventId];
                    const trigger = isPlainRecord(raw)
                        ? normalizeTriggerName(raw.trigger)
                        : 'None';
                    records.push({
                        id: eventId,
                        trigger,
                        data: raw,
                        ...(isMapGroup
                            ? { group: group.groupName, defaultCollapsed: true }
                            : {})
                    });
                }
            }
            return records;
        },

        async read(id: string): Promise<IEventSetRecord | null> {
            const groups = await loadAllGroups();
            for (const group of groups) {
                if (Object.prototype.hasOwnProperty.call(group.events, id)) {
                    const raw = group.events[id];
                    const trigger = isPlainRecord(raw)
                        ? normalizeTriggerName(raw.trigger)
                        : 'None';
                    return { id, trigger, data: raw };
                }
            }
            return null;
        },

        async write(record: IEventSetRecord): Promise<void> {
            const groupNames = await readEventGroupNames(fs);
            const groupName =
                ownerMap.get(record.id) ??
                resolveTargetGroupName(record.id, groupNames);
            const group = await readEventGroupFile(fs, groupName);
            group.events[record.id] = record.data;
            ownerMap.set(record.id, groupName);
            await fs.makeDirectory(TEMPLATE_EVENTS_DIR);
            await ensureGroupInList(groupName);
            await fs.writeFile(
                group.filePath,
                serializeTableText(group.events, group.prefix)
            );
        },

        async create(record: IEventSetRecord): Promise<void> {
            const groupNames = await readEventGroupNames(fs);
            const colonIndex = record.id.indexOf(':');
            const explicitPrefix =
                colonIndex > 0 ? record.id.slice(0, colonIndex) : null;
            const groupName =
                explicitPrefix !== null
                    ? explicitPrefix
                    : resolveTargetGroupName(record.id, groupNames);
            const group = await readEventGroupFile(fs, groupName);
            group.events[record.id] = record.data;
            ownerMap.set(record.id, groupName);
            await fs.makeDirectory(TEMPLATE_EVENTS_DIR);
            await ensureGroupInList(groupName);
            await fs.writeFile(
                group.filePath,
                serializeTableText(group.events, group.prefix)
            );
        },

        async remove(id: string): Promise<void> {
            let groupName = ownerMap.get(id);
            if (groupName === undefined) {
                await loadAllGroups();
                groupName = ownerMap.get(id);
            }
            if (groupName === undefined) return;

            const group = await readEventGroupFile(fs, groupName);
            delete group.events[id];
            ownerMap.delete(id);
            await fs.writeFile(
                group.filePath,
                serializeTableText(group.events, group.prefix)
            );
        }
    };
}

export interface ITemplateEventCapabilitiesOptions {
    /** 宿主地图坐标选点能力 */
    readonly pointSelect?: IPointSelectOpener;
    /** 宿主自定义参数控件渲染器 */
    readonly renderCustomParam?: EventCustomParamRenderer;
}

/**
 * 组装样板事件编辑器完整能力包
 * @param fs 编辑器文件系统
 * @param options 可选宿主扩展能力（地图选点、自定义参数控件）
 */
export function createTemplateEventCapabilities(
    fs: IEditorFileSystem,
    options?: ITemplateEventCapabilitiesOptions
): IEventEditorCapabilities {
    const registry = new BlockRegistry();
    registry.registerPack(createTemplateBasePack());
    registry.registerPack(createTemplateEventPack());

    return {
        registry,
        eventSet: createTemplateEventPort(fs),
        translator: createTemplateEventTranslator(),
        triggers: TEMPLATE_EVENT_TRIGGERS,
        copy: {
            copyText: (text: string) => navigator.clipboard.writeText(text)
        },
        ...(options?.pointSelect ? { pointSelect: options.pointSelect } : {}),
        ...(options?.renderCustomParam
            ? { renderCustomParam: options.renderCustomParam }
            : {})
    };
}

//#endregion
