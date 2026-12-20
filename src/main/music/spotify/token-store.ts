import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { safeStorage } from 'electron';
import type { Tokens, TokenStore } from './tokens.js';

/**
 * Tokens encrypted with Electron safeStorage (Windows DPAPI: only this Windows user can decrypt),
 * in one file in the app's userData folder. Never written in plain text.
 * Decrypted once at startup (open()), then kept in memory so load() can stay synchronous.
 */
export class SafeStorageTokenStore implements TokenStore {
  private readonly file: string;
  private tokens: Tokens | null;

  private constructor(file: string, tokens: Tokens | null) {
    this.file = file;
    this.tokens = tokens;
  }

  /** Reads and decrypts the file, if any. Unreadable tokens count as signed out. */
  static async open(file: string): Promise<SafeStorageTokenStore> {
    if (!existsSync(file)) return new SafeStorageTokenStore(file, null);
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(await readFile(file));
      const store = new SafeStorageTokenStore(file, JSON.parse(result) as Tokens);
      if (shouldReEncrypt && store.tokens !== null) await store.save(store.tokens); // key rotated
      return store;
    } catch {
      return new SafeStorageTokenStore(file, null); // e.g. another Windows user's file
    }
  }

  load(): Tokens | null {
    return this.tokens;
  }

  async save(tokens: Tokens): Promise<void> {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new Error('Secure storage is not available, so tokens are not saved.');
    }
    await writeFile(this.file, await safeStorage.encryptStringAsync(JSON.stringify(tokens)), { mode: 0o600 });
    this.tokens = tokens;
  }

  async clear(): Promise<void> {
    this.tokens = null;
    await rm(this.file, { force: true });
  }
}
