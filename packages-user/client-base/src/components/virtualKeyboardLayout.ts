import { KeyCode } from '@motajs/system';

export interface IKeyboardItem {
    /** 按键码 */
    readonly key: KeyCode;
    /** 按键横坐标 */
    readonly x: number;
    /** 按键纵坐标 */
    readonly y: number;
    /** 按键宽度 */
    readonly width: number;
    /** 按键高度 */
    readonly height: number;
    /** 主显示文本，省略时默认使用按键名 */
    readonly text?: string;
    /** 上方辅助显示文本，用于双字符键 */
    readonly subText?: string;
}

export interface IVirtualKeyboardLayout {
    /** 当前布局中的所有按键 */
    readonly keys: readonly IKeyboardItem[];
    /** 按键文字基准字号 */
    readonly fontSize: number;
    /** 布局包围盒宽度 */
    readonly width: number;
    /** 布局包围盒高度 */
    readonly height: number;

    /**
     * 向布局添加一个按键
     * @param item 按键定义
     */
    add(item: IKeyboardItem): this;

    /**
     * 从布局移除一个按键
     * @param item 要移除的按键定义
     */
    remove(item: IKeyboardItem): this;

    /**
     * 合并另一个键盘布局的所有按键并应用坐标偏移
     * @param other 要合入的布局
     * @param offsetX 横向偏移量
     * @param offsetY 纵向偏移量
     */
    extend(
        other: IVirtualKeyboardLayout,
        offsetX?: number,
        offsetY?: number
    ): this;

    /**
     * 深拷贝当前键盘布局
     */
    clone(): IVirtualKeyboardLayout;
}

/** 键盘布局容器，支持链式添加按键与按偏移合并其他布局 */
export class VirtualKeyboardLayout implements IVirtualKeyboardLayout {
    readonly keys: IKeyboardItem[] = [];
    fontSize: number;
    width: number = 0;
    height: number = 0;

    constructor(fontSize: number = 18) {
        this.fontSize = fontSize;
    }

    private recomputeBounds(): void {
        let maxW = 0;
        let maxH = 0;
        for (const item of this.keys) {
            const right = item.x + item.width;
            const bottom = item.y + item.height;
            if (right > maxW) maxW = right;
            if (bottom > maxH) maxH = bottom;
        }
        this.width = maxW;
        this.height = maxH;
    }

    add(item: IKeyboardItem): this {
        this.keys.push({ ...item });
        this.recomputeBounds();
        return this;
    }

    remove(item: IKeyboardItem): this {
        const index = this.keys.indexOf(item);
        if (index !== -1) {
            this.keys.splice(index, 1);
            this.recomputeBounds();
        }
        return this;
    }

    extend(
        other: IVirtualKeyboardLayout,
        offsetX: number = 0,
        offsetY: number = 0
    ): this {
        for (const item of other.keys) {
            this.keys.push({
                ...item,
                x: item.x + offsetX,
                y: item.y + offsetY
            });
        }
        this.recomputeBounds();
        return this;
    }

    clone(): IVirtualKeyboardLayout {
        const copy = new VirtualKeyboardLayout(this.fontSize);
        copy.extend(this, 0, 0);
        return copy;
    }
}

const KEY_SIZE = 45;
const KEY_STEP = 50;

/** 创建字母区布局（A-Z） */
export function createQweKeyboardLayout(): IVirtualKeyboardLayout {
    const layout = new VirtualKeyboardLayout();
    const row1: readonly KeyCode[] = [
        KeyCode.KeyQ,
        KeyCode.KeyW,
        KeyCode.KeyE,
        KeyCode.KeyR,
        KeyCode.KeyT,
        KeyCode.KeyY,
        KeyCode.KeyU,
        KeyCode.KeyI,
        KeyCode.KeyO,
        KeyCode.KeyP
    ];
    const row2: readonly KeyCode[] = [
        KeyCode.KeyA,
        KeyCode.KeyS,
        KeyCode.KeyD,
        KeyCode.KeyF,
        KeyCode.KeyG,
        KeyCode.KeyH,
        KeyCode.KeyJ,
        KeyCode.KeyK,
        KeyCode.KeyL
    ];
    const row3: readonly KeyCode[] = [
        KeyCode.KeyZ,
        KeyCode.KeyX,
        KeyCode.KeyC,
        KeyCode.KeyV,
        KeyCode.KeyB,
        KeyCode.KeyN,
        KeyCode.KeyM
    ];
    row1.forEach((key, i) => {
        layout.add({
            key,
            x: i * KEY_STEP,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE
        });
    });
    row2.forEach((key, i) => {
        layout.add({
            key,
            x: 10 + i * KEY_STEP,
            y: KEY_STEP,
            width: KEY_SIZE,
            height: KEY_SIZE
        });
    });
    row3.forEach((key, i) => {
        layout.add({
            key,
            x: 40 + i * KEY_STEP,
            y: KEY_STEP * 2,
            width: KEY_SIZE,
            height: KEY_SIZE
        });
    });
    return layout;
}

