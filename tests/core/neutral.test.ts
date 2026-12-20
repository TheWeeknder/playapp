import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { isNeutral } from '../../src/main/core/neutral.js';
import { TEST_PROFILES } from './helpers/profiles.js';

const config = createConfig({ profiles: TEST_PROFILES }); // default ignoredApps: ['Spotify.exe']
const focus = (processName: string, title = '<redacted>') =>
  ({ kind: 'focus', processName, title, timestamp: 0 }) as const;

describe('isNeutral', () => {
  it('no focused window is neutral', () => {
    expect(isNeutral({ kind: 'none', timestamp: 0 }, config)).toBe(true);
  });

  it.each(['SearchHost.exe', 'searchhost.exe', 'LockApp.exe', 'LOCKAPP.EXE'])(
    '%s is neutral whatever the title',
    (app) => {
      expect(isNeutral(focus(app), config)).toBe(true);
    },
  );

  it.each(['', 'Task Switching', 'TaskbarExtendedUIFlyout', 'UnlockingWindow'])(
    'explorer.exe with title "%s" is neutral',
    (title) => {
      expect(isNeutral(focus('explorer.exe', title), config)).toBe(true);
      expect(isNeutral(focus('Explorer.EXE', title), config)).toBe(true);
    },
  );

  it('a real File Explorer folder window is NOT neutral', () => {
    expect(isNeutral(focus('explorer.exe', 'Downloads'), config)).toBe(false);
  });

  it.each(['Code.exe', 'cmd.exe', 'Notepad.exe', 'RobloxPlayerBeta.exe'])(
    '%s is not neutral',
    (app) => {
      expect(isNeutral(focus(app, ''), config)).toBe(false);
    },
  );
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
