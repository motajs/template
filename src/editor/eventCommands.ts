import {
    CheckboxParam,
    CodeParam,
    CustomParam,
    EventBlockTone,
    IEventBlockParam,
    IEventBlockSchema,
    InputParam,
    LineBreakParam,
    MultiLineCodeParam,
    MultiLineInputParam,
    PointParam,
    SelectParam,
    TextParam
} from '@motajs/editor-impl/event';

//#region 声明式指令规格类型

export type CommandFieldKind =
    | 'string'
    | 'idOrNum'
    | 'multiline'
    | 'number'
    | 'tile'
    | 'enemy'
    | 'item'
    | 'floor'
    | 'layer'
    | 'bgm'
    | 'sound'
    | 'image'
    | 'animation'
    | 'font'
    | 'shop'
    | 'heroIcon'
    | 'equipSlot'
    | 'floorField'
    | 'boolFalse'
    | 'boolTrue'
    | 'boolRequired'
    | 'select'
    | 'value'
    | 'typedTarget'
    | 'exprValue'
    | 'moveSteps'
    | 'choicesList'
    | 'enemyPatch'
    | 'eventList'
    | 'point'
    | 'floorPoint'
    | 'floorTarget'
    | 'jsonLine'
    | 'json'
    | 'code';

export interface ISelectItem {
    readonly value: string;
    readonly label: string;
}

export interface ICommandFieldSpec {
    /** 写入 parameters 对象的属性名（复合坐标字段作为内部标识） */
    readonly key: string;
    /** 积木内联提示标签 */
    readonly label: string;
    /** 参数类型与序列化策略 */
    readonly kind: CommandFieldKind;
    /** 是否必填（必填字段即便为空也输出，可选字段为空时省略） */
    readonly required?: boolean;
    /** 输入控件宽度 */
    readonly width?: number;
    /** 多行输入框最大行数 */
    readonly maxRows?: number;
    /** 缺省字符串值 */
    readonly defaultValue?: string;
    /** 占位符提示文本 */
    readonly placeholder?: string;
    /** 是否在该字段前显式换行分隔 */
    readonly lineBreakBefore?: boolean;
    /** 复合坐标字段对应的 X 键名（默认 'x'） */
    readonly xKey?: string;
    /** 复合坐标字段对应的 Y 键名（默认 'y'） */
    readonly yKey?: string;
    /** 复合坐标字段对应的楼层键名（默认 'floorId'） */
    readonly floorKey?: string;
    /** floorTarget 字段是否要求必填 floorId */
    readonly floorRequired?: boolean;
    /** select 候选项 */
    readonly options?: readonly ISelectItem[];
}

export interface ITemplateCommandSpec {
    /** BuiltInFunction.name */
    readonly name: string;
    /** 积木中文名 */
    readonly label: string;
    /** 积木说明 */
    readonly description: string;
    /** 所属调色板分类 */
    readonly category: string;
    /** 积木色板 */
    readonly tone: EventBlockTone;
    /** CallStatement.async 默认值（await 异步指令） */
    readonly stmtAsync?: boolean;
    /** 参数字段列表 */
    readonly fields: readonly ICommandFieldSpec[];
}

//#endregion

//#region 常用枚举候选项

const FACE_OPTIONS: readonly ISelectItem[] = [
    { value: '', label: '不指定' },
    { value: 'up', label: '上' },
    { value: 'down', label: '下' },
    { value: 'left', label: '左' },
    { value: 'right', label: '右' }
];

const FACE_REQUIRED_OPTIONS: readonly ISelectItem[] = [
    { value: 'up', label: '上' },
    { value: 'down', label: '下' },
    { value: 'left', label: '左' },
    { value: 'right', label: '右' }
];

const STAIR_OPTIONS: readonly ISelectItem[] = [
    { value: '', label: '按坐标/自动' },
    { value: 'upFloor', label: '上楼梯' },
    { value: 'downFloor', label: '下楼梯' }
];

const SET_VALUE_OP_OPTIONS: readonly ISelectItem[] = [
    { value: '=', label: '赋值' },
    { value: '+=', label: '加' },
    { value: '-=', label: '减' },
    { value: '*=', label: '乘' },
    { value: '/=', label: '除' },
    { value: '%=', label: '取模' }
];

const WEATHER_OPTIONS: readonly ISelectItem[] = [
    { value: '', label: '关闭天气' },
    { value: 'rain', label: '雨' },
    { value: 'snow', label: '雪' },
    { value: 'fog', label: '雾' },
    { value: 'cloud', label: '云' },
    { value: 'sun', label: '晴' }
];

const VOLUME_TARGET_OPTIONS: readonly ISelectItem[] = [
    { value: '', label: '全部 (默认)' },
    { value: '0', label: '全部' },
    { value: '1', label: '仅 BGM' },
    { value: '2', label: '仅音效' }
];

const VIBRATE_DIR_OPTIONS: readonly ISelectItem[] = [
    { value: '', label: '双向 (默认)' },
    { value: '0', label: '双向' },
    { value: '1', label: '水平' },
    { value: '2', label: '竖直' }
];

const TRIGGER_NUM_OPTIONS: readonly ISelectItem[] = [
    { value: '', label: '默认 OnTouch' },
    { value: '0', label: '无触发器' },
    { value: '1', label: '触碰图块' },
    { value: '2', label: '进入图块' },
    { value: '3', label: '离开图块' },
    { value: '4', label: '战斗前' },
    { value: '5', label: '战斗后' },
    { value: '6', label: '开门前' },
    { value: '7', label: '开门后' },
    { value: '8', label: '拾取道具后' },
    { value: '9', label: '切层前' },
    { value: '10', label: '切层后' }
];

const ANIM_TARGET_OPTIONS: readonly ISelectItem[] = [
    { value: '', label: '默认地图坐标' },
    { value: '0', label: '跟随勇士' },
    { value: '1', label: '地图坐标' },
    { value: '2', label: '屏幕层' }
];

function staticSelect(
    options: readonly ISelectItem[],
    width: number,
    defaultValue: string,
    placeholder?: string
): SelectParam {
    return new SelectParam({
        width,
        defaultValue,
        placeholder,
        options: () => [...options]
    });
}

//#endregion

//#region 97 条内建指令全量规格表

