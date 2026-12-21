import { SETTINGS_BOUNDS } from '../../shared/limits.js';
import { appKey } from '../core/config.js';
import { NEUTRAL_APPS } from '../core/neutral-apps.js';
import type { ConfigService } from './config-service.js';
import type { SettingsRecord, Store } from './repositories.js';
import { checkProcessName, ValidationError } from './validation.js';

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const LABELS: Record<keyof SettingsRecord, (ms: number) => string> = {
  enterDwellMs: (ms) => count(ms / 1000, 'second'),
  leaveDwellMs: (ms) => count(ms / 1000, 'second'),
  manualOverrideMs: (ms) => count(ms / 60_000, 'minute'),
};
const NAMES: Record<keyof SettingsRecord, string> = {
  enterDwellMs: 'The wait before the first playlist',
  leaveDwellMs: 'The wait before switching playlists',
  manualOverrideMs: 'The pause after you change the music yourself',
};

/** Timings and the user's ignore list, with readable errors. */
export class SettingsService {
  private readonly store: Store;
  private readonly config: ConfigService;
  private readonly ownProcess: string;

  constructor(store: Store, config: ConfigService, ownProcess: string) {
    this.store = store;
    this.config = config;
    this.ownProcess = ownProcess;
  }

  get(): SettingsRecord {
    return this.store.settings.get();
  }

  ignoredApps(): string[] {
    return this.store.ignoredApps.list();
  }

  update(patch: Partial<SettingsRecord>): SettingsRecord {
    for (const key of Object.keys(patch) as (keyof SettingsRecord)[]) {
      const value = patch[key];
      const { min, max } = SETTINGS_BOUNDS[key];
      if (value === undefined || !Number.isInteger(value) || value < min || value > max) {
        throw new ValidationError(
          'invalid',
          `${NAMES[key]} must be between ${LABELS[key](min)} and ${LABELS[key](max)}.`,
          key,
        );
      }
    }
    return this.config.change(() => this.store.settings.update(patch));
  }

  addIgnored(rawProcessName: string): string[] {
    const app = checkProcessName(rawProcessName);
    return this.config.change(() => {
      const key = appKey(app);
      if (NEUTRAL_APPS.has(key) || key === appKey(this.ownProcess)) {
        throw new ValidationError('conflict', `playapp always ignores ${app} already.`, 'processName');
      }
      if (this.store.ignoredApps.has(app)) {
        throw new ValidationError('conflict', `${app} is already on your ignore list.`, 'processName');
      }
      const owner = this.store.profiles.ownerOfApp(app);
      if (owner !== null) {
        throw new ValidationError(
          'conflict',
          `${app} is in profile “${this.store.profiles.get(owner)?.name ?? '?'}”. Remove it there first to ignore it.`,
          'processName',
        );
      }
      this.store.ignoredApps.add(app);
      return this.store.ignoredApps.list();
    });
  }

  removeIgnored(processName: string): string[] {
    return this.config.change(() => {
      if (!this.store.ignoredApps.remove(processName.trim())) {
        throw new ValidationError('notFound', `${processName.trim()} isn't on your ignore list.`, 'processName');
      }
      return this.store.ignoredApps.list();
    });
  }
}
