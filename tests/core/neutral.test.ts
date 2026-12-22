import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { isDesktop, isNeutral } from '../../src/main/core/neutral.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, startPlaying, tick } from './helpers/run.js';

const config = createConfig({ profiles: TEST_PROFILES }); // default ignoredApps: ['Spotify.exe']
const focus = (processName: string, title = '<redacted>') =>
  ({ kind: 'focus', processName, title, timestamp: 0 }) as const;

describe('isNeutral', () => {
  it('no focused window is neutral', () => {
    expect(isNeutral({ kind: 'none', timestamp: 0 }, config)).toBe(true);
  });

  it.each([
    'SearchHost.exe', 'searchhost.exe', 'LockApp.exe', 'LOCKAPP.EXE',
    'ShellExperienceHost.exe', 'shellexperiencehost.exe', 'ShellHost.exe', 'SHELLHOST.EXE',
  ])(
    '%s is neutral whatever the title',
    (app) => {
      expect(isNeutral(focus(app), config)).toBe(true);
    },
  );

  it.each(['Task Switching', 'TaskbarExtendedUIFlyout', 'UnlockingWindow', 'System tray overflow window.'])(
    'explorer.exe with title "%s" is neutral',
    (title) => {
      expect(isNeutral(focus('explorer.exe', title), config)).toBe(true);
      expect(isNeutral(focus('Explorer.EXE', title), config)).toBe(true);
    },
  );

  it('a real File Explorer folder window is NOT neutral', () => {
    expect(isNeutral(focus('explorer.exe', 'Downloads'), config)).toBe(false);
  });

  it('titles must match exactly (no near-misses)', () => {
    expect(isNeutral(focus('explorer.exe', 'System tray overflow window'), config)).toBe(false);
    expect(isNeutral(focus('explorer.exe', 'system tray overflow window.'), config)).toBe(false);
  });

  it.each(['Code.exe', 'cmd.exe', 'Notepad.exe', 'RobloxPlayerBeta.exe'])(
    '%s is not neutral',
    (app) => {
      expect(isNeutral(focus(app, ''), config)).toBe(false);
    },
  );
});

describe("playapp's own process", () => {
  it('is neutral when set (dev: electron.exe), in any casing', () => {
    const dev = createConfig({ profiles: TEST_PROFILES, ownProcess: 'electron.exe' });
    expect(isNeutral(focus('electron.exe'), dev)).toBe(true);
    expect(isNeutral(focus('Electron.EXE'), dev)).toBe(true);
  });

  it('packaged (playapp.exe): playapp.exe is neutral, electron.exe is not', () => {
    const packaged = createConfig({ profiles: TEST_PROFILES, ownProcess: 'playapp.exe' });
    expect(isNeutral(focus('playapp.exe'), packaged)).toBe(true);
    expect(isNeutral(focus('electron.exe'), packaged)).toBe(false);
  });

  it('without ownProcess, neither is neutral', () => {
    expect(isNeutral(focus('electron.exe'), config)).toBe(false);
    expect(isNeutral(focus('playapp.exe'), config)).toBe(false);
  });
});

describe('ignore list', () => {
  it.each(['Spotify.exe', 'spotify.exe', 'SPOTIFY.EXE'])('%s is ignored by default', (app) => {
    expect(isNeutral(focus(app), config)).toBe(true);
  });

  it('an empty ignore list makes Spotify.exe a normal (unlinked) app', () => {
    const noIgnores = createConfig({ profiles: TEST_PROFILES, ignoredApps: [] });
    expect(isNeutral(focus('Spotify.exe'), noIgnores)).toBe(false);
  });

  it('a custom ignore list replaces the default', () => {
    const custom = createConfig({ profiles: TEST_PROFILES, ignoredApps: ['Discord.exe'] });
    expect(isNeutral(focus('discord.exe'), custom)).toBe(true);
    expect(isNeutral(focus('Spotify.exe'), custom)).toBe(false);
  });
});

describe('linking explorer.exe (File Explorer)', () => {
  const linked = createConfig({
    profiles: [...TEST_PROFILES, { id: 'files', playlistId: 'pl-files', apps: ['explorer.exe'] }],
  });

  it('a File Explorer folder window counts as the linked app', () => {
    expect(isNeutral(focus('explorer.exe', 'Downloads'), linked)).toBe(false);
    expect(linked.profileByApp.get('explorer.exe')).toBe('files');
  });

  it.each(['Task Switching', 'TaskbarExtendedUIFlyout', 'UnlockingWindow', 'System tray overflow window.'])(
    'the overlays (title "%s") stay neutral even when explorer.exe is linked',
    (title) => {
      expect(isNeutral(focus('explorer.exe', title), linked)).toBe(true);
    },
  );
});

describe('check 8 from the real clicks (2026-12-20), explorer.exe linked to "files"', () => {
  const linked = createConfig({
    profiles: [...TEST_PROFILES, { id: 'files', playlistId: 'pl-files', apps: ['explorer.exe'] }],
  }); // leave wait 60 s
  const at = (t: number, title: string) => ({ kind: 'focus', processName: 'explorer.exe', title, timestamp: t }) as const;

  it('taskbar, "Show hidden icons" and back: no switch; a folder window switches after the leave wait', () => {
    const playing = startPlaying(linked, 'Code.exe');
    const { effects } = run(
      linked,
      [
        at(0, ''), // empty taskbar
        tick(70_000),
        at(70_000, 'System tray overflow window.'), // Show hidden icons
        tick(140_000),
        at(140_000, ''),
        tick(210_000),
        at(210_000, 'Documents'), // a File Explorer folder window
        tick(269_999),
        tick(270_000),
      ],
      playing,
    );
    expect(effects).toEqual([{ type: 'play', profileId: 'files', playlistId: 'pl-files', at: 270_000 }]);
  });
});

describe('the desktop (D48)', () => {
  it.each(['', 'Program Manager'])('explorer.exe with title "%s" is the desktop: not neutral', (title) => {
    expect(isDesktop(focus('explorer.exe', title))).toBe(true);
    expect(isDesktop(focus('Explorer.EXE', title))).toBe(true);
    expect(isNeutral(focus('explorer.exe', title), config)).toBe(false);
  });

  it('a File Explorer folder, an overlay or another app is not the desktop', () => {
    for (const title of ['Downloads', 'Task Switching', 'System tray overflow window.']) {
      expect(isDesktop(focus('explorer.exe', title))).toBe(false);
    }
    expect(isDesktop(focus('Code.exe', ''))).toBe(false);
    expect(isDesktop({ kind: 'none', timestamp: 0 })).toBe(false);
  });

  it('is ignored like any explorer window when the user puts explorer.exe on the ignore list', () => {
    const ignoring = createConfig({ profiles: TEST_PROFILES, ignoredApps: ['explorer.exe'] });
    expect(isNeutral(focus('explorer.exe', ''), ignoring)).toBe(true);
  });
});
