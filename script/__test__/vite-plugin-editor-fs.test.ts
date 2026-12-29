import { describe, expect, it } from 'vitest';
import { resolveSafeProjectPath } from '../vite-plugin-editor-fs';

describe('vite-plugin-editor-fs path safety', () => {
    // 校验合法相对路径被解析在项目根目录内
    it('resolves normal relative paths inside project root', () => {
        const resolved = resolveSafeProjectPath(
            'D:\\project',
            'public/content/maps/MT0.jsonc'
        );
        expect(resolved.replace(/\\/g, '/')).toContain(
            'public/content/maps/MT0.jsonc'
        );
    });

    // 校验越界路径和绝对路径会被拒绝
    it('rejects parent traversal and absolute paths', () => {
        expect(() =>
            resolveSafeProjectPath('D:\\project', '../secret.txt')
        ).toThrow();
        expect(() =>
            resolveSafeProjectPath('D:\\project', '/etc/passwd')
        ).toThrow();
        expect(() =>
            resolveSafeProjectPath('D:\\project', 'C:\\Windows\\system.ini')
        ).toThrow();
    });

    // 校验 listDirectory 允许空字符串映射至项目根目录
    it('allows empty path only when allowEmpty is enabled', () => {
        expect(() => resolveSafeProjectPath('D:\\project', '')).toThrow();
        const root = resolveSafeProjectPath('D:\\project', '', true);
        expect(root.toLowerCase()).toContain('project');
    });
});