/** 创建主数字行布局（` 1-0 - = Backspace） */
export function createNumKeyboardLayout(): IVirtualKeyboardLayout {
    const layout = new VirtualKeyboardLayout();
    const entries: ReadonlyArray<readonly [KeyCode, string, string]> = [
        [KeyCode.Backquote, '`', '~'],
        [KeyCode.Digit1, '1', '!'],
        [KeyCode.Digit2, '2', '@'],
        [KeyCode.Digit3, '3', '#'],
        [KeyCode.Digit4, '4', '$'],
        [KeyCode.Digit5, '5', '%'],
        [KeyCode.Digit6, '6', '^'],
        [KeyCode.Digit7, '7', '&'],
        [KeyCode.Digit8, '8', '*'],
        [KeyCode.Digit9, '9', '('],
        [KeyCode.Digit0, '0', ')'],
        [KeyCode.Minus, '-', '_'],
        [KeyCode.Equal, '=', '+']
    ];
    entries.forEach(([key, text, subText], i) => {
        layout.add({
            key,
            x: i * KEY_STEP,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text,
            subText
        });
    });
    layout.add({
        key: KeyCode.Backspace,
        x: entries.length * KEY_STEP,
        y: 0,
        width: 70,
        height: KEY_SIZE,
        text: 'Back'
    });
    return layout;
}

/** 创建符号键区布局 */
export function createCharKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .add({
            key: KeyCode.BracketLeft,
            x: 110,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '[',
            subText: '{'
        })
        .add({
            key: KeyCode.BracketRight,
            x: 160,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: ']',
            subText: '}'
        })
        .add({
            key: KeyCode.Backslash,
            x: 210,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '\\',
            subText: '|'
        })
        .add({
            key: KeyCode.Semicolon,
            x: 70,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: ';',
            subText: ':'
        })
        .add({
            key: KeyCode.Quote,
            x: 120,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: "'",
            subText: '"'
        })
        .add({
            key: KeyCode.Comma,
            x: 0,
            y: 100,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: ',',
            subText: '<'
        })
        .add({
            key: KeyCode.Period,
            x: 50,
            y: 100,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '.',
            subText: '>'
        })
        .add({
            key: KeyCode.Slash,
            x: 100,
            y: 100,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '/',
            subText: '?'
        });
}

/** 创建功能键区布局（Esc F1-F12） */
export function createFnKeyboardLayout(): IVirtualKeyboardLayout {
    const layout = new VirtualKeyboardLayout().add({
        key: KeyCode.Escape,
        x: 0,
        y: 0,
        width: KEY_SIZE,
        height: KEY_SIZE,
        text: 'Esc'
    });
    const fnKeys: readonly KeyCode[] = [
        KeyCode.F1,
        KeyCode.F2,
        KeyCode.F3,
        KeyCode.F4,
        KeyCode.F5,
        KeyCode.F6,
        KeyCode.F7,
        KeyCode.F8,
        KeyCode.F9,
        KeyCode.F10,
        KeyCode.F11,
        KeyCode.F12
    ];
    fnKeys.forEach((key, i) => {
        const groupGap = (Math.floor(i / 4) + 1) * 25;
        layout.add({
            key,
            x: (i + 1) * KEY_STEP + groupGap,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE
        });
    });
    return layout;
}

/** 创建主键盘辅助键布局（Tab CapsLk Shift Ctrl Meta Alt Space Enter） */
export function createAssistKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .add({ key: KeyCode.Tab, x: 0, y: 0, width: 70, height: KEY_SIZE })
        .add({
            key: KeyCode.CapsLock,
            x: 0,
            y: 50,
            width: 80,
            height: KEY_SIZE,
            text: 'CapsLk'
        })
        .add({
            key: KeyCode.Shift,
            x: 0,
            y: 100,
            width: 110,
            height: KEY_SIZE,
            text: 'Shift'
        })
        .add({
            key: KeyCode.Ctrl,
            x: 0,
            y: 150,
            width: 75,
            height: KEY_SIZE,
            text: 'Ctrl'
        })
        .add({
            key: KeyCode.Meta,
            x: 80,
            y: 150,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Win'
        })
        .add({
            key: KeyCode.Alt,
            x: 130,
            y: 150,
            width: 70,
            height: KEY_SIZE,
            text: 'Alt'
        })
        .add({
            key: KeyCode.Space,
            x: 205,
            y: 150,
            width: 320,
            height: KEY_SIZE,
            text: ''
        })
        .add({
            key: KeyCode.Alt,
            x: 530,
            y: 150,
            width: 70,
            height: KEY_SIZE,
            text: 'Alt'
        })
        .add({
            key: KeyCode.Meta,
            x: 605,
            y: 150,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Win'
        })
        .add({
            key: KeyCode.Ctrl,
            x: 655,
            y: 150,
            width: 65,
            height: KEY_SIZE,
            text: 'Ctrl'
        })
        .add({
            key: KeyCode.Shift,
            x: 615,
            y: 100,
            width: 105,
            height: KEY_SIZE,
            text: 'Shift'
        })
        .add({
            key: KeyCode.Enter,
            x: 635,
            y: 50,
            width: 85,
            height: KEY_SIZE,
            text: 'Enter'
        });
}

