import { describe, expect, it } from 'vitest';
import type { ProfileView, SettingsView } from '../../src/shared/ipc.js';
import {
  accountText,
  appCandidates,
  appFile,
  appLabel,
  canSignIn,
  canSignOut,
  parseSetting,
  SETTING_FIELDS,
  settingsChange,
  candidateNote,
  filterPlaylists,
  pageOf,
  inactiveReason,
  isSpotifyPlaylist,
  statusDot,
  monogram,
  clock,
  progressAt,
  averageColour,
  miniPlayerShown,
  playlistLabel,
  profileSummary,
  renameTo,
  selectedAfterChange,
  setupSteps,
  showSetup,
  sortProfiles,
  playlistDetails,
  durationText,
} from '../../src/renderer/model.js';

const profile = (id: number, name: string, apps: string[] = [], playlist: ProfileView['playlist'] = null) => ({
  id,
  name,
  apps,
  appNames: {},
  playlist,
  active: apps.length > 0 && playlist !== null,
});

describe('profile list', () => {
  it('sorts by name, ignoring case', () => {
    const sorted = sortProfiles([profile(1, 'gaming'), profile(2, 'Focus'), profile(3, 'chill')]);
    expect(sorted.map((p) => p.name)).toEqual(['chill', 'Focus', 'gaming']);
  });

  it('explains what an inactive profile is missing', () => {
    expect(inactiveReason(profile(1, 'a'))).toBe('Add an app and pick a playlist to turn it on.');
    expect(inactiveReason(profile(1, 'a', [], { uri: 'mock:focus', name: null }))).toBe('Add an app to turn it on.');
    expect(inactiveReason(profile(1, 'a', ['Code.exe']))).toBe('Pick a playlist to turn it on.');
    expect(inactiveReason(profile(1, 'a', ['Code.exe'], { uri: 'mock:focus', name: null }))).toBeNull();
  });

  it('summarises apps and the playlist, using the URI until the name is known', () => {
    expect(profileSummary(profile(1, 'a'))).toBe('0 apps · No playlist');
    expect(profileSummary(profile(1, 'a', ['Code.exe'], { uri: 'spotify:playlist:abc', name: null }))).toBe(
      '1 app · spotify:playlist:abc',
    );
    expect(playlistLabel({ uri: 'mock:focus', name: 'Focus' })).toBe('Focus');
  });
});

describe('app picker', () => {
  const profiles = [profile(1, 'Focus', ['Code.exe']), profile(2, 'Games', ['Steam.exe'])];

  it('marks each app, case-insensitively, and drops duplicates (recent first)', () => {
    const candidates = appCandidates(
      [
        { processName: 'code.exe', description: 'Visual Studio Code' },
        { processName: 'STEAM.EXE', description: null },
        { processName: 'Spotify.exe', description: null },
        { processName: 'notepad.exe', description: 'Notepad' },
        { processName: 'Notepad.exe', description: null },
      ],
      1,
      profiles,
      ['spotify.exe'],
    );
    expect(candidates.map((c) => [c.processName, c.state])).toEqual([
      ['code.exe', { kind: 'here' }],
      ['STEAM.EXE', { kind: 'other', profileName: 'Games' }],
      ['Spotify.exe', { kind: 'ignored' }],
      ['notepad.exe', { kind: 'available' }],
    ]);
    expect(candidates[3]?.description).toBe('Notepad');
  });

  it('says why an app cannot be added', () => {
    expect(candidateNote({ kind: 'available' })).toBeNull();
    expect(candidateNote({ kind: 'here' })).toBe('Already in this profile');
    expect(candidateNote({ kind: 'other', profileName: 'Games' })).toBe('In “Games”');
    expect(candidateNote({ kind: 'ignored' })).toBe('On your ignore list');
  });
});

