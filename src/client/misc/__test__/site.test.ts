import { afterEach, describe, expect, it, vi } from 'vitest';
import { IClientBase } from '@user/client-base';
import { ReplayArray, ReplayCode, ReplayCommandWidth } from '@user/data-common';
import {
    encodeUtf8Base64,
    notifyParentWindow,
    parseUrlReplayParams,
    reportStartGame,
    SITE_COMPETITION_UPLOAD_URL,
    SITE_UPLOAD_URL,
    SiteUploadStatus,
    uploadWinScore
} from '../site';

function createMockSiteState(): IClientBase {
    const attrs: Record<string, number> = {
        level: 3,
        hp: 12345,
        atk: 210,
        def: 150,
        mdef: 80,
        money: 660,
        exp: 420
    };
    const flags: Record<string, unknown> = {
        hard: 'hard',
        hardTitle: '困难',
        __steps__: 256,
        __seed__: 9527,
        __totalTime__: 185_400
    };
    return {
        isPC: true,
        loader: {
            getConfig: (key: string) =>
                key === 'core'
                    ? {
                          name: 'template',
                          title: '魔塔样板',
                          version: 'Ver 2.C',
                          levelChoose: [
                              {
                                  title: '困难',
                                  name: 'hard',
                                  hard: 3,
                                  color: 'red'
                              }
                          ]
                      }
                    : null
        },
        flags: {
            getFieldValueDefaults: (key: string, def: unknown) =>
                key in flags ? flags[key] : def
        },
        hero: {
            attribute: {
                getFinalAttribute: (key: string) => attrs[key] ?? 0
            }
        },
        replaySystem: {
            replaying: false
        },
        cbor: {
            toCBOR: () => new Uint8Array([1, 2, 3, 4])
        }
    } as unknown as IClientBase;
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('legacy site integration protocol (site.ts)', () => {
    // 验证 UTF-8 Base64 编码对中英文字符串编码正确
    it('encodes UTF-8 strings to Base64 accurately', () => {
        expect(encodeUtf8Base64('')).toBe('');
        expect(encodeUtf8Base64('hello')).toBe('aGVsbG8=');
        expect(encodeUtf8Base64('困难')).toBe('5Zuw6Zq+');
    });

    // 验证开局上报在本地环境跳过，并在允许发送时以旧站 FormData 协议提交到 /games/upload.php
    it('reports startGame with legacy FormData protocol and skips local origin by default', async () => {
        const state = createMockSiteState();
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            text: async () => 'ok'
        });
        vi.stubGlobal('fetch', fetchMock);
        vi.stubGlobal('window', {
            location: { protocol: 'http:', hostname: 'localhost' }
        });

        // 本地环境默认跳过网络上报
        const skipped = await reportStartGame(state, 'hard');
        expect(skipped.status).toBe(SiteUploadStatus.Skipped);
        expect(fetchMock).not.toHaveBeenCalled();

        // 允许发送时上报完整字段
        const result = await reportStartGame(state, 'hard', true);
        expect(result.status).toBe(SiteUploadStatus.Success);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe(SITE_UPLOAD_URL);
        expect(init.method).toBe('POST');
        const form = init.body as FormData;
        expect(form.get('type')).toBe('people');
        expect(form.get('name')).toBe('template');
        expect(form.get('version')).toBe('Ver 2.C');
        expect(form.get('platform')).toBe('PC');
        expect(form.get('hard')).toBe(encodeUtf8Base64('困难'));
        expect(form.get('hardCode')).toBe('3');
        expect(form.get('base64')).toBe('1');
    });

    // 验证通关成绩上报完整组装命名/匿名字段与比赛接口路由
    it('uploads win score with named, anonymous (hp=1), and competition options', async () => {
        const state = createMockSiteState();
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            text: async () => 'ok'
        });
        vi.stubGlobal('fetch', fetchMock);

        const named = await uploadWinScore(state, {
            username: '10086',
            ending: '真结局',
            norank: false,
            allowLocal: true
        });
        expect(named.status).toBe(SiteUploadStatus.Success);
        const [url1, init1] = fetchMock.mock.calls[0];
        expect(url1).toBe(SITE_UPLOAD_URL);
        const form1 = init1.body as FormData;
        expect(form1.get('type')).toBe('score');
        expect(form1.get('username')).toBe(encodeUtf8Base64('10086'));
        expect(form1.get('ending')).toBe(encodeUtf8Base64('真结局'));
        expect(form1.get('lv')).toBe('3');
        expect(form1.get('hp')).toBe('12345');
        expect(form1.get('atk')).toBe('210');
        expect(form1.get('def')).toBe('150');
        expect(form1.get('mdef')).toBe('80');
        expect(form1.get('money')).toBe('660');
        expect(form1.get('experience')).toBe('420');
        expect(form1.get('steps')).toBe('256');
        expect(form1.get('norank')).toBe('0');
        expect(form1.get('seed')).toBe('9527');
        expect(form1.get('totalTime')).toBe('185');
        expect(form1.get('route')).toBe('AQIDBA==');
        expect(form1.get('base64')).toBe('1');

        // 匿名上报按旧站口径固定 hp=1，比赛模式走 competition 接口
        await uploadWinScore(state, {
            username: null,
            ending: '普通结局',
            norank: true,
            isCompetition: true,
            allowLocal: true
        });
        const [url2, init2] = fetchMock.mock.calls[1];
        expect(url2).toBe(SITE_COMPETITION_UPLOAD_URL);
        const form2 = init2.body as FormData;
        expect(form2.get('hp')).toBe('1');
        expect(form2.get('username')).toBe('');
        expect(form2.get('norank')).toBe('1');
    });

    // 验证未显式设置统计标志时自动回退到录像步数、随机流种子与开局计时
    it('falls back to replay steps, seeded random seed, and elapsed play time when flags are absent', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            text: async () => 'ok'
        });
        vi.stubGlobal('fetch', fetchMock);
        vi.stubGlobal('window', {
            location: { protocol: 'https:', hostname: 'h5mota.com' }
        });

        const replayArr = new ReplayArray({
            commandWidth: ReplayCommandWidth.Uint8,
            initCommandLength: 32,
            initParamLength: 64,
            commandExpandMultiplier: 2,
            paramExpandMultiplier: 2,
            commandMaxLength: 1024,
            paramMaxLength: 2048
        });
        replayArr.add(ReplayCode.Up, []);
        replayArr.add(ReplayCode.Right, []);
        replayArr.add(ReplayCode.Down, []);
        replayArr.add(ReplayCode.Left, []);
        replayArr.add(ReplayCode.Teleport, [3, 4]);
        replayArr.add(ReplayCode.UseItem, [100]);
        replayArr.add(ReplayCode.Fly, ['MT1']);
        const savedReplay = {
            length: replayArr.length,
            commandWidth: replayArr.commandWidth,
            commandArray: replayArr.getCommandArray(),
            paramArray: replayArr.getParamArray()
        };
        const state = {
            isPC: true,
            loader: {
                getConfig: () => ({
                    name: 'tower',
                    version: '1.0',
                    levelChoose: []
                })
            },
            flags: {
                getFieldValueDefaults: (_key: string, def: unknown) => def
            },
            hero: {
                attribute: { getFinalAttribute: () => 10 }
            },
            replaySystem: {
                replaying: false,
                saveState: () => savedReplay
            },
            cbor: {
                toCBOR: () => new Uint8Array([1, 2])
            }
        } as unknown as IClientBase;

        await reportStartGame(state, '', true);
        await uploadWinScore(state, {
            username: 'tester',
            ending: '通关',
            allowLocal: true
        });

        const [, init] = fetchMock.mock.calls[1];
        const form = init.body as FormData;
        expect(form.get('steps')).toBe('5');
        expect(Number(form.get('seed'))).toBeGreaterThan(0);
        expect(Number(form.get('totalTime'))).toBeGreaterThanOrEqual(0);
    });

    // 验证父窗口 postMessage 仅在 iframe 内发送且携带标准消息结构
    it('posts parent window notifications only when embedded in an iframe', () => {
        const postMessage = vi.fn();
        const selfWin = { parent: { postMessage } };
        vi.stubGlobal('window', selfWin);

        notifyParentWindow('win', { ending: '真结局', hp: 500 });
        expect(postMessage).toHaveBeenCalledWith(
            {
                source: 'mota-next',
                type: 'win',
                payload: { ending: '真结局', hp: 500 }
            },
            '*'
        );

        // 非 iframe（parent === window）不触发 postMessage
        postMessage.mockClear();
        const topWin: Record<string, unknown> = { postMessage };
        topWin.parent = topWin;
        vi.stubGlobal('window', topWin);
        notifyParentWindow('lose', { reason: '阵亡' });
        expect(postMessage).not.toHaveBeenCalled();
    });

    // 验证 URL 录像查询参数解析支持内联 Base64、远程地址与校验模式
    it('parses replay and replayUrl query parameters with optional verify mode', () => {
        expect(parseUrlReplayParams('')).toBeNull();
        expect(parseUrlReplayParams('?foo=bar')).toBeNull();
        expect(parseUrlReplayParams('?replay=AQIDBA==')).toEqual({
            inlineBase64: 'AQIDBA==',
            url: undefined,
            verify: false
        });
        expect(
            parseUrlReplayParams('?replayUrl=%2Froutes%2F1.h5route&mode=verify')
        ).toEqual({
            inlineBase64: undefined,
            url: '/routes/1.h5route',
            verify: true
        });
    });
});
