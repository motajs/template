import { Encoder, FLOAT32_OPTIONS } from 'cbor-x';
import {
    ICBOREncoder,
    ISaveableContent,
    ISaveRead,
    SaveCompression
} from './types';

export class CBOREncoder implements ICBOREncoder {
    /** CBOR 编解码器，支持所有 structuredClone 类型 */
    private readonly cbor: Encoder;

    constructor() {
        this.cbor = new Encoder({
            useRecords: false,
            mapsAsObjects: true,
            tagUint8Array: true,
            structuredClone: true,
            useFloat32: FLOAT32_OPTIONS.NEVER
        });
    }

    toCBOR<T>(
        state: ISaveableContent<T>,
        compression: SaveCompression = SaveCompression.HighCompression
    ): Uint8Array {
        const payload: ISaveRead<T> = {
            compression,
            data: state.saveState(compression)
        };
        return this.cbor.encode(payload);
    }

    fromCBOR<T = ReadonlyMap<string, unknown>>(
        data: Uint8Array,
        target?: ISaveableContent<T>
    ): ISaveRead<T> {
        const decoded = this.cbor.decode(data) as ISaveRead<T>;
        if (target) {
            target.loadState(decoded.data, decoded.compression);
        }
        return decoded;
    }
}
