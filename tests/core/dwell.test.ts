import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { altTabCodeRoblox } from './fixtures/alt-tab-code-roblox.js';
import { focus, none } from './fixtures/build.js';
import { lockUnlock } from './fixtures/lock-unlock.js';
import { robloxViaTaskbar } from './fixtures/roblox-via-taskbar.js';
import { searchUacAdminTerminal } from './fixtures/search-uac-admin-terminal.js';
import { step } from '../../src/main/core/step.js';
import { teamsViaTaskbar } from './fixtures/teams-via-taskbar.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, startPlaying, tick } from './helpers/run.js';

const config = createConfig({ profiles: TEST_PROFILES }); // enter 10 s, leave 60 s, override 300 s
const play = (profileId: string) => ({ type: 'play', profileId, playlistId: `pl-${profileId}` });

describe('1. quick Alt-Tab Code -> Roblox -> Code (real log)', () => {
  it('with "focus" playing, never plays anything, even long after', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(config, [...altTabCodeRoblox, tick(120_000)], playing);

    expect(effects).toEqual([]);
    expect(state.currentProfileId).toBe('focus');
    expect(state.candidate).toBeNull(); // the gaming candidate was cancelled on return at 5615
  });
});

describe('2. Code focused for 10 s with nothing playing (synthetic)', () => {
  it('plays "focus" exactly once at 10 000 ms, not before', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>'), tick(9_900), tick(9_999)]);
    expect(before.effects).toEqual([]);

    const after = run(config, [tick(10_000), tick(20_000), tick(120_000)], before.state);
    expect(after.effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });
});

describe('3. short focus on a linked app does not play it (real logs)', () => {
  it('Roblox focused ~5.2 s: gaming never plays; focus restarts its dwell on return', () => {
    const { state, effects } = run(config, robloxViaTaskbar);
    expect(effects).toEqual([]);
    // Code's first dwell (deadline 10 000) was replaced by Roblox at 5104; a new one starts at 10411.
    expect(state.candidate).toEqual({ profileId: 'focus', deadline: 20_411 });

    const later = run(config, [tick(20_410), tick(20_411), tick(120_000)], state);
    expect(later.effects).toEqual([{ ...play('focus'), at: 20_411 }]);
  });

  it('Teams focused ~2.8 s: productivity never plays', () => {
    const { effects } = run(config, [...teamsViaTaskbar, tick(120_000)]);
    expect(effects.map((e) => e.profileId)).toEqual(['focus']); // only focus, after returning to Code
  });
});

describe('4. leaving a playing profile needs the full 60 s leave dwell (synthetic)', () => {
  it('gaming playing, Teams for 30 s then back to Roblox: no play', () => {
    const playing = startPlaying(config, 'RobloxPlayerBeta.exe');
    const { effects } = run(
      config,
      [
        focus(0, 'ms-teams.exe', '<redacted>'),
        tick(30_000),
        focus(30_000, 'RobloxPlayerBeta.exe', 'Roblox'),
        tick(120_000),
      ],
      playing,
    );
    expect(effects).toEqual([]);
  });

  it('gaming playing, Teams for the full 60 s: plays productivity at 60 000 ms', () => {
    const playing = startPlaying(config, 'RobloxPlayerBeta.exe');
    const { state, effects } = run(
      config,
      [focus(0, 'ms-teams.exe', '<redacted>'), tick(30_000), tick(59_999), tick(60_000)],
      playing,
    );
    expect(effects).toEqual([{ ...play('productivity'), at: 60_000 }]);
    expect(state.currentProfileId).toBe('productivity');
  });
});

