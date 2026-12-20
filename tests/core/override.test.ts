import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { step } from '../../src/main/core/step.js';
import type { Input } from '../../src/main/core/types.js';
import { focus } from './fixtures/build.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, startPlaying, tick } from './helpers/run.js';

// synthetic: all sequences in this file are hand-written.
const config = createConfig({ profiles: TEST_PROFILES }); // enter 10 s, leave 60 s, override 300 s
const play = (profileId: string) => ({ type: 'play', profileId, playlistId: `pl-${profileId}` });
const manualOverride = (timestamp: number): Input => ({ kind: 'manualOverride', timestamp });
const resumeAuto = (timestamp: number): Input => ({ kind: 'resumeAuto', timestamp });

describe('11. manual override', () => {
  it('nothing plays during the pause (a pending candidate is dropped)', () => {
    const { state, effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'), // candidate "focus", deadline 10 000
      manualOverride(5_000), // paused until 305 000
      tick(10_000),
      tick(304_999),
    ]);
    expect(effects).toEqual([]);
    expect(state.candidate).toBeNull();
    expect(state.nextDeadline).toBe(305_000);
  });

  it('after the pause expires, a fresh dwell starts at the expiry time', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      manualOverride(5_000), // pause ends at 305 000 -> dwell until 315 000
      tick(305_000),
      tick(314_999),
      tick(315_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 315_000 }]);
  });

  it('a late tick still fires the pause end and the following dwell, in order', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      manualOverride(5_000),
      tick(400_000), // both 305 000 (pause end) and 315 000 (dwell) are in the past
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 400_000 }]);
  });

  it('focus changes during the pause are tracked and used when it ends (leave dwell)', () => {
    const playing = startPlaying(config, 'RobloxPlayerBeta.exe'); // gaming is current
    const { effects } = run(
      config,
      [
        manualOverride(0), // paused until 300 000
        focus(10_000, 'ms-teams.exe', '<redacted>'), // tracked, but no candidate yet
        tick(300_000), // pause ends -> productivity candidate, deadline 360 000
        tick(359_999),
        tick(360_000),
      ],
      playing,
    );
    expect(effects).toEqual([{ ...play('productivity'), at: 360_000 }]);
  });

  it('if the playing profile is focused when the pause ends, nothing happens', () => {
    const playing = startPlaying(config, 'Code.exe');
    const { state, effects } = run(
      config,
      [manualOverride(0), focus(1_000, 'Code.exe', '<redacted>'), tick(600_000)],
      playing,
    );
    expect(effects).toEqual([]);
    expect(state.nextDeadline).toBeNull();
  });

  it('resumeAuto ends the pause early and starts a fresh dwell from that moment', () => {
    const { effects } = run(config, [
      focus(0, 'Code.exe', '<redacted>'),
      manualOverride(1_000),
      resumeAuto(50_000), // dwell until 60 000
      tick(59_999),
      tick(60_000),
    ]);
    expect(effects).toEqual([{ ...play('focus'), at: 60_000 }]);
  });

  it('resumeAuto when not paused changes nothing', () => {
    const { state } = run(config, [focus(0, 'Code.exe', '<redacted>')]);
    // Only the clock bookkeeping moves; no decision state changes.
    expect(step(state, resumeAuto(1_000), config)).toEqual({
      state: { ...state, lastTimestamp: 1_000 },
      effects: [],
    });
  });
});
