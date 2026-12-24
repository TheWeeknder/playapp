import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Db } from '../../src/main/db/database.js';
import { MIGRATIONS, type Migration } from '../../src/main/db/migrations.js';

const open: Db[] = [];
const dirs: string[] = [];

function tempFile(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'playapp-db-'));
  dirs.push(dir);
  return path.join(dir, 'playapp.db');
}
function openDb(file: string, migrations?: readonly Migration[]): Db {
  const db = Db.open(file, migrations);
  open.push(db);
  return db;
}
const version = (db: Db) => db.get<{ user_version: number }>('PRAGMA user_version')?.user_version;

afterEach(() => {
  for (const db of open.splice(0)) {
    try {
      db.close();
    } catch {
      // already closed
    }
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const LATEST = MIGRATIONS.length;
const next: Migration = { version: LATEST + 1, sql: 'CREATE TABLE extra (x INTEGER)' };

describe('Db.open and migrations', () => {
  it('creates a fresh database at the latest version, with the defaults', () => {
    const db = openDb(':memory:');
    expect(version(db)).toBe(MIGRATIONS.length);
    expect(db.get('SELECT * FROM settings')).toEqual({
      id: 1,
      enter_dwell_ms: 5000,
      leave_dwell_ms: 5000,
      manual_override_ms: 60000,
    });
    expect(db.all('SELECT process_name FROM ignored_apps')).toEqual([{ process_name: 'Spotify.exe' }]);
    expect(db.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 });
  });

  it('reopening an up-to-date file changes nothing and makes no backup', () => {
    const file = tempFile();
    const first = openDb(file);
    first.run("INSERT INTO meta (key, value) VALUES ('k', 'v')");
    first.close();

    const again = openDb(file);
    expect(version(again)).toBe(LATEST);
    expect(again.get('SELECT value FROM meta')).toEqual({ value: 'v' });
    expect(again.get('PRAGMA journal_mode')).toEqual({ journal_mode: 'wal' });
    expect(existsSync(`${file}.bak-v${LATEST}`)).toBe(false);
  });

  it('backs up an existing database before migrating it, then applies only the new migration', () => {
    const file = tempFile();
    const first = openDb(file);
    first.run("INSERT INTO meta (key, value) VALUES ('k', 'v')");
    first.close();

    const upgraded = openDb(file, [...MIGRATIONS, next]);
    expect(version(upgraded)).toBe(LATEST + 1);
    expect(upgraded.all('SELECT * FROM extra')).toEqual([]);
    expect(upgraded.get('SELECT value FROM meta')).toEqual({ value: 'v' }); // the old migrations didn't run again

    const backup = openDb(`${file}.bak-v${LATEST}`); // the copy is still at the old version
    expect(version(backup)).toBe(LATEST);
    expect(backup.get('SELECT value FROM meta')).toEqual({ value: 'v' });
  });

  it('refuses a database that is newer than this app', () => {
    const file = tempFile();
    openDb(file, [...MIGRATIONS, next]).close();
    expect(() => openDb(file)).toThrow(
      `playapp.db has schema version ${LATEST + 1}, but this playapp only knows up to version ${LATEST}`,
    );
  });

  it('rolls a failing migration back completely and keeps the old version', () => {
    const file = tempFile();
    openDb(file).close();
    const broken: Migration = { version: LATEST + 1, sql: 'CREATE TABLE half (x INTEGER); NOT VALID SQL' };
    expect(() => openDb(file, [...MIGRATIONS, broken])).toThrow();

    const db = openDb(file);
    expect(version(db)).toBe(LATEST);
    expect(db.get("SELECT name FROM sqlite_master WHERE name = 'half'")).toBeUndefined();
  });

  it('rejects a migration list that is out of order', () => {
    expect(() => openDb(':memory:', [{ version: 2, sql: '' }])).toThrow('versions must be 1, 2, 3');
  });
});

describe('migration 2: shorter default timings (D51)', () => {
  const settingsOf = (db: Db) =>
    db.get('SELECT enter_dwell_ms, leave_dwell_ms, manual_override_ms FROM settings');

  /** A 0.5.1 database (version 1), with the given timings saved, then opened by this app. */
  function upgradeFrom(enter: number, leave: number, override: number): Db {
    const file = tempFile();
    const old = openDb(file, MIGRATIONS.slice(0, 1));
    old.run('UPDATE settings SET enter_dwell_ms = ?, leave_dwell_ms = ?, manual_override_ms = ?', enter, leave, override);
    old.close();
    return openDb(file);
  }

  it('moves timings still at the old defaults to 5 s, 5 s and 1 minute', () => {
    expect(settingsOf(upgradeFrom(10000, 60000, 300000))).toEqual({
      enter_dwell_ms: 5000,
      leave_dwell_ms: 5000,
      manual_override_ms: 60000,
    });
  });

  it('keeps each timing the user changed', () => {
    expect(settingsOf(upgradeFrom(20000, 60000, 600000))).toEqual({
      enter_dwell_ms: 20000,
      leave_dwell_ms: 5000,
      manual_override_ms: 600000,
    });
  });
});

describe('migration 3: official app names (D52)', () => {
  it('keeps the linked apps of a version-2 database, with no name yet', () => {
    const file = tempFile();
    const old = openDb(file, MIGRATIONS.slice(0, 2));
    old.run("INSERT INTO profiles (name, created_at) VALUES ('Focus', 0)");
    old.run("INSERT INTO profile_apps (process_name, profile_id) VALUES ('Code.exe', 1)");
    old.close();

    const db = openDb(file);
    expect(db.all('SELECT process_name, display_name FROM profile_apps')).toEqual([
      { process_name: 'Code.exe', display_name: null },
    ]);
    expect(() => db.run("UPDATE profile_apps SET display_name = ''")).toThrow(/CHECK/);
  });
});

describe('Db.transaction', () => {
  it('commits on success and rolls back on an error', () => {
    const db = openDb(':memory:');
    db.transaction(() => db.run("INSERT INTO meta VALUES ('a', '1')"));
    expect(() =>
      db.transaction(() => {
        db.run("INSERT INTO meta VALUES ('b', '2')");
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(db.all('SELECT key FROM meta')).toEqual([{ key: 'a' }]);
  });

  it('nested transactions roll back only their own part', () => {
    const db = openDb(':memory:');
    db.transaction(() => {
      db.run("INSERT INTO meta VALUES ('outer', '1')");
      expect(() =>
        db.transaction(() => {
          db.run("INSERT INTO meta VALUES ('inner', '2')");
          throw new Error('inner failed');
        }),
      ).toThrow('inner failed');
    });
    expect(db.all('SELECT key FROM meta')).toEqual([{ key: 'outer' }]);
  });
});
