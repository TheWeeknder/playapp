import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/main/core/types.js';
import { ConfigService } from '../../src/main/data/config-service.js';
import { ProfileService } from '../../src/main/data/profile-service.js';
import type { Store } from '../../src/main/data/repositories.js';
import { SettingsService } from '../../src/main/data/settings-service.js';
import { createSqliteStore } from '../../src/main/data/sqlite-repositories.js';
import { ValidationError } from '../../src/main/data/validation.js';
import { Db } from '../../src/main/db/database.js';

const ID = 'AbCdEfGhIjKlMnOpQrSt12'; // synthetic
const URI = `spotify:playlist:${ID}`;

let db: Db;
let store: Store;
let configs: Config[];
let service: ConfigService;
let profiles: ProfileService;
let settings: SettingsService;

beforeEach(() => {
  db = Db.open(':memory:');
  store = createSqliteStore(db);
  service = new ConfigService(store, 'electron.exe');
  configs = [];
  service.onChange((c) => configs.push(c));
  profiles = new ProfileService(store, service, 'electron.exe', () => 1234);
  settings = new SettingsService(store, service, 'electron.exe');
});
afterEach(() => db.close());

/** The ValidationError a call throws, for checking code, message and field together. */
function errorOf(fn: () => unknown): Pick<ValidationError, 'code' | 'message' | 'field'> {
  try {
    fn();
  } catch (error) {
    if (error instanceof ValidationError) return { code: error.code, message: error.message, field: error.field };
    throw error;
  }
  throw new Error('expected a ValidationError');
}

function focusProfile() {
  const p = profiles.create('Focus');
  profiles.addApp(p.id, 'Code.exe');
  profiles.setPlaylist(p.id, URI);
  return p;
}

