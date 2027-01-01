import { Hookable, HookController, IHookController } from '@motajs/common';
import {
    IReplayArray,
    IReplayCommand,
    IReplayMetadata,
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
import { dataCommonLogger } from '../logger';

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
    /** 本局录像的确定性开局元信息 */
    private meta: IReplayMetadata = {};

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

    private cloneMeta(meta: Readonly<IReplayMetadata>): IReplayMetadata {
        const result: {
            name?: string;
            version?: string;
            hard?: string;
            seed?: number;
            extra?: Record<string, unknown>;
        } = {};
        if (typeof meta.name === 'string' && meta.name.length > 0) {
            result.name = meta.name;
        }
        if (typeof meta.version === 'string' && meta.version.length > 0) {
            result.version = meta.version;
        }
        if (typeof meta.hard === 'string' && meta.hard.length > 0) {
            result.hard = meta.hard;
        }
        if (typeof meta.seed === 'number' && Number.isFinite(meta.seed)) {
            result.seed = meta.seed >>> 0;
        }
        if (meta.extra && typeof meta.extra === 'object') {
            result.extra = { ...meta.extra };
        }
        return result;
    }

    getMeta(): Readonly<IReplayMetadata> {
        return this.cloneMeta(this.meta);
    }

    setMeta(meta: Readonly<IReplayMetadata>): void {
        this.meta = this.cloneMeta(meta);
    }

    registerCommand(code: number, command: IReplayCommand): void {
        if (this.commands.has(code)) {
            dataCommonLogger.warn(17);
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
            config.autoStopOnComplete ?? true,
            config.ignoreOrphanPassive ?? false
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
        const base: IReplaySystemSave = this.array.slice();
        const meta = this.cloneMeta(this.meta);
        const hasMeta = Object.keys(meta).length > 0;
        const metaFields: Partial<IReplaySystemSave> = hasMeta
            ? {
                  meta,
                  ...(meta.hard ? { hard: meta.hard } : {})
              }
            : {};
        if (this.sandbox && !this.sandbox.ended) {
            const remaining = this.sandbox.getRemainingSlice();
            if (remaining && remaining.length > 0) {
                return {
                    ...base,
                    ...metaFields,
                    replayIndex: this.sandbox.getReplayed(),
                    remaining
                };
            }
        }
        return {
            ...base,
            ...metaFields
        };
    }

    loadState(state: IReplaySystemSave): void {
        this.array.setReplayArray(
            state.commandWidth,
            state.commandArray,
            state.paramArray,
            state.length
        );
        this.savedReplayIndex = state.replayIndex;
        if (state.meta) {
            this.meta = this.cloneMeta({
                ...state.meta,
                ...(state.meta.hard === undefined && state.hard
                    ? { hard: state.hard }
                    : {})
            });
        } else if (state.hard) {
            this.meta = this.cloneMeta({ hard: state.hard });
        } else {
            this.meta = {};
        }
    }
}
