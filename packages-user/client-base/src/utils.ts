interface IJsInterfaceHost {
    readonly jsinterface?: {
        requestPortrait(): void;
        requestLandscape(): void;
    };
}

/**
 * 切换全屏状态
 * @param full 是否全屏
 */
export async function triggerFullscreen(full: boolean) {
    const jsinterface = (window as unknown as IJsInterfaceHost).jsinterface;
    if (document.fullscreenElement && !full) {
        if (jsinterface) {
            jsinterface.requestPortrait();
            return;
        }
        await document.exitFullscreen();
    }
    if (full && !document.fullscreenElement) {
        if (jsinterface) {
            jsinterface.requestLandscape();
            return;
        }
        await document.body.requestFullscreen();
    }
}
