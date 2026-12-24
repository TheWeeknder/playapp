import { cleanAppName } from '../apps/app-names.js';
import { PLAYLIST_NAME_MAX } from '../../shared/limits.js';
import { normalizePlaylist } from '../config/playlist.js';
import { appKey } from '../core/config.js';
import { NEUTRAL_APPS } from '../core/neutral-apps.js';
import { isActive, type ConfigService } from './config-service.js';
import type { ProfileRecord, Store } from './repositories.js';
import { checkProcessName, checkProfileName, ValidationError } from './validation.js';

export type ProfileSummary = ProfileRecord & { active: boolean };

const MOCK_PLAYLIST = /^mock:[a-z0-9-]{1,40}$/;

/**
 * Profile edits with readable errors. Every rule is checked here first, so the user sees a clear
 * message; createConfig (through ConfigService.change) is the last safety net.
 */
export class ProfileService {
  private readonly store: Store;
  private readonly config: ConfigService;
  private readonly ownProcess: string;
  private readonly now: () => number;

  constructor(store: Store, config: ConfigService, ownProcess: string, now: () => number = Date.now) {
    this.store = store;
    this.config = config;
    this.ownProcess = ownProcess;
    this.now = now;
  }

  list(): ProfileSummary[] {
    return this.store.profiles.list().map((p) => ({ ...p, active: isActive(p) }));
  }

  create(rawName: string): ProfileSummary {
    const name = checkProfileName(rawName);
    return this.config.change(() => {
      this.requireUniqueName(name, null);
      return this.summary(this.store.profiles.create(name, this.now()).id);
    });
  }

  rename(id: number, rawName: string): ProfileSummary {
    const name = checkProfileName(rawName);
    return this.config.change(() => {
      this.requireProfile(id);
      this.requireUniqueName(name, id);
      this.store.profiles.rename(id, name);
      return this.summary(id);
    });
  }

  delete(id: number): void {
    this.config.change(() => {
      if (!this.store.profiles.delete(id)) throw notFound();
    });
  }

  /** `name` is the app's official name, if known (D52); it is saved with the app for display. */
  addApp(id: number, rawProcessName: string, name: string | null = null): ProfileSummary {
    const app = checkProcessName(rawProcessName);
    return this.config.change(() => {
      this.requireProfile(id);
      const key = appKey(app);
      if (NEUTRAL_APPS.has(key)) {
        throw new ValidationError(
          'invalid',
          `${app} is a Windows shell window that playapp always ignores, so it can't be linked.`,
          'processName',
        );
      }
      if (key === appKey(this.ownProcess)) {
        throw new ValidationError('invalid', `${app} is playapp itself, so it can't be linked.`, 'processName');
      }
      if (this.store.ignoredApps.has(app)) {
        throw new ValidationError(
          'conflict',
          `${app} is on your ignore list. Remove it there first to link it.`,
          'processName',
        );
      }
      const owner = this.store.profiles.ownerOfApp(app);
      if (owner === id) return this.summary(id); // already linked here: nothing to do
      if (owner !== null) {
        throw new ValidationError(
          'conflict',
          `${app} is already in profile “${this.store.profiles.get(owner)?.name ?? '?'}”. An app can belong to only one profile.`,
          'processName',
        );
      }
      this.store.profiles.addApp(id, app, cleanAppName(name));
      return this.summary(id);
    });
  }

  /**
   * A linked app was seen with its official name: saves it if the app has none yet (D52), for an
   * app typed in by hand. Display only, so the switching config isn't rebuilt. True if saved.
   */
  nameApp(processName: string, name: string | null): boolean {
    const clean = cleanAppName(name);
    return clean !== null && this.store.profiles.nameApp(processName.trim(), clean);
  }

  removeApp(id: number, processName: string): ProfileSummary {
    return this.config.change(() => {
      this.requireProfile(id);
      if (!this.store.profiles.removeApp(id, processName.trim())) {
        throw new ValidationError('notFound', `${processName.trim()} isn't in this profile.`, 'processName');
      }
      return this.summary(id);
    });
  }

  /** `playlist` is a link, URI or ID (or a mock: URI from the mock provider). `name` is display only. */
  setPlaylist(id: number, playlist: string, name?: string | null): ProfileSummary {
    const uri = toPlaylistUri(playlist);
    const displayName = name?.trim().slice(0, PLAYLIST_NAME_MAX) || null;
    return this.config.change(() => {
      this.requireProfile(id);
      this.store.profiles.setPlaylist(id, { uri, name: displayName });
      return this.summary(id);
    });
  }

  /** Updates cached playlist names after the picker loaded the user's playlists. No config change. */
  refreshPlaylistNames(playlists: readonly { uri: string; name: string }[]): number {
    return this.store.transaction(() =>
      playlists.reduce(
        (changed, p) => changed + this.store.profiles.refreshPlaylistName(p.uri, p.name.slice(0, PLAYLIST_NAME_MAX)),
        0,
      ),
    );
  }

  private summary(id: number): ProfileSummary {
    const profile = this.store.profiles.get(id);
    if (profile === null) throw notFound();
    return { ...profile, active: isActive(profile) };
  }

  private requireProfile(id: number): void {
    if (this.store.profiles.get(id) === null) throw notFound();
  }

  private requireUniqueName(name: string, exceptId: number | null): void {
    const clash = this.store.profiles
      .list()
      .find((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());
    if (clash) throw new ValidationError('conflict', `A profile called “${clash.name}” already exists.`, 'name');
  }
}

function notFound(): ValidationError {
  return new ValidationError('notFound', 'That profile no longer exists.');
}

function toPlaylistUri(input: string): string {
  const trimmed = input.trim();
  if (MOCK_PLAYLIST.test(trimmed)) return trimmed;
  try {
    return normalizePlaylist(trimmed);
  } catch (error) {
    throw new ValidationError('invalid', (error as Error).message, 'playlist');
  }
}
