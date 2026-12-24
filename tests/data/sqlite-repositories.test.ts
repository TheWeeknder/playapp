import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteStore } from '../../src/main/data/sqlite-repositories.js';
import type { Store } from '../../src/main/data/repositories.js';
import { Db } from '../../src/main/db/database.js';

const URI = 'spotify:playlist:AbCdEfGhIjKlMnOpQrSt12'; // synthetic

let db: Db;
let store: Store;
beforeEach(() => {
  db = Db.open(':memory:');
  store = createSqliteStore(db);
});
afterEach(() => db.close());

describe('ProfileRepository', () => {
  it('creates, gets and lists profiles oldest first, with apps and playlist', () => {
    const focus = store.profiles.create('Focus', 1000);
    const games = store.profiles.create('Games', 2000);
    store.profiles.addApp(focus.id, 'WindowsTerminal.exe');
    store.profiles.addApp(focus.id, 'code.exe');
    store.profiles.setPlaylist(focus.id, { uri: URI, name: 'Deep work' });

    expect(store.profiles.get(focus.id)).toEqual({
      id: focus.id,
      name: 'Focus',
      createdAt: 1000,
      apps: ['code.exe', 'WindowsTerminal.exe'], // sorted ignoring case, casing kept
      appNames: {},
      playlist: { uri: URI, name: 'Deep work' },
    });
    expect(store.profiles.list().map((p) => p.id)).toEqual([focus.id, games.id]);
    expect(store.profiles.get(games.id)).toMatchObject({ apps: [], playlist: null });
    expect(store.profiles.get(999)).toBeNull();
  });

  it('renames and deletes, reporting whether the profile existed', () => {
    const p = store.profiles.create('Focus', 0);
    expect(store.profiles.rename(p.id, 'Deep focus')).toBe(true);
    expect(store.profiles.get(p.id)?.name).toBe('Deep focus');
    expect(store.profiles.rename(999, 'x')).toBe(false);

    store.profiles.addApp(p.id, 'Code.exe');
    expect(store.profiles.delete(p.id)).toBe(true);
    expect(store.profiles.ownerOfApp('Code.exe')).toBeNull(); // cascade
    expect(store.profiles.delete(p.id)).toBe(false);
  });

  it('finds and removes apps ignoring case', () => {
    const p = store.profiles.create('Focus', 0);
    store.profiles.addApp(p.id, 'Code.exe');
    expect(store.profiles.ownerOfApp('CODE.EXE')).toBe(p.id);
    expect(store.profiles.ownerOfApp('Slack.exe')).toBeNull();
    expect(store.profiles.removeApp(p.id, 'code.exe')).toBe(true);
    expect(store.profiles.removeApp(p.id, 'code.exe')).toBe(false);
  });

  it('saves official app names on add, or later only where missing (D52)', () => {
    const p = store.profiles.create('Focus', 0);
    store.profiles.addApp(p.id, 'Code.exe', 'Visual Studio Code');
    store.profiles.addApp(p.id, 'notepad.exe');
    expect(store.profiles.get(p.id)?.appNames).toEqual({ 'Code.exe': 'Visual Studio Code' });

    expect(store.profiles.nameApp('NOTEPAD.EXE', 'Notepad')).toBe(true); // ignoring case
    expect(store.profiles.nameApp('code.exe', 'Something else')).toBe(false); // already named
    expect(store.profiles.nameApp('Slack.exe', 'Slack')).toBe(false); // not linked
    expect(store.profiles.list()[0]?.appNames).toEqual({ 'Code.exe': 'Visual Studio Code', 'notepad.exe': 'Notepad' });
    expect(() => store.profiles.addApp(p.id, 'Slack.exe', 'x'.repeat(101))).toThrow(/CHECK/);
  });

  it('setPlaylist replaces the one playlist; refreshPlaylistName updates every profile using it', () => {
    const a = store.profiles.create('A', 0);
    const b = store.profiles.create('B', 0);
    store.profiles.setPlaylist(a.id, { uri: 'mock:one', name: null });
    store.profiles.setPlaylist(a.id, { uri: URI, name: 'Old name' });
    store.profiles.setPlaylist(b.id, { uri: URI, name: null });

    expect(store.profiles.refreshPlaylistName(URI, 'New name')).toBe(2);
    expect(store.profiles.refreshPlaylistName(URI, 'New name')).toBe(0); // already current
    expect(store.profiles.list().map((p) => p.playlist)).toEqual([
      { uri: URI, name: 'New name' },
      { uri: URI, name: 'New name' },
    ]);
  });
});

describe('IgnoredAppsRepository', () => {
  it('starts with Spotify.exe, and adds, finds and removes ignoring case', () => {
    expect(store.ignoredApps.list()).toEqual(['Spotify.exe']);
    store.ignoredApps.add('Discord.exe');
    expect(store.ignoredApps.list()).toEqual(['Discord.exe', 'Spotify.exe']);
    expect(store.ignoredApps.has('spotify.EXE')).toBe(true);
    expect(store.ignoredApps.remove('SPOTIFY.exe')).toBe(true);
    expect(store.ignoredApps.remove('Spotify.exe')).toBe(false);
    expect(() => store.ignoredApps.add('discord.exe')).toThrow(/UNIQUE|PRIMARY KEY/);
  });
});

describe('SettingsRepository', () => {
  it('returns the defaults and applies partial updates', () => {
    expect(store.settings.get()).toEqual({ enterDwellMs: 5000, leaveDwellMs: 5000, manualOverrideMs: 60000 });
    expect(store.settings.update({ leaveDwellMs: 30000 })).toEqual({
      enterDwellMs: 5000,
      leaveDwellMs: 30000,
      manualOverrideMs: 60000,
    });
    expect(store.settings.get().leaveDwellMs).toBe(30000);
  });

  it('rejects out-of-bounds values and keeps the old ones', () => {
    expect(() => store.settings.update({ enterDwellMs: 1 })).toThrow(/CHECK/);
    expect(store.settings.get().enterDwellMs).toBe(5000);
  });
});

describe('MetaRepository', () => {
  it('gets null for a missing key, then sets and overwrites', () => {
    expect(store.meta.get('skeleton_import')).toBeNull();
    store.meta.set('skeleton_import', 'done');
    store.meta.set('skeleton_import', 'again');
    expect(store.meta.get('skeleton_import')).toBe('again');
  });
});

describe('Store.transaction', () => {
  it('rolls back every repository write when the function throws', () => {
    expect(() =>
      store.transaction(() => {
        const p = store.profiles.create('Focus', 0);
        store.profiles.addApp(p.id, 'Code.exe');
        store.ignoredApps.add('Discord.exe');
        throw new Error('invalid config');
      }),
    ).toThrow('invalid config');
    expect(store.profiles.list()).toEqual([]);
    expect(store.ignoredApps.list()).toEqual(['Spotify.exe']);
  });
});
