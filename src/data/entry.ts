import { CoreState, ICoreState, ICoreStateConfig } from '@user/data-state';
import { CORE_URL, HERO_FACE } from './constant';
import { ILoadTaskStarter } from '@motajs/loader';
import { MainDataPlugin } from './initialize';
import { dataPlugins } from './plugin';
import { createEventRegistrations } from './event';

/** 创建数据端主对象的可选配置 */
export interface ICreateCoreStateOptions {
    /** 是否以录像验证模式创建（创建后只读不可修改） */
    readonly verifyMode?: boolean;
}

/**
 * 创建数据端配置对象
 * @param starter 加载启动器
 * @param options 可选配置项
 */
export function createCoreStateConfig(
    starter: ILoadTaskStarter,
    options?: ICreateCoreStateOptions
): ICoreStateConfig {
    const config: ICoreStateConfig = {
        loadStarter: starter,
        coreURL: CORE_URL,
        dataPlugins: [new MainDataPlugin(HERO_FACE), ...dataPlugins],
        events: createEventRegistrations(),
        verifyMode: options?.verifyMode
    };
    return config;
}

/**
 * 创建数据端主对象，返回未经过异步初始化的主对象实例，需要手动调用 `state.load` 初始化
 * @param starter 加载启动器
 * @param options 可选配置项
 */
export function createCoreState(
    starter: ILoadTaskStarter,
    options?: ICreateCoreStateOptions
): ICoreState {
    const config = createCoreStateConfig(starter, options);
    const state = new CoreState(config);
    state.awake();
    return state;
}
