import { execFile } from 'node:child_process';

/**
 * Image names from `tasklist /fo csv /nh` output: one deduplicated, sorted name per process in
 * a user session. Session 0 (services) is left out. Never `/v`, which would add window titles.
 * Columns: "Image Name","PID","Session Name","Session#","Mem Usage". The session name is
 * translated on non-English Windows, so the session number is used instead.
 */
export function parseTasklistCsv(text: string): string[] {
  const names = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const fields = [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1] ?? '');
    const [image, , , session] = fields;
    if (image === undefined || session === undefined || session === '0') continue;
    if (!/\.exe$/i.test(image)) continue;
    const key = image.toLowerCase();
    if (!names.has(key)) names.set(key, image);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

/**
 * Process names (no extension), one per line, as `.exe` names: deduplicated and sorted like
 * `parseTasklistCsv`.
 */
export function parseProcessNames(text: string): string[] {
  const names = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const name = line.trim();
    if (name === '') continue;
    const image = `${name}.exe`;
    const key = image.toLowerCase();
    if (!names.has(key)) names.set(key, image);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

/**
 * Apps with a main window in a user session (D39). Reads only the window handle, never its
 * title: `tasklist` can only filter by window with `/v`, which returns titles.
 */
const WINDOWED =
  'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.SessionId -ne 0 } | ForEach-Object { $_.ProcessName }';

/** Runs Windows PowerShell (built in: no dependency). Only when the user asks for the list. */
export function listWindowedApps(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', WINDOWED],
      { windowsHide: true, timeout: 5_000 },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(parseProcessNames(stdout));
      },
    );
  });
}

/** Runs `tasklist` (built into Windows: no dependency). Only when the user asks for the list. */
export function listRunningApps(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, timeout: 5_000 }, (error, stdout) => {
      if (error) reject(error);
      else resolve(parseTasklistCsv(stdout));
    });
  });
}
