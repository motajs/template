import { debounce } from 'lodash-es';
import { ILoggerRecord, logger, LogLevel } from '@motajs/common';

interface ILegacyMainHost {
    readonly replayChecking?: boolean;
}

function isReplayChecking(): boolean {
    const host = (globalThis as { main?: ILegacyMainHost }).main;
    return Boolean(host?.replayChecking);
}

let logTip: HTMLSpanElement | null = null;
let unsubscribeSink: (() => void) | null = null;

const hideTipText = debounce(() => {
    if (isReplayChecking() || !logTip) return;
    logTip.style.display = 'none';
}, 5000);

function ensureTipElement(): HTMLSpanElement | null {
    if (typeof document === 'undefined' || isReplayChecking()) {
        return null;
    }
    if (!logTip) {
        const tip = document.createElement('span');
        tip.style.position = 'fixed';
        tip.style.right = '0';
        tip.style.bottom = '0';
        tip.style.height = '20px';
        tip.style.width = 'auto';
        tip.style.textAlign = 'right';
        tip.style.padding = '0 5px';
        tip.style.fontSize = '16px';
        tip.style.fontFamily = 'Arial';
        tip.style.display = 'none';
        tip.style.margin = '2px';
        document.body.appendChild(tip);
        logTip = tip;
    }
    return logTip;
}

function handleLoggerRecord(record: Readonly<ILoggerRecord>): void {
    if (record.level !== LogLevel.ERROR && record.level !== LogLevel.WARNING) {
        return;
    }
    const tip = ensureTipElement();
    if (!tip) return;
    if (record.level === LogLevel.ERROR) {
        tip.style.color = 'lightcoral';
        tip.textContent = 'Error thrown, please check in console.';
    } else {
        tip.style.color = 'gold';
        tip.textContent = 'Warning thrown, please check in console.';
    }
    tip.style.display = 'block';
    hideTipText();
}

/**
 * 注册浏览器右下角错误/警告浮层提示 sink（幂等，重复调用仅注册一次）
 */
export function installBrowserLoggerTipSink(): () => void {
    if (!unsubscribeSink) {
        unsubscribeSink = logger.addSink(handleLoggerRecord);
    }
    return uninstallBrowserLoggerTipSink;
}

/**
 * 卸载浏览器右下角错误/警告浮层提示 sink 并清理 DOM 节点
 */
export function uninstallBrowserLoggerTipSink(): void {
    hideTipText.cancel();
    if (unsubscribeSink) {
        unsubscribeSink();
        unsubscribeSink = null;
    }
    if (logTip) {
        logTip.remove();
        logTip = null;
    }
}
