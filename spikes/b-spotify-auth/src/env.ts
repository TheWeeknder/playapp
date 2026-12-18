import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Settings for the spike. Paths are relative to the spike folder, whatever the cwd. */
export const SPIKE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TOKENS_FILE = path.join(SPIKE_DIR, '.tokens.json');
const ENV_FILE = path.join(SPIKE_DIR, '.env');

export const SCOPES = ['playlist-read-private', 'user-read-playback-state', 'user-modify-playback-state'];

// Must be the literal IP: Spotify rejects "localhost". With PKCE any loopback port works
// as long as the path matches the registered URI http://127.0.0.1:8888/callback.
export const REDIRECT_HOST = '127.0.0.1';
export const REDIRECT_PORT = 8888;
export const REDIRECT_PATH = '/callback';

export const ACCOUNTS_URL = 'https://accounts.spotify.com';
export const API_URL = 'https://api.spotify.com/v1';

/** Reads SPOTIFY_CLIENT_ID from .env (Node's built-in loader, no dotenv). */
export function getClientId(): string {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const clientId = process.env['SPOTIFY_CLIENT_ID'];
  if (!clientId || clientId === 'your-client-id-here') {
    throw new Error('SPOTIFY_CLIENT_ID is missing. Copy .env.example to .env and fill it in.');
  }
  return clientId;
}