describe('playlist picker', () => {
  const playlists = [
    { uri: 'mock:focus', name: 'Deep Focus', trackCount: 1, hasCover: false },
    { uri: 'mock:chill', name: 'Chill', trackCount: null, hasCover: false },
  ];

  it('filters by name, ignoring case and spaces', () => {
    expect(filterPlaylists(playlists, '  FOC ').map((p) => p.uri)).toEqual(['mock:focus']);
    expect(filterPlaylists(playlists, '')).toEqual(playlists);
    expect(filterPlaylists(playlists, 'jazz')).toEqual([]);
  });

  it('shows the song count and the length when known (D44)', () => {
    expect(playlistDetails(1, 3 * 60_000)).toBe('1 song · 3 minutes');
    expect(playlistDetails(35, (4 * 60 + 7) * 60_000 + 59_000)).toBe('35 songs · 4 hours, 7 minutes');
    expect(playlistDetails(36, undefined)).toBe('36 songs · …');
    expect(playlistDetails(36, null)).toBe('36 songs');
    expect(playlistDetails(0, 0)).toBe('0 songs');
    expect(playlistDetails(null, null)).toBe('');
  });

  it('writes lengths in hours and minutes', () => {
    expect(durationText(59_000)).toBe('Under a minute');
    expect(durationText(60_000)).toBe('1 minute');
    expect(durationText(26 * 60_000)).toBe('26 minutes');
    expect(durationText(60 * 60_000)).toBe('1 hour');
    expect(durationText(61 * 60_000)).toBe('1 hour, 1 minute');
    expect(durationText(7 * 3_600_000 + 3 * 60_000)).toBe('7 hours, 3 minutes');
  });
});

describe('forms', () => {
  it('sends a rename only when the trimmed name changed', () => {
    expect(renameTo('  Focus ', 'Focus')).toBeNull();
    expect(renameTo('Deep work ', 'Focus')).toBe('Deep work');
    expect(renameTo('   ', 'Focus')).toBe(''); // sent, so the main process explains the error
  });

  it('goes back to the list when the open profile was deleted', () => {
    const profiles = [profile(1, 'a'), profile(2, 'b')];
    expect(selectedAfterChange(profiles, 2)).toBe(2);
    expect(selectedAfterChange(profiles, 3)).toBeNull();
    expect(selectedAfterChange(profiles, null)).toBeNull();
  });
});

describe('settings', () => {
  const field = (key: string) => {
    const found = SETTING_FIELDS.find((f) => f.key === key);
    if (found === undefined) throw new Error(key);
    return found;
  };
  const enter = field('enterDwellSec');
  const leave = field('leaveDwellSec');
  const override = field('overrideMin');

  it('converts the millisecond bounds into seconds and minutes (D30)', () => {
    expect([enter.min, enter.max, enter.unit]).toEqual([3, 120, 'second']);
    expect([leave.min, leave.max, leave.unit]).toEqual([5, 600, 'second']);
    expect([override.min, override.max, override.unit]).toEqual([1, 60, 'minute']);
  });

  it.each([
    ['enterDwellSec', '3', 3],
    ['enterDwellSec', '120', 120],
    ['leaveDwellSec', '5', 5],
    ['leaveDwellSec', '600', 600],
    ['overrideMin', '1', 1],
    ['overrideMin', ' 60 ', 60],
  ])('accepts %s at its limit: %s', (key, raw, value) => {
    expect(parseSetting(raw, field(key))).toEqual({ ok: true, value });
  });

  it.each([
    ['enterDwellSec', '2', 'The wait before the first playlist must be between 3 seconds and 120 seconds.'],
    ['enterDwellSec', '121', 'The wait before the first playlist must be between 3 seconds and 120 seconds.'],
    ['leaveDwellSec', '4', 'The wait before switching playlists must be between 5 seconds and 600 seconds.'],
    ['leaveDwellSec', '601', 'The wait before switching playlists must be between 5 seconds and 600 seconds.'],
    ['overrideMin', '0', 'The pause after you change the music yourself must be between 1 minute and 60 minutes.'],
    ['overrideMin', '61', 'The pause after you change the music yourself must be between 1 minute and 60 minutes.'],
  ])('refuses %s just outside its limit: %s', (key, raw, message) => {
    expect(parseSetting(raw, field(key))).toEqual({ ok: false, message });
  });

  it.each(['', '10.5', '-5', '1e2', 'ten', '99999999'])('refuses %j as not a whole number', (raw) => {
    expect(parseSetting(raw, enter)).toEqual({
      ok: false,
      message: 'The wait before the first playlist must be a whole number of seconds, between 3 seconds and 120 seconds.',
    });
  });

  const current: SettingsView = { enterDwellSec: 10, leaveDwellSec: 60, overrideMin: 5, ignoredApps: [] };

  it('sends only the fields that changed', () => {
    expect(settingsChange({ enterDwellSec: '15', leaveDwellSec: '60' }, current)).toEqual({
      request: { enterDwellSec: 15 },
      errors: {},
    });
    expect(settingsChange({}, current)).toEqual({ request: {}, errors: {} });
  });

  it('sends nothing when any field is invalid', () => {
    expect(settingsChange({ enterDwellSec: '15', overrideMin: '0' }, current)).toEqual({
      request: {},
      errors: { overrideMin: 'The pause after you change the music yourself must be between 1 minute and 60 minutes.' },
    });
  });
});