describe('5. neutral windows during a dwell do not cancel or restart it', () => {
  it('Search and no-focus (UAC) during Code\'s dwell don\'t touch it, but explorer "" (the desktop, D48) restarts it (real log)', () => {
    const upToCodeAgain = searchUacAdminTerminal.slice(0, 5); // ends with Code at 8355, before cmd.exe
    // explorer "" at 6750 dropped Code's dwell; Code again at 8355 starts a new one, due at 18 355.
    const { effects } = run(config, [...upToCodeAgain, tick(10_000), tick(18_354), tick(18_355)]);
    expect(effects).toEqual([{ ...play('focus'), at: 18_355 }]);
    // Without the explorer "" the dwell is untouched: Search and no-focus are neutral.
    const withoutDesktop = upToCodeAgain.filter((input) => !(input.kind === 'focus' && input.processName === 'explorer.exe'));
    expect(run(config, [...withoutDesktop, tick(9_999), tick(10_000)]).effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });

  it('TaskbarExtendedUIFlyout during Code\'s dwell: focus still plays at exactly 10 000 ms (real log)', () => {
    const codeThenFlyout = teamsViaTaskbar.slice(0, 2); // Code at 0, flyout at 4589
    const { effects } = run(config, [...codeThenFlyout, tick(9_999), tick(10_000)]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });

  it('opening playapp\'s tray during Code\'s dwell: focus still plays at exactly 10 000 ms', () => {
    // Process names and spacing from the walking-skeleton logs (2026-12-20). The explorer.exe events
    // in between are left out: their titles weren't logged, so their neutrality isn't known.
    const devConfig = createConfig({ profiles: TEST_PROFILES, ownProcess: 'electron.exe' });
    const { effects } = run(devConfig, [
      focus(0, 'Code.exe', '<redacted>'),
      focus(2_094, 'ShellExperienceHost.exe', '<redacted>'), // tray overflow
      focus(4_974, 'electron.exe', '<redacted>'), // playapp's own tray menu (dev)
      focus(4_999, 'ShellHost.exe', '<redacted>'),
      focus(7_025, 'Code.exe', '<redacted>'),
      tick(9_999),
      tick(10_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });

  it('a neutral input leaves the state exactly as it was', () => {
    const { state } = run(config, [focus(0, 'RobloxPlayerBeta.exe', 'Roblox')]);
    // LockApp.exe is left out on purpose: it is neutral for matching, but it pauses the dwell
    // (see tests/lock.test.ts).
    const neutrals = [
      focus(100, 'SearchHost.exe', 'Search'),
      none(300),
      ...['Task Switching', 'TaskbarExtendedUIFlyout', 'UnlockingWindow'].map((title) =>
        focus(400, 'explorer.exe', title),
      ),
    ];
    for (const input of neutrals) {
      // Only the clock bookkeeping moves; no decision state changes.
      const expected = { ...state, lastTimestamp: input.timestamp };
      expect(step(state, input, config)).toEqual({ state: expected, effects: [] });
    }
  });
});

describe('6. lock screen while "focus" is playing (real log)', () => {
  it('emits nothing during lock/unlock, and nothing re-triggers after unlock', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(config, [...lockUnlock, tick(120_000)], playing);
    expect(effects).toEqual([]);
    expect(state.currentProfileId).toBe('focus');
    expect(state.candidate).toBeNull();
  });
});

describe('7. moving between apps of the same profile (synthetic)', () => {
  it('Code -> WindowsTerminal -> Code does not reset an in-progress dwell', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      focus(4_000, 'WindowsTerminal.exe', '<redacted>'),
      focus(7_000, 'Code.exe', '<redacted>'),
      tick(9_999),
      tick(10_000),
      tick(120_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });
});

describe('8. unlinked apps', () => {
  it('cmd.exe (unlinked) cancels Code\'s pending dwell; a fresh one starts on return (real log)', () => {
    const { state, effects } = run(config, [...searchUacAdminTerminal, tick(26_398)]);
    expect(effects).toEqual([]); // nothing at 10 000: cmd.exe took focus at 8703
    expect(state.candidate).toEqual({ profileId: 'focus', deadline: 26_399 }); // 16399 + 10 000

    const later = run(config, [tick(26_399)], state);
    expect(later.effects).toEqual([{ ...play('focus'), at: 26_399 }]);
  });

  it('Spotify.exe is ignored, not unlinked: it does NOT cancel Code\'s dwell (synthetic)', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      focus(3_000, 'Spotify.exe', '<redacted>'), // e.g. picking a song
      focus(6_000, 'Code.exe', '<redacted>'),
      tick(9_999),
      tick(10_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });

  it('Notepad.exe never changes the current profile (synthetic)', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(
      config,
      [focus(0, 'Notepad.exe', '<redacted>'), tick(600_000)],
      playing,
    );
    expect(effects).toEqual([]);
    expect(state.currentProfileId).toBe('focus');
  });

  it('Notepad.exe cancels a pending candidate (synthetic)', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(
      config,
      [focus(0, 'RobloxPlayerBeta.exe', 'Roblox'), focus(30_000, 'Notepad.exe', '<redacted>'), tick(120_000)],
      playing,
    );
    expect(effects).toEqual([]);
    expect(state.candidate).toBeNull();
  });
});

describe('9. returning to the current profile cancels the candidate (synthetic)', () => {
  it('focus playing, Teams for 20 s, back to Code: no play, candidate gone', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(
      config,
      [focus(0, 'ms-teams.exe', '<redacted>'), focus(20_000, 'Code.exe', '<redacted>'), tick(120_000)],
      playing,
    );
    expect(effects).toEqual([]);
    expect(state.candidate).toBeNull();
    expect(state.nextDeadline).toBeNull();
  });
});

describe('10. never plays the profile that is already playing (synthetic)', () => {
  it('staying on / returning to the playing profile never plays it again', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      tick(10_000), // plays focus once
      focus(15_000, 'WindowsTerminal.exe', '<redacted>'),
      focus(20_000, 'Notepad.exe', '<redacted>'),
      focus(25_000, 'Code.exe', '<redacted>'),
      tick(600_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });
});

describe('12. duplicate events with identical timestamps (synthetic)', () => {
  it('repeated focus and tick inputs at the same time play only once', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      focus(0, 'Code.exe', '<redacted>'),
      focus(0, 'Code.exe', '<redacted>'),
      tick(10_000),
      tick(10_000),
      focus(10_000, 'Code.exe', '<redacted>'),
      tick(10_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });
});

describe('14. case-insensitive process names in step() (synthetic)', () => {
  it('"code.exe" and "CODE.EXE" count as the configured "Code.exe" and do not reset the dwell', () => {
    const { effects } = run(config, [
      focus(0, 'code.exe', '<redacted>'),
      focus(5_000, 'CODE.EXE', '<redacted>'),
      tick(10_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });
});

describe('7. the desktop stops a pending switch and keeps the music (D48)', () => {
  const desktop = (t: number) => focus(t, 'explorer.exe', '');

  it('a profile is playing; another app flashes for 0.6 s on the way to the desktop: nothing new plays', () => {
    // The shape of the real log (2026-12-22): msedge.exe for 0.6 s, then the desktop, then a long wait.
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(config, [focus(0, 'ms-teams.exe', '<redacted>'), desktop(601), tick(120_000)], playing);
    expect(effects).toEqual([]);
    expect(state.currentProfileId).toBe('focus');
    expect(state.candidate).toBeNull();
  });

  it('nothing playing: the desktop drops the enter dwell, and going back starts a new one', () => {
    const { state, effects } = run(config, [focus(0, 'ms-teams.exe', '<redacted>'), desktop(3_000), tick(30_000)]);
    expect(effects).toEqual([]);
    const back = run(config, [focus(30_000, 'ms-teams.exe', '<redacted>'), tick(39_999), tick(40_000)], state);
    expect(back.effects).toEqual([{ ...play('productivity'), at: 40_000 }]);
  });

  it('"Program Manager" (the desktop window\'s title) counts too', () => {
    const { effects } = run(config, [focus(0, 'ms-teams.exe', '<redacted>'), focus(500, 'explorer.exe', 'Program Manager'), tick(30_000)]);
    expect(effects).toEqual([]);
  });

  it('with explorer.exe linked, the desktop never plays its profile, not even after a config change', () => {
    const linked = createConfig({
      profiles: [...TEST_PROFILES, { id: 'files', playlistId: 'pl-files', apps: ['explorer.exe'] }],
    });
    const { state, effects } = run(linked, [desktop(0), tick(30_000)]);
    expect(effects).toEqual([]);
    expect(state.focusedApp).toBeNull();
    const changed = run(linked, [{ kind: 'configChanged', timestamp: 30_000 }, tick(120_000)], state);
    expect(changed.effects).toEqual([]);
    // A File Explorer folder window still counts for the profile.
    const folder = run(linked, [focus(120_000, 'explorer.exe', 'Documents'), tick(130_000)], changed.state);
    expect(folder.effects).toEqual([{ type: 'play', profileId: 'files', playlistId: 'pl-files', at: 130_000 }]);
  });
});
