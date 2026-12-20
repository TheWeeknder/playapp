import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import type { ProfileConfig } from '../core/types.js';
import { normalizePlaylist } from './playlist.js';

/** What the skeleton reads from disk. Either value missing means "use the MockProvider". */
export type SkeletonSettings = {
  profiles: ProfileConfig[] | null;
  clientId: string | null;
};

/** Reads `skeleton.config.json` and `.env` from `dir`. Missing files are fine; bad content throws. */
export function loadSettings(dir: string): SkeletonSettings {
  const configFile = path.join(dir, 'skeleton.config.json');
  const envFile = path.join(dir, '.env');
  return {
    profiles: existsSync(configFile) ? parseSkeletonConfig(readFileSync(configFile, 'utf8')) : null,
    clientId: existsSync(envFile) ? parseClientId(readFileSync(envFile, 'utf8')) : null,
  };
}

const SHAPE = '{ "profiles": [{ "id": "focus", "apps": ["Code.exe"], "playlist": "<link, URI or ID>" }] }';

/**
 * `{ "profiles": [{ "id", "apps", "playlist" }, ...] }` -> profiles, each playlist normalised to
 * `spotify:playlist:<id>` (see normalizePlaylist). Duplicate ids and apps are checked by createConfig.
 */
export function parseSkeletonConfig(json: string): ProfileConfig[] {
  const data: unknown = JSON.parse(json);
  const object = typeof data === 'object' && data !== null ? data : {};
  if ('focusPlaylistUri' in object) {
    throw new Error(`skeleton.config.json: "focusPlaylistUri" is the old format. Use ${SHAPE}`);
  }
  const profiles = 'profiles' in object ? object.profiles : undefined;
  if (!Array.isArray(profiles) || profiles.length === 0) {
    throw new Error(`skeleton.config.json: "profiles" must be a non-empty list, like ${SHAPE}`);
  }
  return profiles.map((raw: unknown, index) => parseProfile(raw, index));
}

function parseProfile(raw: unknown, index: number): ProfileConfig {
  const p = (typeof raw === 'object' && raw !== null ? raw : {}) as { id?: unknown; apps?: unknown; playlist?: unknown };
  const id = typeof p.id === 'string' ? p.id.trim() : '';
  const where = `skeleton.config.json: profile ${id === '' ? `#${index + 1}` : `"${id}"`}`;
  if (id === '') throw new Error(`${where}: "id" is missing.`);
  if (!Array.isArray(p.apps) || !p.apps.every((app): app is string => typeof app === 'string')) {
    throw new Error(`${where}: "apps" must be a list of process names, like ["Code.exe"].`);
  }
  if (typeof p.playlist !== 'string') throw new Error(`${where}: "playlist" is missing.`);
  try {
    return { id, apps: p.apps.map((app) => app.trim()), playlistId: normalizePlaylist(p.playlist) };
  } catch (error) {
    throw new Error(`${where}: playlist: ${(error as Error).message}`, { cause: error });
  }
}

/** SPOTIFY_CLIENT_ID from .env text, or null if it's missing or still the example value. */
export function parseClientId(envText: string): string | null {
  const id = parseEnv(envText)['SPOTIFY_CLIENT_ID']?.trim();
  return id && id !== 'your-client-id-here' ? id : null;
}
