import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/main/core/types.js';
import { ConfigService } from '../../src/main/data/config-service.js';
import { ProfileService } from '../../src/main/data/profile-service.js';
import type { Store } from '../../src/main/data/repositories.js';
import { IMPORT_FLAG, importSkeletonConfig } from '../../src/main/data/skeleton-import.js';
import { createSqliteStore } from '../../src/main/data/sqlite-repositories.js';
import { Db } from '../../src/main/db/database.js';

const ID = 'AbCdEfGhIjKlMnOpQrSt12'; // synthetic
const ID2 = 'ZyXwVuTsRqPoNmLkJiHg98';

let dir: string;
let file: string;
let db: Db;
let store: Store;
let config: ConfigService;
let profiles: ProfileService;
let logs: string[];
let configs: Config[];

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'playapp-import-'));
  file = path.join(dir, 'skeleton.config.json');
  db = Db.open(':memory:');
  store = createSqliteStore(db);
  config = new ConfigService(store, 'electron.exe');
  configs = [];
  config.onChange((c) => configs.push(c));
  profiles = new ProfileService(store, config, 'electron.exe');
  logs = [];
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const runImport = () => importSkeletonConfig(file, { store, config, profiles, log: (m) => logs.push(m) });
const summary = () => profiles.list().map((p) => ({ name: p.name, apps: p.apps, uri: p.playlist?.uri }));

describe('importSkeletonConfig', () => {
  it('imports the old flat format as "focus" with Code.exe, keeps the file, and logs once', () => {
    const text = JSON.stringify({ focusPlaylistUri: `https://open.spotify.com/playlist/${ID}?si=x` });
    writeFileSync(file, text);

    expect(runImport()).toEqual({ status: 'imported', format: 'flat', profiles: 1 });
    expect(summary()).toEqual([{ name: 'focus', apps: ['Code.exe'], uri: `spotify:playlist:${ID}` }]);
    expect(readFileSync(file, 'utf8')).toBe(text); // untouched
    expect(logs).toEqual(['import: skeleton.config.json imported (1 profile(s), flat format); the file was kept']);

    expect(runImport()).toEqual({ status: 'skipped', reason: 'alreadyImported' });
    expect(logs).toHaveLength(1);
  });

  it('imports the profiles format in one change notification', () => {
    writeFileSync(
      file,
      JSON.stringify({
        profiles: [
          { id: 'focus', apps: ['Code.exe', 'WindowsTerminal.exe'], playlist: ID },
          { id: 'browse', apps: ['msedge.exe'], playlist: `spotify:playlist:${ID2}` },
        ],
      }),
    );
    expect(runImport()).toEqual({ status: 'imported', format: 'profiles', profiles: 2 });
    expect(summary()).toEqual([
      { name: 'focus', apps: ['Code.exe', 'WindowsTerminal.exe'], uri: `spotify:playlist:${ID}` },
      { name: 'browse', apps: ['msedge.exe'], uri: `spotify:playlist:${ID2}` },
    ]);
    expect(configs).toHaveLength(1);
    expect(configs[0]?.profiles).toHaveLength(2);
    expect(store.meta.get(IMPORT_FLAG)).toBe('done');
  });

  it('an invalid file imports nothing, is not flagged, keeps the details out of the log, and retries next start', () => {
    writeFileSync(
      file,
      JSON.stringify({
        profiles: [
          { id: 'focus', apps: ['Code.exe'], playlist: ID },
          { id: 'shell', apps: ['SearchHost.exe'], playlist: ID2 }, // can't be linked: whole import rolls back
        ],
      }),
    );
    const result = runImport();
    expect(result).toMatchObject({ status: 'failed' });
    expect(result.status === 'failed' && result.message).toMatch(/SearchHost\.exe is a Windows shell window/);
    expect(profiles.list()).toEqual([]);
    expect(configs).toEqual([]);
    expect(store.meta.get(IMPORT_FLAG)).toBeNull();
    expect(logs).toEqual([
      'import: skeleton.config.json could not be imported (see the settings window); will retry next start',
    ]);
    expect(logs.join()).not.toContain(ID);

    writeFileSync(file, JSON.stringify({ focusPlaylistUri: ID })); // fixed
    expect(runImport()).toMatchObject({ status: 'imported' });
  });

  it('reports bad JSON and a bad flat playlist as failures', () => {
    writeFileSync(file, '{ not json');
    expect(runImport()).toMatchObject({ status: 'failed' });
    writeFileSync(file, JSON.stringify({ focusPlaylistUri: 'spotify:album:x' }));
    const result = runImport();
    expect(result.status === 'failed' && result.message).toMatch(/not a Spotify playlist/);
  });

  it('does nothing without a file', () => {
    expect(runImport()).toEqual({ status: 'skipped', reason: 'noFile' });
    expect(store.meta.get(IMPORT_FLAG)).toBeNull();
    expect(logs).toEqual([]);
  });

  it('skips (and flags) when profiles already exist, so nothing is duplicated', () => {
    profiles.create('Mine');
    writeFileSync(file, JSON.stringify({ focusPlaylistUri: ID }));
    expect(runImport()).toEqual({ status: 'skipped', reason: 'hasProfiles' });
    expect(profiles.list().map((p) => p.name)).toEqual(['Mine']);
    expect(existsSync(file)).toBe(true);
    expect(runImport()).toEqual({ status: 'skipped', reason: 'alreadyImported' });
  });
});
