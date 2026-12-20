import type { FocusInput } from '../../../src/main/core/types.js';

/** Short helpers so fixture files read like the original log lines. */
export const focus = (timestamp: number, processName: string, title: string): FocusInput => ({
  kind: 'focus',
  processName,
  title,
  timestamp,
});

export const none = (timestamp: number): FocusInput => ({ kind: 'none', timestamp });
