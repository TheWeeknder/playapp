import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accountView, buildAppState } from '../../src/main/app-state.js';
import { RecentApps } from '../../src/main/apps/recent-apps.js';
import { ConfigService } from '../../src/main/data/config-service.js';
import { ProfileService } from '../../src/main/data/profile-service.js';
import { SettingsService } from '../../src/main/data/settings-service.js';
import { createSqliteStore } from '../../src/main/data/sqlite-repositories.js';
import { Db } from '../../src/main/db/database.js';
import { createHandlers, type HandlerDeps, type Handlers } from '../../src/main/ipc/handlers.js';
import { isTrustedSender, VALIDATORS } from '../../src/main/ipc/validate.js';
import type { PlaylistSource, PlayResult } from '../../src/main/music/music-provider.js';
import { ValidationError } from '../../src/main/data/validation.js';
import { CHANNELS } from '../../src/shared/ipc.js';

const ID = 'AbCdEfGhIjKlMnOpQrSt12'; // synthetic
const URI = `spotify:playlist:${ID}`;
const SECRET = 'SECRET-TOKEN-abc123';
const COVER = 'https://i.scdn.co/image/synthetic-cover';

let db: Db;
let handlers: Handlers;
let changes: number;
let logs: string[];
let tested: [string, string][];
let playlistResult: Awaited<ReturnType<PlaylistSource['listPlaylists']>>;
let signedIn: boolean;
let signingIn: boolean;
let mock: boolean;
let signOuts: number;
let startupOn: boolean | 'unavailable';
let testResult: PlayResult;
let holds: (number | null | 'stop')[];
let runningAsked: boolean[];
let remembered: { uri: string; cover: string | null }[][];
let opened: string[];

beforeEach(() => {
  db = Db.open(':memory:');
  const store = createSqliteStore(db);
  const config = new ConfigService(store, 'electron.exe');
  const profiles = new ProfileService(store, config, 'electron.exe');
  const settings = new SettingsService(store, config, 'electron.exe');
  const recent = new RecentApps();
  for (const app of ['SearchHost.exe', 'Code.exe', 'electron.exe', 'msedge.exe']) recent.record(app);
  changes = 0;
  logs = [];
  tested = [];
  signedIn = false;
  signingIn = false;
  mock = false;
  signOuts = 0;
  startupOn = false;
  playlistResult = { ok: true, playlists: [{ uri: URI, name: 'Deep work', trackCount: 3, cover: COVER }] };
  testResult = { outcome: 'ok' };
  holds = [];
  runningAsked = [];
  remembered = [];
  opened = [];

  // An auth object that holds real-looking secrets: none of them may ever reach a response.
  const auth = {
    tokens: { accessToken: SECRET, refreshToken: `refresh-${SECRET}` },
    email: 'someone@example.com',
    isSignedIn: () => signedIn,
  };
  const account = () => accountView(mock ? null : auth, signingIn);
  const deps: HandlerDeps = {
    profiles,
    settings,
    account,
    state: () =>
      buildAppState({
        profiles: profiles.list(),
        settings: settings.get(),
        ignoredApps: settings.ignoredApps(),
        account: account(),
        trayStatus: 'Idle',
        hold: { on: false },
        startup: { available: true, on: startupOn === true },
        importNotice: null,
        ownProcess: 'electron.exe',
        accent: '#0078d4',
      }),
    recentApps: () => recent.list(),
    runningApps: async (all) => {
      runningAsked.push(all);
      return ['Code.exe', 'ShellHost.exe', 'Slack.exe', 'Electron.exe'];
    },
    playlists: { listPlaylists: async () => playlistResult },
    covers: {
      remember: (playlists) => void remembered.push([...playlists]),
      dataUrl: async (uri) => (uri === URI ? 'data:image/jpeg;base64,AQID' : null),
    },
    openPlaylist: async (uri) => {
      opened.push(uri);
    },
    signIn: async () => {
      signedIn = true;
    },
    signOut: async () => {
      signOuts++;
      signedIn = false;
    },
    testPlayback: async (profileId, uri) => {
      tested.push([profileId, uri]);
      return testResult;
    },
    holdStart: (minutes) => {
      holds.push(minutes);
      return { on: true, until: minutes === null ? null : 1_000 };
    },
    holdStop: () => {
      holds.push('stop');
      return { on: false };
    },
    setStartup: (on) => {
      if (startupOn === 'unavailable') throw new ValidationError('unavailable', 'Only in the packaged app.');
      startupOn = on;
      return { available: true, on };
    },
    ownProcess: 'electron.exe',
    changed: () => changes++,
    log: (line) => logs.push(line),
  };
  handlers = createHandlers(deps);
});
afterEach(() => db.close());

