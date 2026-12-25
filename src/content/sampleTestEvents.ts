import { StatementType } from '@motajs/anon-tokyo';
import {
    EventTrigger,
    FaceDirection,
    GameEventFunction,
    ObjectMoveType
} from '@user/data-common';
import { IBlockEventEnv, IBlockEventParam } from '@user/data-system';
import { ICoreState } from '@user/data-state';
import { TextBubblePosition, TextBubbleTargetType } from '@/client/event/types';

async function callBuiltIn(
    env: IBlockEventEnv,
    functionName: string,
    parameters: Record<string, any>
): Promise<unknown> {
    return env.system.executor.interpreter.exec(
        [
            {
                type: StatementType.Call,
                functionName,
                builtIn: true,
                async: true,
                parameters
            }
        ],
        {},
        env
    );
}

//#region 测试大厅 NPC

/** 一键测试补给官（sampleTestHub: 2,6） */
async function handleHubSupplyNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const supplyItems: readonly [string, number][] = [
        ['book', 1],
        ['fly', 1],
        ['pickaxe', 5],
        ['icePickaxe', 5],
        ['freezeBadge', 1],
        ['bomb', 5],
        ['centerFly', 5],
        ['earthquake', 2],
        ['lifeWand', 5],
        ['jumpShoes', 1],
        ['skill1', 1],
        ['bigKey', 2],
        ['yellowKey', 5],
        ['blueKey', 3],
        ['redKey', 2],
        ['greenKey', 2],
        ['steelKey', 2],
        ['poisonWine', 2],
        ['weakWine', 2],
        ['curseWine', 2]
    ];
    for (const [itemId, count] of supplyItems) {
        if (state.hero.items.itemCount(itemId) < count) {
            state.hero.items.addItem(
                itemId,
                count - state.hero.items.itemCount(itemId)
            );
        }
    }
    const attr = state.hero.getModifiableAttribute();
    attr.set('hp', Math.max(attr.getBaseAttribute('hp'), 10000));
    attr.set('manamax', Math.max(attr.getBaseAttribute('manamax'), 100));
    attr.set('mana', Math.max(attr.getBaseAttribute('mana'), 50));
    attr.set('atk', Math.max(attr.getBaseAttribute('atk'), 120));
    attr.set('def', Math.max(attr.getBaseAttribute('def'), 100));
    attr.add('money', 500);
    attr.add('exp', 300);

    await callBuiltIn(env, 'text', {
        title: '补给仙子',
        icon: 'fairy',
        text: '已发放全套测试道具、钥匙、50 魔力、500 金币与 300 经验！\n按 H 查看动态操作说明，按 V 打开快捷商店，按 Ctrl+B 打开数据统计。'
    });
}

/** 经验商店与快捷商店开关测试员（sampleTestHub: 4,6） */
async function handleHubShopNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const lockOnDamage = state.flags.getFieldValueDefaults(
        'disableShopOnDamage',
        false
    );
    await callBuiltIn(env, 'choices', {
        title: '商店系统测试',
        text: `当前伤害格禁快捷商店（disableShopOnDamage）：${lockOnDamage ? '开启' : '关闭'}`,
        flagKey: 'testChoice',
        choices: [
            ['openExp', '打开经验商店'],
            ['toggleLock', '切换伤害格禁商店'],
            ['cancel', '取消']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'openExp') {
        await callBuiltIn(env, 'openShop', { id: 'expShop', open: true });
    } else if (choice === 'toggleLock') {
        state.flags.setFieldValue('disableShopOnDamage', !lockOnDamage);
        await callBuiltIn(env, 'tip', {
            text: `disableShopOnDamage 已切换为 ${!lockOnDamage ? '开启' : '关闭'}`
        });
    }
}

/** 快捷公共事件属性商店 */
async function handleQuickEventShop(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const attr = state.hero.getModifiableAttribute();
    while (true) {
        const money = attr.getBaseAttribute('money');
        await callBuiltIn(env, 'choices', {
            title: '测试属性加点祭坛',
            text: `当前金币：${money}，每次消耗 25 金币提升属性：`,
            flagKey: 'testChoice',
            choices: [
                ['atk', '攻击 +10（25 金币）'],
                ['def', '防御 +10（25 金币）'],
                ['hp', '生命 +500（25 金币）'],
                ['cancel', '离开']
            ]
        });
        const choice = state.flags.getFieldValue<string>('testChoice');
        if (choice === 'cancel' || !choice) break;
        if (attr.getBaseAttribute('money') < 25) {
            await callBuiltIn(env, 'tip', { text: '金币不足 25！' });
            continue;
        }
        attr.add('money', -25);
        if (choice === 'atk') attr.add('atk', 10);
        else if (choice === 'def') attr.add('def', 10);
        else if (choice === 'hp') attr.add('hp', 500);
        await callBuiltIn(env, 'tip', { text: '属性强化成功！' });
    }
}

/** 确定性随机 rand 测试员（sampleTestHub: 6,6） */
async function handleHubRandNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    await callBuiltIn(env, 'rand', { max: 100, flagKey: 'randA' });
    await callBuiltIn(env, 'rand', { max: 100, flagKey: 'randB' });
    await callBuiltIn(env, 'rand', { max: 100, flagKey: 'randC' });
    await callBuiltIn(env, 'text', {
        title: '随机流测试员',
        icon: 'wizard',
        text: '本次确定性随机结果（0~99）：\n${flag:randA} / ${flag:randB} / ${flag:randC}\n\n可先存档再对话，然后读档再对话，验证同一种子序列完全一致。'
    });
}

