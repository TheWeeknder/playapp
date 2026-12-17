import type { FocusEvent } from './focus.js';

/**
 * Does `next` count as a different focused window than `prev`?
 * Compares PID + process name + title. `null` (no focused window) is a state of its own.
 * Timestamp and path are ignored on purpose.
 */
export function isChange(prev: FocusEvent | null, next: FocusEvent | null): boolean {
  if (prev === null || next === null) return prev !== next;
  return (
    prev.pid !== next.pid || prev.processName !== next.processName || prev.title !== next.title
  );
}
