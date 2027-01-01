import { ISaveableContent } from '@user/data-common';
import { ICoreStateSaveMetadata } from './types';

export type SaveMetadataProvider = () => Omit<ICoreStateSaveMetadata, 'date'>;

export class CoreStateMetadata implements ISaveableContent<ICoreStateSaveMetadata> {
    constructor(private readonly provider?: SaveMetadataProvider) {}

    saveState(): ICoreStateSaveMetadata {
        const extra = this.provider?.();
        if (!extra) {
            return { date: new Date() };
        }
        return {
            date: new Date(),
            ...(extra.name ? { name: extra.name } : {}),
            ...(extra.version ? { version: extra.version } : {}),
            ...(extra.hard ? { hard: extra.hard } : {})
        };
    }

    loadState(): void {}
}
