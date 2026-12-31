import { IAudioDecodeData, IAudioDecoder, IMotaAudioContext } from './types';

export class VanillaDecoder implements IAudioDecoder {
    constructor(readonly ac: IMotaAudioContext) {}

    create(): Promise<void> {
        return Promise.resolve();
    }

    destroy(): Promise<void> {
        return Promise.resolve();
    }

    private async decodeData(
        data: Uint8Array
    ): Promise<IAudioDecodeData | null> {
        if (data.buffer instanceof ArrayBuffer) {
            const buffer = await this.ac.ac.decodeAudioData(data.buffer);
            const decodedData: Float32Array<ArrayBuffer>[] = [];
            for (let i = 0; i < buffer.numberOfChannels; i++) {
                const data = buffer.getChannelData(i);
                decodedData.push(data);
            }
            const sampled = decodedData[0].length;
            const sampleRate = buffer.sampleRate;
            return {
                errors: [],
                channelData: decodedData,
                samplesDecoded: sampled,
                sampleRate
            };
        } else {
            return Promise.resolve(null);
        }
    }

    decode(data: Uint8Array): Promise<IAudioDecodeData | null> {
        return this.decodeData(data);
    }

    decodeAll(data: Uint8Array): Promise<IAudioDecodeData | null> {
        return this.decodeData(data);
    }

    flush(): Promise<IAudioDecodeData | null> {
        return Promise.resolve(null);
    }
}
