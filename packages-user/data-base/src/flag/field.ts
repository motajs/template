import { shouldReplay } from '@user/data-common';
import { IFlagCommonField, IFlagCommonFieldHooks, IFlagSystem } from './types';
import { Hookable, HookController, IHookController } from '@motajs/common';
import { dataBaseLogger } from '../logger';

export class FlagCommonField<T>
    extends Hookable<IFlagCommonFieldHooks<T>>
    implements IFlagCommonField<T>
{
    readonly system: IFlagSystem;

    /** Flag 当前值 */
    private value: T;

    /** 此 Flag 的键名 */
    private readonly key: PropertyKey;

    constructor(system: IFlagSystem, key: PropertyKey, value: T) {
        super();
        this.system = system;
        this.key = key;
        this.value = value;
    }

    protected createController(
        hook: Partial<IFlagCommonFieldHooks<T>>
    ): IHookController<IFlagCommonFieldHooks<T>> {
        return new HookController(this, hook);
    }

    @shouldReplay('Flag field value set should be replayed.')
    set(value: T): void {
        this.value = value;
        this.forEachHook(hook => hook.onSetValue?.(value));
    }

    @shouldReplay('Flag field value set should be replayed.')
    add(value: number): void {
        if (typeof this.value !== 'number') {
            dataBaseLogger.warn(8, String(this.key));
            return;
        }
        // @ts-expect-error T 已通过运行时检查确认为 number
        this.value += value;
        this.forEachHook(hook => hook.onSetValue?.(this.value));
    }

    get(): T {
        return this.value;
    }

    toStructured(): any {
        return structuredClone(this.value);
    }

    fromStructured(data: any): void {
        this.value = structuredClone(data) as T;
    }
}
