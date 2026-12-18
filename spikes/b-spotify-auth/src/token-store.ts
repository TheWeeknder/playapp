import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { TOKENS_FILE } from './env.js';

// Spike only: plain JSON in a gitignored file. The real app will use Electron safeStorage.
export type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms since epoch
  scope: string;
};

export function loadTokens(): Tokens {
  if (!existsSync(TOKENS_FILE)) {
    throw new Error('Not logged in. Run: npm run spike -- login');
  }
  return JSON.parse(readFileSync(TOKENS_FILE, 'utf8')) as Tokens;
}

export function saveTokens(tokens: Tokens): void {
  writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2), { mode: 0o600 });
}

/** Never print a token in full: first 6 characters only. */
export function mask(token: string): string {
  return `${token.slice(0, 6)}…`;
}
