import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger, ILoggerRecord, logger, LogLevel } from '../logger';

afterEach(() => {
    vi.restoreAllMocks();
    logger.enable();
});

describe('Scoped Logger hub', () => {
    // 验证命名空间子 Logger 独立解析数字码与字符串码并输出模块专属文档链接
    it('supports numeric and string codes with scoped console output and doc URLs', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const scoped = createLogger('test-mod', {
            error: {
                1: 'Invalid value $1 at $2.',
                'bad-state': 'Unexpected state: $1.'
            },
            warn: {
                1: 'Deprecated option $1.',
                'slow-op': 'Operation took $1ms.'
            }
        });

        scoped.error(1, 'foo', 'bar');
        scoped.error('bad-state', 'closed');
        scoped.warn(1, 'legacy');
        scoped.warn('slow-op', '200');

        expect(errSpy).toHaveBeenCalledWith(
            expect.stringContaining(
                '[ERROR test-mod:1] Invalid value foo at bar.'
            )
        );
        expect(errSpy).toHaveBeenCalledWith(
            expect.stringContaining('/_docs/logger/test-mod.html#error-1')
        );
        expect(errSpy).toHaveBeenCalledWith(
            expect.stringContaining(
                '[ERROR test-mod:bad-state] Unexpected state: closed.'
            )
        );
        expect(errSpy).toHaveBeenCalledWith(
            expect.stringContaining(
                '/_docs/logger/test-mod.html#error-bad-state'
            )
        );
        expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining(
                '[WARNING test-mod:1] Deprecated option legacy.'
            )
        );
        expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining('/_docs/logger/test-mod.html#warn-1')
        );
        expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining(
                '[WARNING test-mod:slow-op] Operation took 200ms.'
            )
        );
    });

    // 验证全局 logger.catch 统一捕获所有子 Logger 的错误、警告与日志，记录正确级别并在退出后复位捕获态
    it('captures scoped errors, warnings, and logs with accurate levels and resets catching state', () => {
        const scoped = createLogger('catch-mod', {
            error: { 1: 'Err $1' },
            warn: { 2: 'Warn $1' }
        });

        const outer = logger.catch(() => {
            scoped.error(1, 'e1');
            const inner = logger.catch(() => {
                scoped.warn(2, 'w1');
                return 'inner-ret';
            });
            scoped.log('plain-log');
            return inner;
        });

        expect(outer.ret.ret).toBe('inner-ret');
        expect(outer.ret.info).toEqual([
            {
                scope: 'catch-mod',
                code: 2,
                level: LogLevel.WARNING,
                message: 'Warn w1'
            }
        ]);
        expect(outer.info).toEqual([
            {
                scope: 'catch-mod',
                code: 1,
                level: LogLevel.ERROR,
                message: 'Err e1'
            },
            {
                scope: 'catch-mod',
                level: LogLevel.LOG,
                message: 'plain-log'
            }
        ]);

        // 退出 catch 后不应继续向内部缓冲区泄露或抑制正常输出
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        scoped.error(1, 'after');
        expect(errSpy).toHaveBeenCalledTimes(1);
    });

    // 验证自定义 sink 订阅与退订可完整接收子 Logger 记录，且未知码会回退到 common:1
    it('dispatches records to custom sinks and falls back to common:1 for undefined codes', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const records: ILoggerRecord[] = [];
        const unsub = logger.addSink(rec => records.push(rec));

        const scoped = createLogger('sink-mod', {
            warn: { 1: 'Hello $1' }
        });
        scoped.warn(1, 'world');
        scoped.error(999);

        expect(records).toHaveLength(2);
        expect(records[0]).toMatchObject({
            scope: 'sink-mod',
            level: LogLevel.WARNING,
            code: 1,
            message: 'Hello world'
        });
        expect(records[1]).toMatchObject({
            scope: 'common',
            level: LogLevel.ERROR,
            code: 1,
            message: "No log message is defined for error code 'sink-mod:999'."
        });

        unsub();
        scoped.warn(1, 'after-unsub');
        expect(records).toHaveLength(2);
    });
});
