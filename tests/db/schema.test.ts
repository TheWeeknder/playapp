import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Db } from '../../src/main/db/database.js';

let db: Db;
beforeEach(() => {
  db = Db.open(':memory:');
});
afterEach(() => db.close());

const addProfile = (name: string) =>
  db.run('INSERT INTO profiles (name, created_at) VALUES (?, 0)', name).lastInsertRowid;
const addApp = (processName: string, profileId: number) =>
  db.run('INSERT INTO profile_apps (process_name, profile_id) VALUES (?, ?)', processName, profileId);

describe('schema v1 constraints', () => {
  it('profile names are unique ignoring case, 1-40 characters after trimming', () => {
    addProfile('Focus');
    expect(() => addProfile('focus')).toThrow(/UNIQUE/);
    expect(() => addProfile('   ')).toThrow(/CHECK/);
    expect(() => addProfile('x'.repeat(41))).toThrow(/CHECK/);
    expect(() => addProfile('x'.repeat(40))).not.toThrow();
  });

  it('profile ids are never reused after a delete', () => {
    const first = addProfile('A');
    db.run('DELETE FROM profiles WHERE id = ?', first);
    expect(addProfile('B')).toBeGreaterThan(first);
  });

  it('an app belongs to at most one profile, ignoring case (D2)', () => {
    const a = addProfile('A');
    const b = addProfile('B');
    addApp('Code.exe', a);
    expect(() => addApp('code.EXE', b)).toThrow(/UNIQUE|PRIMARY KEY/);
  });

  it('app names must be an exe basename', () => {
    const a = addProfile('A');
    for (const bad of ['Code', '.exe', 'C:\\Apps\\Code.exe', 'apps/Code.exe', 'x'.repeat(257) + '.exe']) {
      expect(() => addApp(bad, a), bad).toThrow(/CHECK/);
    }
    expect(() => addApp('a.exe', a)).not.toThrow();
  });

  it('apps must point at an existing profile', () => {
    expect(() => addApp('Code.exe', 999)).toThrow(/FOREIGN KEY/);
  });

  it('deleting a profile deletes its apps and playlist', () => {
    const a = addProfile('A');
    addApp('Code.exe', a);
    db.run("INSERT INTO profile_playlists (profile_id, uri) VALUES (?, 'mock:focus')", a);
    db.run('DELETE FROM profiles WHERE id = ?', a);
    expect(db.all('SELECT * FROM profile_apps')).toEqual([]);
    expect(db.all('SELECT * FROM profile_playlists')).toEqual([]);
  });

  it('one playlist per profile, with a spotify:playlist: or mock: URI', () => {
    const a = addProfile('A');
    const setPlaylist = (uri: string) =>
      db.run('INSERT INTO profile_playlists (profile_id, uri) VALUES (?, ?)', a, uri);
    expect(() => setPlaylist('spotify:album:abc')).toThrow(/CHECK/);
    setPlaylist('spotify:playlist:AbCdEfGhIjKlMnOpQrSt12');
    expect(() => setPlaylist('mock:other')).toThrow(/UNIQUE|PRIMARY KEY/);
  });

  it('the settings table holds exactly one row', () => {
    expect(() => db.run('INSERT INTO settings (id) VALUES (2)')).toThrow(/CHECK/);
    expect(() => db.run('INSERT INTO settings (id) VALUES (1)')).toThrow(/UNIQUE|PRIMARY KEY/);
  });

  describe('settings bounds (enter 3-120 s, leave 5-600 s, override 1-60 min)', () => {
    const cases: [column: string, min: number, max: number][] = [
      ['enter_dwell_ms', 3_000, 120_000],
      ['leave_dwell_ms', 5_000, 600_000],
      ['manual_override_ms', 60_000, 3_600_000],
    ];
    for (const [column, min, max] of cases) {
      it(`${column}: ${min}-${max} accepted, ${min - 1} and ${max + 1} rejected`, () => {
        const set = (value: number) => db.run(`UPDATE settings SET ${column} = ?`, value);
        expect(() => set(min)).not.toThrow();
        expect(() => set(max)).not.toThrow();
        expect(() => set(min - 1)).toThrow(/CHECK/);
        expect(() => set(max + 1)).toThrow(/CHECK/);
      });
    }
  });
});
