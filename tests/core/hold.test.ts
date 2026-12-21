import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import type { Input } from '../../src/main/core/types.js';
import { focus } from './fixtures/build.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, startPlaying, tick } from './helpers/run.js';

// synthetic: all sequences in this file are hand-written. "Keep current music" (D31).
const config = createConfig({ profiles: TEST_PROFILES }); // enter 10 s, leave 60 s, override 300 s
const play = (profileId: string) => ({ type: 'play', profileId, playlistId: `pl-${profileId}` });
const hold = (timestamp: number, durationMs: number | null = null): Input => ({ kind: 'hold', durationMs, timestamp });
const release = (timestamp: number): Input => ({ kind: 'release', timestamp });
const HOUR = 3_600_000;

describe('keep current music', () => {
  it('nothing plays while it is on, however long a linked app stays focused', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(
      config,
      [hold(0), focus(1_000, 'RobloxPlayerBeta.exe', 'Roblox'), tick(10 * HOUR)],
      playing,
    );
    expect(effects).toEqual([]);
    expect(state.candidate).toBeNull();
    expect(state.nextDeadline).toBeNull(); // no timer while held until released
    expect(state.currentProfileId).toBe('focus'); // what's playing is still ours
  });

  it('turning it on drops a running wait', () => {
    const { state, effects } = run(config, [focus(0, 'Code.exe', '<redacted>'), hold(5_000), tick(60_000)]);
    expect(effects).toEqual([]);
    expect(state.candidate).toBeNull();
  });

  it('a timed hold ends on its own, and the wait starts at its end', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(
      config,
      [
        hold(0, HOUR),
        focus(1_000, 'RobloxPlayerBeta.exe', 'Roblox'),
        tick(HOUR - 1),
        tick(HOUR), // hold ends -> leave dwell until HOUR + 60 000
        tick(HOUR + 59_999),
        tick(HOUR + 60_000),
      ],
      playing,
    );
    expect(effects).toEqual([{ ...play('gaming'), at: HOUR + 60_000 }]);
    expect(state.hold).toBeNull();
  });

  it('the timer is the next deadline while held', () => {
    const { state } = run(config, [hold(1_000, 30 * 60_000)]);
    expect(state.hold).toEqual({ until: 1_000 + 30 * 60_000 });
    expect(state.nextDeadline).toBe(1_000 + 30 * 60_000);
  });

  it('a late tick fires the hold end and the following wait, in order', () => {
    const { effects } = run(config, [hold(0, HOUR), focus(1_000, 'Code.exe', '<redacted>'), tick(2 * HOUR)]);
    expect(effects).toEqual([{ ...play('focus'), at: 2 * HOUR }]); // enter dwell ended at HOUR + 10 000
  });

  it('releasing early starts the wait now (enter wait when nothing of ours is playing)', () => {
    const { effects } = run(config, [
      hold(0),
      focus(1_000, 'Code.exe', '<redacted>'),
      release(50_000), // dwell until 60 000
      tick(59_999),
      tick(60_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 60_000 }]);
  });

  it('after release, the playing profile focused means nothing to do', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(
      config,
      [hold(0), focus(1_000, 'Code.exe', '<redacted>'), release(2_000), tick(HOUR)],
      playing,
    );
    expect(effects).toEqual([]);
    expect(state.candidate).toBeNull();
  });

  it('release when nothing is held changes nothing', () => {
    const before = run(config, [focus(0, 'Code.exe', '<redacted>')]).state;
    const { state } = run(config, [release(1_000)], before);
    expect(state).toEqual({ ...before, lastTimestamp: 1_000 });
  });

  it('a second hold replaces the first, timer included', () => {
    const timedThenOpen = run(config, [hold(0, HOUR), hold(1_000), tick(2 * HOUR)]).state;
    expect(timedThenOpen.hold).toEqual({ until: null });
    const openThenTimed = run(config, [hold(0), hold(1_000, HOUR)]).state;
    expect(openThenTimed.hold).toEqual({ until: 1_000 + HOUR });
  });

  it('with the override pause too, both must end before anything plays', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      { kind: 'manualOverride', timestamp: 0 }, // paused until 300 000
      hold(0, 100_000), // held until 100 000
      tick(100_000), // hold ends, still paused
      tick(299_999),
      tick(300_000), // pause ends -> dwell until 310 000
      tick(310_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 310_000 }]);
  });

  it('a hold that outlasts the override pause still holds', () => {
    const { effects, state } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      { kind: 'manualOverride', timestamp: 0 }, // paused until 300 000
      hold(0, HOUR),
      tick(HOUR - 1),
    ]);
    expect(effects).toEqual([]);
    expect(state.pausedUntil).toBeNull();
    expect(state.nextDeadline).toBe(HOUR);
  });

  it('a config edit while held keeps the hold and starts no wait', () => {
    const { state, effects } = run(config, [
      hold(0),
      focus(1_000, 'Code.exe', '<redacted>'),
      { kind: 'configChanged', timestamp: 2_000 },
      tick(HOUR),
    ]);
    expect(effects).toEqual([]);
    expect(state.hold).toEqual({ until: null });
    expect(state.focusedProfileId).toBe('focus');
  });

  it('a timed hold ends while the PC is locked; the wait starts on unlock', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      hold(0, 100_000),
      focus(50_000, 'LockApp.exe', '<redacted>'), // locked
      tick(100_000), // hold ends while locked: no dwell yet
      focus(200_000, 'Code.exe', '<redacted>'), // unlocked -> dwell until 210 000
      tick(209_999),
      tick(210_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 210_000 }]);
  });
});
