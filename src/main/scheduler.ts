import type { Scheduler } from './core/switcher.js';

/** The real clock and timers for the Switcher. Tests use FakeScheduler instead. */
export const realScheduler: Scheduler = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};