describe('ProfileService', () => {
  it('a profile is inactive until it has an app and a playlist (D24); the config only has active ones', () => {
    const p = profiles.create('  Focus  ');
    expect(p).toMatchObject({ name: 'Focus', createdAt: 1234, apps: [], playlist: null, active: false });
    expect(profiles.addApp(p.id, 'Code.exe').active).toBe(false);
    expect(configs.at(-1)?.profiles).toEqual([]);

    const done = profiles.setPlaylist(p.id, `https://open.spotify.com/playlist/${ID}?si=abc`, 'Deep work');
    expect(done).toMatchObject({ active: true, playlist: { uri: URI, name: 'Deep work' } });
    expect(configs.at(-1)?.profiles).toEqual([{ id: String(p.id), playlistId: URI, apps: ['Code.exe'] }]);
  });

  it('notifies once per successful write, and not for a rejected one', () => {
    const p = profiles.create('Focus');
    profiles.rename(p.id, 'Deep focus');
    expect(configs).toHaveLength(2);
    expect(() => profiles.rename(p.id, '')).toThrow(ValidationError);
    expect(configs).toHaveLength(2);
  });

  it('rejects duplicate names ignoring case, and bad names', () => {
    profiles.create('Focus');
    expect(errorOf(() => profiles.create('focus'))).toEqual({
      code: 'conflict',
      message: 'A profile called “Focus” already exists.',
      field: 'name',
    });
    expect(errorOf(() => profiles.create('   ')).message).toBe('Give the profile a name.');
    expect(errorOf(() => profiles.create('x'.repeat(41))).message).toBe('Profile names can be at most 40 characters.');
    expect(profiles.create('x'.repeat(40)).name).toHaveLength(40);
  });

  it('renaming to its own name in another casing is allowed', () => {
    const p = profiles.create('Focus');
    expect(profiles.rename(p.id, 'FOCUS').name).toBe('FOCUS');
  });

  it('an app can belong to only one profile (D2)', () => {
    focusProfile();
    const games = profiles.create('Games');
    expect(errorOf(() => profiles.addApp(games.id, 'code.EXE'))).toEqual({
      code: 'conflict',
      message: 'code.EXE is already in profile “Focus”. An app can belong to only one profile.',
      field: 'processName',
    });
  });

  it('adding an app that is already in the same profile changes nothing', () => {
    const p = focusProfile();
    expect(profiles.addApp(p.id, 'code.exe').apps).toEqual(['Code.exe']);
  });

  it.each(['SearchHost.exe', 'LockApp.exe', 'ShellExperienceHost.exe', 'shellhost.exe'])(
    'built-in neutral window %s cannot be linked',
    (app) => {
      const p = profiles.create('Focus');
      expect(errorOf(() => profiles.addApp(p.id, app)).message).toBe(
        `${app} is a Windows shell window that playapp always ignores, so it can't be linked.`,
      );
    },
  );

  it("playapp's own process and ignored apps cannot be linked; explorer.exe can", () => {
    const p = profiles.create('Focus');
    expect(errorOf(() => profiles.addApp(p.id, 'Electron.exe')).message).toBe(
      "Electron.exe is playapp itself, so it can't be linked.",
    );
    expect(errorOf(() => profiles.addApp(p.id, 'spotify.exe')).message).toBe(
      'spotify.exe is on your ignore list. Remove it there first to link it.',
    );
    expect(profiles.addApp(p.id, 'explorer.exe').apps).toEqual(['explorer.exe']);
  });

  it.each([
    ['Code', '"Code" isn\'t a program file name. Use the .exe name, such as Code.exe.'],
    ['C:\\Apps\\Code.exe', 'Use just the program file name, such as Code.exe, not a folder path.'],
    ['Co*de.exe', '"Co*de.exe" isn\'t a program file name. Use the .exe name, such as Code.exe.'],
  ])('rejects the process name %s', (input, message) => {
    const p = profiles.create('Focus');
    expect(errorOf(() => profiles.addApp(p.id, input))).toEqual({ code: 'invalid', message, field: 'processName' });
  });

  it('removes apps; removing one that is not there is an error', () => {
    const p = focusProfile();
    expect(profiles.removeApp(p.id, 'CODE.EXE').apps).toEqual([]);
    expect(configs.at(-1)?.profiles).toEqual([]); // inactive again
    expect(errorOf(() => profiles.removeApp(p.id, 'Code.exe')).code).toBe('notFound');
  });

  it('accepts a playlist link, URI or ID, or a mock: URI; rejects anything else with the accepted forms', () => {
    const p = profiles.create('Focus');
    expect(profiles.setPlaylist(p.id, ID).playlist).toEqual({ uri: URI, name: null });
    expect(profiles.setPlaylist(p.id, 'mock:focus', '  ').playlist).toEqual({ uri: 'mock:focus', name: null });
    const error = errorOf(() => profiles.setPlaylist(p.id, `spotify:album:${ID}`));
    expect(error).toMatchObject({ code: 'invalid', field: 'playlist' });
    expect(error.message).toMatch(/not a Spotify playlist.*22-character playlist ID/);
  });

  it('every edit of a missing profile says it no longer exists', () => {
    const missing = 999;
    for (const call of [
      () => profiles.rename(missing, 'x'),
      () => profiles.delete(missing),
      () => profiles.addApp(missing, 'Code.exe'),
      () => profiles.removeApp(missing, 'Code.exe'),
      () => profiles.setPlaylist(missing, ID),
    ]) {
      expect(errorOf(call)).toEqual({ code: 'notFound', message: 'That profile no longer exists.', field: undefined });
    }
  });

  it('saves official app names for display, without a config change (D52)', () => {
    const p = profiles.create('Focus');
    expect(profiles.addApp(p.id, 'Code.exe', '  Visual Studio Code ').appNames).toEqual({ 'Code.exe': 'Visual Studio Code' });
    profiles.addApp(p.id, 'notepad.exe', '   ');
    const before = configs.length;
    expect(profiles.nameApp('notepad.exe', '')).toBe(false);
    expect(profiles.nameApp(' notepad.exe ', 'Notepad')).toBe(true);
    expect(profiles.list().find((x) => x.id === p.id)?.appNames).toEqual({ 'Code.exe': 'Visual Studio Code', 'notepad.exe': 'Notepad' });
    expect(configs).toHaveLength(before);
  });

  it('deleting a profile frees its apps', () => {
    const p = focusProfile();
    profiles.delete(p.id);
    const games = profiles.create('Games');
    expect(profiles.addApp(games.id, 'Code.exe').apps).toEqual(['Code.exe']);
  });

  it('refreshes cached playlist names without a config change', () => {
    focusProfile();
    const before = configs.length;
    expect(profiles.refreshPlaylistNames([{ uri: URI, name: 'Renamed' }])).toBe(1);
    expect(profiles.list()[0]?.playlist?.name).toBe('Renamed');
    expect(configs).toHaveLength(before);
  });
});

