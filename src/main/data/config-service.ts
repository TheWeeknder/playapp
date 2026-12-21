import { createConfig } from '../core/config.js';
import type { Config, ProfileConfig } from '../core/types.js';
import type { ProfileRecord, Store } from './repositories.js';

/** A profile takes part in switching only once it has at least one app and a playlist (D24). */
export function isActive(profile: ProfileRecord): boolean {
  return profile.apps.length > 0 && profile.playlist !== null;
}

/** The core's id for a database profile. Database ids are never reused (D29). */
export const coreProfileId = (id: number): string => String(id);

/**
 * Builds the core's Config from the database, and makes every write all-or-nothing: the write and
 * the rebuilt config happen in one transaction, so a write that would make the config invalid is
 * rolled back. Listeners hear about each successful change once, after it's committed.
 */
export class ConfigService {
  private readonly store: Store;
  private readonly ownProcess: string;
  private readonly listeners: ((config: Config) => void)[] = [];
  private depth = 0;

  constructor(store: Store, ownProcess: string) {
    this.store = store;
    this.ownProcess = ownProcess;
  }

  build(): Config {
    const settings = this.store.settings.get();
    const profiles: ProfileConfig[] = this.store.profiles
      .list()
      .filter(isActive)
      .map((p) => ({ id: coreProfileId(p.id), playlistId: p.playlist?.uri ?? '', apps: p.apps }));
    return createConfig({
      profiles,
      enterDwellMs: settings.enterDwellMs,
      leaveDwellMs: settings.leaveDwellMs,
      manualOverrideMs: settings.manualOverrideMs,
      ignoredApps: this.store.ignoredApps.list(),
      ownProcess: this.ownProcess,
    });
  }

  /**
   * Runs `write`, then checks the new config; all in one transaction. Notifies on success.
   * Nested calls (e.g. an import creating several profiles) notify once, when the outermost commits.
   */
  change<T>(write: () => T): T {
    let config: Config | undefined;
    this.depth++;
    let result: T;
    try {
      result = this.store.transaction(() => {
        const value = write();
        config = this.build(); // throws (and so rolls back) if the change made the config invalid
        return value;
      });
    } finally {
      this.depth--;
    }
    if (this.depth === 0) for (const listener of this.listeners) listener(config as Config);
    return result;
  }

  onChange(listener: (config: Config) => void): void {
    this.listeners.push(listener);
  }
}