const DIALOGUE_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'text',
        label: '显示对话',
        description: '弹出对话框显示一段文本',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            {
                key: 'title',
                label: '标题',
                kind: 'string',
                width: 112,
                placeholder: '角色名/标题'
            },
            {
                key: 'icon',
                label: '头像',
                kind: 'tile',
                width: 148,
                placeholder: '选择头像图块'
            },
            {
                key: 'code',
                label: '文本框编号',
                kind: 'number',
                width: 56,
                placeholder: '0'
            },
            { key: 'hideBackground', label: '隐藏暗幕', kind: 'boolTrue' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'loc',
                label: '位置尺寸',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[x,y,w,h]',
                lineBreakBefore: true
            },
            {
                key: 'anc',
                label: '锚点',
                kind: 'jsonLine',
                width: 96,
                placeholder: '[0.5,0.5]'
            },
            {
                key: 'bubble',
                label: '气泡目标',
                kind: 'jsonLine',
                width: 108,
                placeholder: '[x,y] 或坐标'
            },
            {
                key: 'text',
                label: '正文',
                kind: 'multiline',
                required: true,
                maxRows: 4,
                placeholder: '输入对话正文，支持换行与富文本标签',
                lineBreakBefore: true
            }
        ]
    },
    {
        name: 'autoText',
        label: '自动关闭对话',
        description: '打字结束后自动关闭的对话框',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            {
                key: 'title',
                label: '标题',
                kind: 'string',
                width: 112,
                placeholder: '角色名/标题'
            },
            {
                key: 'icon',
                label: '头像',
                kind: 'tile',
                width: 148,
                placeholder: '选择头像图块'
            },
            {
                key: 'time',
                label: '停留ms',
                kind: 'number',
                width: 70,
                placeholder: '1500'
            },
            {
                key: 'code',
                label: '文本框编号',
                kind: 'number',
                width: 56,
                placeholder: '0'
            },
            { key: 'hideBackground', label: '隐藏暗幕', kind: 'boolTrue' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'loc',
                label: '位置尺寸',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[x,y,w,h]',
                lineBreakBefore: true
            },
            {
                key: 'anc',
                label: '锚点',
                kind: 'jsonLine',
                width: 96,
                placeholder: '[0.5,0.5]'
            },
            {
                key: 'bubble',
                label: '气泡目标',
                kind: 'jsonLine',
                width: 108,
                placeholder: '[x,y] 或坐标'
            },
            {
                key: 'text',
                label: '正文',
                kind: 'multiline',
                required: true,
                maxRows: 4,
                placeholder: '输入自动关闭对话正文',
                lineBreakBefore: true
            }
        ]
    },
    {
        name: 'tip',
        label: '顶部提示',
        description: '在画面顶部显示提示条',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        fields: [
            {
                key: 'text',
                label: '文本',
                kind: 'string',
                required: true,
                width: 240
            },
            { key: 'icon', label: '图标', kind: 'tile', width: 148 }
        ]
    },
    {
        name: 'setText',
        label: '设置对话样式',
        description: '设置默认对话框样式或重置',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        fields: [
            { key: 'reset', label: '重置默认', kind: 'boolFalse' },
            { key: 'winskin', label: '窗口皮肤', kind: 'image', width: 136 },
            { key: 'background', label: '背景色', kind: 'string', width: 110 },
            { key: 'border', label: '边框色', kind: 'string', width: 100 },
            { key: 'color', label: '文字色', kind: 'string', width: 90 },
            { key: 'titleColor', label: '标题色', kind: 'string', width: 90 },
            {
                key: 'font',
                label: '字体',
                kind: 'font',
                width: 136,
                lineBreakBefore: true
            },
            { key: 'fontSize', label: '字号', kind: 'number', width: 56 },
            {
                key: 'titleFontSize',
                label: '标题字号',
                kind: 'number',
                width: 56
            },
            { key: 'lineHeight', label: '行高', kind: 'number', width: 56 },
            { key: 'interval', label: '打字间隔ms', kind: 'number', width: 64 },
            { key: 'bold', label: '粗体', kind: 'boolFalse' },
            { key: 'italic', label: '斜体', kind: 'boolFalse' }
        ]
    },
    {
        name: 'moveTextBox',
        label: '移动文本框',
        description: '平滑或立即移动指定编号文本框',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            {
                key: 'code',
                label: '文本框编号',
                kind: 'number',
                required: true,
                width: 60,
                defaultValue: '0'
            },
            { key: 'time', label: '时长ms', kind: 'number', width: 70 },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'loc',
                label: '目标位置',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[x,y,w,h]'
            },
            {
                key: 'anc',
                label: '锚点',
                kind: 'jsonLine',
                width: 96,
                placeholder: '[0.5,0.5]'
            },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    },
    {
        name: 'clearTextBox',
        label: '清除文本框',
        description: '关闭指定编号或全部事件文本框',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        fields: [
            {
                key: 'code',
                label: '文本框编号(空=全清)',
                kind: 'number',
                width: 70
            }
        ]
    },
    {
        name: 'scrollText',
        label: '滚动字幕',
        description: '全屏自下而上滚动显示长文本',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            { key: 'speed', label: '滚动速度px/s', kind: 'number', width: 70 },
            { key: 'pad', label: '底部起始留白', kind: 'number', width: 70 },
            {
                key: 'text',
                label: '正文',
                kind: 'multiline',
                required: true,
                maxRows: 4,
                placeholder: '输入滚动字幕正文',
                lineBreakBefore: true
            }
        ]
    },
    {
        name: 'choices',
        label: '选项列表',
        description: '弹出多项选择菜单',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            { key: 'title', label: '标题', kind: 'string', width: 110 },
            { key: 'text', label: '提示文案', kind: 'string', width: 180 },
            {
                key: 'selected',
                label: '默认选中索引',
                kind: 'number',
                width: 56
            },
            { key: 'timeout', label: '超时ms', kind: 'number', width: 70 },
            {
                key: 'flagKey',
                label: '结果写入变量',
                kind: 'string',
                width: 100
            },
            {
                key: 'choices',
                label: '选项',
                kind: 'choicesList',
                required: true,
                width: 280,
                defaultValue: '[]',
                lineBreakBefore: true
            }
        ]
    },
    {
        name: 'confirm',
        label: '确认框',
        description: '弹出是/否确认对话框',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            {
                key: 'text',
                label: '确认提示',
                kind: 'string',
                required: true,
                width: 220
            },
            { key: 'defaultYes', label: '默认选确定', kind: 'boolFalse' },
            { key: 'yesText', label: '确定文案', kind: 'string', width: 80 },
            { key: 'noText', label: '取消文案', kind: 'string', width: 80 },
            {
                key: 'flagKey',
                label: '结果写入变量',
                kind: 'string',
                width: 100
            }
        ]
    },
    {
        name: 'input',
        label: '文本输入',
        description: '弹出输入框读取玩家输入',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            {
                key: 'text',
                label: '输入提示',
                kind: 'string',
                required: true,
                width: 220
            },
            {
                key: 'placeholder',
                label: '占位提示',
                kind: 'string',
                width: 120
            },
            { key: 'defaultValue', label: '默认值', kind: 'string', width: 90 },
            {
                key: 'flagKey',
                label: '结果写入变量',
                kind: 'string',
                width: 100
            }
        ]
    },
    {
        name: 'input2',
        label: '文本输入(兼容)',
        description: '兼容旧样板的文本输入指令',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            {
                key: 'text',
                label: '输入提示',
                kind: 'string',
                required: true,
                width: 220
            },
            {
                key: 'placeholder',
                label: '占位提示',
                kind: 'string',
                width: 120
            },
            { key: 'defaultValue', label: '默认值', kind: 'string', width: 90 },
            {
                key: 'flagKey',
                label: '结果写入变量',
                kind: 'string',
                width: 100
            }
        ]
    },
    {
        name: 'wait',
        label: '等待用户操作',
        description: '等待一次点击或按键输入',
        category: '对话与交互',
        tone: EventBlockTone.Text,
        stmtAsync: true,
        fields: [
            { key: 'timeout', label: '超时ms', kind: 'number', width: 70 },
            { key: 'writeFlags', label: '记录输入到变量', kind: 'boolTrue' }
        ]
    }
];

