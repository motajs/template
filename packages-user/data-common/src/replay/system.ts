import {
    Hookable,
    HookController,
    IHookController,
    logger
} from '@motajs/common';
import {
    IReplayArray,
    IReplayCommand,
    IReplaySandbox,
    IReplaySandboxConfig,
    IReplaySystem,
    IReplaySystemHooks,
    IReplaySystemSave,
    ReplayCommandWidth,
    ReplayParamValue
} from './types';
import { ReplayArray } from './array';
import { ReplaySandbox } from './sandbox';

export class ReplaySystem
    extends Hookable<IReplaySystemHooks>
    implements IReplaySystem
{
    sandbox: IReplaySandbox | null = null;
    readonly array: IReplayArray;

    /** 所有注册的指令 */
    private readonly commands: Map<number, IReplayCommand> = new Map();
    /** 从回放中存档读取到的回放步索引 */
    private savedReplayIndex: number | undefined = void 0;

    get replaying(): boolean {
        return Boolean(
            this.sandbox && this.sandbox.playing && !this.sandbox.ended
        );
    }

    get replayIndex(): number | undefined {
        if (this.sandbox && !this.sandbox.ended) {
            return this.sandbox.getReplayed();
        }
        return this.savedReplayIndex;
    }

    constructor() {
        super();
        this.array = new ReplayArray({
            initCommandLength: 1000,
            initParamLength: 10000,
            commandExpandMultiplier: 1.2,
            paramExpandMultiplier: 1.2,
            commandWidth: ReplayCommandWidth.Uint8,
            commandMaxLength: 1_000_000,
            paramMaxLength: 10_000_000
        });
    }

    protected createController(
        hook: Partial<IReplaySystemHooks>
    ): IHookController<IReplaySystemHooks> {
        return new HookController(this, hook);
    }

    registerCommand(code: number, command: IReplayCommand): void {
        if (this.commands.has(code)) {
            logger.warn(163);
            return;
        }
        this.commands.set(code, command);
    }

    getCommand(code: number): IReplayCommand | null {
        return this.commands.get(code) ?? null;
    }

    record(code: number, ...params: ReplayParamValue[]): void {
        if (
            this.sandbox &&
            this.sandbox.playing &&
            !this.sandbox.ended &&
            this.sandbox.route === this.array
        ) {
            return;
        }
        const prevLength = this.array.length;
        this.array.add(code, params);
        if (this.array.length > prevLength) {
            this.forEachHook(hook =>
                hook.onRecordCommand?.(code, this.array.length - 1, params)
            );
        }
    }

    createReplaySandbox(
        config: Readonly<IReplaySandboxConfig>
    ): IReplaySandbox {
        if (this.sandbox) {
            this.releaseSandbox();
        }
        config.reseter.reset(config.save);
        const sandbox = new ReplaySandbox(
            config.route,
            this,
            config.startIndex ?? 0,
            config.autoStopOnComplete ?? true
        );
        this.sandbox = sandbox;
        sandbox.addHook({
            onStopReplay: () => {
                if (this.sandbox === sandbox) {
                    this.releaseSandbox();
                }
            }
        });
        this.forEachHook(hook => hook.onCreateSandbox?.(sandbox));
        return sandbox;
    }

    releaseSandbox(): void {
        const sandbox = this.sandbox;
        if (!sandbox) return;
        this.sandbox = null;
        this.savedReplayIndex = void 0;
        void sandbox.stop();
        this.forEachHook(hook => hook.onReleaseSandbox?.());
    }

    disable(): void {
        this.array.disable();
    }

    revert(): void {
        this.array.revert();
    }

    saveState(): IReplaySystemSave {
        const base: IReplaySystemSave = {
            length: this.array.length,
            commandWidth: this.array.commandWidth,
            commandArray: this.array.getCommandArray().slice(),
            paramArray: this.array.getParamArray().slice()
        };
        if (this.sandbox && !this.sandbox.ended) {
            const remaining = this.sandbox.getRemainingSlice();
            if (remaining && remaining.length > 0) {
                return {
                    ...base,
                    replayIndex: this.sandbox.getReplayed(),
                    remaining
                };
            }
        }
        return base;
    }

    loadState(state: IReplaySystemSave): void {
        this.array.setReplayArray(
            state.commandWidth,
            state.commandArray,
            state.paramArray,
            state.length
        );
        this.savedReplayIndex = state.replayIndex;
    }
}
