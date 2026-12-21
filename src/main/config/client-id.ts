import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadClientId } from './skeleton-config.js';

/** Written into dist/ by scripts/write-client-id.mjs for installer builds only, never committed. */
export const BUILT_IN_FILE = 'client-id.json';

export type ClientId = { id: string; source: '.env' | 'built in' };

/**
 * Where the Spotify Client ID comes from (D36). Dev: the repo's .env only. Packaged: a .env in
 * the data folder (so it can override), then the one built into the installer. null = mock mode.
 * The Client ID isn't secret in the PKCE flow, but it's still never logged.
 */
export function resolveClientId(where: {
  packaged: boolean;
  repoDir: string;
  dataDir: string;
  distDir: string;
}): ClientId | null {
  const fromEnv = loadClientId(where.packaged ? where.dataDir : where.repoDir);
  if (fromEnv !== null) return { id: fromEnv, source: '.env' };
  if (!where.packaged) return null;
  const builtIn = readBuiltIn(path.join(where.distDir, BUILT_IN_FILE));
  return builtIn === null ? null : { id: builtIn, source: 'built in' };
}

/** `{ "clientId": "<id>" }`; anything else counts as missing. */
function readBuiltIn(file: string): string | null {
  if (!existsSync(file)) return null;
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const id = typeof data === 'object' && data !== null && 'clientId' in data ? data.clientId : null;
    return typeof id === 'string' && id.trim() !== '' && id.trim() !== 'your-client-id-here' ? id.trim() : null;
  } catch {
    return null;
  }
}
