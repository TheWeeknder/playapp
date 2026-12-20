import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

/** What the skeleton reads from disk. Either value missing means "use the MockProvider". */
export type SkeletonSettings = {
  focusPlaylistUri: string | null;
  clientId: string | null;
};

const PLAYLIST_URI = /^spotify:playlist:[A-Za-z0-9]+$/;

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
 * `{ "focusPlaylistUri": "spotify:playlist:<id>" }` -> the URI. A query part such as the `?si=...`
 * that Spotify's Share links add is removed first.
 */
export function parseSkeletonConfig(json: string): string {
  const raw = (JSON.parse(json) as { focusPlaylistUri?: unknown }).focusPlaylistUri;
  const value = typeof raw === 'string' ? raw.trim().split('?')[0] : undefined;
  if (value === undefined || !PLAYLIST_URI.test(value)) {
    throw new Error('skeleton.config.json: focusPlaylistUri must look like "spotify:playlist:<id>".');
  }
  return value;
}

/** SPOTIFY_CLIENT_ID from .env text, or null if it's missing or still the example value. */
export function parseClientId(envText: string): string | null {
  const id = parseEnv(envText)['SPOTIFY_CLIENT_ID']?.trim();
  return id && id !== 'your-client-id-here' ? id : null;
}
