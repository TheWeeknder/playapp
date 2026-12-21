import { appKey } from './config.js';
import { NEUTRAL_APPS, NEUTRAL_EXPLORER_TITLES } from './neutral-apps.js';
import type { Config, FocusInput } from './types.js';

/**
 * True for windows that must be ignored completely: they never start, cancel or reset a timer.
 * That's the built-in shell windows (neutral-apps.ts), playapp's own process (its tray menu) and the user's
 * ignore list (config.ignoredApps). This is the ONLY place in the module that reads a window title.
 */
export function isNeutral(input: FocusInput, config: Config): boolean {
  if (input.kind === 'none') return true;
  const app = appKey(input.processName);
  if (NEUTRAL_APPS.has(app) || app === config.ownProcess || config.ignoredApps.has(app)) return true;
  return app === 'explorer.exe' && NEUTRAL_EXPLORER_TITLES.has(input.title);
}