/** 创建方向键区布局 */
export function createArrowKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .add({
            key: KeyCode.UpArrow,
            x: 50,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Up'
        })
        .add({
            key: KeyCode.LeftArrow,
            x: 0,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Left'
        })
        .add({
            key: KeyCode.DownArrow,
            x: 50,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Down'
        })
        .add({
            key: KeyCode.RightArrow,
            x: 100,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Right'
        });
}

/** 创建编辑与导航功能键区布局 */
export function createToolKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .add({
            key: KeyCode.ScrollLock,
            x: 0,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'ScrLk'
        })
        .add({
            key: KeyCode.PauseBreak,
            x: 100,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Pause'
        })
        .add({
            key: KeyCode.Insert,
            x: 0,
            y: 60,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Ins'
        })
        .add({
            key: KeyCode.Delete,
            x: 0,
            y: 110,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Del'
        })
        .add({
            key: KeyCode.Home,
            x: 50,
            y: 60,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Home'
        })
        .add({
            key: KeyCode.End,
            x: 50,
            y: 110,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'End'
        })
        .add({
            key: KeyCode.PageUp,
            x: 100,
            y: 60,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'PgUp'
        })
        .add({
            key: KeyCode.PageDown,
            x: 100,
            y: 110,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'PgDn'
        });
}

/** 创建数字小键盘区布局 */
export function createNumpadKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .add({
            key: KeyCode.NumLock,
            x: 0,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'NumLk'
        })
        .add({
            key: KeyCode.NumpadDivide,
            x: 50,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '/'
        })
        .add({
            key: KeyCode.NumpadMultiply,
            x: 100,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '*'
        })
        .add({
            key: KeyCode.NumpadSubtract,
            x: 150,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '-'
        })
        .add({
            key: KeyCode.NumpadAdd,
            x: 150,
            y: 50,
            width: KEY_SIZE,
            height: 95,
            text: '+'
        })
        .add({
            key: KeyCode.Enter,
            x: 150,
            y: 150,
            width: KEY_SIZE,
            height: 95,
            text: 'Enter'
        })
        .add({
            key: KeyCode.NumpadDecimal,
            x: 100,
            y: 200,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '.'
        })
        .add({
            key: KeyCode.Numpad0,
            x: 0,
            y: 200,
            width: 95,
            height: KEY_SIZE,
            text: '0'
        })
        .add({
            key: KeyCode.Numpad7,
            x: 0,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '7'
        })
        .add({
            key: KeyCode.Numpad8,
            x: 50,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '8'
        })
        .add({
            key: KeyCode.Numpad9,
            x: 100,
            y: 50,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '9'
        })
        .add({
            key: KeyCode.Numpad4,
            x: 0,
            y: 100,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '4'
        })
        .add({
            key: KeyCode.Numpad5,
            x: 50,
            y: 100,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '5'
        })
        .add({
            key: KeyCode.Numpad6,
            x: 100,
            y: 100,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '6'
        })
        .add({
            key: KeyCode.Numpad1,
            x: 0,
            y: 150,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '1'
        })
        .add({
            key: KeyCode.Numpad2,
            x: 50,
            y: 150,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '2'
        })
        .add({
            key: KeyCode.Numpad3,
            x: 100,
            y: 150,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: '3'
        });
}

/** 创建媒体键区布局 */
export function createMediaKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .add({
            key: KeyCode.MediaPlayPause,
            x: 0,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Play'
        })
        .add({
            key: KeyCode.MediaStop,
            x: 50,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Stop'
        })
        .add({
            key: KeyCode.MediaTrackPrevious,
            x: 100,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Prev'
        })
        .add({
            key: KeyCode.MediaTrackNext,
            x: 150,
            y: 0,
            width: KEY_SIZE,
            height: KEY_SIZE,
            text: 'Next'
        });
}

/** 创建编辑区与方向键组合布局 */
export function createToolArrowKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .extend(createToolKeyboardLayout(), 0, 0)
        .extend(createArrowKeyboardLayout(), 0, 210);
}

/** 创建主键盘区组合布局（不含小键盘与方向键） */
export function createMainKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .extend(createFnKeyboardLayout(), 0, 0)
        .extend(createNumKeyboardLayout(), 0, 60)
        .extend(createQweKeyboardLayout(), 75, 110)
        .extend(createCharKeyboardLayout(), 465, 110)
        .extend(createAssistKeyboardLayout(), 0, 110);
}

/** 创建完整 104 键及媒体键组合布局 */
export function createFullKeyboardLayout(): IVirtualKeyboardLayout {
    return new VirtualKeyboardLayout()
        .extend(createMainKeyboardLayout(), 0, 0)
        .extend(createToolArrowKeyboardLayout(), 740, 0)
        .extend(createNumpadKeyboardLayout(), 905, 60)
        .extend(createMediaKeyboardLayout(), 905, 0);
}
