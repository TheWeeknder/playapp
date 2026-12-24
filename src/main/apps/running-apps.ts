import { execFile } from 'node:child_process';
import type { AppChoice } from '../../shared/ipc.js';
import { cleanAppName } from './app-names.js';

/**
 * Lines of "<process name>\t<file description>" (no extension) as apps: `.exe` names,
 * deduplicated ignoring case (the first non-empty name wins), sorted by file name.
 */
export function parseProcessList(text: string): AppChoice[] {
  const apps = new Map<string, AppChoice>();
  for (const line of text.split(/\r?\n/)) {
    const [rawName = '', ...rest] = line.split('\t');
    const name = rawName.trim();
    if (name === '') continue;
    const processName = `${name}.exe`;
    const key = processName.toLowerCase();
    const description = cleanAppName(rest.join('\t'));
    const known = apps.get(key);
    if (known === undefined) apps.set(key, { processName, description });
    else if (known.description === null && description !== null) known.description = description;
  }
  return [...apps.values()].sort((a, b) => a.processName.localeCompare(b.processName, 'en', { sensitivity: 'base' }));
}

/**
 * Each process in a user session (session 0 is services) with its file description, the name
 * Task Manager shows (D52). Never the window title. `windowed` keeps only apps with a main window
 * (D39), read by handle only.
 */
function command(windowed: boolean): string {
  const filter = windowed ? '$_.MainWindowHandle -ne 0 -and $_.SessionId -ne 0' : '$_.SessionId -ne 0';
  return `Get-Process | Where-Object { ${filter} } | ForEach-Object { "$($_.ProcessName)\`t$($_.Description)" }`;
}

/** Runs Windows PowerShell (built in: no dependency). Only when the user asks for the list. */
function listApps(windowed: boolean): Promise<AppChoice[]> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command(windowed)],
      { windowsHide: true, timeout: 10_000 },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(parseProcessList(stdout));
      },
    );
  });
}

/** Apps with a main window (D39), with their names. */
export function listWindowedApps(): Promise<AppChoice[]> {
  return listApps(true);
}

/** Every app in a user session, with their names. */
export function listRunningApps(): Promise<AppChoice[]> {
  return listApps(false);
}
