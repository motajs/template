import { StatementType } from '@motajs/anon-tokyo';
import {
    EventTrigger,
    FaceDirection,
    GameEventFunction
} from '@user/data-common';
import { IBlockEventEnv, IBlockEventParam } from '@user/data-system';

/**
 * 通过事件解释器调用单个内建事件函数
 */
async function callBuiltIn(
    env: IBlockEventEnv,
    functionName: string,
    parameters: Record<string, any>
): Promise<void> {
    await env.system.executor.interpreter.exec(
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

/**
 * 清除当前触发坐标上的点事件，避免空地 OnEnter 事件重复触发
 */
function clearTriggerEvent(env: IBlockEventEnv): void {
    const loc = env.triggerLocator;
    if (!env.layer || !loc) return;
    env.layer.event(loc.x, loc.y)?.clear();
}

//#region 样板 1 层剧情与机关事件

/** 魔王伏击事件（sample1: 1,7） */
async function handleSample1Ambush(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    clearTriggerEvent(env);

    await callBuiltIn(env, 'setBlock', { x: 1, y: 5, tile: 'redKing' });
    await callBuiltIn(env, 'sleep', { time: 500 });
    await callBuiltIn(env, 'text', {
        icon: 'redKing',
        text: '欢迎来到魔塔，你是第一百位挑战者。\n若你能打败我所有的手下，我就与你一对一的决斗。\n现在你必须接受我的安排。'
    });

    const guards: readonly [number, number][] = [
        [1, 6],
        [0, 7],
        [1, 8],
        [2, 7]
    ];
    for (const [x, y] of guards) {
        await callBuiltIn(env, 'setBlock', { x, y, tile: 'blueKing' });
    }
    await callBuiltIn(env, 'text', { title: '勇士', text: '什么？' });
    await callBuiltIn(env, 'animate', { name: 'hand', target: 'hero' });

    const attr = env.state.hero.getModifiableAttribute();
    attr.set('atk', Math.floor(attr.getBaseAttribute('atk') / 10));
    attr.set('def', Math.floor(attr.getBaseAttribute('def') / 10));

    for (const [x, y] of guards) {
        await callBuiltIn(env, 'removeBlock', { x, y });
    }
    await callBuiltIn(env, 'removeBlock', { x: 1, y: 5 });

    await callBuiltIn(env, 'setCurtain', {
        color: '#000000',
        alpha: 1,
        time: 1250
    });
    await callBuiltIn(env, 'sleep', { time: 700 });
    await callBuiltIn(env, 'changeFloor', {
        floorId: 'sample1',
        x: 1,
        y: 11,
        direction: FaceDirection.Right
    });
    await callBuiltIn(env, 'trigger', {
        x: 2,
        y: 11,
        trigger: EventTrigger.OnTouch
    });
}

/** 关机关门事件（sample1: 9,7） */
async function handleSample1CloseTrapDoor(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    clearTriggerEvent(env);
    await callBuiltIn(env, 'closeDoor', {
        x: 8,
        y: 7,
        tile: 'specialDoor'
    });
}

/** 击败两只守卫怪后自动开启 10,5 机关门（sample1: 9,6 与 11,6） */
async function handleSample1DoorGuardAfterBattle(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const prev = env.state.flags.getFieldValueDefaults<number>('door', 0);
    const next = prev + 1;
    env.state.flags.setFieldValue('door', next);
    if (next === 2) {
        await callBuiltIn(env, 'openDoor', { x: 10, y: 5 });
    }
}

/** 魔王强制战斗事件（sample1: 10,4） */
async function handleSample1BossEncounter(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    clearTriggerEvent(env);

    await callBuiltIn(env, 'text', {
        title: '魔王',
        icon: 'blackKing',
        text: '你终于还是来了。'
    });
    await callBuiltIn(env, 'text', {
        title: '勇士',
        text: '放开我们的公主！'
    });
    await callBuiltIn(env, 'text', {
        title: '魔王',
        icon: 'blackKing',
        text: '如果我不愿意呢？'
    });
    await callBuiltIn(env, 'text', {
        title: '勇士',
        text: '无需多说，拔剑吧！'
    });
    await callBuiltIn(env, 'battle', { x: 10, y: 2, force: true });
    await callBuiltIn(env, 'openDoor', { x: 8, y: 7 });
    await callBuiltIn(env, 'text', {
        title: '魔王',
        icon: 'blackKing',
        text: '没想到你已经变得这么强大了... 算你厉害。\n公主就交给你了，请好好对她。'
    });
}

//#endregion

//#region 样板 1 层商店与数值交互 NPC

/** 全局商店入口包装（若商店尚未配置则给出提示） */
function createShopEntryHandler(shopId: string) {
    return async (
        _param: Record<string, any>,
        env: IBlockEventEnv
    ): Promise<void> => {
        if (env.system.hasBuiltIn('openShop')) {
            await callBuiltIn(env, 'openShop', { id: shopId });
        }
    };
}

/** 动态数值与道具赠送老人（sample1: 8,11） */
async function handleSample1StatMan(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const flags = env.state.flags;
    const times = flags.getFieldValueDefaults<number>('man_times', 0) + 1;
    flags.setFieldValue('man_times', times);

    const attr = env.state.hero.getModifiableAttribute();
    const items = env.state.hero.items;
    const atk = attr.getFinalAttribute('atk');
    const def = attr.getFinalAttribute('def');

    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'man',
        text: '在函数型事件中可以直接读取勇士属性、道具和自定义 Flag 并动态拼装对话文本。'
    });
    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'man',
        text: `例如：\n你的当前攻击力是${atk}，防御力是${def}。\n攻防和的十倍是${10 * (atk + def)}，攻防之积是${atk * def}。`
    });
    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'man',
        text: `你有${items.itemCount('yellowKey')}把黄钥匙，${items.itemCount('blueKey')}把蓝钥匙，${items.itemCount('redKey')}把红钥匙。\n你有${items.itemCount('pickaxe')}个破，${items.itemCount('bomb')}个炸，${items.itemCount('centerFly')}个飞。\n这是你第${times}次和我对话。`
    });
    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'man',
        text: '现在我将让你的攻防提升50%，再将攻防和的十倍加到生命值上。'
    });

    const newAtk = Math.floor(attr.getBaseAttribute('atk') * 1.5);
    const newDef = Math.floor(attr.getBaseAttribute('def') * 1.5);
    attr.set('atk', newAtk);
    attr.set('def', newDef);
    const afterAtk = attr.getFinalAttribute('atk');
    const afterDef = attr.getFinalAttribute('def');
    attr.add('hp', 10 * (afterAtk + afterDef));

    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'man',
        text: '再送你500金币，1000经验，1破2炸3飞！'
    });
    attr.add('money', 500);
    attr.add('exp', 1000);
    items.addItem('pickaxe', 1);
    items.addItem('bomb', 2);
    items.addItem('centerFly', 3);

    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'man',
        text: '你现在可以重新和我进行对话，进一步看到属性值的改变。'
    });
}