async function value<T>(promise: Promise<{ ok: true; value: T } | { ok: false; error: unknown }>): Promise<T> {
  const result = await promise;
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.error)}`);
  return result.value;
}

describe('isTrustedSender', () => {
  it('accepts only the app://settings/ page', () => {
    expect(isTrustedSender('app://settings/settings.html')).toBe(true);
    for (const url of [undefined, '', 'file:///C:/x/settings.html', 'https://evil.example/', 'app://other/x', 'app://settings']) {
      expect(isTrustedSender(url)).toBe(false);
    }
  });
});

describe('validators', () => {
  it('has one validator per channel', () => {
    expect(Object.keys(VALIDATORS).sort()).toEqual([...CHANNELS].sort());
  });

  it.each([
    ['profiles:create', { name: 'x', extra: 1 }, 'unknown field "extra"'],
    ['profiles:create', {}, '"name" is missing'],
    ['profiles:create', { name: 5 }, '"name" must be text'],
    ['profiles:create', ['name'], 'expected an object'],
    ['profiles:create', null, 'expected an object'],
    ['profiles:rename', { profileId: '1', name: 'x' }, '"profileId" must be a whole number'],
    ['profiles:delete', { profileId: 0 }, '"profileId" must be a whole number'],
    ['profiles:delete', { profileId: 1.5 }, '"profileId" must be a whole number'],
    ['profiles:add-app', { profileId: 1, processName: 'x'.repeat(261) }, '"processName" is too long'],
    ['profiles:set-playlist', { profileId: 1, playlist: 'x'.repeat(301) }, '"playlist" is too long'],
    ['profiles:set-playlist', { profileId: 1, playlist: ID, name: 7 }, '"name" must be text'],
    ['settings:update', {}, 'nothing to change'],
    ['settings:update', { enterDwellSec: '10' }, '"enterDwellSec" must be a whole number'],
    ['settings:update', { enterDwellMs: 10_000 }, 'unknown field "enterDwellMs"'],
    ['state:get', { sneaky: true }, 'this call takes no arguments'],
    ['playlists:cover', {}, '"uri" is missing'],
    ['playlists:cover', { uri: 5 }, '"uri" must be text'],
    ['playlists:open', { uri: 'x'.repeat(301) }, '"uri" is too long'],
    ['playlists:open', { uri: 'https://evil.example/x' }, 'is not a Spotify playlist'],
    ['playlists:open', { uri: 'spotify:album:AbCdEfGhIjKlMnOpQrSt12' }, 'is not a Spotify playlist'],
  ] as const)('%s rejects %j', async (channel, input, message) => {
    const result = await handlers[channel](input);
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(!result.ok && result.error.message).toContain(message);
    expect(changes).toBe(0);
  });
});

describe('handlers', () => {
  it('creates and edits a profile, publishing a change after each successful write', async () => {
    const created = await value(handlers['profiles:create']({ name: 'Focus' }));
    expect(created).toEqual({ id: created.id, name: 'Focus', apps: [], playlist: null, active: false });
    await value(handlers['profiles:add-app']({ profileId: created.id, processName: 'Code.exe' }));
    const done = await value(handlers['profiles:set-playlist']({ profileId: created.id, playlist: ID, name: 'Deep work' }));
    expect(done).toMatchObject({ active: true, playlist: { uri: URI, name: 'Deep work' } });
    expect((await value(handlers['profiles:rename']({ profileId: created.id, name: 'Deep' }))).name).toBe('Deep');
    expect(await value(handlers['profiles:remove-app']({ profileId: created.id, processName: 'code.exe' }))).toMatchObject({ apps: [] });
    expect(await value(handlers['profiles:delete']({ profileId: created.id }))).toBeNull();
    expect(changes).toBe(6);
  });

  it('returns service errors as their readable message, without publishing', async () => {
    const p = await value(handlers['profiles:create']({ name: 'Focus' }));
    changes = 0;
    expect(await handlers['profiles:add-app']({ profileId: p.id, processName: 'SearchHost.exe' })).toEqual({
      ok: false,
      error: {
        code: 'invalid',
        message: "SearchHost.exe is a Windows shell window that playapp always ignores, so it can't be linked.",
        field: 'processName',
      },
    });
    expect(await handlers['profiles:create']({ name: 'FOCUS' })).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(await handlers['profiles:delete']({ profileId: 999 })).toMatchObject({ ok: false, error: { code: 'notFound' } });
    expect(changes).toBe(0);
    expect(logs).toEqual([]); // user errors aren't logged
  });

  it('converts settings to seconds and minutes both ways, with the service bounds', async () => {
    expect(await value(handlers['settings:update']({ enterDwellSec: 5, overrideMin: 2 }))).toEqual({
      enterDwellSec: 5,
      leaveDwellSec: 60,
      overrideMin: 2,
      ignoredApps: ['Spotify.exe'],
    });
    const tooShort = await handlers['settings:update']({ enterDwellSec: 2 });
    expect(!tooShort.ok && tooShort.error.message).toBe(
      'The wait before the first playlist must be between 3 seconds and 120 seconds.',
    );
  });

  it('adds and removes ignore-list entries', async () => {
    expect((await value(handlers['ignored:add']({ processName: 'Discord.exe' }))).ignoredApps).toEqual(['Discord.exe', 'Spotify.exe']);
    expect((await value(handlers['ignored:remove']({ processName: 'spotify.exe' }))).ignoredApps).toEqual(['Discord.exe']);
  });

  it('app pickers leave out the built-in neutral windows and playapp itself', async () => {
    expect(await value(handlers['apps:recent'](undefined))).toEqual([
      { processName: 'msedge.exe', description: null },
      { processName: 'Code.exe', description: null },
    ]);
    expect(await value(handlers['apps:running']({ all: false }))).toEqual([
      { processName: 'Code.exe', description: null },
      { processName: 'Slack.exe', description: null },
    ]);
  });

  it('running apps: windowed only, or all of them (D39)', async () => {
    await value(handlers['apps:running']({ all: false }));
    await value(handlers['apps:running']({ all: true }));
    expect(runningAsked).toEqual([false, true]);
    for (const input of [undefined, {}, { all: 'yes' }, { all: 1 }]) {
      expect((await handlers['apps:running'](input as never)).ok).toBe(false);
    }
    expect(() => VALIDATORS['apps:running']({ all: true, extra: 1 })).toThrow(/unknown field/);
  });

  it('lists playlists and refreshes the cached name of a linked one', async () => {
    const p = await value(handlers['profiles:create']({ name: 'Focus' }));
    await value(handlers['profiles:set-playlist']({ profileId: p.id, playlist: ID, name: 'Old name' }));
    changes = 0;
    expect(await value(handlers['playlists:list'](undefined))).toEqual([{ uri: URI, name: 'Deep work', trackCount: 3, hasCover: true }]);
    expect(remembered).toEqual([[{ uri: URI, name: 'Deep work', trackCount: 3, cover: COVER }]]);
    expect(changes).toBe(1);
    const state = await value(handlers['state:get'](undefined));
    expect(state.profiles[0]?.playlist?.name).toBe('Deep work');
  });

  it('a failed playlist list becomes a readable "unavailable" error', async () => {
    playlistResult = { ok: false, reason: 'signedOut', message: 'Not signed in to Spotify.' };
    expect(await handlers['playlists:list'](undefined)).toEqual({
      ok: false,
      error: { code: 'unavailable', message: 'Sign in to Spotify first.' },
    });
  });

  it('returns a cover as a data: URL, or null (D41)', async () => {
    expect(await value(handlers['playlists:cover']({ uri: URI }))).toBe('data:image/jpeg;base64,AQID');
    expect(await value(handlers['playlists:cover']({ uri: 'mock:focus' }))).toBeNull();
    expect(changes).toBe(0);
  });

  it('opens only spotify:playlist:<id> in the Spotify app (D41)', async () => {
    await value(handlers['playlists:open']({ uri: URI }));
    await value(handlers['playlists:open']({ uri: `https://open.spotify.com/playlist/${ID}?si=x` }));
    expect(opened).toEqual([URI, URI]);
    expect((await handlers['playlists:open']({ uri: 'mock:focus' })).ok).toBe(false);
    expect(opened).toHaveLength(2);
  });

  it('test playback plays the profile playlist and returns the status line (D15)', async () => {
    const p = await value(handlers['profiles:create']({ name: 'Focus' }));
    expect(await handlers['playback:test']({ profileId: p.id })).toMatchObject({
      ok: false,
      error: { message: 'Pick a playlist for this profile first.' },
    });
    await value(handlers['profiles:set-playlist']({ profileId: p.id, playlist: ID }));
    testResult = { outcome: 'failed', reason: 'premiumRequired', message: 'x' };
    expect(await value(handlers['playback:test']({ profileId: p.id }))).toEqual({ status: 'Premium required' });
    expect(tested).toEqual([[String(p.id), URI]]);
  });

  it('sign-in returns the new account status', async () => {
    expect(await value(handlers['account:sign-in'](undefined))).toEqual({ mode: 'spotify', status: 'signedIn' });
  });

  it('an unexpected error returns a generic message and is logged', async () => {
    db.close(); // every database call now throws
    const result = await handlers['profiles:create']({ name: 'Focus' });
    expect(result).toEqual({ ok: false, error: { code: 'internal', message: 'Something went wrong. Details are in playapp.log.' } });
    expect(logs[0]).toMatch(/^ipc profiles:create failed: /);
    db = Db.open(':memory:'); // for afterEach
  });

  it('no response on any channel contains a token or the account email', async () => {
    const p = await value(handlers['profiles:create']({ name: 'Focus' }));
    await value(handlers['profiles:set-playlist']({ profileId: p.id, playlist: ID }));
    const valid: Record<string, unknown> = {
      'profiles:create': { name: 'Other' },
      'profiles:rename': { profileId: p.id, name: 'Focus 2' },
      'profiles:add-app': { profileId: p.id, processName: 'Code.exe' },
      'profiles:remove-app': { profileId: p.id, processName: 'Code.exe' },
      'profiles:set-playlist': { profileId: p.id, playlist: ID },
      'settings:update': { enterDwellSec: 10 },
      'ignored:add': { processName: 'Discord.exe' },
      'ignored:remove': { processName: 'Discord.exe' },
      'playback:test': { profileId: p.id },
      'hold:start': { minutes: 60 },
      'startup:set': { on: true },
      'apps:running': { all: true },
      'playlists:cover': { uri: URI },
      'playlists:open': { uri: URI },
      'profiles:delete': { profileId: p.id },
    };
    const responses: unknown[] = [];
    // Deleting runs last, so the other calls still have their profile.
    const ordered = [...CHANNELS.filter((c) => c !== 'profiles:delete'), 'profiles:delete' as const];
    for (const channel of ordered) responses.push(await handlers[channel](valid[channel]));
    const text = JSON.stringify(responses);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('someone@example.com');
    expect(text).not.toContain(COVER); // cover URLs stay in the main process (D41)
    expect(responses.every((r) => (r as { ok: boolean }).ok)).toBe(true);
  });
});

