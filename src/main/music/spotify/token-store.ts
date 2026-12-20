import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import type { Tokens, TokenStore } from './tokens.js';

/**
 * The encryption the store needs. index.ts passes Electron safeStorage's async functions
 * (Windows DPAPI: only this Windows user can decrypt); tests pass a fake.
 */
export interface SecretBox {
  isAvailable(): Promise<boolean>;
  encrypt(plainText: string): Promise<Buffer>;
  decrypt(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

/**
 * Tokens encrypted with a SecretBox, in one file in the app's userData folder. Never plain text.
 * Decrypted once at startup (open()), then kept in memory so load() can stay synchronous.
 */
export class SafeStorageTokenStore implements TokenStore {
  private readonly file: string;
  private readonly box: SecretBox;
  private tokens: Tokens | null;

  private constructor(file: string, box: SecretBox, tokens: Tokens | null) {
    this.file = file;
    this.box = box;
    this.tokens = tokens;
  }

  /** Reads and decrypts the file, if any. Unreadable tokens count as signed out. */
  static async open(file: string, box: SecretBox): Promise<SafeStorageTokenStore> {
    if (!existsSync(file)) return new SafeStorageTokenStore(file, box, null);
    let store: SafeStorageTokenStore;
    let shouldReEncrypt: boolean;
    try {
      const decrypted = await box.decrypt(await readFile(file));
      store = new SafeStorageTokenStore(file, box, JSON.parse(decrypted.result) as Tokens);
      shouldReEncrypt = decrypted.shouldReEncrypt;
    } catch {
      return new SafeStorageTokenStore(file, box, null); // e.g. another Windows user's file
    }
    if (shouldReEncrypt && store.tokens !== null) await store.save(store.tokens); // key rotated
    return store;
  }

  load(): Tokens | null {
    return this.tokens;
  }

  async save(tokens: Tokens): Promise<void> {
    if (!(await this.box.isAvailable())) {
      throw new Error('Secure storage is not available, so tokens are not saved.');
    }
    await writeFile(this.file, await this.box.encrypt(JSON.stringify(tokens)), { mode: 0o600 });
    this.tokens = tokens;
  }

  async clear(): Promise<void> {
    this.tokens = null;
    await rm(this.file, { force: true });
  }
}
