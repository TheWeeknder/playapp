import path from 'node:path';

/**
 * One reading of the focused window, or null when nothing is focused (lock screen, UAC prompt...).
 * The title is only passed on to the core's neutral-window check: never store or log it.
 * The description is the exe's FileDescription (e.g. "Visual Studio Code"), for the app picker.
 */
export type FocusReading = { processName: string; description: string; title: string } | null;

/** Small wrapper so the detection library can be swapped later. */
export interface FocusWatcher {
  start(onChange: (reading: FocusReading) => void): void;
  stop(): void;
}

/**
 * The library's "name" is the exe's FileDescription (e.g. "Visual Studio Code"), so take the
 * file name from the path ("Code.exe") and only fall back to the library's name.
 */
export function processNameFrom(exePath: string, fallback: string): string {
  return exePath ? path.win32.basename(exePath) : fallback;
}