const MAP_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'setBlock',
        label: '设置图块',
        description: '在指定坐标放置图块',
        category: '地图与门',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'tile',
                label: '图块',
                kind: 'tile',
                required: true,
                width: 164,
                placeholder: '选择图块'
            },
            {
                key: 'layer',
                label: '图层',
                kind: 'layer',
                width: 120,
                placeholder: '默认事件层'
            }
        ]
    },
    {
        name: 'animateSetBlock',
        label: '渐变设置图块',
        description: '带渐变动画在指定坐标放置图块',
        category: '地图与门',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'tile',
                label: '图块',
                kind: 'tile',
                required: true,
                width: 164,
                placeholder: '选择图块'
            },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            {
                key: 'layer',
                label: '图层',
                kind: 'layer',
                width: 120,
                placeholder: '默认事件层'
            },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'setBgFgBlock',
        label: '设置背景/前景图块',
        description: '在指定背景或前景层放置图块',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'layer',
                label: '图层',
                kind: 'layer',
                required: true,
                width: 120,
                defaultValue: 'bg',
                placeholder: '选择图层'
            },
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'tile',
                label: '图块',
                kind: 'tile',
                required: true,
                width: 164,
                placeholder: '选择图块'
            }
        ]
    },
    {
        name: 'moveBlock',
        label: '移动图块',
        description: '按步骤移动地图上的图块',
        category: '地图与门',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '起点',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'steps',
                label: '移动路径',
                kind: 'moveSteps',
                required: true,
                width: 240,
                defaultValue: '[]'
            },
            {
                key: 'time',
                label: '每步耗时ms',
                kind: 'number',
                width: 64,
                lineBreakBefore: true
            },
            { key: 'keepEvent', label: '带走图块事件', kind: 'boolFalse' },
            { key: 'keep', label: '终点保留图块', kind: 'boolTrue' },
            { key: 'safe', label: '仅安全格落脚', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'jumpBlock',
        label: '跳跃图块',
        description: '令图块从起点跳跃到终点',
        category: '地图与门',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_from',
                label: '起点',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '选择起点'
            },
            {
                key: '_to',
                label: '终点',
                kind: 'point',
                required: true,
                width: 112,
                xKey: 'toX',
                yKey: 'toY',
                placeholder: '选择终点'
            },
            {
                key: 'time',
                label: '时长ms',
                kind: 'number',
                width: 64,
                lineBreakBefore: true
            },
            { key: 'rel', label: '相对起点偏移', kind: 'boolFalse' },
            { key: 'keepEvent', label: '带走图块事件', kind: 'boolFalse' },
            { key: 'keep', label: '终点保留图块', kind: 'boolTrue' },
            { key: 'safe', label: '仅安全格落脚', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'removeBlock',
        label: '移除图块',
        description: '移除指定坐标的图块（可选清除点事件）',
        category: '地图与门',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            { key: 'clearEvent', label: '清除点事件', kind: 'boolFalse' },
            { key: 'dynamic', label: '含动态图块', kind: 'boolFalse' },
            {
                key: 'layer',
                label: '图层',
                kind: 'layer',
                width: 120,
                placeholder: '默认事件层'
            }
        ]
    },
    {
        name: 'replaceBlock',
        label: '批量替换图块',
        description: '把整层指定源图块替换为目标图块',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'from',
                label: '源图块',
                kind: 'tile',
                required: true,
                width: 156
            },
            {
                key: 'to',
                label: '目标图块',
                kind: 'tile',
                required: true,
                width: 156
            },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 },
            { key: 'layer', label: '图层', kind: 'layer', width: 120 }
        ]
    },
    {
        name: 'turnBlock',
        label: '旋转图块朝向',
        description: '改变指定坐标图块的朝向',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'direction',
                label: '朝向',
                kind: 'select',
                required: true,
                width: 96,
                defaultValue: 'down',
                options: FACE_REQUIRED_OPTIONS
            }
        ]
    },
    {
        name: 'openDoor',
        label: '开门',
        description: '打开指定坐标的门',
        category: '地图与门',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '门位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            { key: 'needKey', label: '消耗钥匙', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'closeDoor',
        label: '关门',
        description: '在指定坐标关上一扇门',
        category: '地图与门',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '门位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'tile',
                label: '门图块',
                kind: 'tile',
                required: true,
                width: 164
            },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'setBlockOpacity',
        label: '设置图块透明度',
        description: '调整指定坐标图块的不透明度(0~1)',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'opacity',
                label: '不透明度',
                kind: 'number',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            { key: 'layer', label: '图层', kind: 'layer', width: 120 }
        ]
    },
    {
        name: 'show',
        label: '显示图块',
        description: '显示被隐藏的图块',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            { key: 'layer', label: '图层', kind: 'layer', width: 120 }
        ]
    },
    {
        name: 'hide',
        label: '隐藏图块',
        description: '隐藏或删除指定坐标图块',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            { key: 'remove', label: '彻底删除', kind: 'boolFalse' },
            { key: 'layer', label: '图层', kind: 'layer', width: 120 }
        ]
    },
    {
        name: 'showBgFgMap',
        label: '显示背景/前景层',
        description: '显示整个背景或前景图层',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'layer',
                label: '图层',
                kind: 'layer',
                required: true,
                width: 120,
                defaultValue: 'bg'
            },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 }
        ]
    },
    {
        name: 'hideBgFgMap',
        label: '隐藏背景/前景层',
        description: '隐藏整个背景或前景图层',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'layer',
                label: '图层',
                kind: 'layer',
                required: true,
                width: 120,
                defaultValue: 'bg'
            },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 }
        ]
    },
    {
        name: 'showFloorImg',
        label: '显示楼层贴图',
        description: '按坐标或名称显示楼层贴图',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            { key: 'name', label: '图片名', kind: 'image', width: 148 },
            { key: 'x', label: 'X', kind: 'number', width: 52 },
            { key: 'y', label: 'Y', kind: 'number', width: 52 },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 }
        ]
    },
    {
        name: 'hideFloorImg',
        label: '隐藏楼层贴图',
        description: '按坐标或名称隐藏楼层贴图',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            { key: 'name', label: '图片名', kind: 'image', width: 148 },
            { key: 'x', label: 'X', kind: 'number', width: 52 },
            { key: 'y', label: 'Y', kind: 'number', width: 52 },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 }
        ]
    },
    {
        name: 'setFloorActive',
        label: '设置楼层激活状态',
        description: '启用或停用单个楼层的活跃状态',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'floorId',
                label: '楼层',
                kind: 'floor',
                required: true,
                width: 160
            },
            { key: 'active', label: '设为激活', kind: 'boolRequired' }
        ]
    },
    {
        name: 'setAreaActive',
        label: '设置分区激活状态',
        description: '批量启用或停用楼层所在分区的全部楼层',
        category: '地图与门',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'floorId',
                label: '分区楼层',
                kind: 'floor',
                required: true,
                width: 160
            },
            { key: 'active', label: '设为激活', kind: 'boolRequired' }
        ]
    }
];

