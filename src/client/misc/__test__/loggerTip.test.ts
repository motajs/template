import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '@motajs/common';
import {
    installBrowserLoggerTipSink,
    uninstallBrowserLoggerTipSink
} from '../loggerTip';

afterEach(() => {
    uninstallBrowserLoggerTipSink();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('Browser logger DOM tip sink', () => {
    // 验证客户端 DOM sink 幂等注册、按错误/警告级别更新右下角提示样式并在卸载时清理节点
    it('shows error and warning tips via browser DOM sink and cleans up on uninstall', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});

        const created: Array<{
            style: Record<string, string>;
            textContent: string;
            remove: ReturnType<typeof vi.fn>;
        }> = [];
        const appendChild = vi.fn();
        vi.stubGlobal('document', {
            createElement: () => {
                const el = {
                    style: {} as Record<string, string>,
                    textContent: '',
                    remove: vi.fn()
                };
                created.push(el);
                return el;
            },
            body: { appendChild }
        });

        const scoped = createLogger('tip-test', {
            error: { 1: 'Boom' },
            warn: { 1: 'Careful' }
        });

        installBrowserLoggerTipSink();
        installBrowserLoggerTipSink();

        scoped.log('ignored-by-tip');
        expect(created).toHaveLength(0);

        scoped.warn(1);
        expect(created).toHaveLength(1);
        expect(appendChild).toHaveBeenCalledTimes(1);
        expect(created[0].style.color).toBe('gold');
        expect(created[0].style.display).toBe('block');

        scoped.error(1);
        expect(created).toHaveLength(1);
        expect(created[0].style.color).toBe('lightcoral');

        uninstallBrowserLoggerTipSink();
        expect(created[0].remove).toHaveBeenCalledTimes(1);
    });
});
