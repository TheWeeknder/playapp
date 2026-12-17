import path from 'node:path';

/** One reading of "which window is focused right now". */
export type FocusEvent = {
  processName: string; // executable name, e.g. "Code.exe"
  title: string;
  pid: number;
  path?: string; // full executable path, when the library could read it
  timestamp: number; // Date.now() when we received the reading
};

/**
 * Small wrapper so the detection library can be swapped later.
 * onChange receives `null` when no window is focused (lock screen, desktop, ...).
 */
export interface FocusWatcher {
  start(onChange: (e: FocusEvent | null) => void): void;
  stop(): void;
}

/**
 * Both libraries report the exe's FileDescription as the "name" (e.g. "Visual Studio Code"),
 * so we take the file name from the path ("Code.exe") and only fall back to the library's name.
 */
export function processNameFrom(exePath: string, fallback: string): string {
  return exePath ? path.win32.basename(exePath) : fallback;
}