const HERO_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'changeFloor',
        label: '切换楼层',
        description: '传送勇士到指定楼层与坐标',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_target',
                label: '目标',
                kind: 'floorTarget',
                required: true,
                floorRequired: true,
                width: 196,
                placeholder: '点击选楼层/坐标'
            },
            {
                key: 'stair',
                label: '落点楼梯',
                kind: 'select',
                width: 120,
                options: STAIR_OPTIONS
            },
            {
                key: 'direction',
                label: '朝向',
                kind: 'select',
                width: 96,
                options: FACE_OPTIONS
            },
            { key: 'time', label: '切层过渡ms', kind: 'number', width: 64 }
        ]
    },
    {
        name: 'changePos',
        label: '瞬移勇士',
        description: '立刻改变勇士坐标与朝向',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'point',
                required: true,
                width: 120,
                placeholder: '点击选点'
            },
            {
                key: 'direction',
                label: '朝向',
                kind: 'select',
                width: 96,
                options: FACE_OPTIONS
            }
        ]
    },
    {
        name: 'moveHero',
        label: '移动勇士',
        description: '按步骤路径移动勇士',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'steps',
                label: '移动路径',
                kind: 'moveSteps',
                required: true,
                width: 240,
                defaultValue: '[]'
            },
            { key: 'time', label: '每步耗时ms', kind: 'number', width: 64 },
            { key: 'ignoreTerrain', label: '无视地形阻挡', kind: 'boolTrue' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'stepHero',
        label: '勇士前进一步',
        description: '令勇士沿当前朝向前进一步',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [{ key: 'async', label: '后台异步', kind: 'boolFalse' }]
    },
    {
        name: 'jumpHero',
        label: '跳跃勇士',
        description: '令勇士跳跃到指定坐标',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '目标',
                kind: 'point',
                required: true,
                width: 120,
                placeholder: '点击选点'
            },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'rel', label: '相对勇士偏移', kind: 'boolFalse' },
            { key: 'ignoreTerrain', label: '无视地形阻挡', kind: 'boolTrue' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'useItem',
        label: '使用道具',
        description: '在事件中触发指定道具效果',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'item',
                label: '道具',
                kind: 'item',
                required: true,
                width: 170
            },
            { key: 'noRoute', label: '不计入录像', kind: 'boolTrue' }
        ]
    },
    {
        name: 'loadEquip',
        label: '穿上装备',
        description: '将指定装备装入目标槽位',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: [
            { key: 'item', label: '装备', kind: 'item', width: 164 },
            { key: 'uid', label: '装备实例UID', kind: 'number', width: 72 },
            {
                key: 'slot',
                label: '槽位',
                kind: 'equipSlot',
                required: true,
                width: 130,
                defaultValue: '0'
            },
            { key: 'autoUnload', label: '自动卸下原装备', kind: 'boolTrue' }
        ]
    },
    {
        name: 'unloadEquip',
        label: '卸下装备',
        description: '卸下指定槽位的装备',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'slot',
                label: '槽位',
                kind: 'equipSlot',
                required: true,
                width: 130,
                defaultValue: '0'
            }
        ]
    },
    {
        name: 'follow',
        label: '添加跟随者',
        description: '给勇士添加一个身后跟随者',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'tile',
                label: '图块',
                kind: 'tile',
                required: true,
                width: 164
            }
        ]
    },
    {
        name: 'unfollow',
        label: '取消跟随者',
        description: '按图块、索引或全部移除跟随者',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: [
            { key: 'tile', label: '图块', kind: 'tile', width: 164 },
            { key: 'index', label: '队列索引', kind: 'number', width: 56 },
            { key: 'all', label: '全部移除', kind: 'boolFalse' },
            { key: 'animate', label: '补位动画', kind: 'boolTrue' }
        ]
    },
    {
        name: 'showHero',
        label: '显示勇士',
        description: '显示勇士精灵',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: []
    },
    {
        name: 'hideHero',
        label: '隐藏勇士',
        description: '隐藏勇士精灵',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: []
    },
    {
        name: 'setHeroOpacity',
        label: '设置勇士透明度',
        description: '设置或渐变勇士不透明度(0~1)',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'opacity',
                label: '不透明度',
                kind: 'number',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    },
    {
        name: 'setHeroIcon',
        label: '切换勇士行走图',
        description: '修改勇士贴图别名（留空恢复默认）',
        category: '勇士与装备',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'icon',
                label: '行走图',
                kind: 'heroIcon',
                required: true,
                width: 164
            }
        ]
    }
];

const GAMEPLAY_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'setValue',
        label: '数值操作',
        description: '修改勇士属性、道具数量或 Flag 变量',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'name',
                label: '目标',
                kind: 'typedTarget',
                required: true,
                width: 324,
                defaultValue: 'status:hp'
            },
            {
                key: 'operator',
                label: '运算',
                kind: 'select',
                width: 96,
                defaultValue: '=',
                options: SET_VALUE_OP_OPTIONS
            },
            {
                key: 'value',
                label: '值',
                kind: 'exprValue',
                required: true,
                width: 344,
                defaultValue: '0',
                placeholder: '数值或表达式'
            }
        ]
    },
    {
        name: 'setGlobalValue',
        label: '设置全局变量',
        description: '设置全塔共享数值变量',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'key',
                label: '变量键名',
                kind: 'string',
                required: true,
                width: 140,
                placeholder: '全局变量键名'
            },
            {
                key: 'value',
                label: '值',
                kind: 'exprValue',
                required: true,
                width: 360,
                defaultValue: '0',
                placeholder: '数值或表达式'
            }
        ]
    },
    {
        name: 'setGlobalFlag',
        label: '设置全局开关',
        description: '设置全塔布尔开关',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'key',
                label: '开关键名',
                kind: 'string',
                required: true,
                width: 150
            },
            { key: 'value', label: '开启', kind: 'boolRequired' }
        ]
    },
    {
        name: 'setEnemy',
        label: '修改怪物属性',
        description: '动态覆写、增减怪物数值或特殊属性',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'enemy',
                label: '怪物',
                kind: 'enemy',
                required: true,
                width: 176
            },
            {
                key: '_patch',
                label: '修改项',
                kind: 'enemyPatch',
                width: 320,
                placeholder: '点击配置怪物属性修改'
            }
        ]
    },
    {
        name: 'setFloor',
        label: '修改楼层属性',
        description: '运行时动态修改楼层字段',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'name',
                label: '属性字段',
                kind: 'floorField',
                required: true,
                width: 196,
                placeholder: '选择楼层属性字段'
            },
            {
                key: 'value',
                label: '值',
                kind: 'exprValue',
                required: true,
                width: 324,
                placeholder: '新值或表达式'
            },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 }
        ]
    },
    {
        name: 'battle',
        label: '强制战斗',
        description: '与指定怪物或坐标处怪物发起战斗',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            { key: 'enemy', label: '怪物', kind: 'enemy', width: 176 },
            {
                key: '_pos',
                label: '坐标',
                kind: 'point',
                width: 120,
                placeholder: '可选地图选点'
            },
            { key: 'force', label: '跳过战败保护', kind: 'boolTrue' }
        ]
    },
    {
        name: 'disableShop',
        label: '启用/禁用商店',
        description: '禁用或重新启用指定商店',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'id',
                label: '商店',
                kind: 'shop',
                required: true,
                width: 176
            },
            { key: 'enabled', label: '启用', kind: 'boolFalse' }
        ]
    },
    {
        name: 'showStatusBar',
        label: '显示状态栏',
        description: '恢复显示状态栏与工具栏',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: []
    },
    {
        name: 'hideStatusBar',
        label: '隐藏状态栏',
        description: '隐藏状态栏（可选同时隐藏工具栏）',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [{ key: 'toolbox', label: '同时隐藏工具栏', kind: 'boolFalse' }]
    },
    {
        name: 'forbidSave',
        label: '禁止/允许存档',
        description: '控制是否允许玩家手动存档',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [{ key: 'forbid', label: '禁止存档', kind: 'boolRequired' }]
    },
    {
        name: 'rand',
        label: '生成随机数',
        description: '生成随机数并可选写入 Flag',
        category: '数值与状态',
        tone: EventBlockTone.Call,
        fields: [
            { key: 'max', label: '随机上限(不含)', kind: 'number', width: 80 },
            {
                key: 'flagKey',
                label: '结果写入变量',
                kind: 'string',
                width: 120
            }
        ]
    }
];

