import {
    BlockEventType,
    IBlockEventEnv,
    IBlockEventParam,
    IStateSystem
} from '@user/data-system';

/**
 * 按事件 id 手动触发一条通用事件（如开局事件、难度事件或自定义公共事件）
 * @param state 执行层主状态对象
 * @param id 事件在 `eventStore` 中的 id
 * @param custom 传递给事件的自定义参数
 */
export async function runCommonEvent<R = unknown>(
    state: IStateSystem,
    id: string,
    custom: Record<string, any> = {}
): Promise<R | null> {
    if (!id || !state.eventStore) return null;

    const event = state.eventStore.getEvent<
        IBlockEventParam,
        IBlockEventEnv,
        R
    >(id);
    if (!event) return null;

    const map = state.hero.location.map;
    const env: IBlockEventEnv = {
        state,
        type: BlockEventType.CommonEvent,
        trigger: event.trigger,
        system: state.eventSystem,
        heroLocator: state.hero.location,
        heroFloor: state.hero.location.floorId,
        triggerLocator: null,
        tile: null,
        layer: map ? map.eventLayer : null,
        map
    };

    const results = await state.eventSystem.executor.execute<R[]>(
        [{ id, env }],
        { custom }
    );
    if (Array.isArray(results) && results.length > 0) {
        return results[0];
    }
    return null;
}
