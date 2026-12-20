import { appendFileSync } from 'node:fs';
import path from 'node:path';

let logFile: string | null = null;

/** Also write log lines to `<dir>/playapp.log` (so the packaged app, which has no console, can be checked). */
export function logToFile(dir: string): void {
  logFile = path.join(dir, 'playapp.log');
}

/** One timestamped line. Never pass window titles, tokens or personal data here. */
export function log(message: string): void {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  if (logFile !== null) {
    try {
      appendFileSync(logFile, line + '\n');
    } catch {
      // Logging must never crash the app.
    }
  }
}