const AUDIO_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'playBgm',
        label: '播放 BGM',
        description: '播放指定背景音乐（留空停止）',
        category: '音频',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'name',
                label: '曲目',
                kind: 'bgm',
                required: true,
                width: 168
            },
            { key: 'when', label: '起始位置(秒)', kind: 'number', width: 64 },
            { key: 'keep', label: '切层保持', kind: 'boolFalse' }
        ]
    },
    {
        name: 'pauseBgm',
        label: '暂停 BGM',
        description: '暂停当前正在播放的 BGM',
        category: '音频',
        tone: EventBlockTone.Call,
        fields: []
    },
    {
        name: 'resumeBgm',
        label: '恢复 BGM',
        description: '从暂停处继续播放 BGM',
        category: '音频',
        tone: EventBlockTone.Call,
        fields: []
    },
    {
        name: 'loadBgm',
        label: '预加载 BGM',
        description: '提前缓存指定 BGM 文件',
        category: '音频',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'name',
                label: '曲目',
                kind: 'bgm',
                required: true,
                width: 168
            }
        ]
    },
    {
        name: 'freeBgm',
        label: '释放 BGM 缓存',
        description: '释放指定 BGM 占用的内存',
        category: '音频',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'name',
                label: '曲目',
                kind: 'bgm',
                required: true,
                width: 168
            }
        ]
    },
    {
        name: 'setBgmSpeed',
        label: '设置 BGM 播放速度',
        description: '调整当前 BGM 播放倍率',
        category: '音频',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'speed',
                label: '播放倍率',
                kind: 'number',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            { key: 'preservesPitch', label: '保持原音调', kind: 'boolFalse' }
        ]
    },
    {
        name: 'playSound',
        label: '播放音效',
        description: '播放指定音效（支持音调与空间音频）',
        category: '音频',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'name',
                label: '音效',
                kind: 'sound',
                required: true,
                width: 168
            },
            { key: 'pitch', label: '音调', kind: 'number', width: 56 },
            {
                key: 'position',
                label: '声源位置',
                kind: 'jsonLine',
                width: 112,
                placeholder: '[x,y,z]'
            },
            {
                key: 'orientation',
                label: '声源朝向',
                kind: 'jsonLine',
                width: 112,
                placeholder: '[x,y,z]'
            }
        ]
    },
    {
        name: 'stopSound',
        label: '停止音效',
        description: '按 ID、名称或全部停止正在播放的音效',
        category: '音频',
        tone: EventBlockTone.Call,
        fields: [
            { key: 'name', label: '音效名', kind: 'sound', width: 160 },
            { key: 'id', label: '音效实例ID', kind: 'number', width: 64 }
        ]
    },
    {
        name: 'setVolume',
        label: '调整音量',
        description: '设置或渐变 BGM/音效音量(0~1)',
        category: '音频',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'volume',
                label: '音量',
                kind: 'number',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            {
                key: 'target',
                label: '生效通道',
                kind: 'select',
                width: 110,
                options: VOLUME_TARGET_OPTIONS
            },
            { key: 'time', label: '渐变ms', kind: 'number', width: 64 }
        ]
    }
];

const EFFECT_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'setCurtain',
        label: '设置画面色调',
        description: '设置或清除全屏色调幕布',
        category: '画面与视口',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'color',
                label: '颜色',
                kind: 'string',
                required: true,
                width: 140
            },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'keep', label: '切层保持', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'screenFlash',
        label: '画面闪烁',
        description: '执行全屏闪光特效',
        category: '画面与视口',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            { key: 'color', label: '颜色', kind: 'string', width: 110 },
            { key: 'alpha', label: '不透明度', kind: 'number', width: 64 },
            { key: 'time', label: '单次ms', kind: 'number', width: 64 },
            { key: 'times', label: '次数', kind: 'number', width: 52 },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'vibrate',
        label: '画面震动',
        description: '抖动游戏画面',
        category: '画面与视口',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'intensity', label: '幅度px', kind: 'number', width: 60 },
            {
                key: 'direction',
                label: '方向',
                kind: 'select',
                width: 100,
                options: VIBRATE_DIR_OPTIONS
            },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'setViewport',
        label: '移动视口',
        description: '平移大地图摄像机视口',
        category: '画面与视口',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'x',
                label: 'X',
                kind: 'number',
                required: true,
                width: 56,
                defaultValue: '0'
            },
            {
                key: 'y',
                label: 'Y',
                kind: 'number',
                required: true,
                width: 56,
                defaultValue: '0'
            },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'relative', label: '相对偏移', kind: 'boolFalse' },
            { key: 'pixel', label: '按像素坐标', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    },
    {
        name: 'setWeather',
        label: '设置天气',
        description: '开启、叠加或关闭天气特效',
        category: '画面与视口',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'name',
                label: '天气',
                kind: 'select',
                required: true,
                width: 110,
                options: WEATHER_OPTIONS
            },
            { key: 'level', label: '强度(1-10)', kind: 'number', width: 56 },
            { key: 'priority', label: '优先级', kind: 'number', width: 56 },
            { key: 'keep', label: '切层保持', kind: 'boolFalse' },
            { key: 'append', label: '叠加显示', kind: 'boolFalse' },
            { key: 'remove', label: '移除该天气', kind: 'boolFalse' }
        ]
    }
];

