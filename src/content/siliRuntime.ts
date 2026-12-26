import { BuiltInFunction, Scope } from '@motajs/anon-tokyo';
import { IHeroAttr } from '@user/data-common';
import { ICoreState } from '@user/data-state';
import { IBlockEventEnv } from '@user/data-system';
import { EventExpressionHandler } from '@/data/event';
import { openDoorWithEvents } from '@/data/hero/door';
import { IShopPlugin } from '@/data/plugin/shop';
import { IFunctionEventDefinition } from './event';
import { SILI_AUTO_EVENTS_BY_FLOOR } from './siliAutoEvents';

function getState(scope: Scope): ICoreState {
    return (scope.env as IBlockEventEnv).state as ICoreState;
}

function readRefValue(state: ICoreState, ref: string): unknown {
    if (ref.startsWith('status:')) {
        const key = ref.slice('status:'.length) as keyof IHeroAttr;
        return state.hero.attribute.getFinalAttribute(key);
    }
    if (ref.startsWith('item:')) {
        const itemId = ref.slice('item:'.length);
        return state.hero.items.itemCount(itemId);
    }
    if (ref.startsWith('flag:')) {
        const flagKey = ref.slice('flag:'.length);
        const val = state.flags.getFieldValue(flagKey);
        if (flagKey === 'hard') {
            if (val === 'Easy') return 1;
            if (val === 'Normal') return 2;
            if (val === 'Hard') return 3;
        }
        return val;
    }
    return state.flags.getFieldValue(ref);
}

interface ISiliCondArg {
    readonly not?: string;
    readonly truthy?: string;
    readonly lhs?: string;
    readonly op?: string;
    readonly rhs?: string | number;
    readonly raw?: string;
}

interface ISiliValArg {
    readonly ref?: string;
    readonly mul?: number;
    readonly raw?: string;
}

interface ISiliChoiceArg {
    readonly flagKey: string;
    readonly value: number;
}

export const siliEventExpressions: Record<string, EventExpressionHandler> = {
    'sili:true': () => true,
    'sili:hasBlock': (scope, arg) => {
        const { x, y } = arg as { readonly x: number; readonly y: number };
        const layer = getState(scope).hero.location.map?.eventLayer;
        return Boolean(layer && layer.getBlock(x, y) > 0);
    },
    'sili:choiceIs': (scope, arg) => {
        const { flagKey, value } = arg as ISiliChoiceArg;
        return getState(scope).flags.getFieldValue(flagKey) === value;
    },
    'sili:val': (scope, arg) => {
        const state = getState(scope);
        const info = arg as ISiliValArg;
        if (info.ref) {
            const base = Number(readRefValue(state, info.ref) ?? 0);
            return info.mul !== undefined ? base * info.mul : base;
        }
        return 0;
    },
    'sili:cond': (scope, arg) => {
        const state = getState(scope);
        const info = arg as ISiliCondArg;
        if (info.not) {
            return !readRefValue(state, info.not);
        }
        if (info.truthy) {
            return Boolean(readRefValue(state, info.truthy));
        }
        if (info.lhs && info.op) {
            const lhsRaw = readRefValue(state, info.lhs);
            const lhs = Number(lhsRaw ?? 0);
            const rhs =
                typeof info.rhs === 'number'
                    ? info.rhs
                    : Number(readRefValue(state, String(info.rhs ?? 0)) ?? 0);
            switch (info.op) {
                case '==':
                    return lhs === rhs;
                case '!=':
                    return lhs !== rhs;
                case '<':
                    return lhs < rhs;
                case '<=':
                    return lhs <= rhs;
                case '>':
                    return lhs > rhs;
                case '>=':
                    return lhs >= rhs;
            }
        }
        return false;
    }
};

interface IRangeParam {
    readonly fromId: string;
    readonly toId: string;
}

class EventSiliRemoveMaps implements BuiltInFunction<
    IRangeParam,
    IBlockEventEnv
