import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { normalizePlaylist } from './playlist.js';

/** What the skeleton reads from disk. Either value missing means "use the MockProvider". */
export type SkeletonSettings = {
  focusPlaylistUri: string | null;
  clientId: string | null;
};

/** Reads `skeleton.config.json` and `.env` from `dir`. Missing files are fine; bad content throws. */
export function loadSettings(dir: string): SkeletonSettings {
  const configFile = path.join(dir, 'skeleton.config.json');
  const envFile = path.join(dir, '.env');
  return {
    focusPlaylistUri: existsSync(configFile)
      ? parseSkeletonConfig(readFileSync(configFile, 'utf8'))
      : null,
    clientId: existsSync(envFile) ? parseClientId(readFileSync(envFile, 'utf8')) : null,
  };
}

/**
 * `{ "focusPlaylistUri": "<link, URI or ID>" }` -> `spotify:playlist:<id>` (see normalizePlaylist).
 */
export function parseSkeletonConfig(json: string): string {
  const raw = (JSON.parse(json) as { focusPlaylistUri?: unknown }).focusPlaylistUri;
  if (typeof raw !== 'string') throw new Error('skeleton.config.json: focusPlaylistUri is missing.');
  try {
    return normalizePlaylist(raw);
  } catch (error) {
    throw new Error(`skeleton.config.json: focusPlaylistUri: ${(error as Error).message}`, { cause: error });
  }
}

/** SPOTIFY_CLIENT_ID from .env text, or null if it's missing or still the example value. */
export function parseClientId(envText: string): string | null {
  const id = parseEnv(envText)['SPOTIFY_CLIENT_ID']?.trim();
  return id && id !== 'your-client-id-here' ? id : null;
}
