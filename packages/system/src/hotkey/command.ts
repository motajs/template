import { KeyCode } from './keyCodes';
import { HotkeyEmitMode, IHotkeyCommand, IHotkeyCommandInit } from './types';
import { systemLogger } from '../logger';

export class HotkeyCommand implements IHotkeyCommand {
    readonly priority: number;
    readonly block: boolean;
    mode: HotkeyEmitMode;
    interval: number;
    timeout: number;
    dt: number;
    length: number;

    /** 按键组合列表，长度与 {@link length} 保持一致 */
    private keys: KeyCode[][] = [];
    /** 初始化时的默认按键组合备份，用于一键恢复默认 */
    private readonly defaultKeys: KeyCode[][];

    constructor(
        readonly command: string,
        readonly name: string,
        init: IHotkeyCommandInit
    ) {
        this.command = command;
        this.priority = init.priority ?? 0;
        this.block = init.block ?? false;
        this.mode = init.mode ?? HotkeyEmitMode.KeyUp;
        this.timeout = init.timeout ?? 0;
        this.interval = init.interval ?? 0;
        this.dt = init.dt ?? 0;
        this.length = 0;
        this.defaultKeys = init.defaults.map(keys => keys.slice());
        this.setKeys(this.defaultKeys.length);
        this.defaultKeys.forEach((keys, index) =>
            this.setKeyCombination(index, keys)
        );
    }

    setKeys(count: number): void {
        if (!Number.isInteger(count)) {
            systemLogger.warn(6, 'float');
            return;
        }
        if (count < 0) {
            systemLogger.warn(6, 'negative integer');
            return;
        }
        if (count > this.keys.length) {
            while (count > this.keys.length) {
                this.keys.push([]);
            }
        } else if (count < this.keys.length) {
            while (count < this.keys.length) {
                this.keys.pop();
            }
        }
        this.length = this.keys.length;
    }

    setKeyCombination(index: number, keys: KeyCode[]): void {
        if (!Number.isInteger(index)) {
            systemLogger.warn(5, 'float');
            return;
        }
        if (index < 0) {
            systemLogger.warn(5, 'negetive integer');
            return;
        }
        if (index >= this.keys.length) {
            systemLogger.warn(5, 'integer but exceeds combination count');
            return;
        }
        this.keys[index] = keys.slice();
    }

    getKeyCombination(index: number): readonly KeyCode[] {
        return this.keys[index]?.slice() ?? [];
    }

    reset(): void {
        this.setKeys(this.defaultKeys.length);
        this.defaultKeys.forEach((keys, index) =>
            this.setKeyCombination(index, keys)
        );
    }

    *iterateKeyCombinations(): Iterable<
        [index: number, key: readonly KeyCode[]]
    > {
        for (let i = 0; i < this.keys.length; i++) {
            yield [i, this.keys[i].slice()];
        }
    }

    keyUp(timeout: number = 0): this {
        this.mode = HotkeyEmitMode.KeyUp;
        this.timeout = timeout;
        return this;
    }

    once(timeout: number = 0): this {
        this.mode = HotkeyEmitMode.Once;
        this.timeout = timeout;
        return this;
    }

    continuous(
        interval: number = 0,
        dt: number = 0,
        timeout: number = 0
    ): this {
        this.mode = HotkeyEmitMode.Continuous;
        this.interval = interval;
        this.dt = dt;
        this.timeout = timeout;
        return this;
    }
}
