import {
    IEditorPanel,
    IEditorPanelFactoryParam,
    IEditorPanelType
} from '@motajs/editor-core';
import { Button, Segmented } from 'antd';
import {
    createElement,
    FC,
    ReactElement,
    ReactNode,
    useSyncExternalStore
} from 'react';

//#region 简易状态存储

class SimpleStore<T> {
    private current: T;
    private readonly listeners = new Set<() => void>();

    constructor(initialState: T) {
        this.current = initialState;
    }

    get state(): T {
        return this.current;
    }

    setState(updater: (prev: T) => T): void {
        this.current = updater(this.current);
        for (const listener of this.listeners) {
            listener();
        }
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    getSnapshot = (): T => this.current;
}

function useSimpleStore<T>(store: SimpleStore<T>): T {
    return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

//#endregion

//#region 常量与类型

export const PREVIEW_PANEL_TYPE_ID = 'preview';

type PreviewMode = 'desktop' | 'mobile';

interface IPreviewViewState {
    readonly mode: PreviewMode;
    readonly reloadKey: number;
}

const MOBILE_WIDTH = 416;
const MOBILE_HEIGHT = 736;

//#endregion

//#region 图标与视图

function createPreviewIcon(): ReactNode {
    return createElement(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true },
        createElement('polygon', {
            points: '4,2.5 13,8 4,13.5',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.5,
            strokeLinejoin: 'round'
        })
    );
}

interface IPreviewViewProps {
    readonly store: SimpleStore<IPreviewViewState>;
    readonly onChangeMode: (mode: PreviewMode) => void;
    readonly onReload: () => void;
}

function PreviewPanelView(props: IPreviewViewProps): ReactElement {
    const state = useSimpleStore(props.store);
    const isMobile = state.mode === 'mobile';
    const src = `/?_preview=${state.reloadKey}`;

    const toolbar = createElement(
        'div',
        {
            style: {
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderBottom: '1px solid #d0d7de',
                background: '#f5f6f8',
                flexShrink: 0
            }
        },
        createElement(
            Button,
            { size: 'small', onClick: props.onReload },
            '重新加载'
        ),
        createElement(Segmented, {
            size: 'small',
            value: state.mode,
            options: [
                { label: '桌面端 (自适应)', value: 'desktop' },
                {
                    label: `移动端竖屏 (${MOBILE_WIDTH}x${MOBILE_HEIGHT})`,
                    value: 'mobile'
                }
            ],
            onChange: (value: unknown) => {
                if (value === 'desktop' || value === 'mobile') {
                    props.onChangeMode(value);
                }
            }
        }),
        createElement(
            Button,
            {
                size: 'small',
                style: { marginLeft: 'auto' },
                onClick: () => {
                    window.open('/', '_blank');
                }
            },
            '新窗口打开'
        )
    );

    const frame = createElement('iframe', {
        key: state.reloadKey,
        src,
        title: 'MotaJS Game Preview',
        style: isMobile
            ? {
                  width: MOBILE_WIDTH,
                  height: MOBILE_HEIGHT,
                  border: '1px solid #444',
                  borderRadius: 8,
                  background: '#000',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)'
              }
            : {
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  background: '#000'
              }
    });

    const stage = createElement(
        'div',
        {
            style: isMobile
                ? {
                      flex: 1,
                      minHeight: 0,
                      overflow: 'auto',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 16,
                      background: '#1e1e1e'
                  }
                : {
                      flex: 1,
                      minHeight: 0,
                      overflow: 'hidden',
                      display: 'flex',
                      background: '#000'
                  }
        },
        frame
    );

    return createElement(
        'div',
        {
            style: {
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                minHeight: 0
            }
        },
        toolbar,
        stage
    );
}

//#endregion

//#region 面板实现

class PreviewPanel implements IEditorPanel {
    readonly id: string;
    private readonly store: SimpleStore<IPreviewViewState>;
    private readonly component: FC;

    constructor(param: IEditorPanelFactoryParam) {
        this.id = param.instanceId;
        this.store = new SimpleStore<IPreviewViewState>({
            mode: 'desktop',
            reloadKey: 1
        });
        this.component = () =>
            createElement(PreviewPanelView, {
                store: this.store,
                onChangeMode: (mode: PreviewMode) => {
                    this.store.setState(prev => ({ ...prev, mode }));
                },
                onReload: () => {
                    this.store.setState(prev => ({
                        ...prev,
                        reloadKey: prev.reloadKey + 1
                    }));
                }
            });
    }

    async initialize(): Promise<void> {}

    async dispose(): Promise<void> {}

    render(): FC {
        return this.component;
    }

    getTitle(): string {
        return '游戏预览';
    }

    async onFocus(): Promise<void> {}

    async onBlur(): Promise<void> {}

    async onSwitchIn(): Promise<void> {}

    async onSwitchOut(): Promise<void> {}

    async onUpdateResource(): Promise<void> {}

    async undo(): Promise<void> {}

    async redo(): Promise<void> {}
}

/**
 * 创建编辑器内嵌游戏预览面板类型（支持桌面自适应与移动端竖屏切换）
 */
export function createPreviewPanelType(): IEditorPanelType {
    return Object.freeze({
        id: PREVIEW_PANEL_TYPE_ID,
        name: '游戏预览',
        icon: createPreviewIcon(),
        reuseTab: true,
        create: (param: IEditorPanelFactoryParam) => new PreviewPanel(param)
    });
}

//#endregion
