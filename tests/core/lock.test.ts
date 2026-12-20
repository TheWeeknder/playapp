import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import type { Input } from '../../src/main/core/types.js';
import { focus } from './fixtures/build.js';
import { lockUnlock } from './fixtures/lock-unlock.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, startPlaying, tick } from './helpers/run.js';

const config = createConfig({ profiles: TEST_PROFILES }); // enter 10 s, leave 60 s, override 300 s
const play = (profileId: string) => ({ type: 'play', profileId, playlistId: `pl-${profileId}` });
const lock = (t: number) => focus(t, 'LockApp.exe', 'Windows Default Lock Screen');
const unlock = (t: number) => focus(t, 'explorer.exe', 'UnlockingWindow');
const manualOverride = (timestamp: number): Input => ({ kind: 'manualOverride', timestamp });

describe('the dwell pauses while the PC is locked', () => {
  it('lock during an enter dwell: the remaining time continues after unlock (real log)', () => {
    // Code at 0 -> deadline 10 000. Locked 2034 -> 5137 (3103 ms), so the deadline moves to 13 103.
    const { state, effects } = run(config, [...lockUnlock, tick(13_102)]);
    expect(effects).toEqual([]);
    expect(state.candidate).toEqual({ profileId: 'focus', deadline: 13_103 });

    const later = run(config, [tick(13_103)], state);
    expect(later.effects).toEqual([{ ...play('focus'), at: 13_103 }]);
  });

  it('nothing plays during a long lock; the dwell finishes after unlock (synthetic)', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'), // deadline 10 000
      lock(2_000), // 8 000 ms remaining
      tick(600_000), // still locked: nothing
      unlock(600_000), // deadline 608 000
      tick(607_999),
      tick(608_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 608_000 }]);
  });

  it('a leave dwell pauses too (synthetic)', () => {
    const playing = startPlaying(config, 'RobloxPlayerBeta.exe');
    const { effects } = run(
      config,
      [
        focus(0, 'ms-teams.exe', '<redacted>'), // deadline 60 000
        lock(30_000), // 30 000 ms remaining
        unlock(90_000), // deadline 120 000
        tick(119_999),
        tick(120_000),
      ],
      playing,
    );
    expect(effects).toEqual([{ ...play('productivity'), at: 120_000 }]);
  });

  it('repeated LockApp events do not restart the lock (synthetic)', () => {
    const { state } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      lock(2_000),
      lock(50_000),
      unlock(100_000), // locked since 2 000: deadline 10 000 + 98 000
    ]);
    expect(state.candidate).toEqual({ profileId: 'focus', deadline: 108_000 });
  });

  it('a manual override keeps counting while locked; its fresh dwell starts at unlock (synthetic)', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      manualOverride(1_000), // paused until 301 000
      lock(2_000),
      tick(400_000), // pause ended while locked: no dwell starts yet
      unlock(400_000), // fresh dwell until 410 000
      tick(409_999),
      tick(410_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 410_000 }]);
  });

  it('no window focused (e.g. a UAC prompt) alone does not pause the dwell (synthetic)', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      { kind: 'none', timestamp: 2_000 },
      tick(10_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
  });
});