describe('ConfigService', () => {
  it('rolls a write back when the resulting config would be invalid', () => {
    const p = focusProfile();
    const before = configs.length;
    // Bypass the service checks: write playapp's own process straight into the store.
    expect(() => service.change(() => store.profiles.addApp(p.id, 'electron.exe'))).toThrow(/playapp itself/);
    expect(store.profiles.get(p.id)?.apps).toEqual(['Code.exe']);
    expect(configs).toHaveLength(before);
  });

  it('builds timings, the ignore list and ownProcess from the database', () => {
    const config = service.build();
    expect(config).toMatchObject({ enterDwellMs: 5_000, leaveDwellMs: 5_000, manualOverrideMs: 60_000 });
    expect([...config.ignoredApps]).toEqual(['spotify.exe']);
    expect(config.ownProcess).toBe('electron.exe');
  });
});

describe('SettingsService', () => {
  it('updates timings and notifies with the new config', () => {
    settings.update({ enterDwellMs: 8_000 });
    expect(settings.get().enterDwellMs).toBe(8_000);
    expect(configs.at(-1)?.enterDwellMs).toBe(8_000);
  });

  const limits = [
    ['enterDwellMs', 3_000, 120_000, 'The wait before the first playlist must be between 3 seconds and 120 seconds.'],
    ['leaveDwellMs', 5_000, 600_000, 'The wait before switching playlists must be between 5 seconds and 600 seconds.'],
    [
      'manualOverrideMs',
      60_000,
      3_600_000,
      'The pause after you change the music yourself must be between 1 minute and 60 minutes.',
    ],
  ] as const;
  it.each(limits)('%s: accepts %i and %i, rejects one below and one above', (key, min, max, message) => {
    expect(settings.update({ [key]: min })[key]).toBe(min);
    expect(settings.update({ [key]: max })[key]).toBe(max);
    expect(errorOf(() => settings.update({ [key]: min - 1 }))).toEqual({ code: 'invalid', message, field: key });
    expect(errorOf(() => settings.update({ [key]: max + 1 })).message).toBe(message);
    expect(settings.get()[key]).toBe(max); // a rejected value changes nothing
  });

  it('rejects non-integer timings', () => {
    expect(errorOf(() => settings.update({ enterDwellMs: 5_000.5 })).code).toBe('invalid');
  });

  it('the ignore list starts with Spotify.exe, which can be removed and added back', () => {
    expect(settings.ignoredApps()).toEqual(['Spotify.exe']);
    expect(settings.removeIgnored('spotify.exe')).toEqual([]);
    expect([...(configs.at(-1)?.ignoredApps ?? [])]).toEqual([]);
    expect(settings.addIgnored('Spotify.exe')).toEqual(['Spotify.exe']);
  });

  it('rejects ignoring a linked app, a built-in neutral window, playapp, or a duplicate', () => {
    focusProfile();
    expect(errorOf(() => settings.addIgnored('code.exe')).message).toBe(
      'code.exe is in profile “Focus”. Remove it there first to ignore it.',
    );
    expect(errorOf(() => settings.addIgnored('SearchHost.exe')).message).toBe('playapp always ignores SearchHost.exe already.');
    expect(errorOf(() => settings.addIgnored('electron.exe')).message).toBe('playapp always ignores electron.exe already.');
    expect(errorOf(() => settings.addIgnored('SPOTIFY.EXE')).message).toBe('SPOTIFY.EXE is already on your ignore list.');
    expect(errorOf(() => settings.removeIgnored('Discord.exe')).code).toBe('notFound');
  });
});
