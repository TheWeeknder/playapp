// For installer builds only (npm run dist, D36): copies SPOTIFY_CLIENT_ID from the repo's .env
// into dist/client-id.json, so the installed app can sign in without a .env. dist/ is gitignored.
// Fails when there is no Client ID, so a mock-mode installer is never made by accident.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { BUILT_IN_FILE } from '../dist/main/config/client-id.js';
import { parseClientId } from '../dist/main/config/skeleton-config.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const envFile = path.join(root, '.env');
const id = existsSync(envFile) ? parseClientId(readFileSync(envFile, 'utf8')) : null;
if (id === null) {
  process.stderr.write('write-client-id: no SPOTIFY_CLIENT_ID in .env, so no installer is built.\n');
  process.exit(1);
}

writeFileSync(path.join(root, 'dist', BUILT_IN_FILE), JSON.stringify({ clientId: id }) + '\n');
process.stdout.write(`write-client-id: dist/${BUILT_IN_FILE} written (${id.slice(0, 6)}…)\n`);
