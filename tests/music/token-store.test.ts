import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SafeStorageTokenStore, type SecretBox } from '../../src/main/music/spotify/token-store.js';
import type { Tokens } from '../../src/main/music/spotify/tokens.js';

// A fake SecretBox: "encrypts" by prefixing and base64-encoding, so files are never plain JSON.
// The real safeStorage is checked separately against the real token file (see the walking-skeleton notes).
function fakeBox(options: { available?: boolean; shouldReEncrypt?: boolean } = {}) {
  const encrypted: string[] = [];
  const box: SecretBox = {
    isAvailable: async () => options.available ?? true,
    encrypt: async (text) => {
      encrypted.push(text);
      return Buffer.from(`enc:${Buffer.from(text).toString('base64')}`);
    },
    decrypt: async (data) => {
      const raw = data.toString();
      if (!raw.startsWith('enc:')) throw new Error('cannot decrypt');
      return { result: Buffer.from(raw.slice(4), 'base64').toString(), shouldReEncrypt: options.shouldReEncrypt ?? false };
    },
  };
  return { box, encrypted };
}

const TOKENS: Tokens = { accessToken: 'a', refreshToken: 'r', expiresAt: 1, scope: 's' };
let dir: string | undefined;
const tokenFile = () => {
  dir = mkdtempSync(path.join(tmpdir(), 'playapp-tokens-'));
  return path.join(dir, 'spotify-tokens.bin');
};
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('SafeStorageTokenStore', () => {
  it('no file: signed out', async () => {
    const store = await SafeStorageTokenStore.open(tokenFile(), fakeBox().box);
    expect(store.load()).toBeNull();
  });

  it('saved tokens are encrypted on disk and load again after reopening', async () => {
    const file = tokenFile();
    const { box } = fakeBox();
    await (await SafeStorageTokenStore.open(file, box)).save(TOKENS);
    expect(readFileSync(file, 'utf8')).not.toContain('"accessToken"');

    const reopened = await SafeStorageTokenStore.open(file, box);
    expect(reopened.load()).toEqual(TOKENS);
  });

  it('re-encrypts the file when the decryptor says so (key rotated)', async () => {
    const file = tokenFile();
    await (await SafeStorageTokenStore.open(file, fakeBox().box)).save(TOKENS);

    const rotating = fakeBox({ shouldReEncrypt: true });
    const store = await SafeStorageTokenStore.open(file, rotating.box);
    expect(store.load()).toEqual(TOKENS);
    expect(rotating.encrypted).toHaveLength(1); // written again
  });

  it('a file it cannot decrypt counts as signed out', async () => {
    const file = tokenFile();
    writeFileSync(file, 'not encrypted by us');
    const store = await SafeStorageTokenStore.open(file, fakeBox().box);
    expect(store.load()).toBeNull();
  });

  it('save throws when encryption is not available, and keeps nothing', async () => {
    const store = await SafeStorageTokenStore.open(tokenFile(), fakeBox({ available: false }).box);
    await expect(store.save(TOKENS)).rejects.toThrow(/not available/);
    expect(store.load()).toBeNull();
  });

  it('clear removes the tokens and the file', async () => {
    const file = tokenFile();
    const { box } = fakeBox();
    const store = await SafeStorageTokenStore.open(file, box);
    await store.save(TOKENS);
    await store.clear();
    expect(store.load()).toBeNull();
    expect((await SafeStorageTokenStore.open(file, box)).load()).toBeNull();
  });
});