/** 涨价卖钥匙商人（sample1: 10,11） */
async function handleSample1KeyTrader(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    const flags = env.state.flags;
    const attr = env.state.hero.getModifiableAttribute();
    const items = env.state.hero.items;

    let running = true;
    while (running) {
        const times = flags.getFieldValueDefaults<number>('woman_times', 0);

        if (times === 0) {
            await callBuiltIn(env, 'text', {
                title: '老人',
                icon: 'trader',
                text: '这是个很复杂的例子，演示了如何在事件中使用条件判断与多选项循环交互。'
            });
            await callBuiltIn(env, 'text', {
                title: '老人',
                icon: 'trader',
                text: '第一次访问我将显示这段文字；从第二次开始将会向你出售钥匙。\n钥匙价格将随着访问次数递增。\n当合计出售了七把钥匙后，将送你一把大黄门钥匙，并消失不再出现。'
            });
            flags.setFieldValue('woman_times', 1);
            continue;
        }

        if (times >= 8) {
            await callBuiltIn(env, 'text', {
                title: '老人',
                icon: 'trader',
                text: '你购买的钥匙已经够多了，再继续卖给你的话我会有危险的。'
            });
            await callBuiltIn(env, 'text', {
                title: '老人',
                icon: 'trader',
                text: '看在你贡献给我这么多钱的份上，送你一把大黄门钥匙吧，希望你能好好用它。'
            });
            items.addItem('bigKey', 1);
            await callBuiltIn(env, 'text', {
                title: '老人',
                icon: 'trader',
                text: '我先走了，拜拜~'
            });
            await callBuiltIn(env, 'removeBlock', {
                x: 10,
                y: 11,
                clearEvent: true
            });
            running = false;
            continue;
        }

        const yellowCost = 9 + times;
        const blueCost = 18 + 2 * times;
        const redCost = 36 + 4 * times;
        await callBuiltIn(env, 'choices', {
            title: '老人',
            text: '少年，你需要钥匙吗？\n我这里有大把的！',
            flagKey: 'sample1_trader_choice',
            choices: [
                ['yellow', `黄钥匙（${yellowCost}金币）`],
                ['blue', `蓝钥匙（${blueCost}金币）`],
                ['red', `红钥匙（${redCost}金币）`],
                ['leave', '离开']
            ]
        });

        const choice = flags.getFieldValueDefaults<string>(
            'sample1_trader_choice',
            'leave'
        );
        if (choice === 'leave') {
            running = false;
            continue;
        }

        const keyOptions: Record<string, { cost: number; keyId: string }> = {
            yellow: { cost: yellowCost, keyId: 'yellowKey' },
            blue: { cost: blueCost, keyId: 'blueKey' },
            red: { cost: redCost, keyId: 'redKey' }
        };
        const selectedOption = keyOptions[choice];
        if (!selectedOption) {
            running = false;
            continue;
        }

        if (attr.getFinalAttribute('money') >= selectedOption.cost) {
            attr.add('money', -selectedOption.cost);
            items.addItem(selectedOption.keyId, 1);
            flags.setFieldValue('woman_times', times + 1);
        } else {
            await callBuiltIn(env, 'text', {
                title: '老人',
                icon: 'trader',
                text: '你的金钱不足！'
            });
        }
    }
}

