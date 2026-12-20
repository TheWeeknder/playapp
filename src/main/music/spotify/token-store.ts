import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { safeStorage } from 'electron';
import type { Tokens, TokenStore } from './tokens.js';

/**
 * Tokens encrypted with Electron safeStorage (Windows DPAPI: only this Windows user can decrypt),
 * in one file in the app's userData folder. Never written in plain text.
 */
export class SafeStorageTokenStore implements TokenStore {
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
  }

  load(): Tokens | null {
    if (!existsSync(this.file)) return null;
    try {
      return JSON.parse(safeStorage.decryptString(readFileSync(this.file))) as Tokens;
    } catch {
      return null; // unreadable (e.g. another Windows user): treat as signed out
    }
  }

  save(tokens: Tokens): void {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Secure storage is not available, so tokens are not saved.');
    }
    writeFileSync(this.file, safeStorage.encryptString(JSON.stringify(tokens)), { mode: 0o600 });
  }

  clear(): void {
    rmSync(this.file, { force: true });
  }
}
