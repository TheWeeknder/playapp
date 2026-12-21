import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILT_IN_FILE, resolveClientId } from '../../src/main/config/client-id.js';

// synthetic IDs
const REPO_ID = 'repo0000000000000000000000000001';
const DATA_ID = 'data0000000000000000000000000002';
const BUILT_ID = 'built000000000000000000000000003';

let root: string;
let where: { repoDir: string; dataDir: string; distDir: string };

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'playapp-client-id-'));
  where = { repoDir: path.join(root, 'repo'), dataDir: path.join(root, 'data'), distDir: path.join(root, 'repo', 'dist') };
  for (const dir of Object.values(where)) mkdirSync(dir, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const env = (dir: string, id: string) => writeFileSync(path.join(dir, '.env'), `SPOTIFY_CLIENT_ID=${id}\n`);
const builtIn = (text: string) => writeFileSync(path.join(where.distDir, BUILT_IN_FILE), text);

describe('resolveClientId (D36)', () => {
  it("dev: the repo's .env only, never the built-in file", () => {
    builtIn(JSON.stringify({ clientId: BUILT_ID }));
    expect(resolveClientId({ packaged: false, ...where })).toBeNull();
    env(where.repoDir, REPO_ID);
    expect(resolveClientId({ packaged: false, ...where })).toEqual({ id: REPO_ID, source: '.env' });
  });

  it('packaged: a .env in the data folder beats the built-in ID', () => {
    builtIn(JSON.stringify({ clientId: BUILT_ID }));
    env(where.dataDir, DATA_ID);
    expect(resolveClientId({ packaged: true, ...where })).toEqual({ id: DATA_ID, source: '.env' });
  });

  it("packaged: the built-in ID when there's no .env (the repo's .env isn't read)", () => {
    env(where.repoDir, REPO_ID);
    builtIn(JSON.stringify({ clientId: BUILT_ID }));
    expect(resolveClientId({ packaged: true, ...where })).toEqual({ id: BUILT_ID, source: 'built in' });
  });

  it('packaged: neither gives null (mock mode)', () => {
    expect(resolveClientId({ packaged: true, ...where })).toBeNull();
  });

  it.each([
    ['not JSON', '{clientId:'],
    ['empty', ''],
    ['no clientId', '{}'],
    ['a number', '{"clientId":12}'],
    ['blank', '{"clientId":"  "}'],
    ['the example value', '{"clientId":"your-client-id-here"}'],
    ['a list', '["x"]'],
  ])('packaged: a built-in file that is %s counts as missing', (_name, text) => {
    builtIn(text);
    expect(resolveClientId({ packaged: true, ...where })).toBeNull();
  });

  it('packaged: the example value in the data .env falls through to the built-in ID', () => {
    env(where.dataDir, 'your-client-id-here');
    builtIn(JSON.stringify({ clientId: BUILT_ID }));
    expect(resolveClientId({ packaged: true, ...where })).toEqual({ id: BUILT_ID, source: 'built in' });
  });
});