describe('keep current music over IPC (D31)', () => {
  it('accepts only the preset timers or null', () => {
    for (const minutes of [30, 60, 120, null]) expect(VALIDATORS['hold:start']({ minutes })).toEqual({ minutes });
    for (const minutes of [45, 0, '60', 60.5, undefined]) {
      expect(() => VALIDATORS['hold:start']({ minutes })).toThrow(/minutes|missing/);
    }
    expect(() => VALIDATORS['hold:start']({ minutes: 30, extra: 1 })).toThrow(/unknown field/);
    expect(() => VALIDATORS['hold:stop']({ any: 1 })).toThrow(/no arguments/);
  });

  it('starts and stops the hold through the given functions', async () => {
    expect(await value(handlers['hold:start']({ minutes: 30 }))).toEqual({ on: true, until: 1_000 });
    expect(await value(handlers['hold:start']({ minutes: null }))).toEqual({ on: true, until: null });
    expect(await value(handlers['hold:stop'](undefined))).toEqual({ on: false });
    expect(holds).toEqual([30, null, 'stop']);
    expect((await handlers['hold:start']({ minutes: 45 })).ok).toBe(false);
    expect(holds).toHaveLength(3);
  });
});

describe('sign out over IPC (D33)', () => {
  it('takes no arguments', () => {
    expect(VALIDATORS['account:sign-out'](undefined)).toBeUndefined();
    expect(() => VALIDATORS['account:sign-out']({ any: 1 })).toThrow(/no arguments/);
  });

  it('signs out and returns the new account status', async () => {
    signedIn = true;
    expect(await value(handlers['account:sign-out'](undefined))).toEqual({ mode: 'spotify', status: 'signedOut' });
    expect(signOuts).toBe(1);
    expect(changes).toBe(1);
  });

  it('refuses while a sign-in is waiting for the browser', async () => {
    signingIn = true;
    const result = await handlers['account:sign-out'](undefined);
    expect(result).toEqual({ ok: false, error: { code: 'conflict', message: 'Finish signing in in the browser first.' } });
    expect(signOuts).toBe(0);
  });

  it('refuses in mock mode', async () => {
    mock = true;
    const result = await handlers['account:sign-out'](undefined);
    expect(result).toMatchObject({ ok: false, error: { code: 'unavailable' } });
    expect(signOuts).toBe(0);
  });
});