describe('account', () => {
  it('describes each status and offers sign-in only when signed out', () => {
    expect(accountText({ mode: 'mock', status: 'mock' })).toMatch(/^Mock mode/);
    expect(accountText({ mode: 'spotify', status: 'signingIn' })).toBe('Signing in… finish in the browser.');
    expect(canSignIn({ mode: 'spotify', status: 'signedOut' })).toBe(true);
    expect(canSignIn({ mode: 'spotify', status: 'signedIn' })).toBe(false);
    expect(canSignIn({ mode: 'spotify', status: 'signingIn' })).toBe(false);
    expect(canSignIn({ mode: 'mock', status: 'mock' })).toBe(false);
  });

  it('offers sign-out only when signed in (D33)', () => {
    expect(canSignOut({ mode: 'spotify', status: 'signedIn' })).toBe(true);
    expect(canSignOut({ mode: 'spotify', status: 'signedOut' })).toBe(false);
    expect(canSignOut({ mode: 'spotify', status: 'signingIn' })).toBe(false);
    expect(canSignOut({ mode: 'mock', status: 'mock' })).toBe(false);
  });
});

describe('first-run steps (D35)', () => {
  const signedIn = { mode: 'spotify', status: 'signedIn' } as const;
  const signedOut = { mode: 'spotify', status: 'signedOut' } as const;
  const mock = { mode: 'mock', status: 'mock' } as const;
  const playlist = { uri: 'mock:focus', name: null };
  const done = (account: Parameters<typeof setupSteps>[0], profiles: ProfileView[]) =>
    setupSteps(account, profiles).map((step) => step.done);

  it('nothing done on a fresh start', () => {
    expect(done(signedOut, [])).toEqual([false, false, false, false]);
    expect(setupSteps(signedOut, []).map((step) => step.label)).toEqual([
      'Sign in to Spotify (in Settings)',
      'Create a profile',
      'Add an app to it',
      'Pick a playlist for it',
    ]);
  });

  it('ticks each step as it is done', () => {
    expect(done(signedIn, [])).toEqual([true, false, false, false]);
    expect(done(signedIn, [profile(1, 'a')])).toEqual([true, true, false, false]);
    expect(done(signedIn, [profile(1, 'a', ['Code.exe'])])).toEqual([true, true, true, false]);
    expect(done(signedIn, [profile(1, 'a', ['Code.exe'], playlist)])).toEqual([true, true, true, true]);
  });

  it('a playlist on one profile and an app on another is not an active profile', () => {
    expect(done(signedIn, [profile(1, 'a', ['Code.exe']), profile(2, 'b', [], playlist)])).toEqual([true, true, true, false]);
  });

  it('signing in is not needed in mock mode', () => {
    expect(setupSteps(mock, [])[0]).toEqual({ label: 'Sign in to Spotify (not needed in mock mode)', done: true });
  });

  it('shows until a profile is active, signed in or not', () => {
    expect(showSetup([])).toBe(true);
    expect(showSetup([profile(1, 'a', ['Code.exe'])])).toBe(true);
    expect(showSetup([profile(1, 'a'), profile(2, 'b', ['Code.exe'], playlist)])).toBe(false);
  });
});

describe('pageOf (D39)', () => {
  const items = Array.from({ length: 23 }, (_, i) => i);

  it('cuts the list into pages of the given size', () => {
    expect(pageOf(items, 0)).toEqual({ items: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], page: 0, pages: 3 });
    expect(pageOf(items, 1).items).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(pageOf(items, 2)).toEqual({ items: [20, 21, 22], page: 2, pages: 3 });
    expect(pageOf(items, 1, 5)).toEqual({ items: [5, 6, 7, 8, 9], page: 1, pages: 5 });
  });

  it('clamps a page past either end', () => {
    expect(pageOf(items, 7).page).toBe(2);
    expect(pageOf(items, -1).page).toBe(0);
    expect(pageOf(items.slice(0, 10), 1)).toEqual({ items: items.slice(0, 10), page: 0, pages: 1 });
  });

  it('an empty list is one empty page', () => {
    expect(pageOf([], 3)).toEqual({ items: [], page: 0, pages: 1 });
  });
});

describe('isSpotifyPlaylist (D41)', () => {
  it('is true only for spotify:playlist:<22-character id>', () => {
    expect(isSpotifyPlaylist('spotify:playlist:AbCdEfGhIjKlMnOpQrSt12')).toBe(true);
    for (const uri of ['mock:focus', 'spotify:album:AbCdEfGhIjKlMnOpQrSt12', 'spotify:playlist:short', '']) {
      expect(isSpotifyPlaylist(uri)).toBe(false);
    }
  });
});