const IMAGE_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'showImage',
        label: '显示图片',
        description: '在画面或地图层显示图片/立绘',
        category: '图片覆盖层',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'code',
                label: '图片编号',
                kind: 'idOrNum',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            {
                key: 'image',
                label: '图片名',
                kind: 'image',
                required: true,
                width: 160
            },
            {
                key: 'x',
                label: 'X',
                kind: 'number',
                required: true,
                width: 56,
                defaultValue: '0'
            },
            {
                key: 'y',
                label: 'Y',
                kind: 'number',
                required: true,
                width: 56,
                defaultValue: '0'
            },
            { key: 'width', label: '宽', kind: 'number', width: 56 },
            { key: 'height', label: '高', kind: 'number', width: 56 },
            {
                key: 'opacity',
                label: '不透明度',
                kind: 'number',
                width: 56,
                lineBreakBefore: true
            },
            { key: 'angle', label: '角度', kind: 'number', width: 56 },
            { key: 'scaleX', label: '缩放X', kind: 'number', width: 56 },
            { key: 'scaleY', label: '缩放Y', kind: 'number', width: 56 },
            { key: 'zIndex', label: '渲染层级', kind: 'number', width: 56 },
            { key: 'time', label: '淡入ms', kind: 'number', width: 64 },
            { key: 'flipX', label: '水平翻转', kind: 'boolFalse' },
            { key: 'flipY', label: '竖直翻转', kind: 'boolFalse' },
            { key: 'onMap', label: '跟随地图移动', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'crop',
                label: '裁剪区域',
                kind: 'jsonLine',
                width: 120,
                placeholder: '[sx,sy,sw,sh]',
                lineBreakBefore: true
            },
            {
                key: 'anchor',
                label: '锚点',
                kind: 'jsonLine',
                width: 96,
                placeholder: '[0.5,0.5]'
            },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    },
    {
        name: 'hideImage',
        label: '隐藏图片',
        description: '淡出或立即隐藏指定编号（或全部）图片',
        category: '图片覆盖层',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'code',
                label: '图片编号(空=全清)',
                kind: 'idOrNum',
                width: 72
            },
            { key: 'time', label: '淡出ms', kind: 'number', width: 64 },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    },
    {
        name: 'moveImage',
        label: '移动图片',
        description: '补间移动或改变图片的尺寸/透明度',
        category: '图片覆盖层',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'code',
                label: '图片编号',
                kind: 'idOrNum',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            { key: 'x', label: 'X', kind: 'number', width: 56 },
            { key: 'y', label: 'Y', kind: 'number', width: 56 },
            { key: 'width', label: '宽', kind: 'number', width: 56 },
            { key: 'height', label: '高', kind: 'number', width: 56 },
            { key: 'opacity', label: '不透明度', kind: 'number', width: 56 },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'flipX', label: '水平翻转', kind: 'boolFalse' },
            { key: 'flipY', label: '竖直翻转', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    },
    {
        name: 'rotateImage',
        label: '旋转图片',
        description: '平滑或立即旋转图片角度',
        category: '图片覆盖层',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'code',
                label: '图片编号',
                kind: 'idOrNum',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            {
                key: 'angle',
                label: '角度',
                kind: 'number',
                required: true,
                width: 64,
                defaultValue: '0'
            },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'relative', label: '相对当前角度', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'anchor',
                label: '锚点',
                kind: 'jsonLine',
                width: 96,
                placeholder: '[0.5,0.5]'
            },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    },
    {
        name: 'scaleImage',
        label: '缩放图片',
        description: '平滑或立即缩放图片比例',
        category: '图片覆盖层',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'code',
                label: '图片编号',
                kind: 'idOrNum',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            {
                key: 'scaleX',
                label: '缩放X',
                kind: 'number',
                required: true,
                width: 64,
                defaultValue: '1'
            },
            { key: 'scaleY', label: '缩放Y', kind: 'number', width: 64 },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'async', label: '后台异步', kind: 'boolFalse' },
            {
                key: 'anchor',
                label: '锚点',
                kind: 'jsonLine',
                width: 96,
                placeholder: '[0.5,0.5]'
            },
            {
                key: 'curve',
                label: '缓动曲线',
                kind: 'jsonLine',
                width: 116,
                placeholder: '[0.4,0,0.2,1]'
            }
        ]
    }
];

const ANIMATION_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'animate',
        label: '播放动画',
        description: '在勇士、地图坐标或屏幕层播放特效动画',
        category: '动画',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'name',
                label: '动画名',
                kind: 'animation',
                required: true,
                width: 152
            },
            {
                key: 'target',
                label: '挂载目标',
                kind: 'select',
                width: 120,
                options: ANIM_TARGET_OPTIONS
            },
            { key: 'x', label: 'X', kind: 'number', width: 52 },
            { key: 'y', label: 'Y', kind: 'number', width: 52 },
            {
                key: 'ratio',
                label: '缩放倍率',
                kind: 'number',
                width: 56,
                lineBreakBefore: true
            },
            { key: 'angle', label: '角度', kind: 'number', width: 56 },
            { key: 'interval', label: '帧间隔ms', kind: 'number', width: 64 },
            { key: 'zIndex', label: '渲染层级', kind: 'number', width: 52 },
            { key: 'id', label: '动画实例ID', kind: 'string', width: 90 },
            { key: 'onMap', label: '跟随地图移动', kind: 'boolTrue' },
            { key: 'pixel', label: '像素坐标', kind: 'boolFalse' },
            { key: 'keep', label: '循环播放', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'stopAnimate',
        label: '停止动画',
        description: '停止指定实例 ID 或全部循环动画',
        category: '动画',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'id',
                label: '动画实例ID(空=全部)',
                kind: 'string',
                width: 130
            }
        ]
    }
];

