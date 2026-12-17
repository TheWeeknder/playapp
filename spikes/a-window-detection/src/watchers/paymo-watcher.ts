import ActiveWindow, { type WindowInfo } from '@paymoapp/active-window';
import { isChange } from '../dedupe.js';
import { processNameFrom, type FocusEvent, type FocusWatcher } from '../focus.js';

/*
 * @paymoapp/active-window: event-driven (native SetWinEventHook on a background thread).
 * What it returns on Windows (WindowInfo):
 *   title       - window title ('' if unreadable)
 *   application - the exe's FileDescription, e.g. "Visual Studio Code" (exe name only as fallback)
 *   path        - full exe path ('' if unreadable)
 *   pid         - process id
 *   icon        - base64 PNG, computed on every reading (we ignore it)
 *   windows     - { isUWPApp, uwpPackage } for Store apps
 * subscribe() fires on focus changes AND on title changes of the focused window,
 * and passes null when nothing is focused. getActiveWindow() throws when nothing is focused.
 */
export class PaymoWatcher implements FocusWatcher {
  private watchId: number | undefined;
  private last: FocusEvent | null | undefined; // undefined = nothing emitted yet

  start(onChange: (e: FocusEvent | null) => void): void {
    ActiveWindow.initialize();

    const emit = (info: WindowInfo | null) => {
      const next = info ? toFocusEvent(info) : null;
      if (this.last === undefined || isChange(this.last, next)) {
        this.last = next;
        onChange(next);
      }
    };

    // Print the window that is focused right now, then listen for changes.
    let current: WindowInfo | null = null;
    try {
      current = ActiveWindow.getActiveWindow();
    } catch {
      // No focused window at the moment.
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

function toFocusEvent(info: WindowInfo): FocusEvent {
  return {
    processName: processNameFrom(info.path, info.application),
    title: info.title,
    pid: info.pid,
    path: info.path || undefined,
    timestamp: Date.now(),
  };
}
