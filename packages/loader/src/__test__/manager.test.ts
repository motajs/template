import { describe, expect, it } from 'vitest';
import { LoadManager } from '../manager';
import { LoadTask } from '../task';
import { LoadDataType } from '../types';

function createStreamResponse(
    chunks: Uint8Array[],
    contentLength?: string
): Response {
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            for (const chunk of chunks) {
                controller.enqueue(chunk);
            }
            controller.close();
        }
    });
    const headers = new Headers();
    if (contentLength !== undefined) {
        headers.set('Content-Length', contentLength);
    }
    return new Response(stream, { headers });
}

describe('LoadManager progress tracking', () => {
    // 验证响应缺少 Content-Length 时仍能逐步累计字节进度并在完成后达到 100%
    it('tracks incremental byte progress when Content-Length is missing', async () => {
        const manager = new LoadManager();
        const task = new LoadTask({
            identifier: 'no-len',
            url: '/no-len.bin',
            dataType: LoadDataType.Uint8Array
        });
        task.setStarter({
            start: async () =>
                createStreamResponse([new Uint8Array(64), new Uint8Array(128)])
        });
        manager.addTask(task);

        const ratios: number[] = [];
        for await (const _ of manager.load()) {
            ratios.push(manager.getByteRatio());
        }

        expect(manager.getLoadedByte()).toBe(192);
        expect(manager.getTotalByte()).toBe(192);
        expect(manager.getByteRatio()).toBe(1);
        expect(manager.getTaskRatio()).toBe(1);
        expect(ratios.some(r => r > 0)).toBe(true);
    });

    // 验证解压后流字节数大于压缩 Content-Length 时总字节自动修正且比例保持在 [0, 1]
    it('adjusts total bytes upward when decoded stream exceeds Content-Length', async () => {
        const manager = new LoadManager();
        const task = new LoadTask({
            identifier: 'gzipped',
            url: '/gzipped.bin',
            dataType: LoadDataType.Uint8Array
        });
        task.setStarter({
            start: async () =>
                createStreamResponse(
                    [new Uint8Array(100), new Uint8Array(150)],
                    '80'
                )
        });
        manager.addTask(task);

        for await (const _ of manager.load()) {
            expect(manager.getByteRatio()).toBeLessThanOrEqual(1);
            expect(manager.getLoadedByte()).toBeLessThanOrEqual(
                manager.getTotalByte()
            );
        }

        expect(manager.getLoadedByte()).toBe(250);
        expect(manager.getTotalByte()).toBe(250);
        expect(manager.getByteRatio()).toBe(1);
    });
});