const LIGHT_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'setLightAmbient',
        label: '设置光照环境暗幕',
        description: '配置指定楼层的光照环境暗幕、浸墙与柔化',
        category: '光照',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            { key: 'color', label: '环境色', kind: 'value', width: 140 },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 },
            { key: 'enabled', label: '启用', kind: 'boolTrue' },
            { key: 'immerse', label: '墙面渗光px', kind: 'number', width: 56 },
            { key: 'blur', label: '边缘柔化px', kind: 'number', width: 56 },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'addLight',
        label: '添加点光源',
        description: '在楼层或全局添加一个点光源',
        category: '光照',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'id',
                label: '光源ID',
                kind: 'string',
                required: true,
                width: 100
            },
            { key: 'x', label: 'X', kind: 'number', width: 56 },
            { key: 'y', label: 'Y', kind: 'number', width: 56 },
            {
                key: 'radius',
                label: '半径',
                kind: 'number',
                required: true,
                width: 56,
                defaultValue: '4'
            },
            { key: 'innerRadius', label: '内半径', kind: 'number', width: 56 },
            { key: 'color', label: '颜色', kind: 'value', width: 130 },
            { key: 'intensity', label: '强度', kind: 'number', width: 56 },
            {
                key: 'height',
                label: '高度',
                kind: 'number',
                width: 56,
                lineBreakBefore: true
            },
            { key: 'tyndall', label: '丁达尔', kind: 'number', width: 56 },
            { key: 'offsetX', label: '偏移X', kind: 'number', width: 56 },
            { key: 'offsetY', label: '偏移Y', kind: 'number', width: 56 },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 },
            { key: 'followHero', label: '跟随勇士', kind: 'boolFalse' },
            { key: 'occluded', label: '受墙体遮挡', kind: 'boolTrue' },
            { key: 'global', label: '全楼层生效', kind: 'boolFalse' }
        ]
    },
    {
        name: 'modifyLight',
        label: '修改点光源',
        description: '平滑过渡修改已存在点光源参数',
        category: '光照',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'id',
                label: '光源ID',
                kind: 'string',
                required: true,
                width: 100
            },
            { key: 'x', label: 'X', kind: 'number', width: 56 },
            { key: 'y', label: 'Y', kind: 'number', width: 56 },
            { key: 'radius', label: '半径', kind: 'number', width: 56 },
            { key: 'innerRadius', label: '内半径', kind: 'number', width: 56 },
            { key: 'color', label: '颜色', kind: 'value', width: 130 },
            { key: 'intensity', label: '强度', kind: 'number', width: 56 },
            {
                key: 'height',
                label: '高度',
                kind: 'number',
                width: 56,
                lineBreakBefore: true
            },
            { key: 'tyndall', label: '丁达尔', kind: 'number', width: 56 },
            { key: 'offsetX', label: '偏移X', kind: 'number', width: 56 },
            { key: 'offsetY', label: '偏移Y', kind: 'number', width: 56 },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 },
            { key: 'time', label: '时长ms', kind: 'number', width: 64 },
            { key: 'followHero', label: '跟随勇士', kind: 'boolFalse' },
            { key: 'occluded', label: '受墙体遮挡', kind: 'boolTrue' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'removeLight',
        label: '移除点光源',
        description: '删除指定 ID 的点光源',
        category: '光照',
        tone: EventBlockTone.Call,
        fields: [
            {
                key: 'id',
                label: '光源ID',
                kind: 'string',
                required: true,
                width: 110
            },
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 }
        ]
    },
    {
        name: 'clearLights',
        label: '清空光源',
        description: '清空指定楼层点光源（可选关闭光照/清全局）',
        category: '光照',
        tone: EventBlockTone.Call,
        fields: [
            { key: 'floorId', label: '楼层', kind: 'floor', width: 148 },
            { key: 'disable', label: '关闭光照', kind: 'boolTrue' },
            { key: 'includeGlobal', label: '同时清除全局光', kind: 'boolFalse' }
        ]
    }
];

const SYSTEM_COMMANDS: readonly ITemplateCommandSpec[] = [
    {
        name: 'sleep',
        label: '等待延时',
        description: '暂停执行指定的毫秒数',
        category: '系统与异步',
        tone: EventBlockTone.Control,
        stmtAsync: true,
        fields: [
            {
                key: 'time',
                label: '时长ms',
                kind: 'number',
                required: true,
                width: 72,
                defaultValue: '500'
            },
            { key: 'noSkip', label: '禁止Ctrl跳过', kind: 'boolFalse' },
            { key: 'async', label: '后台异步', kind: 'boolFalse' }
        ]
    },
    {
        name: 'waitAsync',
        label: '等待异步任务',
        description: '等待当前全部后台异步任务完成',
        category: '系统与异步',
        tone: EventBlockTone.Control,
        stmtAsync: true,
        fields: [
            { key: 'excludeAnim', label: '不等待动画', kind: 'boolFalse' },
            { key: 'includeSound', label: '等待音效播完', kind: 'boolFalse' }
        ]
    },
    {
        name: 'stopAsync',
        label: '中止异步任务',
        description: '立即清空异步任务跟踪队列',
        category: '系统与异步',
        tone: EventBlockTone.Control,
        fields: []
    },
    {
        name: 'insertEvents',
        label: '调用外部事件列表',
        description: '依次插入执行多个外部事件 ID',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'ids',
                label: '事件列表',
                kind: 'eventList',
                required: true,
                width: 340,
                defaultValue: '[]',
                placeholder: '选择要调用的外部事件'
            },
            {
                key: 'custom',
                label: '附加参数',
                kind: 'jsonLine',
                width: 180,
                placeholder: '可选 JSON 参数对象'
            }
        ]
    },
    {
        name: 'insertEvent',
        label: '插入内联事件',
        description: '动态插入一段语句列表执行',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'statements',
                label: '语句JSON',
                kind: 'json',
                required: true,
                defaultValue: '[]',
                maxRows: 3
            },
            { key: 'custom', label: '附加参数JSON', kind: 'json', maxRows: 2 }
        ]
    },
    {
        name: 'trigger',
        label: '触发地图点事件',
        description: '以指定触发器执行目标坐标上的事件',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: '_pos',
                label: '位置',
                kind: 'floorPoint',
                required: true,
                width: 164,
                placeholder: '点击选点'
            },
            {
                key: 'trigger',
                label: '触发器',
                kind: 'select',
                width: 130,
                options: TRIGGER_NUM_OPTIONS
            },
            { key: 'layer', label: '图层', kind: 'layer', width: 120 }
        ]
    },
    {
        name: 'openShop',
        label: '打开/解锁商店',
        description: '解锁并可选立即打开指定商店',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            {
                key: 'id',
                label: '商店',
                kind: 'shop',
                required: true,
                width: 176
            },
            { key: 'open', label: '立即打开', kind: 'boolTrue' }
        ]
    },
    {
        name: 'callBook',
        label: '打开怪物手册',
        description: '呼出怪物手册界面',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: []
    },
    {
        name: 'callSave',
        label: '呼出存档界面',
        description: '打开存档页面供玩家存档',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [
            { key: 'ignoreForbid', label: '无视禁止存档', kind: 'boolTrue' }
        ]
    },
    {
        name: 'callLoad',
        label: '呼出读档界面',
        description: '打开读档页面供玩家读档',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: []
    },
    {
        name: 'autoSave',
        label: '自动存档',
        description: '执行一次自动存档点记录',
        category: '系统与异步',
        tone: EventBlockTone.Call,
        stmtAsync: true,
        fields: [{ key: 'saveToDB', label: '持久化到本地', kind: 'boolFalse' }]
    },
    {
        name: 'win',
        label: '游戏胜利',
        description: '触发游戏通关结局',
        category: '系统与异步',
        tone: EventBlockTone.Return,
        stmtAsync: true,
        fields: [
            { key: 'reason', label: '结局描述', kind: 'string', width: 160 },
            { key: 'norank', label: '不上传成绩', kind: 'boolFalse' },
            { key: 'noexit', label: '不返回标题', kind: 'boolFalse' }
        ]
    },
    {
        name: 'lose',
        label: '游戏失败',
        description: '触发游戏失败结局',
        category: '系统与异步',
        tone: EventBlockTone.Return,
        stmtAsync: true,
        fields: [
            { key: 'reason', label: '失败描述', kind: 'string', width: 160 }
        ]
    },
    {
        name: 'restart',
        label: '返回标题/重开',
        description: '重置游戏并返回标题界面',
        category: '系统与异步',
        tone: EventBlockTone.Return,
        stmtAsync: true,
        fields: []
    }
];

