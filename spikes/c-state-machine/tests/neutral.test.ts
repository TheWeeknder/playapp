import { describe, expect, it } from 'vitest';
import { isNeutral } from '../src/neutral.js';

const focus = (processName: string, title = '<redacted>') =>
  ({ kind: 'focus', processName, title, timestamp: 0 }) as const;

describe('isNeutral', () => {
  it('no focused window is neutral', () => {
    expect(isNeutral({ kind: 'none', timestamp: 0 })).toBe(true);
  });

  it.each(['SearchHost.exe', 'searchhost.exe', 'LockApp.exe', 'LOCKAPP.EXE'])(
    '%s is neutral whatever the title',
    (app) => {
      expect(isNeutral(focus(app))).toBe(true);
    },
  );

  it.each(['', 'Task Switching', 'TaskbarExtendedUIFlyout', 'UnlockingWindow'])(
    'explorer.exe with title "%s" is neutral',
    (title) => {
      expect(isNeutral(focus('explorer.exe', title))).toBe(true);
      expect(isNeutral(focus('Explorer.EXE', title))).toBe(true);
    },
  );

  it('a real File Explorer folder window is NOT neutral', () => {
    expect(isNeutral(focus('explorer.exe', 'Downloads'))).toBe(false);
  });

  it.each(['Code.exe', 'Spotify.exe', 'cmd.exe', 'RobloxPlayerBeta.exe'])(
    '%s is not neutral',
    (app) => {
      expect(isNeutral(focus(app, ''))).toBe(false);
    },
  );
});