/** 弹窗输入加攻击老人（sample1: 12,11） */
async function handleSample1InputRecluse(
    _param: Record<string, any>,
    env: IBlockEventEnv
): Promise<void> {
    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'recluse',
        text: '使用接受用户输入数字事件可以弹窗请求玩家输入数字'
    });
    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'recluse',
        text: '例如这个例子：即将弹出一个输入窗口，然后会将你的输入结果直接加到你的攻击力上。'
    });
    await callBuiltIn(env, 'input', {
        text: '请输入你要加攻击力的数值：',
        flagKey: 'input'
    });

    const inputVal = env.state.flags.getFieldValueDefaults<number>('input', 0);
    if (inputVal > 0) {
        env.state.hero.getModifiableAttribute().add('atk', inputVal);
        await callBuiltIn(env, 'tip', {
            text: `操作成功，攻击+${inputVal}`
        });
        await callBuiltIn(env, 'text', {
            title: '老人',
            icon: 'recluse',
            text: `操作成功，攻击+${inputVal}`
        });
    }

    await callBuiltIn(env, 'text', {
        title: '老人',
        icon: 'recluse',
        text: '具体可参见样板中本事件的写法。'
    });
}

//#endregion

/** 样板地图动态交互事件集合 */
export const sampleMapEvents: Record<
    string,
    {
        readonly trigger: EventTrigger;
        readonly handler: GameEventFunction<
            IBlockEventParam,
            IBlockEventEnv,
            void
        >;
    }
> = {
    'sample1:event_1_7': {
        trigger: EventTrigger.OnEnter,
        handler: handleSample1Ambush
    },
    'sample1:event_9_7': {
        trigger: EventTrigger.OnEnter,
        handler: handleSample1CloseTrapDoor
    },
    'sample1:afterBattle_door': {
        trigger: EventTrigger.OnAfterBattle,
        handler: handleSample1DoorGuardAfterBattle
    },
    'sample1:event_10_4': {
        trigger: EventTrigger.OnEnter,
        handler: handleSample1BossEncounter
    },
    'sample1:shop_1_0': {
        trigger: EventTrigger.OnTouch,
        handler: createShopEntryHandler('shop1')
    },
    'sample1:shop_5_0': {
        trigger: EventTrigger.OnTouch,
        handler: createShopEntryHandler('shop2')
    },
    'sample1:npc_8_11': {
        trigger: EventTrigger.OnTouch,
        handler: handleSample1StatMan
    },
    'sample1:npc_10_11': {
        trigger: EventTrigger.OnTouch,
        handler: handleSample1KeyTrader
    },
    'sample1:npc_12_11': {
        trigger: EventTrigger.OnTouch,
        handler: handleSample1InputRecluse
    }
};
