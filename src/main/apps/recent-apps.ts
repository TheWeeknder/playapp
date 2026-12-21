import type { AppChoice } from '../../shared/ipc.js';

const DESCRIPTION_MAX = 100;

/**
 * The apps focused recently in this session, for the app picker (D27). In memory only: never
 * stored, cleared on quit. Process names and the exe's description only, never window titles.
 */
export class RecentApps {
  private readonly limit: number;
  private items: AppChoice[] = [];

  constructor(limit = 20) {
    this.limit = limit;
  }

  /** Moves the app to the front (case-insensitive), keeping at most `limit` apps. */
  record(processName: string, description?: string | null): void {
    const key = processName.toLowerCase();
    const clean = description?.trim().slice(0, DESCRIPTION_MAX) || null;
    const previous = this.items.find((a) => a.processName.toLowerCase() === key);
    const rest = this.items.filter((a) => a.processName.toLowerCase() !== key);
    this.items = [{ processName, description: clean ?? previous?.description ?? null }, ...rest].slice(0, this.limit);
  }

  /** Most recent first. */
  list(): AppChoice[] {
    return this.items.map((a) => ({ ...a }));
  }
}
