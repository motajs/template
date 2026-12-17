import {
    IFlagCommonField,
    IFlagSystem,
    IFlagSystemHooks,
    IFlagSystemSave
} from './types';
import { FlagCommonField } from './field';
import { shouldReplay } from '@user/data-common';
import { Hookable, HookController, IHookController } from '@motajs/common';

export class FlagSystem
    extends Hookable<IFlagSystemHooks>
    implements IFlagSystem
{
    private readonly fieldMap: Map<PropertyKey, IFlagCommonField<any>> =
        new Map();

    protected createController(
        hook: Partial<IFlagSystemHooks>
    ): IHookController<IFlagSystemHooks> {
        return new HookController(this, hook);
    }

    occupied(field: PropertyKey): boolean {
        return this.fieldMap.has(field);
    }

    @shouldReplay('Flag field set should be replayed.')
    setField<T>(field: PropertyKey, value: T): IFlagCommonField<T> {
        return this.getOrInsert(field, value);
    }

    getField<T>(field: PropertyKey): IFlagCommonField<T> | null {
        return this.fieldMap.get(field) ?? null;
    }

    getOrInsert<T>(field: PropertyKey, defaultValue: T): IFlagCommonField<T> {
        const exist = this.fieldMap.has(field);
        const f = this.fieldMap.getOrInsertComputed(
            field,
            () => new FlagCommonField<T>(this, field, defaultValue)
        );
        if (!exist) {
            this.forEachHook(hook => hook.onInsertField?.(field, f));
        }
        return f;
    }

    getOrInsertComputed<K extends PropertyKey, T>(
        field: K,
        defaultValue: (field: K) => T
    ): IFlagCommonField<T> {
        const exist = this.fieldMap.has(field);
        const f = this.fieldMap.getOrInsertComputed(
            field,
            () => new FlagCommonField<T>(this, field, defaultValue(field))
        );
        if (!exist) {
            this.forEachHook(hook => hook.onInsertField?.(field, f));
        }
        return f;
    }

    @shouldReplay('Flag field deleting should be replayed.')
    deleteField(field: PropertyKey): void {
        this.fieldMap.delete(field);
        this.forEachHook(hook => hook.onDeleteField?.(field));
    }

    setFieldValue(field: PropertyKey, value: any): void {
        this.getOrInsert(field, value).set(value);
    }

    addFieldValue(field: PropertyKey, value: number): void {
        this.getOrInsert(field, 0).add(value);
    }

    getFieldValue<T>(field: PropertyKey): T | undefined {
        return this.fieldMap.get(field)?.get();
    }

    getFieldValueDefaults<T>(field: PropertyKey, defaultValue: T): T {
        return this.getOrInsert(field, defaultValue).get();
    }

    saveState(): IFlagSystemSave {
        const fields: Map<PropertyKey, any> = new Map();
        for (const [key, field] of this.fieldMap) {
            fields.set(key, field.toStructured());
        }
        return { fields };
    }

    loadState(state: IFlagSystemSave): void {
        this.fieldMap.clear();
        this.forEachHook(hook => hook.onClearFields?.());
        for (const [key, data] of state.fields) {
            const field = new FlagCommonField(this, key, void 0);
            field.fromStructured(data);
            this.fieldMap.set(key, field);
            this.forEachHook(hook => hook.onInsertField?.(key, field));
        }
    }
}
