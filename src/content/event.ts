import { Scope, StatementType } from '@motajs/anon-tokyo';
import {
    EventTrigger,
    EventTriggerName,
    GameEventFunction
} from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IBlockEventEnv, IBlockEventParam } from '@user/data-system';
import { EventExpressionHandler } from '@/data/event';
import { sampleMapEvents } from './sampleEvents';
import { sampleTestMapEvents } from './sampleTestEvents';

/** 函数型自定义事件的静态注册项 */
export interface IFunctionEventDefinition<R = unknown> {
    /** 触发器类型，支持枚举值或名称，缺省为 EventTrigger.None */
    readonly trigger?: EventTrigger | EventTriggerName;
    /** 事件执行函数 */
    readonly handler: GameEventFunction<IBlockEventParam, IBlockEventEnv, R>;
}

/** 从 anon-tokyo 执行作用域提取核心状态 */
function getStateFromScope(scope: Scope): ICoreState {
    return (scope.env as IBlockEventEnv).state as ICoreState;
}

/** 读取并取整当前 `input` 标志位对应的生命魔杖使用次数 */
function readLifeWandInputCount(scope: Scope): number {
    const state = getStateFromScope(scope);
    const raw = state.flags.getFieldValue<number>('input');
    return typeof raw === 'number' ? Math.floor(raw) : 0;
}

/**
 * 全局事件表达式函数表（供 JSONC 事件语句中的 `{ "$expr": "key" }` 查表反序列化，全程无 eval）。
 * 事件编辑器导出的自定义条件与动态参数表达式会注册于此。
 */
export const eventExpressions: Record<string, EventExpressionHandler> = {
    'useLifeWand:hasMultiple': scope => {
        const state = getStateFromScope(scope);
        return state.hero.items.itemCount('lifeWand') > 1;
    },
    'useLifeWand:isValidCount': scope => {
        const state = getStateFromScope(scope);
        const owned = state.hero.items.itemCount('lifeWand');
        const count = readLifeWandInputCount(scope);
        return Number.isFinite(count) && count > 0 && count <= owned;
    },
    'useLifeWand:isInvalidNonZero': scope => {
        return readLifeWandInputCount(scope) !== 0;
    },
    'useLifeWand:count': scope => {
        return readLifeWandInputCount(scope);
    },
    'useLifeWand:healAmount': scope => {
        return 100 * readLifeWandInputCount(scope);
    },
    'useLifeWand:usedTip': scope => {
        const count = readLifeWandInputCount(scope);
        return `使用了 ${count} 个生命魔杖，恢复 ${100 * count} 点生命！`;
    },
    'xx:isEasyMode': scope => {
        const state = getStateFromScope(scope);
        const hard = state.flags.getFieldValue<string | number>('hard');
        return hard === '心之初' || hard === 1;
    },
    'xx:isArea2First': scope => {
        const state = getStateFromScope(scope);
        return state.flags.getFieldValue<number>('2区') === 1;
    },
    'xx:isArea3First': scope => {
        const state = getStateFromScope(scope);
        return state.flags.getFieldValue<number>('3区') === 1;
    }
};

/** 默认战后加点事件：逐点弹出选择对话框，供玩家分配生命、攻击或防御 */
async function handleAddPoint(
    param: IBlockEventParam,
    env: IBlockEventEnv
): Promise<void> {
    const state = env.state as ICoreState;
    const rawPoint = param.custom?.point;
    const total =
        typeof rawPoint === 'number' && rawPoint > 0 ? Math.floor(rawPoint) : 1;

    const hero = state.hero.getModifiableAttribute();
    for (let left = total; left > 0; left--) {
        const parameters: Record<string, any> = {
            title: '属性加点',
            text: `打败怪物获得加点，请选择要提升的属性（剩余 ${left} 点）：`,
            flagKey: 'addPointChoice',
            choices: [
                ['hp', '生命 +100'],
                ['atk', '攻击 +2'],
                ['def', '防御 +4']
            ]
        };
        await env.system.executor.interpreter.exec(
            [
                {
                    type: StatementType.Call,
                    functionName: 'choices',
                    builtIn: true,
                    async: true,
                    parameters
                }
            ],
            {},
            env
        );
        const choice = state.flags.getFieldValue<string>('addPointChoice');
        if (choice === 'hp') {
            hero.add('hp', 100);
            state.emitTip('加点成功：生命 +100');
        } else if (choice === 'atk') {
            hero.add('atk', 2);
            state.emitTip('加点成功：攻击 +2');
        } else if (choice === 'def') {
            hero.add('def', 4);
            state.emitTip('加点成功：防御 +4');
        }
    }
}

/**
 * 静态注册的函数型自定义事件表（键为事件 id，会在初始化时自动注册到 `state.eventStore`）。
 * 如需在运行时动态生成事件，也可以直接向 `state.eventStore.addEvent` 注册 `FunctionGameEvent`。
 */
export const customEvents: Record<string, IFunctionEventDefinition> = {
    addPoint: { handler: handleAddPoint },
    ...sampleMapEvents,
    ...sampleTestMapEvents
};
