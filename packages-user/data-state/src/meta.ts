import { ISaveableContent } from '@user/data-common';
import { ICoreStateSaveMetadata } from './types';

export class CoreStateMetadata implements ISaveableContent<ICoreStateSaveMetadata> {
    saveState(): ICoreStateSaveMetadata {
        return { date: new Date() };
    }

    loadState(): void {}
}
