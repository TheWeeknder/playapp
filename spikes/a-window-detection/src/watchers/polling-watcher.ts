import { activeWindow, type Result } from 'get-windows';
import { isChange } from '../dedupe.js';
import { processNameFrom, type FocusEvent, type FocusWatcher } from '../focus.js';

const POLL_MS = 500;

/*
 * get-windows: no subscribe API, so we poll activeWindow() every 500 ms.
 * What it returns on Windows (WindowsResult):
 *   title          - window title
 *   id             - window handle (HWND) as a number
 *   owner.name     - the exe's FileDescription, e.g. "Visual Studio Code" (exe name only as fallback)
 *   owner.path     - full exe path
 *   owner.processId
 *   bounds, contentBounds, memoryUsage
 * It returns undefined when nothing is focused, AND when it can't open the process
 * (e.g. an admin window while we are not admin), AND if its native binary failed to install.
 */
export class PollingWatcher implements FocusWatcher {
  private timer: NodeJS.Timeout | undefined;
  private last: FocusEvent | null | undefined; // undefined = nothing emitted yet
  private busy = false; // skip a tick if the previous poll hasn't finished

  start(onChange: (e: FocusEvent | null) => void): void {
    const poll = async () => {
      if (this.busy) return;
      this.busy = true;
      try {
        const result = await activeWindow();
        const next = result ? toFocusEvent(result) : null;
        if (this.last === undefined || isChange(this.last, next)) {
          this.last = next;
          onChange(next);
        }
      } finally {
        this.busy = false;
      }
    };

    void poll(); // print the current window right away
    this.timer = setInterval(() => void poll(), POLL_MS);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}

function toFocusEvent(result: Result): FocusEvent {
  return {
    processName: processNameFrom(result.owner.path, result.owner.name),
    title: result.title,
    pid: result.owner.processId,
    path: result.owner.path || undefined,
    timestamp: Date.now(),
  };
}