describe('start with Windows over IPC (D34)', () => {
  it('accepts only { on: true | false }', () => {
    expect(VALIDATORS['startup:set']({ on: true })).toEqual({ on: true });
    expect(VALIDATORS['startup:set']({ on: false })).toEqual({ on: false });
    for (const on of ['true', 1, null, undefined]) expect(() => VALIDATORS['startup:set']({ on })).toThrow(/"on"/);
    expect(() => VALIDATORS['startup:set']({ on: true, path: 'x.exe' })).toThrow(/unknown field/);
    expect(() => VALIDATORS['startup:set'](undefined)).toThrow(/expected an object/);
  });

  it('turns it on and off, and the state shows it', async () => {
    expect(await value(handlers['startup:set']({ on: true }))).toEqual({ available: true, on: true });
    expect((await value(handlers['state:get'](undefined))).startup).toEqual({ available: true, on: true });
    expect(await value(handlers['startup:set']({ on: false }))).toEqual({ available: true, on: false });
    expect(changes).toBe(2);
  });

  it('returns unavailable when not packaged', async () => {
    startupOn = 'unavailable';
    expect(await handlers['startup:set']({ on: true })).toEqual({
      ok: false,
      error: { code: 'unavailable', message: 'Only in the packaged app.' },
    });
    expect(changes).toBe(0);
  });
});
