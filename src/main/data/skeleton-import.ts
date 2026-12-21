import { existsSync, readFileSync } from 'node:fs';
import { parseSkeletonConfig } from '../config/skeleton-config.js';
import type { ConfigService } from './config-service.js';
import type { ProfileService } from './profile-service.js';
import type { Store } from './repositories.js';

export const IMPORT_FLAG = 'skeleton_import';

export type ImportResult =
  | { status: 'imported'; format: 'flat' | 'profiles'; profiles: number }
  | { status: 'skipped'; reason: 'alreadyImported' | 'noFile' | 'hasProfiles' }
  | { status: 'failed'; message: string };

type SkeletonProfile = { name: string; apps: string[]; playlist: string };

/**
 * One-time import of the walking skeleton's skeleton.config.json into the database (D28).
 * - Both formats: the old flat `{ "focusPlaylistUri" }` (imported as "focus" with Code.exe, the
 *   skeleton's hardcoded app) and `{ "profiles": [...] }`.
 * - All or nothing, in one transaction. On success it's flagged and never runs again.
 * - A bad file is not flagged, so a fixed file is imported on the next start.
 * - The file is never changed or deleted.
 * Logs one line, never with profile names or playlists.
 */
export function importSkeletonConfig(
  file: string,
  deps: { store: Store; config: ConfigService; profiles: ProfileService; log: (message: string) => void },
): ImportResult {
  const { store, config, profiles, log } = deps;
  if (store.meta.get(IMPORT_FLAG) !== null) return { status: 'skipped', reason: 'alreadyImported' };
  if (!existsSync(file)) return { status: 'skipped', reason: 'noFile' };
  if (store.profiles.list().length > 0) {
    store.meta.set(IMPORT_FLAG, 'skipped: profiles already existed');
    log('import: skeleton.config.json not imported, because profiles already exist; the file was kept');
    return { status: 'skipped', reason: 'hasProfiles' };
  }

  try {
    const { format, items } = readSkeletonFile(file);
    config.change(() => {
      for (const item of items) {
        const profile = profiles.create(item.name);
        for (const app of item.apps) profiles.addApp(profile.id, app);
        profiles.setPlaylist(profile.id, item.playlist);
      }
      store.meta.set(IMPORT_FLAG, 'done');
    });
    log(`import: skeleton.config.json imported (${items.length} profile(s), ${format} format); the file was kept`);
    return { status: 'imported', format, profiles: items.length };
  } catch (error) {
    // The message may contain the user's own playlist link or profile names: show it in the
    // settings window, but keep it out of the log.
    log('import: skeleton.config.json could not be imported (see the settings window); will retry next start');
    return { status: 'failed', message: error instanceof Error ? error.message : String(error) };
  }
}

function readSkeletonFile(file: string): { format: 'flat' | 'profiles'; items: SkeletonProfile[] } {
  const text = readFileSync(file, 'utf8');
  const data: unknown = JSON.parse(text);
  if (typeof data === 'object' && data !== null && 'focusPlaylistUri' in data) {
    const playlist = data.focusPlaylistUri;
    if (typeof playlist !== 'string') throw new Error('skeleton.config.json: "focusPlaylistUri" must be a playlist link, URI or ID.');
    return { format: 'flat', items: [{ name: 'focus', apps: ['Code.exe'], playlist }] };
  }
  const items = parseSkeletonConfig(text).map((p) => ({ name: p.id, apps: p.apps, playlist: p.playlistId }));
  return { format: 'profiles', items };
}