> {
    name: string = 'sili:removeMaps';

    constructor(private readonly state: ICoreState) {}

    func(param: IRangeParam) {
        const list = this.state.maps.maps;
        const fromIdx = list.indexOf(param.fromId);
        if (fromIdx < 0) return;
        let toIdx = list.indexOf(param.toId);
        if (toIdx < 0) toIdx = list.length - 1;
        for (let i = fromIdx; i <= toIdx; i++) {
            const fid = list[i];
            this.state.maps.setMapActiveStatus(fid, false);
            this.state.flags.deleteField(`visited:${fid}`);
        }
    }
}

class EventSiliResumeMaps implements BuiltInFunction<
    IRangeParam,
    IBlockEventEnv
> {
    name: string = 'sili:resumeMaps';

    constructor(private readonly state: ICoreState) {}

    func(param: IRangeParam) {
        const list = this.state.maps.maps;
        const fromIdx = list.indexOf(param.fromId);
        if (fromIdx < 0) return;
        let toIdx = list.indexOf(param.toId);
        if (toIdx < 0) toIdx = list.length - 1;
        for (let i = fromIdx; i <= toIdx; i++) {
            const fid = list[i];
            this.state.maps.setMapActiveStatus(fid, true);
        }
    }
}

interface IScaleStatsParam {
    readonly factor?: number;
    readonly divisor?: number;
}

class EventSiliScaleStats implements BuiltInFunction<
    IScaleStatsParam,
    IBlockEventEnv
> {
    name: string = 'sili:scaleStats';

    constructor(private readonly state: ICoreState) {}

    func(param: IScaleStatsParam) {
        const attr = this.state.hero.getModifiableAttribute();
        const scale = (v: number): number => {
            if (param.divisor) return Math.floor(v / param.divisor);
            return Math.floor(v * (param.factor ?? 1));
        };
        attr.set('hp', scale(attr.getBaseAttribute('hp')));
        attr.set('atk', scale(attr.getBaseAttribute('atk')));
        attr.set('def', scale(attr.getBaseAttribute('def')));
        attr.set('mdef', scale(attr.getBaseAttribute('mdef')));
    }
}

class EventSiliDoctorHeal25 implements BuiltInFunction<
    Record<string, never>,
    IBlockEventEnv
> {
    name: string = 'sili:doctorHeal25';

    constructor(private readonly state: ICoreState) {}

    func() {
        const attr = this.state.hero.getModifiableAttribute();
        const mdef = attr.getFinalAttribute('mdef');
        attr.add('hp', mdef * 25);
    }
}

const PRESERVED_MAP600_FLAGS = new Set([
    'hard',
    'currHatred',
    'hatred',
    'hatredDecrease',
    'baichan',
    'tianlian',
    'baichan2',
    'tianlian2',
    'qingxu1',
    'qingxu2',
    'qingxu3',
    'qingxu4',
    '311Fmomo',
    'curse',
    'poison',
    'weak',
    'weakValue',
    'weakNetValue',
    'redPotion',
    'bluePotion',
    'yellowPotion',
    'greenPotion',
    'flyNearStair',
    'flyRecordLocation',
    'itemHint',
    'enableNegativeDamage',
    'betweenDamageMax',
    'enablePick',
    'ignoreChangeFLoor',
    'allowDeadZone',
    'enableTeleport',
    'enableRouteFolding',
    'enableTeleportMerge',
    'steps',
    'battles',
    'win',
    'lose'
]);

class EventSiliResetFlagsMap600 implements BuiltInFunction<
    Record<string, never>,
    IBlockEventEnv
> {
    name: string = 'sili:resetFlagsMap600';

    constructor(private readonly state: ICoreState) {}

    func() {
        const toDelete: PropertyKey[] = [];
        const saved = this.state.flags.saveState(undefined as never);
        for (const key of saved.fields.keys()) {
            const keyStr = String(key);
            if (
                PRESERVED_MAP600_FLAGS.has(keyStr) ||
                keyStr.startsWith('visited:') ||
                keyStr.startsWith('firstArrive:') ||
                keyStr.startsWith('siliAuto:') ||
                keyStr.startsWith('flyLoc:')
            ) {
                continue;
            }
            toDelete.push(key);
        }
        for (const key of toDelete) {
            this.state.flags.deleteField(key);
        }
    }
}

