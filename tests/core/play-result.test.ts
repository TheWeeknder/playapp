import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { step } from '../../src/main/core/step.js';
import type { Input, PlayOutcome } from '../../src/main/core/types.js';
import { focus } from './fixtures/build.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, tick } from './helpers/run.js';

// synthetic: the music provider reports back what it did with a play effect.
const config = createConfig({ profiles: TEST_PROFILES }); // enter 10 s, leave 60 s, override 300 s
const play = (profileId: string) => ({ type: 'play', profileId, playlistId: `pl-${profileId}` });
const result = (timestamp: number, profileId: string, outcome: PlayOutcome): Input => ({
  kind: 'playResult',
  profileId,
  outcome,
  timestamp,
});

/** Code focused at 0, so "focus" plays at 10 000. */
const PLAYED_FOCUS: Input[] = [focus(0, 'Code.exe', '<redacted>'), tick(10_000)];

describe('playResult', () => {
  it("'ok' leaves the state unchanged apart from lastTimestamp", () => {
    const before = run(config, PLAYED_FOCUS).state;
    const after = step(before, result(10_500, 'focus', 'ok'), config);
    expect(after.effects).toEqual([]);
    expect(after.state).toEqual({ ...before, lastTimestamp: 10_500 });
  });

  it("'overridden' pauses for 300 s, then a fresh dwell plays the profile again", () => {
    const { state, effects } = run(config, [
      ...PLAYED_FOCUS,
      result(10_500, 'focus', 'overridden'), // paused until 310 500
      tick(310_499),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
    expect(state.currentProfileId).toBeNull();
    expect(state.pausedUntil).toBe(310_500);

    const later = run(config, [tick(320_499), tick(320_500)], state); // enter dwell: 10 s
    expect(later.effects).toEqual([{ ...play('focus'), at: 320_500 }]);
  });

  it("'failed' doesn't retry on its own; the next Code focus plays after 10 s", () => {
    const { state, effects } = run(config, [
      ...PLAYED_FOCUS,
      result(10_500, 'focus', 'failed'),
      tick(100_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 10_000 }]);
    expect(state.currentProfileId).toBeNull();
    expect(state.pausedUntil).toBeNull();
    expect(state.nextDeadline).toBeNull();

    const later = run(config, [focus(100_000, 'Code.exe', '<redacted>'), tick(110_000)], state);
    expect(later.effects).toEqual([{ ...play('focus'), at: 110_000 }]);
  });

  it('a late result for an older play is ignored', () => {
    const { state } = run(config, [
      ...PLAYED_FOCUS,
      focus(20_000, 'RobloxPlayerBeta.exe', 'Roblox'),
      tick(80_000), // gaming plays (leave dwell 60 s)
    ]);
    expect(state.currentProfileId).toBe('gaming');

    const after = step(state, result(80_100, 'focus', 'failed'), config);
    expect(after.state).toEqual({ ...state, lastTimestamp: 80_100 });
  });

  it('a backwards timestamp is clamped', () => {
    const { state } = run(config, [...PLAYED_FOCUS, result(5_000, 'focus', 'overridden')]);
    expect(state.lastTimestamp).toBe(10_000);
    expect(state.pausedUntil).toBe(310_000);
  });
});