export const TEMPLATE_COMMAND_SPECS: readonly ITemplateCommandSpec[] = [
    ...DIALOGUE_COMMANDS,
    ...MAP_COMMANDS,
    ...HERO_COMMANDS,
    ...GAMEPLAY_COMMANDS,
    ...AUDIO_COMMANDS,
    ...EFFECT_COMMANDS,
    ...IMAGE_COMMANDS,
    ...ANIMATION_COMMANDS,
    ...LIGHT_COMMANDS,
    ...SYSTEM_COMMANDS
];

export const COMMAND_SPEC_BY_NAME: ReadonlyMap<string, ITemplateCommandSpec> =
    new Map(TEMPLATE_COMMAND_SPECS.map(spec => [spec.name, spec]));

export const COMMAND_SPEC_BY_TYPE: ReadonlyMap<string, ITemplateCommandSpec> =
    new Map(TEMPLATE_COMMAND_SPECS.map(spec => [`mota.${spec.name}`, spec]));

//#endregion

//#region Schema 构建

function resolveDefaultPlaceholder(
    field: ICommandFieldSpec
): string | undefined {
    if (field.placeholder !== undefined) return field.placeholder;
    if (field.kind === 'floor' || field.key === 'floorId') return '留空=当前层';
    if (field.kind === 'layer' || field.key === 'layer') return '默认事件层';
    if (field.kind === 'tile') return '选择图块';
    if (field.kind === 'enemy') return '选择怪物';
    if (field.kind === 'item') return '选择道具';
    if (field.kind === 'bgm') return '选择 BGM';
    if (field.kind === 'sound') return '选择音效';
    if (field.kind === 'image') return '选择图片';
    if (field.kind === 'animation') return '选择动画';
    if (field.kind === 'font') return '选择字体';
    if (field.kind === 'shop') return '选择商店';
    if (field.kind === 'heroIcon') return '选择勇士行走图';
    if (field.kind === 'equipSlot') return '选择装备槽';
    if (field.kind === 'floorField') return '选择楼层属性';
    if (field.key === 'curve') return '[0.4,0,0.2,1]';
    if (field.key === 'loc') return '[x,y,w,h]';
    if (field.key === 'anc' || field.key === 'anchor') return '[0.5,0.5]';
    if (field.key === 'crop') return '[sx,sy,sw,sh]';
    if (field.key === 'time') return '毫秒';
    if (field.kind === 'json') return 'JSON 格式';
    if (field.kind === 'jsonLine') return 'JSON';
    return undefined;
}

function buildResourceSelectParam(
    source: string,
    field: ICommandFieldSpec,
    placeholder: string | undefined
): CustomParam {
    return new CustomParam({
        widget: 'resourceSelect',
        width: field.width ?? 156,
        defaultValue: field.defaultValue ?? '',
        placeholder,
        options: {
            source,
            required: field.required === true
        }
    });
}

function buildFieldParam(field: ICommandFieldSpec): IEventBlockParam {
    const placeholder = resolveDefaultPlaceholder(field);
    switch (field.kind) {
        case 'multiline':
            return new MultiLineInputParam({
                defaultValue: field.defaultValue ?? '',
                maxLines: field.maxRows ?? 3,
                placeholder
            });
        case 'json':
            return new MultiLineCodeParam({
                defaultValue: field.defaultValue ?? '',
                maxLines: field.maxRows ?? 3,
                placeholder
            });
        case 'jsonLine':
            return new CodeParam({
                defaultValue: field.defaultValue ?? '',
                width: field.width ?? 120,
                placeholder
            });
        case 'code':
            return new CodeParam({
                defaultValue: field.defaultValue ?? '',
                width: field.width ?? 140,
                placeholder
            });
        case 'boolFalse':
        case 'boolRequired':
            return new CheckboxParam({ defaultValue: false });
        case 'boolTrue':
            return new CheckboxParam({ defaultValue: true });
        case 'select':
            return staticSelect(
                field.options ?? [],
                field.width ?? 110,
                field.defaultValue ?? '',
                placeholder
            );
        case 'tile':
        case 'enemy':
        case 'item':
        case 'floor':
        case 'layer':
        case 'bgm':
        case 'sound':
        case 'image':
        case 'animation':
        case 'font':
        case 'shop':
        case 'heroIcon':
        case 'equipSlot':
        case 'floorField':
            return buildResourceSelectParam(field.kind, field, placeholder);
        case 'typedTarget':
            return new CustomParam({
                widget: 'typedTarget',
                width: field.width ?? 324,
                defaultValue: field.defaultValue ?? 'status:hp',
                placeholder
            });
        case 'exprValue':
            return new CustomParam({
                widget: 'exprValue',
                width: field.width ?? 344,
                defaultValue: field.defaultValue ?? '',
                placeholder
            });
        case 'moveSteps':
            return new CustomParam({
                widget: 'moveSteps',
                width: field.width ?? 240,
                defaultValue: field.defaultValue ?? '[]',
                placeholder
            });
        case 'choicesList':
            return new CustomParam({
                widget: 'choicesList',
                width: field.width ?? 280,
                defaultValue: field.defaultValue ?? '[]',
                placeholder
            });
        case 'enemyPatch':
            return new CustomParam({
                widget: 'enemyPatch',
                width: field.width ?? 320,
                placeholder: placeholder ?? '点击配置怪物属性修改'
            });
        case 'eventList':
            return new CustomParam({
                widget: 'eventList',
                width: field.width ?? 340,
                defaultValue: field.defaultValue ?? '[]',
                placeholder: placeholder ?? '选择外部事件'
            });
        case 'point':
            return new PointParam({
                requiresFloorId: false,
                width: field.width ?? 120,
                placeholder: placeholder ?? '点击选点',
                ...(field.required ? { defaultValue: [0, 0] as const } : {})
            });
        case 'floorPoint':
            return new PointParam({
                requiresFloorId: true,
                width: field.width ?? 164,
                placeholder: placeholder ?? '点击选点',
                ...(field.required ? { defaultValue: [0, 0] as const } : {})
            });
        case 'floorTarget':
            return new CustomParam({
                widget: 'floorTarget',
                width: field.width ?? 196,
                placeholder: placeholder ?? '点击选楼层/坐标',
                options: { floorRequired: field.floorRequired === true },
                defaultValue: field.floorRequired ? { floorId: '' } : undefined
            });
        case 'number':
        case 'idOrNum':
        case 'value':
        case 'string':
            return new InputParam({
                width: field.width ?? 120,
                defaultValue: field.defaultValue ?? '',
                placeholder
            });
    }
}

/**
 * 将全部内建指令规格编译为编辑器积木 Schema 列表
 */
export function buildCommandBlockSchemas(): IEventBlockSchema[] {
    return TEMPLATE_COMMAND_SPECS.map(spec => {
        const params: IEventBlockParam[] = [];
        for (const field of spec.fields) {
            if (field.lineBreakBefore) {
                params.push(new LineBreakParam());
            }
            params.push(new TextParam(field.label));
            params.push(buildFieldParam(field));
        }
        return {
            type: `mota.${spec.name}`,
            label: spec.label,
            description: spec.description,
            category: spec.category,
            tone: spec.tone,
            params
        };
    });
}

//#endregion