interface IOpenShopParam {
    readonly id: string;
}

class EventSiliOpenShop implements BuiltInFunction<
    IOpenShopParam,
    IBlockEventEnv
> {
    name: string = 'sili:openShop';

    constructor(private readonly state: ICoreState) {}

    func(param: IOpenShopParam) {
        const plugin =
            this.state.getDataPlugin<IShopPlugin>('data-shop-plugin');
        plugin?.plugin.quickShop?.enable(param.id);
    }
}

export function registerSiliBuiltIns(state: ICoreState): void {
    state.eventSystem.registerBuiltIns([
        new EventSiliRemoveMaps(state),
        new EventSiliResumeMaps(state),
        new EventSiliScaleStats(state),
        new EventSiliDoctorHeal25(state),
        new EventSiliResetFlagsMap600(state),
        new EventSiliOpenShop(state)
    ]);
}

export const siliCustomEvents: Record<string, IFunctionEventDefinition> = {
    'sili:lv9': {
        handler: (_param, env) => {
            const state = env.state as ICoreState;
            state.hero.items.addItem('lifeWand', 1);
            state.flags.setFieldValue('tianlian', 10);
        }
    },
    'sili:lv10': {
        handler: (_param, env) => {
            env.state.flags.setFieldValue('tianlian', 20);
        }
    },
    'sili:lv11': {
        handler: (_param, env) => {
            env.state.flags.setFieldValue('tianlian', 30);
        }
    },
    'sili:lv12': {
        handler: (_param, env) => {
            env.state.flags.setFieldValue('tianlian', 40);
        }
    },
    'sili:lv13': {
        handler: (_param, env) => {
            env.state.flags.setFieldValue('tianlian', 50);
        }
    },
    'sili:lv22': {
        handler: (_param, env) => {
            const state = env.state as ICoreState;
            state.hero.getModifiableAttribute().set('exp', 0);
            state.flags.setFieldValue('curse', true);
        }
    },
    'sili:lv29': {
        handler: (_param, env) => {
            const state = env.state as ICoreState;
            state.hero.getModifiableAttribute().set('exp', 0);
            state.flags.setFieldValue('curse', true);
        }
    }
};

/** 检查并执行当前楼层满足条件的 Sili 自动事件（如打怪开门、MT39 剧情隐藏） */
export async function checkSiliAutoEvents(state: ICoreState): Promise<void> {
    const floorId = state.hero.location.floorId;
    if (!floorId) return;
    const list = SILI_AUTO_EVENTS_BY_FLOOR[floorId];
    if (!list || list.length === 0) return;

    const map = state.maps.getMap(floorId);
    const layer = map?.eventLayer;
    if (!map || !layer) return;

    for (const entry of list) {
        const doneKey = `siliAuto:${entry.id}`;
        if (state.flags.getFieldValueDefaults<boolean>(doneKey, false)) {
            continue;
        }
        if (entry.kind === 'door') {
            const val = state.flags.getFieldValueDefaults<number>(
                entry.flagKey,
                0
            );
            if (val !== entry.targetValue) continue;
            state.flags.setFieldValue(doneKey, true);
            await openDoorWithEvents(
                state,
                state.eventSystem,
                layer,
                entry.x,
                entry.y,
                false
            );
        } else if (entry.kind === 'hideSelf') {
            if (
                state.flags.getFieldValueDefaults<boolean>(
                    entry.switchKey,
                    false
                )
            ) {
                continue;
            }
            state.flags.setFieldValue(doneKey, true);
            state.flags.setFieldValue(entry.switchKey, true);
            layer.removeBlock(entry.x, entry.y);
            layer.event(entry.x, entry.y)?.clear();
        }
    }
}

export function initializeSiliHooks(state: ICoreState): void {
    state.combat.addHook({
        onAfterCombat: async () => {
            await checkSiliAutoEvents(state);
        }
    });
    state.hero.location.addHook({
        onSetFloor: () => {
            void checkSiliAutoEvents(state);
        }
    });
    state.hero.location.mover.addHook({
        onStepEnd: async () => {
            await checkSiliAutoEvents(state);
        }
    });
}
