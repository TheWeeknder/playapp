import ActiveWindow, { type WindowInfo } from '@paymoapp/active-window';
import { processNameFrom, type FocusReading, type FocusWatcher } from './focus-watcher.js';

/**
 * @paymoapp/active-window: event-driven (native SetWinEventHook on a background thread).
 * Fires on focus changes and on title changes of the focused window, and passes null when
 * nothing is focused. Call it from the Electron main process only.
 */
export class PaymoWatcher implements FocusWatcher {
  private watchId: number | undefined;

  start(onChange: (reading: FocusReading) => void): void {
    ActiveWindow.initialize();
    const emit = (info: WindowInfo | null) => onChange(info ? toReading(info) : null);

    // Report what is focused right now, then listen for changes.
    let current: WindowInfo | null = null;
    try {
      current = ActiveWindow.getActiveWindow();
    } catch {
      // getActiveWindow() throws when nothing is focused.
    }
    emit(current);
    this.watchId = ActiveWindow.subscribe(emit);
  }

  stop(): void {
    if (this.watchId !== undefined) {
      ActiveWindow.unsubscribe(this.watchId);
      this.watchId = undefined;
    }
  }
}

function toReading(info: WindowInfo): FocusReading {
  return {
    processName: processNameFrom(info.path, info.application),
    description: info.application,
    title: info.title,
  };
}