describe('status dot (D42)', () => {
  const off = { on: false } as const;
  it('green while playing or running, amber when held, grey when off', () => {
    expect(statusDot({ trayStatus: 'Playing: Focus', hold: off })).toBe('playing');
    expect(statusDot({ trayStatus: 'Idle', hold: off })).toBe('running');
    expect(statusDot({ trayStatus: 'Idle (mock: no Spotify config)', hold: off })).toBe('running');
    expect(statusDot({ trayStatus: 'Paused by you', hold: off })).toBe('held');
    expect(statusDot({ trayStatus: 'Playing: Focus', hold: { on: true, until: null } })).toBe('held');
    for (const status of ['Signed out', 'Spotify not open', 'Premium required', 'Error (see log)']) {
      expect(statusDot({ trayStatus: status, hold: off })).toBe('off');
    }
  });
});

describe('monogram', () => {
  it('is the first letter, on the same colour every time for a name', () => {
    expect(monogram('focus')).toEqual(monogram('focus'));
    expect(monogram('focus').letter).toBe('F');
    expect(monogram('  ').letter).toBe('?');
    expect(monogram('Éte').letter).toBe('É');
    for (const name of ['a', 'Gaming', 'Deep work', 'x'.repeat(40)]) {
      expect(monogram(name).tone).toBeGreaterThanOrEqual(0);
      expect(monogram(name).tone).toBeLessThan(6);
    }
  });
});

describe('Now Playing helpers (D43)', () => {
  it('writes song positions as m:ss, or h:mm:ss past an hour', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(72_400)).toBe('1:12');
    expect(clock(3_723_000)).toBe('1:02:03');
    expect(clock(-5)).toBe('0:00');
  });

  it('moves the progress on while playing, never past the end, and not while paused', () => {
    const view = { progressMs: 10_000, durationMs: 20_000, readAt: 1_000, isPlaying: true };
    expect(progressAt(view, 4_000)).toBe(13_000);
    expect(progressAt(view, 60_000)).toBe(20_000);
    expect(progressAt(view, 0)).toBe(10_000); // a clock behind readAt doesn't move it back
    expect(progressAt({ ...view, isPlaying: false }, 60_000)).toBe(10_000);
  });

  it('averages the visible pixels of a cover', () => {
    expect(averageColour([255, 0, 0, 255, 0, 0, 255, 255])).toEqual({ r: 128, g: 0, b: 128 });
    expect(averageColour([255, 255, 255, 0, 10, 20, 30, 255])).toEqual({ r: 10, g: 20, b: 30 });
    expect(averageColour([1, 2, 3, 0])).toBeNull();
    expect(averageColour([])).toBeNull();
  });
});

describe('the Now Playing box (D46)', () => {
  const song = {
    kind: 'track' as const,
    name: 'A song',
    artists: ['Someone'],
    trackUri: null,
    playlistUri: null,
    isPlaying: true,
    progressMs: 0,
    durationMs: 1000,
    readAt: 0,
    volume: null,
    can: { previous: true, next: true, pause: true, resume: false },
    art: null,
  };

  it('shows a playing or paused song on every page but the big player', () => {
    for (const tab of ['profile', 'settings'] as const) {
      expect(miniPlayerShown(tab, song)).toBe(true);
      expect(miniPlayerShown(tab, { ...song, isPlaying: false })).toBe(true);
    }
    expect(miniPlayerShown('now', song)).toBe(false);
  });

  it('hides when there is no song', () => {
    expect(miniPlayerShown('profile', { kind: 'nothing' })).toBe(false);
    expect(miniPlayerShown('profile', { kind: 'other', isPlaying: true })).toBe(false);
    expect(miniPlayerShown('settings', { kind: 'unavailable', problem: 'signedOut' })).toBe(false);
  });
});

describe('appFile (D56)', () => {
  it("shows a program's file, and a web app's browser instead of its long key", () => {
    expect(appFile('Code.exe')).toBe('Code.exe');
    expect(appFile('msedge.exe')).toBe('msedge.exe');
    expect(appFile('example.com-1A2B3C4D_abc!App@msedge.exe')).toBe('Web app in msedge.exe');
  });
});

describe('appLabel (D52)', () => {
  it("shows the official name, or the file name without .exe when there isn't one", () => {
    expect(appLabel('Code.exe', 'Visual Studio Code')).toBe('Visual Studio Code');
    expect(appLabel('notepad.EXE', null)).toBe('notepad');
    expect(appLabel('Game.exe', undefined)).toBe('Game');
  });
});