/** 存档、选项进阶与结局流程测试员（sampleTestHub: 8,6） */
async function handleHubSaveEndNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const forbid = state.flags.getFieldValueDefaults('forbidSave', false);
    await callBuiltIn(env, 'choices', {
        title: '存档 / 选项 / 结局测试',
        text: `当前 forbidSave：${forbid ? '禁止手动存档' : '允许'}（含彩色/禁用/图标选项演示）`,
        flagKey: 'testChoice',
        choices: [
            ['toggleForbid', '切换禁手动存档', { color: '#ffdd66' }],
            [
                'callSaveBypass',
                '剧情存盘 callSave',
                { icon: 'yellowKey', color: '#88ff88' }
            ],
            ['disabledDemo', '禁用项（不可选）', { need: false }],
            ['triggerLose', '触发战败流程', { color: '#ff8888' }],
            ['triggerWin', '触发胜利结局', { color: '#66ccff' }],
            ['cancel', '返回']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'toggleForbid') {
        await callBuiltIn(env, 'forbidSave', { forbid: !forbid });
        await callBuiltIn(env, 'tip', {
            text: `forbidSave 已设为 ${!forbid ? '禁止' : '允许'}`
        });
    } else if (choice === 'callSaveBypass') {
        await callBuiltIn(env, 'callSave', { ignoreForbid: true });
    } else if (choice === 'triggerLose') {
        await callBuiltIn(env, 'lose', { reason: '测试战败流程' });
    } else if (choice === 'triggerWin') {
        await callBuiltIn(env, 'win', {
            reason: '测试通关结局',
            norank: true,
            noexit: true
        });
    }
}

/** 虚弱与中毒状态切换员（sampleTestHub: 10,6） */
async function handleHubStatusNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    await callBuiltIn(env, 'choices', {
        title: '虚弱 / 中毒 / 瞬移测试',
        text: '测试百分比虚弱、固定值虚弱以及中毒状态下单击瞬移扣毒逻辑：',
        flagKey: 'testChoice',
        choices: [
            ['weakPct', '比例虚弱 25%'],
            ['weakFixed', '固定虚弱 -20'],
            ['poison', '施加中毒 50/步'],
            ['clear', '清除全部异常'],
            ['cancel', '取消']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'weakPct') {
        state.flags.setFieldValue('weakValue', 0.25);
        state.flags.setFieldValue('weak', true);
    } else if (choice === 'weakFixed') {
        state.flags.setFieldValue('weakValue', 20);
        state.flags.setFieldValue('weak', true);
    } else if (choice === 'poison') {
        state.flags.setFieldValue('poison', 50);
    } else if (choice === 'clear') {
        state.flags.setFieldValue('weakValue', 0);
        state.flags.setFieldValue('weak', false);
        state.flags.setFieldValue('poison', 0);
    }
}

//#endregion

//#region 战斗与显伤测试场事件

/** 首次进入战斗测试场时用 setEnemy 动态配置光环、捕捉、自爆、退化、支援及多回合数值 */
async function handleCombatFirstArrive(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    await callBuiltIn(env, 'setEnemy', {
        enemy: 147,
        attr: { hp: 400, atk: 160, def: 60, money: 10 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 191,
        attr: { name: '不叠加光环+20%', hp: 360, atk: 150, def: 50, money: 5 },
        special: {
            add: [
                [
                    23,
                    {
                        range: 3,
                        square: true,
                        hpBuff: 20,
                        atkBuff: 0,
                        defBuff: 0,
                        add: false
                    }
                ]
            ]
        }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 192,
        attr: { name: '不叠加光环+50%', hp: 420, atk: 155, def: 55, money: 5 },
        special: {
            add: [
                [
                    23,
                    {
                        range: 2,
                        square: true,
                        hpBuff: 50,
                        atkBuff: 0,
                        defBuff: 0,
                        add: false
                    }
                ]
            ]
        }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 193,
        attr: { name: '线性光环+10%', hp: 380, atk: 145, def: 50, money: 5 },
        special: {
            add: [
                [
                    23,
                    {
                        range: 3,
                        square: true,
                        hpBuff: 10,
                        atkBuff: 0,
                        defBuff: 0,
                        add: true
                    }
                ]
            ]
        }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 194,
        attr: { name: '捕捉卫兵', hp: 450, atk: 165, def: 60, money: 5 },
        special: { add: [[25, null]] }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 195,
        attr: { name: '自爆史莱姆', hp: 350, atk: 150, def: 45, money: 5 },
        special: { add: [[17, null]] }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 196,
        attr: { name: '退化弓兵', hp: 420, atk: 160, def: 55, money: 5 },
        special: { add: [[19, { atkValue: 2, defValue: 2 }]] }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 197,
        attr: { name: '支援邪眼', hp: 360, atk: 170, def: 60, money: 5 },
        special: { add: [[24, null]] }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 143,
        attr: { hp: 380, atk: 165, def: 50, money: 8, point: 1 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 141,
        attr: { hp: 15, atk: 135, def: 0, money: 5 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 153,
        attr: { hp: 500, atk: 185, def: 65, money: 15 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 163,
        attr: { hp: 380, atk: 155, def: 55, money: 6 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 172,
        attr: { hp: 460, atk: 170, def: 60, money: 17 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 145,
        attr: { hp: 420, atk: 165, def: 55, money: 16 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 173,
        attr: { hp: 300, atk: 175, def: 55, money: 12 }
    });
    await callBuiltIn(env, 'setEnemy', {
        enemy: 198,
        attr: { name: '多特技测试怪', hp: 500, atk: 165, def: 60, money: 20 },
        special: {
            add: [
                [1, null],
                [2, null],
                [4, 2],
                [5, 50],
                [6, 20],
                [7, 2],
                [9, { vampire: 20, add: false }],
                [10, 15],
                [11, 0.2],
                [12, null],
                [15, null],
                [17, null],
                [19, { atkValue: 1, defValue: 1 }],
                [20, 30],
                [21, null],
                [27, null]
            ]
        }
    });
    await callBuiltIn(env, 'tip', {
        text: '战斗与显伤测试场就绪！按 X 查看怪物手册，或对话左下巫师切换测试开关。'
    });
}

/** 战斗与地图伤害规则开关 NPC（sampleTestCombat: 2,10） */
async function handleCombatSwitchNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const zoneSquare = state.flags.getFieldValueDefaults('zoneSquare', false);
    const allowDeadZone = state.flags.getFieldValueDefaults(
        'allowDeadZone',
        false
    );
    const betweenMax = state.flags.getFieldValueDefaults(
        'betweenDamageMax',
        true
    );
    const addPoint = state.flags.getFieldValueDefaults('enableAddPoint', false);

    await callBuiltIn(env, 'choices', {
        title: '战斗与显伤规则开关',
        text: `zoneSquare=${zoneSquare} | allowDeadZone=${allowDeadZone} | betweenDamageMax=${betweenMax} | enableAddPoint=${addPoint}`,
        flagKey: 'testChoice',
        choices: [
            ['zoneSquare', '切换九宫格范围'],
            ['allowDeadZone', '切换死区拦截'],
            ['betweenMax', '切换夹击封顶'],
            ['addPoint', '切换打怪加点'],
            ['lowHp', '生命降至 50'],
            ['fullHp', '恢复生命 10000'],
            ['cancel', '返回']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'zoneSquare') {
        state.flags.setFieldValue('zoneSquare', !zoneSquare);
    } else if (choice === 'allowDeadZone') {
        state.flags.setFieldValue('allowDeadZone', !allowDeadZone);
    } else if (choice === 'betweenMax') {
        state.flags.setFieldValue('betweenDamageMax', !betweenMax);
    } else if (choice === 'addPoint') {
        state.flags.setFieldValue('enableAddPoint', !addPoint);
    } else if (choice === 'lowHp') {
        state.hero.getModifiableAttribute().set('hp', 50);
    } else if (choice === 'fullHp') {
        state.hero.getModifiableAttribute().set('hp', 10000);
    }
}

//#endregion

//#region 道具、门锁与装备测试场事件

/** 铁门免钥匙开关 NPC（sampleTestItems: 11,4） */
async function handleItemsSteelDoorNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const bypass = state.flags.getFieldValueDefaults(
        'steelDoorWithoutKey',
        false
    );
    await callBuiltIn(env, 'choices', {
        title: '铁门规则测试',
        text: `当前 steelDoorWithoutKey：${bypass ? '免钥匙开启' : '需要铁门钥匙'}`,
        flagKey: 'testChoice',
        choices: [
            ['toggle', '切换铁门免钥匙'],
            ['clearSteelKey', '清空铁门钥匙'],
            ['cancel', '取消']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'toggle') {
        state.flags.setFieldValue('steelDoorWithoutKey', !bypass);
    } else if (choice === 'clearSteelKey') {
        const count = state.hero.items.itemCount('steelKey');
        if (count > 0) state.hero.items.addItem('steelKey', -count);
        await callBuiltIn(env, 'tip', { text: '已清空铁门钥匙！' });
    }
}

/** 道具与装备测试助手（sampleTestItems: 1,10） */
async function handleItemsHelperNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    await callBuiltIn(env, 'text', {
        title: '道具与装备测试指南',
        icon: 'thief',
        text: '1. 按 1 破左侧黄墙，按 2 炸左侧卫兵，按 3 在底部 (6,11) 测试对称飞预览确认框，面对熔岩 (2,5) / 冰墙 (3,5) 按 4 智能使用冰冻徽章/破冰镐，拾取生命魔杖后按 4 测批量输入，按 F 切换二倍斩。\n2. 拾取左下第二本怪物手册，按 T 验证永久道具可叠加持有多个。\n3. 拾取 (2,9) 破旧的剑与 (3,9) 破旧的盾后按 Q/T 互切界面，用 Shift+Alt+1 保存套装、Alt+1 切换套装。\n4. 使用大黄门钥匙可一次带动画开启上方三扇黄门并触发 (8,2) 开门后事件。'
    });
}

//#endregion

//#region 事件、对话、特效与图层测试场事件

/** 气泡对话与非阻塞/平滑移动文本框测试（sampleTestEvents: 2,5） */
async function handleEventsBubbleNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    await callBuiltIn(env, 'text', {
        title: '勇士气泡',
        text: '这是贴靠勇士的气泡对话（TextBubbleTargetType.Hero）！\n按住 Ctrl 可测试快进。',
        bubble: {
            target: TextBubbleTargetType.Hero,
            position: TextBubblePosition.Auto
        }
    });
    await callBuiltIn(env, 'text', {
        title: '坐标气泡',
        icon: 'fairy',
        text: '这是贴靠坐标 (2,5) 上方的气泡对话（TextBubbleTargetType.Position）！',
        bubble: {
            target: TextBubbleTargetType.Position,
            x: 2,
            y: 5,
            position: TextBubblePosition.Up
        }
    });
    await callBuiltIn(env, 'text', {
        code: 55,
        async: true,
        loc: [120, 120, 220, 72],
        anc: [0.5, 0.5],
        title: '非阻塞文本框',
        text: '正在执行 moveTextBox 平滑移动 600ms...'
    });
    await callBuiltIn(env, 'moveTextBox', {
        code: 55,
        loc: [296, 300, 220, 72],
        time: 600
    });
    await callBuiltIn(env, 'sleep', { time: 400 });
    await callBuiltIn(env, 'clearTextBox', { code: 55 });
    await callBuiltIn(env, 'tip', { text: '气泡与非阻塞文本框测试完毕！' });
}

/** setText 样式、autoText、input 与 wait 测试（sampleTestEvents: 4,5） */
async function handleEventsTextInputNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    await callBuiltIn(env, 'setText', {
        interval: 35,
        borderColor: '#00e5ff'
    });
    await callBuiltIn(env, 'autoText', {
        title: '打字机 + 自动关闭',
        text: '这段文本以 35ms 逐字打出并带青色边框，打完 1.5 秒后自动关闭。',
        time: 1500
    });
    await callBuiltIn(env, 'setText', { reset: true });
    await callBuiltIn(env, 'input', {
        text: '请输入任意文本（验证默认值预填与回车提交 / ESC 取消）：',
        defaultValue: '默认测试文本',
        flagKey: 'testInput'
    });
    await callBuiltIn(env, 'tip', {
        text: '你输入了：${flag:testInput}，请点击地图任意格测试 wait 坐标'
    });
    await callBuiltIn(env, 'wait', { writeFlags: true });
    const wx = state.flags.getFieldValue('x');
    const wy = state.flags.getFieldValue('y');
    const wt = state.flags.getFieldValue('type');
    await callBuiltIn(env, 'tip', {
        text: `wait 结果：type=${String(wt)}, x=${String(wx)}, y=${String(wy)}`
    });
}

/** 强制移动、勇士透明度渐变与跟随者测试（sampleTestEvents: 6,5） */
async function handleEventsHeroNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    await callBuiltIn(env, 'follow', { tile: 'fairy' });
    await callBuiltIn(env, 'setHeroOpacity', { opacity: 0.25, time: 500 });
    await callBuiltIn(env, 'moveHero', {
        ignoreTerrain: true,
        time: 120,
        steps: [
            { type: ObjectMoveType.Dir, move: FaceDirection.Up },
            { type: ObjectMoveType.Dir, move: FaceDirection.Up },
            { type: ObjectMoveType.Dir, move: FaceDirection.Down },
            { type: ObjectMoveType.Dir, move: FaceDirection.Down }
        ]
    });
    await callBuiltIn(env, 'setHeroOpacity', { opacity: 1, time: 500 });
    await callBuiltIn(env, 'unfollow', { all: true });
    await callBuiltIn(env, 'tip', {
        text: '强制穿墙移动、透明度渐变与跟随者演示完成！'
    });
}

/** replaceBlock、bg/fg 图层显隐、前景虚化与半透明图块渐变测试（sampleTestEvents: 8,5） */
async function handleEventsMapLayerNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const bgHidden = state.flags.getFieldValueDefaults('testBgHidden', false);
    const fgHidden = state.flags.getFieldValueDefaults('testFgHidden', false);
    const blurFg = state.flags.getFieldValueDefaults('blurFg', true);
    await callBuiltIn(env, 'choices', {
        title: '图块替换、半透明与图层测试',
        text: `bg 蓝墙：${bgHidden ? '隐藏' : '显示'} | fg 前景：${fgHidden ? '隐藏' : '显示'} | 前景虚化(blurFg)：${blurFg ? '开启' : '关闭'}`,
        flagKey: 'testChoice',
        choices: [
            ['replaceToGem', '黄墙全换红宝石'],
            ['replaceToWall', '红宝石换回黄墙'],
            ['toggleBg', '切换 bg 蓝墙显隐'],
            ['toggleFg', '切换 fg 前景显隐'],
            ['toggleBlurFg', '切换前景自动虚化 (blurFg)'],
            ['demoBlockAlpha', '演示 (4,10) 半透明与渐变切换'],
            ['cancel', '返回']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'replaceToGem') {
        await callBuiltIn(env, 'replaceBlock', {
            from: 'yellowWall',
            to: 'redGem'
        });
    } else if (choice === 'replaceToWall') {
        await callBuiltIn(env, 'replaceBlock', {
            from: 'redGem',
            to: 'yellowWall'
        });
    } else if (choice === 'toggleBg') {
        if (bgHidden) {
            await callBuiltIn(env, 'showBgFgMap', { layer: 'bg' });
            state.flags.setFieldValue('testBgHidden', false);
        } else {
            await callBuiltIn(env, 'hideBgFgMap', { layer: 'bg' });
            state.flags.setFieldValue('testBgHidden', true);
        }
    } else if (choice === 'toggleFg') {
        if (fgHidden) {
            await callBuiltIn(env, 'showBgFgMap', { layer: 'fg' });
            state.flags.setFieldValue('testFgHidden', false);
        } else {
            await callBuiltIn(env, 'hideBgFgMap', { layer: 'fg' });
            state.flags.setFieldValue('testFgHidden', true);
        }
    } else if (choice === 'toggleBlurFg') {
        const next = !blurFg;
        state.flags.setFieldValue('blurFg', next);
        await callBuiltIn(env, 'tip', {
            text: next
                ? '已开启前景自动虚化，走入右下角 (8..10,9..10) 观察遮挡虚化'
                : '已关闭前景自动虚化，走入右下角 (8..10,9..10) 前景将完全遮挡勇士'
        });
    } else if (choice === 'demoBlockAlpha') {
        await callBuiltIn(env, 'animateSetBlock', {
            x: 4,
            y: 10,
            tile: 'yellowWall',
            time: 500
        });
        await callBuiltIn(env, 'setBlockOpacity', {
            x: 4,
            y: 10,
            opacity: 0.45
        });
        await callBuiltIn(env, 'tip', {
            text: '(4,10) 已设为 0.45 半透明，下方 bg 蓝墙应透出；即将交叉切换为红宝石并淡出'
        });
        await callBuiltIn(env, 'sleep', { time: 800 });
        await callBuiltIn(env, 'animateSetBlock', {
            x: 4,
            y: 10,
            tile: 'redGem',
            time: 600
        });
        await callBuiltIn(env, 'sleep', { time: 500 });
        await callBuiltIn(env, 'animateSetBlock', {
            x: 4,
            y: 10,
            tile: 0,
            time: 500
        });
        await callBuiltIn(env, 'tip', {
            text: '(4,10) 半透明与图块渐变切换演示完成！'
        });
    }
}

/** 画面特效、灯光、天气、音频与状态栏测试（sampleTestEvents: 10,5） */
async function handleEventsFxAudioNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    await callBuiltIn(env, 'choices', {
        title: '特效 / 音频 / 状态栏测试',
        text: '选择要验证的视觉、音频或状态栏指令：',
        flagKey: 'testChoice',
        choices: [
            ['curtainOn', '开启跨层紫色幕布'],
            ['curtainOff', '清除幕布'],
            ['flashVibrate', '闪屏震动 + 音效'],
            ['lightNormal', '光照：普通圆形光 + 下雨'],
            ['lightTyndall', '光照：贴地遮挡 + 丁达尔'],
            ['lightOverhead', '光照：高射光 + 斜射光柱'],
            ['clearFx', '清除灯光与天气'],
            ['hideBar', '隐藏状态栏 2 秒'],
            ['cancel', '返回']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'curtainOn') {
        await callBuiltIn(env, 'setCurtain', {
            color: 'rgba(40, 0, 70, 0.45)',
            time: 400,
            keep: true
        });
    } else if (choice === 'curtainOff') {
        await callBuiltIn(env, 'setCurtain', { color: '', time: 400 });
    } else if (choice === 'flashVibrate') {
        await callBuiltIn(env, 'playSound', { name: 'bomb.opus' });
        await callBuiltIn(env, 'screenFlash', {
            color: '#ffffff',
            alpha: 0.6,
            time: 300,
            async: true
        });
        await callBuiltIn(env, 'vibrate', {
            time: 400,
            intensity: 6,
            async: true
        });
        await callBuiltIn(env, 'waitAsync', { includeSound: true });
        await callBuiltIn(env, 'tip', { text: '特效与音效全部等待结束！' });
    } else if (choice === 'lightNormal') {
        await callBuiltIn(env, 'clearLights', { disable: false });
        await callBuiltIn(env, 'setLightAmbient', {
            color: 'rgba(10, 14, 28, 0.86)',
            immerse: 4,
            blur: 3,
            time: 300
        });
        await callBuiltIn(env, 'addLight', {
            id: 'heroNormal',
            followHero: true,
            radius: 4.5,
            innerRadius: 1.2,
            color: 'rgba(255, 224, 150, 0.25)',
            occluded: false
        });
        await callBuiltIn(env, 'setWeather', { name: 'rain', level: 6 });
    } else if (choice === 'lightTyndall') {
        await callBuiltIn(env, 'setWeather', { name: null });
        await callBuiltIn(env, 'clearLights', { disable: false });
        await callBuiltIn(env, 'setLightAmbient', {
            color: 'rgba(6, 10, 22, 0.9)',
            immerse: 4,
            blur: 3,
            time: 300
        });
        await callBuiltIn(env, 'addLight', {
            id: 'heroTorch',
            followHero: true,
            radius: 5.5,
            innerRadius: 1.0,
            color: 'rgba(255, 210, 130, 0.35)',
            occluded: true,
            height: 0.5,
            tyndall: 0.5
        });
        await callBuiltIn(env, 'addLight', {
            id: 'pillarShaft',
            x: 4.5,
            y: 10.0,
            radius: 7.5,
            innerRadius: 1.0,
            color: 'rgba(255, 165, 70, 0.55)',
            occluded: true,
            height: 0.45,
            tyndall: 0.7
        });
    } else if (choice === 'lightOverhead') {
        await callBuiltIn(env, 'setWeather', { name: null });
        await callBuiltIn(env, 'clearLights', { disable: false });
        await callBuiltIn(env, 'setLightAmbient', {
            color: 'rgba(8, 12, 26, 0.88)',
            immerse: 4,
            blur: 3,
            time: 300
        });
        await callBuiltIn(env, 'addLight', {
            id: 'overheadNorth',
            x: 9.5,
            y: 1.8,
            radius: 7.5,
            innerRadius: 1.5,
            color: 'rgba(170, 215, 255, 0.42)',
            occluded: true,
            height: 2.2,
            tyndall: 0.55
        });
        await callBuiltIn(env, 'addLight', {
            id: 'overheadPillars',
            x: 4.5,
            y: 10.2,
            radius: 7.5,
            innerRadius: 1.5,
            color: 'rgba(255, 220, 150, 0.45)',
            occluded: true,
            height: 2.2,
            tyndall: 0.55
        });
        await callBuiltIn(env, 'addLight', {
            id: 'heroFollowOverhead',
            followHero: true,
            radius: 4.5,
            innerRadius: 1.0,
            color: 'rgba(255, 240, 200, 0.25)',
            occluded: true,
            height: 2.0,
            tyndall: 0.35
        });
    } else if (choice === 'clearFx') {
        await callBuiltIn(env, 'clearLights', {
            disable: true,
            includeGlobal: true
        });
        await callBuiltIn(env, 'setWeather', { name: null });
    } else if (choice === 'hideBar') {
        await callBuiltIn(env, 'hideStatusBar', { toolbox: true });
        await callBuiltIn(env, 'sleep', { time: 2000, noSkip: true });
        await callBuiltIn(env, 'showStatusBar', {});
    }
}

//#endregion

//#region 地下大地图测试层事件

/** 地下大地图说明与气泡钳位测试（sampleTestUnder: 4,2） */
async function handleUnderSign(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    await callBuiltIn(env, 'text', {
        title: '地下大地图 B1（20x15）',
        text: '本层配置了 underGround=true，且位于楼层列表末尾。\n1. 回地上层后按 G 飞回本层，应自动落至上楼梯 (2,2) 而非下楼梯 (17,12)。\n2. 走到右下角可测试大地图视口跟随、气泡边界钳位与 wait 偏移坐标。\n3. 按 PageUp/PageDown 打开浏览地图测试拖拽缩放与显伤开关。',
        bubble: {
            target: TextBubbleTargetType.Position,
            x: 4,
            y: 2,
            position: TextBubblePosition.Auto
        }
    });
}

/** 楼层激活与大地图等待坐标测试员（sampleTestUnder: 10,7） */
async function handleUnderActiveNpc(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const isActive = state.maps.isMapActive('sampleTestEvents');
    const recordLoc = state.flags.getFieldValueDefaults(
        'flyRecordLocation',
        false
    );
    await callBuiltIn(env, 'choices', {
        title: '楼层激活、楼传模式与大地图点击测试',
        text: `sampleTestEvents=${isActive ? '已激活' : '未激活'} | 平面楼传=${recordLoc ? '开启' : '关闭'}`,
        flagKey: 'testChoice',
        choices: [
            ['toggleActive', '切换事件层激活'],
            ['toggleFlyMode', '切换平面楼传'],
            ['waitCoord', '测大地图点击坐标'],
            ['cancel', '返回']
        ]
    });
    const choice = state.flags.getFieldValue<string>('testChoice');
    if (choice === 'toggleActive') {
        await callBuiltIn(env, 'setFloorActive', {
            floorId: 'sampleTestEvents',
            active: !isActive
        });
        await callBuiltIn(env, 'tip', {
            text: `sampleTestEvents 已设为 ${!isActive ? '激活' : '未激活'}`
        });
    } else if (choice === 'toggleFlyMode') {
        state.flags.setFieldValue('flyRecordLocation', !recordLoc);
        await callBuiltIn(env, 'tip', {
            text: `平面楼传已设为 ${!recordLoc ? '开启' : '关闭'}`
        });
    } else if (choice === 'waitCoord') {
        await callBuiltIn(env, 'tip', {
            text: '请点击大地图上任意一个格子以检验坐标偏移'
        });
        await callBuiltIn(env, 'wait', { writeFlags: true });
        const wx = state.flags.getFieldValue('x');
        const wy = state.flags.getFieldValue('y');
        await callBuiltIn(env, 'tip', {
            text: `大地图点击格坐标：(${String(wx)}, ${String(wy)})`
        });
    }
}

//#endregion

interface ITestEventDef {
    readonly trigger: EventTrigger;
    readonly handler: GameEventFunction<IBlockEventParam, IBlockEventEnv, void>;
}

/** 供 sampleTest* 测试地图使用的自定义事件映射 */
export const sampleTestMapEvents: Record<string, ITestEventDef> = {
    'sampleTest:hubSupplyNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleHubSupplyNpc
    },
    'sampleTest:hubShopNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleHubShopNpc
    },
    'sampleTest:quickEventShop': {
        trigger: EventTrigger.None,
        handler: handleQuickEventShop
    },
    'sampleTest:hubRandNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleHubRandNpc
    },
    'sampleTest:hubSaveEndNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleHubSaveEndNpc
    },
    'sampleTest:hubStatusNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleHubStatusNpc
    },
    'sampleTest:combatFirstArrive': {
        trigger: EventTrigger.None,
        handler: handleCombatFirstArrive
    },
    'sampleTest:combatSwitchNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleCombatSwitchNpc
    },
    'sampleTest:itemsSteelDoorNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleItemsSteelDoorNpc
    },
    'sampleTest:itemsHelperNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleItemsHelperNpc
    },
    'sampleTest:eventsBubbleNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleEventsBubbleNpc
    },
    'sampleTest:eventsTextInputNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleEventsTextInputNpc
    },
    'sampleTest:eventsHeroNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleEventsHeroNpc
    },
    'sampleTest:eventsMapLayerNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleEventsMapLayerNpc
    },
    'sampleTest:eventsFxAudioNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleEventsFxAudioNpc
    },
    'sampleTest:underSign': {
        trigger: EventTrigger.OnTouch,
        handler: handleUnderSign
    },
    'sampleTest:underActiveNpc': {
        trigger: EventTrigger.OnTouch,
        handler: handleUnderActiveNpc
    }
};
