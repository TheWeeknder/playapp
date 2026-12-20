import { appKey } from './config.js';
import type { Config, FocusInput } from './types.js';

const NEUTRAL_APPS = new Set(['searchhost.exe', 'lockapp.exe']);

// Windows shell overlays (Alt-Tab, taskbar flyouts, unlock animation) all run as explorer.exe.
// Real File Explorer folder windows are also explorer.exe but have other titles: those are NOT neutral.
const NEUTRAL_EXPLORER_TITLES = new Set(['', 'Task Switching', 'TaskbarExtendedUIFlyout', 'UnlockingWindow']);

/**
 * True for windows that must be ignored completely: they never start, cancel or reset a timer.
 * That's the built-in shell windows above plus the user's ignore list (config.ignoredApps).
 * This is the ONLY place in the module that reads a window title.
 */
export function isNeutral(input: FocusInput, config: Config): boolean {
  if (input.kind === 'none') return true;
  const app = appKey(input.processName);
  if (NEUTRAL_APPS.has(app) || config.ignoredApps.has(app)) return true;
  return app === 'explorer.exe' && NEUTRAL_EXPLORER_TITLES.has(input.title);
}
